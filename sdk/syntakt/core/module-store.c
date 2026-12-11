/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "module-store.h"
#include "../../runtime/loader/journal.h"
#include "../../runtime/loader/set_package.h"
#include "../../runtime/upload/wire.h"

static void copy(uint8_t *to, const uint8_t *from, uint32_t length)
{
    for (uint32_t i = 0; i < length; ++i) to[i] = from[i];
}
static void put32(uint8_t *p, uint32_t value)
{
    for (unsigned i = 0; i < 4u; ++i) p[i] = (uint8_t)(value >> (24u - 8u * i));
}
static int equal_digest(const uint8_t *a, const uint8_t *b)
{
    for (unsigned i = 0; i < MU_DIGEST_BYTES; ++i) if (a[i] != b[i]) return 0;
    return 1;
}
static uint32_t padded(uint32_t length) { return (length + 3u) & ~3u; }
static const struct mu_backend *const loader = &modwerk_runtime_set_backend;

static int enter(void *u) { (void)u; return loader->enter(loader->user); }
static int safe(void *u) { (void)u; return loader->safe(loader->user); }
static int leave(void *u) { (void)u; return loader->leave(loader->user); }
static int rollback_allowed(void *u)
{
    const struct mw_syntakt_module_store *s = u;
    return !s->keep_pending;
}
static void seal(struct mw_syntakt_module_store *s, uint8_t *set, uint32_t count, uint32_t length)
{
    put32(set, MWST_MAGIC);
    put32(set + 4, 1u);
    put32(set + 8, 0u); /* persistence assigns the generation */
    put32(set + 12, count);
    put32(set + 16, length);
    copy(set + 20, s->upload.base, MU_DIGEST_BYTES);
    mu_sha256(set + MWST_HEADER, length - MWST_HEADER, set + 52);
}
static int append(struct mw_syntakt_module_store *s, const uint8_t *package, uint32_t length,
                  unsigned *count, uint32_t *used)
{
    uint32_t row = 8u + padded(length);
    if (*count == RUNTIME_MODULES || row > s->set_capacity - *used) return 0;
    uint8_t *out = s->candidate + *used;
    put32(out, runtime_set_u32(package + 28));
    put32(out + 4, length);
    copy(out + 8, package, length);
    for (uint32_t i = 8u + length; i < row; ++i) out[i] = 0;
    *used += row;
    ++*count;
    return 1;
}
static int prepare(void *u, const uint8_t *offer, uint32_t length)
{
    struct mw_syntakt_module_store *s = u;
    const uint8_t *packages[RUNTIME_SET_CHANGES];
    uint32_t sizes[RUNTIME_SET_CHANGES], used = MWST_HEADER;
    unsigned count = 0;
    s->candidate_length = 0;
    int changes = runtime_set_parse(offer, length, packages, sizes);
    if (!changes || !equal_digest(offer + 16, s->upload.base)) return 0;

    /* A wire offer is a delta. Keep unchanged packages from the accepted
     * set and use the exact staged bytes for every addition/replacement. */
    for (uint32_t at = MWST_HEADER; at < s->kept_length;) {
        uint32_t id = runtime_set_u32(s->kept + at), bytes = runtime_set_u32(s->kept + at + 4);
        unsigned changed = 0;
        for (int i = 0; i < changes; ++i) changed |= runtime_set_u32(packages[i] + 28) == id;
        if (!changed && !append(s, s->kept + at + 8, bytes, &count, &used)) return 0;
        at += 8u + padded(bytes);
    }
    for (int i = 0; i < changes; ++i)
        if (!runtime_set_removes(packages[i], sizes[i]) &&
            !append(s, packages[i], sizes[i], &count, &used)) return 0;
    /* At boot each row loses its module-id word and the header gets shorter.
     * Refuse a set the same base could save but could not read into its loader. */
    if (RUNTIME_SET_HEADER + used - MWST_HEADER - 4u * count > s->upload.capacity) return 0;
    if (!loader->prepare(loader->user, offer, length)) return 0;
    seal(s, s->candidate, count, used);
    s->candidate_length = used;
    return 1;
}
static int discard(void *u)
{
    struct mw_syntakt_module_store *s = u;
    if (!loader->discard(loader->user)) return 0;
    s->candidate_length = 0;
    return 1;
}
static enum mu_publication publish(void *u)
{
    (void)u;
    return loader->publish(loader->user);
}
static int restore(void *u)
{
    struct mw_syntakt_module_store *s = u;
    if (!rollback_allowed(s) || !loader->restore(loader->user)) return 0;
    s->candidate_length = 0;
    return 1;
}
static int retire(void *u)
{
    struct mw_syntakt_module_store *s = u;
    if (!s->candidate_length) return 0;
    if (!s->written_generation) {
        uint8_t digest[MU_DIGEST_BYTES];
        uint32_t lock = modwerk_machine_lock();
        int exact = modwerk_runtime_journal_digest(digest);
        modwerk_machine_unlock(lock);
        if (!exact) return 0;
        enum mw_plusdrive_result result = mw_plusdrive_keep(s->io, s->upload.base,
            s->kept_generation, digest, s->candidate, s->candidate_length, &s->written_generation);
        if (result == MW_PLUSDRIVE_UNCERTAIN) s->keep_pending = 1;
        if (result != MW_PLUSDRIVE_OK) return 0;
        s->keep_pending = 1;
    }
    /* The disk now has the new bank. If the loader needs another attempt
     * to retire the predecessors, keep the same trial and skip disk writes. */
    if (!safe(s) || !loader->retire(loader->user)) return 0;
    uint8_t *old = s->kept;
    s->kept = s->candidate;
    s->candidate = old;
    s->kept_length = s->candidate_length;
    s->kept_generation = s->written_generation;
    s->candidate_length = s->written_generation = 0;
    s->keep_pending = 0;
    return 1;
}

static int overlap(const uint8_t *a, uint32_t an, const uint8_t *b, uint32_t bn)
{
    uintptr_t x = (uintptr_t)a, y = (uintptr_t)b;
    return x <= y ? y - x < an : x - y < bn;
}
int mw_syntakt_modules_init(struct mw_syntakt_module_store *s, const struct mw_plusdrive_io *io,
    const struct mw_syntakt_module_memory *m, const uint8_t *base, const uint8_t *session)
{
    if (!s || !io || !m || !m->upload || !m->kept || !m->candidate ||
        m->upload_capacity < RUNTIME_SET_HEADER || m->set_capacity < MWST_HEADER ||
        m->set_capacity > MW_PLUSDRIVE_SET_CAPACITY ||
        overlap(m->upload, m->upload_capacity, m->kept, m->set_capacity) ||
        overlap(m->upload, m->upload_capacity, m->candidate, m->set_capacity) ||
        overlap(m->kept, m->set_capacity, m->candidate, m->set_capacity)) return 0;
    *s = (struct mw_syntakt_module_store){0};
    struct mu_backend backend = {s, enter, safe, leave, prepare, discard, publish, restore, retire};
    if (!mu_init(&s->upload, m->upload, m->upload_capacity, base, session, base, 0, &backend)) return 0;
    s->upload.rollback_allowed = rollback_allowed;
    s->io = io;
    s->kept = m->kept;
    s->candidate = m->candidate;
    s->set_capacity = m->set_capacity;
    return 1;
}

/* Convert the verified MWST to a standard MWMS offer over an empty runtime.
 * Restore uses ordinary prepare/publish/retire, bypassing only the Keep write. */
static int admit_saved(void *context, const uint8_t *set, uint32_t length)
{
    struct mw_syntakt_module_store *s = context;
    uint32_t count = runtime_set_u32(set + 12), used = RUNTIME_SET_HEADER;
    if (!safe(s)) return -1;
    if (!count) { s->kept_length = length; return 1; }
    uint8_t *offer = s->upload.staging;
    for (uint32_t at = MWST_HEADER; at < length;) {
        uint32_t bytes = runtime_set_u32(set + at + 4), row = 4u + padded(bytes);
        if (row > s->upload.capacity - used) return 0;
        put32(offer + used, bytes);
        copy(offer + used + 4, set + at + 8, row - 4u);
        at += row + 4u;
        used += row;
    }
    put32(offer, RUNTIME_SET_MAGIC);
    put32(offer + 4, (1u << 16) | count);
    put32(offer + 8, used);
    put32(offer + 12, 0);
    copy(offer + 16, s->upload.base, MU_DIGEST_BYTES);
    uint32_t lock = modwerk_machine_lock();
    int empty = !modwerk_runtime_active() && modwerk_runtime_journal_digest(offer + 48);
    modwerk_machine_unlock(lock);
    if (!empty) return -1;
    if (!loader->prepare(loader->user, offer, used)) {
        if (loader->discard(loader->user)) return 0;
        s->restore_pending = 1;
        return -1;
    }
    for (uint32_t i = 0; i < count && safe(s); ++i) {
        enum mu_publication result = loader->publish(loader->user);
        if (result == MU_APPLIED) {
            if (!safe(s) || !loader->retire(loader->user)) break;
            s->kept_length = length;
            return 1;
        }
        if (result != MU_PUBLISHING_MORE) break;
    }
    s->restore_pending = 1;
    for (uint32_t i = 0; i < count && safe(s); ++i)
        if (loader->restore(loader->user)) { s->restore_pending = 0; return 0; }
    return -1;
}

enum mw_plusdrive_result mw_syntakt_modules_boot(struct mw_syntakt_module_store *s)
{
    if (!s || !s->upload.initialized || s->loaded) return MW_PLUSDRIVE_INVALID;
    if (s->restore_pending) {
        if (!safe(s) || !loader->restore(loader->user)) return MW_PLUSDRIVE_RECOVERY;
        s->restore_pending = 0;
    }
    if (modwerk_runtime_active() || modwerk_runtime_set_busy() || !enter(s)) return MW_PLUSDRIVE_RECOVERY;
    enum mw_plusdrive_result result = mw_plusdrive_restore(s->io, s->upload.base, s->kept,
        s->set_capacity, admit_saved, s, &s->kept_generation);
    if (s->restore_pending) return MW_PLUSDRIVE_RECOVERY;
    if (!leave(s)) return MW_PLUSDRIVE_RECOVERY;
    if (result == MW_PLUSDRIVE_EMPTY) {
        s->kept_length = MWST_HEADER;
        seal(s, s->kept, 0, s->kept_length);
    }
    s->loaded = result == MW_PLUSDRIVE_OK || result == MW_PLUSDRIVE_EMPTY;
    return result;
}

uint32_t mw_syntakt_modules_request(struct mw_syntakt_module_store *s,
    const uint8_t *request, uint32_t length, uint8_t *response, uint32_t capacity)
{
    if (!s || !s->loaded) return 0;
    return mu_request(&s->upload, request, length, response, capacity);
}
