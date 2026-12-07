/* SPDX-License-Identifier: GPL-3.0-or-later
 * Syntakt +Drive layout follows the offsets documented by Synfact core 2.4.0.
 * Payloads and the commit protocol belong to Modwerk. */
#include "plusdrive.h"
#include "../../runtime/loader/journal.h"
#include "../../runtime/loader/set_package.h"

#define SECTOR MW_PLUSDRIVE_SECTOR
#define MAX_GENERATION 0xfffffffeu
#define COMMIT_MAGIC 0x4d575044u /* MWPD, version 1 */
#define COMMIT_PREFIX 48u
_Static_assert(MW_PLUSDRIVE_SET_CAPACITY <= (MW_PLUSDRIVE_SLOT_SECTORS - 2u) * SECTOR, "saved set fits in one slot");

struct commit {
    uint32_t generation, length;
    uint8_t digest[MU_DIGEST_BYTES];
};

static void copy(uint8_t *to, const uint8_t *from, uint32_t count)
{
    for (uint32_t i = 0; i < count; ++i) to[i] = from[i];
}

static int equal(const uint8_t *a, const uint8_t *b, uint32_t count)
{
    for (uint32_t i = 0; i < count; ++i) if (a[i] != b[i]) return 0;
    return 1;
}

static void put32(uint8_t *p, uint32_t n)
{
    for (unsigned i = 0; i < 4u; ++i) p[i] = (uint8_t)(n >> (24u - 8u * i));
}

static uint32_t start_lba(unsigned slot) { return MW_PLUSDRIVE_FIRST_LBA + slot * MW_PLUSDRIVE_SLOT_SECTORS; }
static uint32_t commit_lba(unsigned slot) { return start_lba(slot + 1u) - 1u; }

static int ready(const struct mw_plusdrive_io *io)
{
    if (!io || !io->sectors || !io->read) return 0;
    uint32_t sectors = io->sectors(io->user);
    return sectors >= MW_PLUSDRIVE_END_LBA && sectors != UINT32_MAX;
}

/* Check the same package rows the shared card-set format writes. The loader
 * still owns full package admission and safe publication. */
static int valid_set(const uint8_t *set, uint32_t length, const uint8_t *base, const uint8_t *trial)
{
    if (!set || length < MWST_HEADER || length > MW_PLUSDRIVE_SET_CAPACITY ||
        runtime_set_u32(set) != MWST_MAGIC || runtime_set_u32(set + 4) != 1u ||
        runtime_set_u32(set + 16) != length || !equal(set + 20, base, MU_DIGEST_BYTES)) return 0;
    uint32_t count = runtime_set_u32(set + 12), at = MWST_HEADER;
    if (count > RUNTIME_MODULES) return 0;
    uint32_t ids[RUNTIME_MODULES];
    uint8_t hashes[RUNTIME_MODULES * MU_DIGEST_BYTES], digest[MU_DIGEST_BYTES];
    for (unsigned i = 0; i < count; ++i) {
        if (length - at < 8u) return 0;
        uint32_t id = runtime_set_u32(set + at), bytes = runtime_set_u32(set + at + 4);
        at += 8u;
        if (bytes < 32u || bytes > length - at) return 0;
        const uint8_t *p = set + at;
        uint32_t padded = (bytes + 3u) & ~3u;
        if (padded > length - at || !id || runtime_set_u32(p + 28) != id ||
            runtime_set_u32(p) != 0x4d57524du || p[4] || p[5] < 4u || p[5] > RUNTIME_ABI) return 0;
        if (runtime_set_removes(p, bytes)) return 0;
        for (unsigned k = 0; k < i; ++k) if (ids[k] == id) return 0;
        for (uint32_t k = bytes; k < padded; ++k) if (p[k]) return 0;
        ids[i] = id;
        if (trial) mu_sha256(p, bytes, hashes + i * MU_DIGEST_BYTES);
        at += padded;
    }
    if (at != length) return 0;
    mu_sha256(set + MWST_HEADER, length - MWST_HEADER, digest);
    if (!equal(digest, set + 52, sizeof digest)) return 0;
    if (!trial) return 1;
    return runtime_journal_set_digest(ids, hashes, count, digest) && equal(digest, trial, sizeof digest);
}

/* An uncommitted or torn record leaves generation zero. An I/O error is
 * deliberately separate, since Keep must leave an unreadable slot alone. */
static int read_commit(const struct mw_plusdrive_io *io, unsigned slot, struct commit *record)
{
    _Alignas(16) uint8_t sector[SECTOR];
    uint8_t digest[MU_DIGEST_BYTES];
    record->generation = 0;
    if (io->read(io->user, commit_lba(slot), sector)) return 0;
    if (runtime_set_u32(sector) != COMMIT_MAGIC || runtime_set_u32(sector + 4) != 1u) return 1;
    uint32_t generation = runtime_set_u32(sector + 8), length = runtime_set_u32(sector + 12);
    if (!generation || generation > MAX_GENERATION || length < MWST_HEADER || length > MW_PLUSDRIVE_SET_CAPACITY) return 1;
    mu_sha256(sector, COMMIT_PREFIX, digest);
    if (!equal(digest, sector + COMMIT_PREFIX, sizeof digest)) return 1;
    record->generation = generation;
    record->length = length;
    copy(record->digest, sector + 16, sizeof record->digest);
    return 1;
}

/* Verify the complete MWST with bounded scratch. Copy it only when restoring. */
static enum mw_plusdrive_result read_set(const struct mw_plusdrive_io *io, unsigned slot,
    const struct commit *record, uint8_t header[MWST_HEADER], uint8_t *set)
{
    _Alignas(16) uint8_t sector[SECTOR];
    struct mu_sha256_state sha;
    uint8_t digest[MU_DIGEST_BYTES];
    mu_sha256_start(&sha);
    for (uint32_t at = 0; at < record->length; at += SECTOR) {
        if (io->read(io->user, start_lba(slot) + at / SECTOR, sector)) return MW_PLUSDRIVE_IO;
        if (!at) {
            if (runtime_set_u32(sector) != MWST_MAGIC || runtime_set_u32(sector + 4) != 1u ||
                runtime_set_u32(sector + 8) != record->generation ||
                runtime_set_u32(sector + 16) != record->length) return MW_PLUSDRIVE_INVALID;
            copy(header, sector, MWST_HEADER);
        }
        uint32_t bytes = record->length - at;
        if (bytes > SECTOR) bytes = SECTOR;
        mu_sha256_update(&sha, sector, bytes);
        if (set) copy(set + at, sector, bytes);
    }
    mu_sha256_finish(&sha, digest);
    return equal(digest, record->digest, sizeof digest) ? MW_PLUSDRIVE_OK : MW_PLUSDRIVE_INVALID;
}

static enum mw_plusdrive_result write_set(const struct mw_plusdrive_io *io, unsigned slot,
    const uint8_t *set, uint32_t length, uint32_t generation)
{
    _Alignas(16) uint8_t sector[SECTOR];
    uint8_t digest[MU_DIGEST_BYTES], header[MWST_HEADER];
    struct mu_sha256_state sha;
    mu_sha256_start(&sha);
    for (uint32_t at = 0; at < length; at += SECTOR) {
        uint32_t bytes = length - at;
        if (bytes > SECTOR) bytes = SECTOR;
        copy(sector, set + at, bytes);
        for (uint32_t i = bytes; i < SECTOR; ++i) sector[i] = 0;
        if (!at) put32(sector + 8, generation);
        mu_sha256_update(&sha, sector, bytes);
        if (io->write(io->user, start_lba(slot) + at / SECTOR, sector)) return MW_PLUSDRIVE_IO;
    }
    struct commit record = { .generation = generation, .length = length };
    mu_sha256_finish(&sha, record.digest);
    if (read_set(io, slot, &record, header, 0) != MW_PLUSDRIVE_OK) return MW_PLUSDRIVE_IO;

    for (unsigned i = 0; i < SECTOR; ++i) sector[i] = 0;
    put32(sector, COMMIT_MAGIC);
    put32(sector + 4, 1u);
    put32(sector + 8, generation);
    put32(sector + 12, length);
    copy(sector + 16, record.digest, sizeof digest);
    mu_sha256(sector, COMMIT_PREFIX, digest);
    copy(sector + COMMIT_PREFIX, digest, sizeof digest);
    /* Even a failed write may have published the complete sector. Read it
     * before allowing the caller to roll back the live trial. */
    (void)io->write(io->user, commit_lba(slot), sector);
    struct commit check;
    if (!read_commit(io, slot, &check)) return MW_PLUSDRIVE_UNCERTAIN;
    return check.generation == generation && check.length == length &&
        equal(check.digest, record.digest, sizeof digest) ? MW_PLUSDRIVE_OK : MW_PLUSDRIVE_IO;
}

enum mw_plusdrive_result mw_plusdrive_keep(
    const struct mw_plusdrive_io *io, const uint8_t base[MU_DIGEST_BYTES], uint32_t baseline,
    const uint8_t trial[MU_DIGEST_BYTES], const uint8_t *set, uint32_t length, uint32_t *generation)
{
    if (!base || !trial || !generation || !valid_set(set, length, base, trial)) return MW_PLUSDRIVE_INVALID;
    if (!ready(io) || !io->write) return MW_PLUSDRIVE_IO;
    struct commit records[2];
    if (!read_commit(io, 0, &records[0]) || !read_commit(io, 1, &records[1])) return MW_PLUSDRIVE_IO;
    unsigned newest = records[1].generation > records[0].generation, target = 0;
    int retained = 0;
    int baseline_found = !baseline;
    for (unsigned slot = newest, seen = 0; seen < 2; ++seen, slot ^= 1u) {
        const struct commit *record = &records[slot];
        if (!record->generation) continue;
        uint8_t header[MWST_HEADER];
        enum mw_plusdrive_result result = read_set(io, slot, record, header, 0);
        if (result == MW_PLUSDRIVE_IO) return result;
        if (result != MW_PLUSDRIVE_OK) continue;
        int same_base = equal(header + 20, base, MU_DIGEST_BYTES);
        /* A complete retry (e.g. the commit response was lost) spends no slot. */
        if (!retained && same_base && record->generation >= baseline && record->length == length &&
            equal(header + 12, set + 12, 4) && equal(header + 52, set + 52, MU_DIGEST_BYTES)) {
            *generation = record->generation;
            return MW_PLUSDRIVE_OK;
        }
        if (!retained) { retained = 1; target = slot ^ 1u; }
        if (same_base && (!baseline || record->generation == baseline)) {
            baseline_found = 1;
            target = slot ^ 1u;
            break;
        }
    }
    if (!baseline_found) return MW_PLUSDRIVE_STALE;
    if (records[newest].generation == MAX_GENERATION) return MW_PLUSDRIVE_LIMIT;
    uint32_t next = records[newest].generation + 1u;
    enum mw_plusdrive_result result = write_set(io, target, set, length, next);
    if (result == MW_PLUSDRIVE_OK) *generation = next;
    return result;
}

enum mw_plusdrive_result mw_plusdrive_restore(
    const struct mw_plusdrive_io *io, const uint8_t base[MU_DIGEST_BYTES], uint8_t *set, uint32_t capacity,
    int (*admit)(void *, const uint8_t *, uint32_t), void *context, uint32_t *generation)
{
    if (!base || !set || !admit || !generation) return MW_PLUSDRIVE_INVALID;
    if (!ready(io)) return MW_PLUSDRIVE_IO;
    struct commit records[2];
    int read_a = read_commit(io, 0, &records[0]), read_b = read_commit(io, 1, &records[1]);
    enum mw_plusdrive_result failure = read_a && read_b ? MW_PLUSDRIVE_EMPTY : MW_PLUSDRIVE_IO;
    unsigned newest = records[1].generation > records[0].generation;
    for (unsigned slot = newest, seen = 0; seen < 2; ++seen, slot ^= 1u) {
        const struct commit *record = &records[slot];
        if (!record->generation) continue;
        uint8_t header[MWST_HEADER];
        int fits = record->length <= capacity;
        enum mw_plusdrive_result result = read_set(io, slot, record, header, fits ? set : 0);
        if (result == MW_PLUSDRIVE_IO) failure = result;
        if (result != MW_PLUSDRIVE_OK || !equal(header + 20, base, MU_DIGEST_BYTES)) continue;
        /* An undersized workspace must not silently restore an older set. */
        if (!fits) return MW_PLUSDRIVE_LIMIT;
        if (!valid_set(set, record->length, base, 0)) continue;
        int admitted = admit(context, set, record->length);
        if (admitted < 0) return MW_PLUSDRIVE_RECOVERY;
        if (admitted > 0) {
            *generation = record->generation;
            return MW_PLUSDRIVE_OK;
        }
    }
    return failure;
}
