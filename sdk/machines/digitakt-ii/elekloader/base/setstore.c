/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Kept modules survive a power cycle: the Digitakt II's stored set on the +Drive (the Octatrack's modset.c, without
 * its RAM copy: each package is its own file).
 *
 * Everything lives in /MODWERK, which the base makes only where there is none and marks with MODWERK.ID. A /MODWERK
 * without that mark is never written. Each kept package is /MODWERK/P<16 hex of its SHA-256>.MWM, written once,
 * never rewritten unless what is there is ours and not whole. Two indexes, S0.MWS and S1.MWS, name the set in turn
 * with a generation, so a power cut in a save leaves the other: a save writes the packages first, each read back,
 * then the older index, read back; only then are packages neither index names deleted. Every write and delete goes
 * through writable(): our three names only, an existing file only when it starts with our magic, and never below
 * RESERVE free on the +Drive or past BUDGET in the folder. Writes happen only on Keep, from the UI task, while
 * mw_fs_ready() (stopped, mounted, not a USB disk).
 *
 * After a boot, once the +Drive is ready, the newest whole index's packages install through the loader as a USB
 * trial's would, each checked against its hash first. The restore never writes or deletes. An index that cannot be
 * read in full is DAMAGED: nothing restores (its generation is unknown) and the next save writes both. SETTINGS held
 * at any moment from the start to the restore skips it.
 *
 * Index (big-endian): "MWDS", version 1, generation, count, then per module its id, its package's length and SHA-256,
 * then the SHA-256 of all before it. */
#include <stdint.h>
#include "upload.h"
#include "loader.h"
#include "setstore.h"

#ifndef STAGING_AT                       /* the host test gives its own */
#define STAGING_AT 0x47e90000u
#define STAGING_BYTES 0x70000u
#endif
#ifdef MODWERK_HOST
extern uint8_t mw_set_host_staging[];
#define STAGING mw_set_host_staging
#else
#define STAGING ((uint8_t *)STAGING_AT)
#endif

#define DIR "/MODWERK/"
#define MARK_MAGIC 0x4d574449u        /* "MWDI" */
#define INDEX_MAGIC 0x4d574453u       /* "MWDS" */
#define PACKAGE_MAGIC 0x4d57524du     /* "MWRM": a package's own */
#define BOOT_MAGIC 0x4d574231u        /* "MWB1": BOOT.MWB, followed by MWON or zero */
#define BOOT_ON 0x4d574f4eu
#define TEST_MAGIC 0x4d575454u        /* "MWTT" */
#define ENTRY1 40u                     /* version 1: id, length, sha */
#define ENTRY 60u                      /* version 2: id, length, flags (bit 0: switched off), sha, name[16] */
#define OFF 1u
#define INDEX_HEAD 16u
#define INDEX_BYTES (INDEX_HEAD + RUNTIME_MODULES * ENTRY + MU_DIGEST_BYTES)
#define RESERVE (64ull << 20)         /* the +Drive keeps at least this free for samples and projects */
#define BUDGET (RUNTIME_POOL_BYTES + 3u * INDEX_BYTES + 64u) /* all of /MODWERK */
#define RESTORE_AT 150u               /* ticks after the start: five seconds, past the start screen */
#define HOLD_UPLOADS 900u             /* ticks the link refuses uploads while the restore waits for the +Drive */

struct entry { uint32_t id, length, flags; uint8_t sha[MU_DIGEST_BYTES]; char name[16]; };
struct index { int state; uint32_t generation, count; struct entry e[RUNTIME_MODULES]; };
enum { NONE, VALID, NOT_WHOLE, DAMAGED_INDEX };

static struct index slot[2];
static uint32_t ticks, folder_bytes;
static int result = MW_SET_WAITING, restoring, save_due, mark_known;
static const uint8_t *staged;
static uint32_t staged_bytes;
static uint8_t staged_sha[MU_DIGEST_BYTES], buf[INDEX_BYTES];
static uint32_t going_off[RUNTIME_MODULES], going_count;   /* switched off on MODULES, not yet saved so */

static uint32_t be32(const uint8_t *p) { return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3]; }
static void put32(uint8_t *p, uint32_t v) { p[0] = (uint8_t)(v >> 24), p[1] = (uint8_t)(v >> 16), p[2] = (uint8_t)(v >> 8), p[3] = (uint8_t)v; }
static int same(const uint8_t *a, const uint8_t *b, uint32_t n) { while (n--) if (*a++ != *b++) return 0; return 1; }
static void copy(uint8_t *to, const uint8_t *from, uint32_t n) { while (n--) *to++ = *from++; }

/* "/MODWERK/" + name, into `path` (room 32). */
static const char *path_of(char *path, const char *name)
{
    unsigned n = 0;
    for (const char *s = DIR; *s; ++s) path[n++] = *s;
    for (; *name && n < 31u; ++name) path[n++] = *name;
    path[n] = 0;
    return path;
}

static void package_name(char *name, const uint8_t *sha)
{
    static const char hex[] = "0123456789ABCDEF";
    name[0] = 'P';
    for (unsigned i = 0; i < 8u; ++i) name[1 + 2 * i] = hex[sha[i] >> 4], name[2 + 2 * i] = hex[sha[i] & 15u];
    copy((uint8_t *)name + 17, (const uint8_t *)".MWM", 5);
}

/* The magic a file of ours under this name starts with; 0 for a name that is not ours. */
static uint32_t magic_of(const char *name)
{
    static const char *const fixed[] = {"MODWERK.ID", "S0.MWS", "S1.MWS", "TEST.MWT", "BOOT.MWB"};
    static const uint32_t magic[] = {MARK_MAGIC, INDEX_MAGIC, INDEX_MAGIC, TEST_MAGIC, BOOT_MAGIC};
    for (unsigned k = 0; k < sizeof fixed / sizeof *fixed; ++k) {
        unsigned i = 0;
        while (fixed[k][i] && fixed[k][i] == name[i]) ++i;
        if (!fixed[k][i] && !name[i]) return magic[k];
    }
    if (name[0] != 'P') return 0;
    for (unsigned i = 1; i < 17u; ++i)
        if (!((name[i] >= '0' && name[i] <= '9') || (name[i] >= 'A' && name[i] <= 'F'))) return 0;
    return same((const uint8_t *)name + 17, (const uint8_t *)".MWM", 5) ? PACKAGE_MAGIC : 0;
}

/* The first word of a file: 0 and *word for one there, 1 for none, negative for an error. */
static int first_word(const char *path, uint32_t *word)
{
    struct mw_file f;
    uint8_t w[4];
    int r = mw_fs_open(&f, path, 0);
    if (r == MW_FS_MISSING) return 1;
    if (r < 0) return r;
    r = mw_fs_read(&f, w, 4);
    if (mw_fs_close(&f) < 0 || r < 0) return -1;
    *word = r == 4 ? be32(w) : 0;
    return 0;
}

/* The only writer: `name` must be ours, what is there already ours, and the +Drive keep its reserve. The file is read
 * back and compared. 0 written, else the mw_set_result that stopped it. */
static int writable(const char *name, const uint8_t *data, uint32_t n)
{
    char path[32];
    uint32_t magic = magic_of(name), word = 0;
    if (!magic || n < 4u || be32(data) != magic) return MW_SET_FOREIGN;
    int there = first_word(path_of(path, name), &word);
    if (there < 0) return MW_SET_IO;
    if (!there && word != magic) return MW_SET_FOREIGN;
    const int64_t free = mw_fs_free_bytes();
    if (free < 0 || (uint64_t)free < RESERVE + n || folder_bytes + n > BUDGET) return MW_SET_FULL;
    struct mw_file f;
    if (!there && mw_fs_delete(path) < 0) return MW_SET_IO;    /* stock's "w" does not truncate: ours, gone first */
    if (mw_fs_open(&f, path, 1) < 0) return MW_SET_IO;
    int w = mw_fs_write(&f, data, n);
    if (mw_fs_close(&f) < 0 || w != (int)n) return MW_SET_IO;
    if (mw_fs_open(&f, path, 0) < 0) return MW_SET_IO;
    uint8_t back[256];
    uint32_t at = 0;
    int ok = 1;
    while (ok && at < n) {
        uint32_t k = n - at < sizeof back ? n - at : sizeof back;
        ok = mw_fs_read(&f, back, k) == (int)k && same(back, data + at, k);
        at += k;
    }
    ok &= mw_fs_read(&f, back, 1) == 0;                 /* no old tail past it */
    if (mw_fs_close(&f) < 0 || !ok) return MW_SET_IO;
    folder_bytes += n;
    return 0;
}

/* Delete one of our packages (its first word ours), never anything else. */
static void forget(const uint8_t *sha)
{
    char name[22], path[32];
    uint32_t word = 0;
    package_name(name, sha);
    if (first_word(path_of(path, name), &word) == 0 && word == PACKAGE_MAGIC) (void)mw_fs_delete(path);
}

/* /MODWERK ours: made with its mark where there was none; never one without the mark. */
static int folder(void)
{
    char path[32];
    uint32_t word = 0;
    if (mark_known) return 0;
    int there = first_word(path_of(path, "MODWERK.ID"), &word);
    if (there < 0) return MW_SET_IO;
    if (!there) return word == MARK_MAGIC ? (mark_known = 1, 0) : MW_SET_FOREIGN;
    int made = mw_fs_mkdir("/MODWERK");
    if (made != 0) return made == 1 ? MW_SET_FOREIGN : MW_SET_IO;   /* a /MODWERK we did not make */
    static const uint8_t mark[] = "MWDIModwerk's module set: kept Digitakt II modules. Leave this folder as it is.\n";
    int r = writable("MODWERK.ID", mark, sizeof mark - 1);
    return r ? r : (mark_known = 1, 0);
}

/* An index file into `x`: VALID, NOT_WHOLE (read in full, but not one), NONE or DAMAGED_INDEX (unreadable). */
static void read_index(const char *name, struct index *x)
{
    char path[32];
    struct mw_file f;
    x->state = NONE, x->count = 0, x->generation = 0;
    int r = mw_fs_open(&f, path_of(path, name), 0);
    if (r == MW_FS_MISSING) return;
    if (r < 0) { x->state = DAMAGED_INDEX; return; }
    int n = mw_fs_read(&f, buf, sizeof buf);
    uint8_t extra;
    int more = n == (int)sizeof buf ? mw_fs_read(&f, &extra, 1) : 0;
    if (mw_fs_close(&f) < 0 || n < 0 || more < 0) { x->state = DAMAGED_INDEX; return; }
    x->state = NOT_WHOLE;
    const uint32_t version = n >= 8 ? be32(buf + 4) : 0, size = version == 1u ? ENTRY1 : ENTRY;
    if (more || n < (int)(INDEX_HEAD + MU_DIGEST_BYTES) || be32(buf) != INDEX_MAGIC || (version != 1u && version != 2u)) return;
    uint32_t count = be32(buf + 12), end = INDEX_HEAD + count * size;
    if (count > RUNTIME_MODULES || (uint32_t)n != end + MU_DIGEST_BYTES) return;
    uint8_t sha[MU_DIGEST_BYTES];
    mu_sha256(buf, end, sha);
    if (!same(sha, buf + end, MU_DIGEST_BYTES)) return;
    for (uint32_t i = 0; i < count; ++i) {
        const uint8_t *e = buf + INDEX_HEAD + i * size;
        struct entry *d = &x->e[i];
        d->id = be32(e), d->length = be32(e + 4), d->flags = version == 1u ? 0u : be32(e + 8);
        copy(d->sha, e + (version == 1u ? 8u : 12u), MU_DIGEST_BYTES);
        for (unsigned c = 0; c < 16u; ++c) d->name[c] = version == 1u || c == 15u ? 0 : (char)e[44 + c];
    }
    x->generation = be32(buf + 8), x->count = count, x->state = VALID;
}

static int named(const struct index *x, const uint8_t *sha)
{
    for (uint32_t i = 0; x->state == VALID && i < x->count; ++i)
        if (same(x->e[i].sha, sha, MU_DIGEST_BYTES)) return 1;
    return 0;
}

static int newest(void)
{
    if (slot[0].state != VALID) return slot[1].state == VALID ? 1 : -1;
    return slot[1].state == VALID && slot[1].generation - slot[0].generation < 0x80000000u ? 1 : 0;
}

/* ---- restore ---------------------------------------------------------------------------------------------------- */
static int install(const struct entry *e)
{
    char name[22], path[32];
    struct mw_file f;
    if (e->length > STAGING_BYTES) return 0;
    package_name(name, e->sha);
    if (mw_fs_open(&f, path_of(path, name), 0) < 0) return 0;
    int n = mw_fs_read(&f, STAGING, e->length);
    if (mw_fs_close(&f) < 0 || n != (int)e->length) return 0;
    uint8_t sha[MU_DIGEST_BYTES];
    mu_sha256(STAGING, e->length, sha);
    if (!same(sha, e->sha, MU_DIGEST_BYTES)) return 0;
    const struct mu_backend *b = &modwerk_runtime_backend;
    if (!b->enter(b->user)) return 0;
    int ok = b->prepare(b->user, STAGING, e->length) && b->publish(b->user) == MU_APPLIED && b->retire(b->user);
    if (!ok) (void)b->discard(b->user);
    (void)b->leave(b->user);
    return ok;
}

/* SETTINGS held from the start to the restore: this start touches the +Drive not at all, no read, no save, no test, so a base whose file
 * calls go wrong can still be started and replaced. */
static int hands_off, skip_seen;
static unsigned boot_choice;

/* Read only an exact, marked record in a marked folder. Missing, damaged or
 * unreadable settings always select the OS's own scene list. No implicit
 * folder creation at startup, even on a completely empty +Drive. */
static unsigned read_choice(void)
{
    struct mw_file f;
    uint32_t mark;
    uint8_t bytes[9];
    if (first_word(DIR "MODWERK.ID", &mark) || mark != MARK_MAGIC ||
        mw_fs_open(&f, DIR "BOOT.MWB", 0) != 0) return 0;
    int n = mw_fs_read(&f, bytes, sizeof bytes);
    return !mw_fs_close(&f) && n == 8 && be32(bytes) == BOOT_MAGIC && be32(bytes + 4) == BOOT_ON;
}

unsigned mw_boot_read(void)
{
    if (mw_skip_held()) skip_seen = 1;
    boot_choice = skip_seen || !mw_fs_ready() ? 0u : read_choice();
    return boot_choice;
}

unsigned mw_boot_choice(void) { return boot_choice; }

int mw_boot_select(unsigned spiral)
{
    if (spiral > 1u) return MW_SET_REFUSED;
    if (hands_off || skip_seen) return MW_SET_SKIPPED;
    if (result == MW_SET_WAITING) return MW_SET_WAITING;
    if (!mw_link_idle() || save_due) return MW_SET_BUSY;
    if (!mw_fs_ready()) return MW_SET_PLAYING;
    if (spiral == boot_choice && read_choice() == spiral) return MW_SET_SAVED;
    /* Check ownership again after a possible format. Do not touch the set's
     * indexes, generation, pending save or package staging area. */
    mark_known = 0;
    int error = folder();
    if (error) return error;
    uint8_t record[8];
    put32(record, BOOT_MAGIC);
    put32(record + 4, spiral ? BOOT_ON : 0u);
    error = writable("BOOT.MWB", record, sizeof record);
    if (error) {
        boot_choice = read_choice();
        return error;
    }
    folder_bytes -= sizeof record; /* fixed record, repeated changes don't grow the set */
    boot_choice = spiral;
    return MW_SET_SAVED;
}

static void restore(void)
{
    if (skip_seen) {
        result = MW_SET_SKIPPED, hands_off = 1;
        return;
    }
    restoring = 1;
    boot_choice = read_choice(); /* also populate SETTINGS after a skipped intro or late mount */
    read_index("S0.MWS", &slot[0]);
    read_index("S1.MWS", &slot[1]);
    folder_bytes = 2u * INDEX_BYTES;
    int k = newest();
    if (slot[0].state == DAMAGED_INDEX || slot[1].state == DAMAGED_INDEX) result = MW_SET_DAMAGED;
    else if (k < 0) result = MW_SET_EMPTY;
    else {
        uint32_t installed = 0, on = 0;
        for (uint32_t i = 0; i < slot[k].count; ++i) {
            if (!(slot[k].e[i].flags & OFF)) installed += (uint32_t)install(&slot[k].e[i]), ++on;
            folder_bytes += slot[k].e[i].length;
        }
        result = installed == on ? MW_SET_RESTORED : MW_SET_PARTIAL;
    }
    restoring = 0;
}

/* ---- save --------------------------------------------------------------------------------------------------------- */
static const struct entry *stored(const uint8_t *sha)
{
    for (int s = 0; s < 2; ++s)
        for (uint32_t i = 0; slot[s].state == VALID && i < slot[s].count; ++i)
            if (same(slot[s].e[i].sha, sha, MU_DIGEST_BYTES)) return &slot[s].e[i];
    return 0;
}

static int is_live(uint32_t id)
{
    for (unsigned p = 0; p < RUNTIME_MODULES; ++p) {
        const struct runtime_module *m = modwerk_runtime_module(p);
        if (m && m->id == id) return 1;
    }
    return 0;
}

static int going(uint32_t id)
{
    for (uint32_t i = 0; i < going_count; ++i) if (going_off[i] == id) return 1;
    return 0;
}

/* The set to keep: the live modules, each package's length from what is stored or staged (MW_SET_LOST when one has
 * neither), then the stored ones switched off and not live again: off in the newest index, or just switched off. */
static int live(struct index *x)
{
    int k = newest();
    x->count = 0;
    for (unsigned p = 0; p < RUNTIME_MODULES; ++p) {
        const struct runtime_module *m = modwerk_runtime_module(p);
        if (!m) continue;
        struct entry *e = &x->e[x->count++];
        const struct entry *s = stored(m->dsp.package_sha256);
        e->id = m->id, e->flags = 0, e->length = s ? s->length : 0;
        copy(e->sha, m->dsp.package_sha256, MU_DIGEST_BYTES);
        for (unsigned c = 0; c < 16u; ++c) e->name[c] = m->dsp.name[0] || !s ? m->dsp.name[c] : s->name[c];
        e->name[15] = 0;
        if (!e->length && staged && same(staged_sha, e->sha, MU_DIGEST_BYTES)) e->length = staged_bytes;
        if (!e->length) return MW_SET_LOST;
    }
    for (uint32_t i = 0; k >= 0 && i < slot[k].count && x->count < RUNTIME_MODULES; ++i) {
        const struct entry *s = &slot[k].e[i];
        if (is_live(s->id) || !((s->flags & OFF) || going(s->id))) continue;
        x->e[x->count] = *s, x->e[x->count++].flags = s->flags | OFF;
    }
    x->generation = k < 0 ? 1u : slot[k].generation + 1u;
    x->state = VALID;
    return 0;
}

static uint32_t encode(const struct index *x)
{
    put32(buf, INDEX_MAGIC), put32(buf + 4, 2u), put32(buf + 8, x->generation), put32(buf + 12, x->count);
    for (uint32_t i = 0; i < x->count; ++i) {
        uint8_t *e = buf + INDEX_HEAD + i * ENTRY;
        put32(e, x->e[i].id), put32(e + 4, x->e[i].length), put32(e + 8, x->e[i].flags);
        copy(e + 12, x->e[i].sha, MU_DIGEST_BYTES);
        copy(e + 44, (const uint8_t *)x->e[i].name, 16);
    }
    uint32_t end = INDEX_HEAD + x->count * ENTRY;
    mu_sha256(buf, end, buf + end);
    return end + MU_DIGEST_BYTES;
}

static int same_set(const struct index *a, const struct index *b)
{
    if (b->state != VALID || a->count != b->count) return 0;
    for (uint32_t i = 0; i < a->count; ++i) {
        uint32_t j = 0;
        while (j < b->count && !(same(b->e[j].sha, a->e[i].sha, MU_DIGEST_BYTES) && b->e[j].flags == a->e[i].flags)) ++j;
        if (j == b->count) return 0;
    }
    return 1;
}

static int save(void)
{
    static struct index next;
    int r = live(&next), k = newest();
    if (r) return r;
    int damaged = slot[0].state == DAMAGED_INDEX || slot[1].state == DAMAGED_INDEX;
    if (!damaged && k >= 0 && same_set(&next, &slot[k])) return MW_SET_SAVED;   /* an Undo, or nothing new */
    if (!damaged && k < 0 && !next.count && slot[0].state == NONE && slot[1].state == NONE) return MW_SET_SAVED;
    if ((r = folder()) != 0) return r;
    for (uint32_t i = 0; i < next.count; ++i) {
        if (named(&slot[0], next.e[i].sha) || named(&slot[1], next.e[i].sha)) continue;
        char name[22];
        package_name(name, next.e[i].sha);
        uint8_t sha[MU_DIGEST_BYTES];
        if (staged) mu_sha256(staged, staged_bytes, sha);     /* staging may hold another upload by now */
        if (!staged || !same(sha, next.e[i].sha, MU_DIGEST_BYTES)) return MW_SET_LOST;
        if ((r = writable(name, staged, staged_bytes)) != 0) return r;
    }
    /* The older index (or every one not whole or unreadable), then the other only if it too must go. */
    int target = k < 0 ? 0 : 1 - k;
    uint32_t bytes = encode(&next);
    for (int s = 0; s < 2; ++s) {
        if (s != target && slot[s].state != DAMAGED_INDEX && slot[s].state != NOT_WHOLE) continue;
        char name[] = "S0.MWS";
        name[1] = (char)('0' + s);
        folder_bytes -= folder_bytes >= INDEX_BYTES ? INDEX_BYTES : folder_bytes;
        if ((r = writable(name, buf, bytes)) != 0) return r;
    }
    struct index old = slot[target];
    for (int s = 0; s < 2; ++s)
        if (s == target || slot[s].state != VALID) slot[s] = next;
    /* Packages the overwritten index named that neither index names now. */
    for (uint32_t i = 0; old.state == VALID && i < old.count; ++i)
        if (!named(&slot[0], old.e[i].sha) && !named(&slot[1], old.e[i].sha)) {
            forget(old.e[i].sha);
            folder_bytes -= folder_bytes >= old.e[i].length ? old.e[i].length : folder_bytes;
        }
    return MW_SET_SAVED;
}

/* ---- the link's side ------------------------------------------------------------------------------------------- */
void mw_set_kept(const uint8_t *package, uint32_t bytes)
{
    if (hands_off) return;
    staged = package && bytes ? package : 0, staged_bytes = bytes;
    if (staged) mu_sha256(staged, bytes, staged_sha);
    save_due = 1;
    if (result != MW_SET_WAITING) result = MW_SET_UNSAVED;
}

/* No save before the restore has read both indexes: a save from nothing would start at generation 1 and lose to
 * the stored set's. */
void mw_set_tick(void)
{
    if (ticks < HOLD_UPLOADS) ++ticks;
    if (result == MW_SET_WAITING && mw_skip_held()) skip_seen = 1;   /* held from power-on: seen whenever it is */
    if (ticks < RESTORE_AT) return;
    if (result == MW_SET_WAITING) {
        if (mw_fs_ready() && mw_link_idle()) restore();
        return;
    }
    if (save_due && mw_fs_ready()) {
        result = save();
        save_due = result == MW_SET_UNSAVED;
        staged = 0;
    }
}

int mw_set_restoring(void) { return restoring || (result == MW_SET_WAITING && ticks < HOLD_UPLOADS); }

uint32_t mw_set_state(void)
{
    int k = newest();
    return (uint32_t)result | (k < 0 ? 0u : slot[k].count << 8 | slot[k].generation << 16);
}

/* ---- MODULES: switch a kept module off (out of the running set, still on the +Drive) and on again ------------- */
unsigned mw_set_modules(struct mw_set_module *out, unsigned room)
{
    static struct index x;
    unsigned n = 0;
    if (hands_off || live(&x) == MW_SET_LOST) {   /* a module on trial, not kept: list the live ones as they are */
        x.count = 0;
        for (unsigned p = 0; p < RUNTIME_MODULES; ++p) {
            const struct runtime_module *m = modwerk_runtime_module(p);
            if (!m) continue;
            x.e[x.count].id = m->id, x.e[x.count].flags = 0;
            for (unsigned k = 0; k < 32u; ++k) x.e[x.count].sha[k] = 0;
            copy((uint8_t *)x.e[x.count++].name, (const uint8_t *)m->dsp.name, 16);
        }
    }
    for (uint32_t i = 0; i < x.count && n < room; ++i, ++n) {
        out[n].id = x.e[i].id, out[n].on = !(x.e[i].flags & OFF), out[n].live = (uint8_t)is_live(x.e[i].id);
        copy(out[n].sha, x.e[i].sha, 16);
        copy((uint8_t *)out[n].name, (const uint8_t *)x.e[i].name, 16), out[n].name[15] = 0;
    }
    return n;
}

static int removed(uint32_t id)   /* the loader's removal: ABI 4, no image, the module's id (dt2_link.py removal) */
{
    uint8_t *r = STAGING;
    for (unsigned i = 0; i < 32u; ++i) r[i] = 0;
    put32(r, PACKAGE_MAGIC), r[5] = 4u, put32(r + 28, id);
    const struct mu_backend *b = &modwerk_runtime_backend;
    if (!b->enter(b->user)) return 0;
    int ok = b->prepare(b->user, r, 32u) && b->publish(b->user) == MU_APPLIED && b->retire(b->user);
    if (!ok) (void)b->discard(b->user);
    (void)b->leave(b->user);
    return ok;
}

int mw_set_switch(uint32_t id, int on)
{
    int k = newest();
    if (hands_off) return MW_SET_SKIPPED;
    if (result == MW_SET_WAITING || result == MW_SET_DAMAGED || result == MW_SET_FOREIGN) return result;
    if (!mw_link_idle() || save_due) return MW_SET_BUSY;
    if (!mw_fs_ready()) return MW_SET_PLAYING;
    if (on == is_live(id)) return MW_SET_SAVED;
    if (on) {
        const struct entry *e = 0;
        for (uint32_t i = 0; k >= 0 && i < slot[k].count; ++i) if (slot[k].e[i].id == id) e = &slot[k].e[i];
        if (!e || !install(e)) return MW_SET_REFUSED;
    } else {
        int kept = 0;
        for (uint32_t i = 0; k >= 0 && i < slot[k].count; ++i) kept |= slot[k].e[i].id == id;
        if (!kept) return MW_SET_LOST;           /* on trial, not kept: nothing on the +Drive to switch on again */
        if (!removed(id)) return MW_SET_REFUSED;
        if (!going(id) && going_count < RUNTIME_MODULES) going_off[going_count++] = id;
    }
    staged = 0;
    result = save();
    save_due = result == MW_SET_UNSAVED;
    if (result == MW_SET_SAVED) going_count = 0;
    return result;
}

#ifdef MODWERK_DEV
/* The first unit step: /MODWERK made or recognised, TEST.MWT written, read back and deleted. out: result, then the
 * folder's state. */
int mw_set_store_test(uint8_t *out, unsigned room)
{
    static const uint8_t test[] = "MWTTModwerk store test: written, read back and deleted at once.\n";
    char path[32];
    int r = hands_off ? MW_SET_SKIPPED : !mw_fs_ready() ? MW_SET_UNSAVED : folder();
    if (!r) r = writable("TEST.MWT", test, sizeof test - 1);
    if (!r) {
        r = mw_fs_delete(path_of(path, "TEST.MWT")) < 0 ? MW_SET_IO : 0;
        folder_bytes -= sizeof test - 1;
    }
    if (room >= 8u) put32(out, (uint32_t)r), put32(out + 4, mw_set_state());
    return room >= 8u ? 8 : 0;
}
#endif

#ifdef MODWERK_HOST
void mw_set_host_reboot(void) /* the host test's power cycle: RAM forgets, the +Drive does not */
{
    slot[0].state = slot[1].state = NONE, ticks = folder_bytes = staged_bytes = boot_choice = 0;
    result = MW_SET_WAITING, restoring = save_due = mark_known = hands_off = skip_seen = 0, going_count = 0, staged = 0;
}
#endif
