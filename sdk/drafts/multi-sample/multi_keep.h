// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
//
// THE ORIGINALS. A track borrowed as a voice (VOIC) takes the master's settings. What it held before is kept here until
// it is given back, in memory and in a file of Multi's own in the project folder: multi.work, and multi.strd after SAVE
// PROJECT. Written and read in stock's card task through the base's project hooks (runtime.json), as Pattern Mute does.
//
// One record per original: a stamp (1..127, also written into the borrowed track's Part bytes), the track, how many Parts
// use it, and a sum. Several Parts can borrow the same track. A record in use is never overwritten: with none free, VOIC
// does not borrow. The same original borrowed again reuses its record.
//
// Host tests: test_multi_keep.py (KEEP_HOST).
#define KEEPS 64u
#define KEEP_DATA 124u
#define KEEP_HEAD 16u
#define KEEP_QUIET 120u                     // UI ticks without a key, stopped, before the file is written (2 s)
#define KEEP_LOAD_TICKS 3600u               // a load's own ev_project_new comes within this (Songbook's window)
#define CUR_NAME 0x100f8378u                // the project projdir() names (songbook.c)
#define JOB_NAME 0x460bdec1u                // the project a load job reads (songbook.c)
struct keep { uint8_t stamp, track; uint16_t sum; uint8_t data[KEEP_DATA], scenes[512]; };     // track: 0..2 track, 3..7 users
_Static_assert(sizeof(struct keep) == 640u, "record");
static struct {
    struct keep rec[KEEPS];
    uint8_t head[KEEP_HEAD];
    char dir[240];                          // the project the table belongs to; "" while a load or a new project runs
    uint32_t ticks, loading_at, fresh_at, name;
    uint8_t loaded, pending, loading, fresh, nowrite, dirty, has_file, last;
    uint16_t quiet, hush;
} kp;

#ifdef KEEP_HOST
uint8_t keep_host_rd8(uint32_t a);
const char *keep_host_dir(void);
int keep_host_exists(const char *p);
int keep_host_read(const char *p, uint8_t *h, unsigned hn, uint8_t *b, unsigned max);
int keep_host_write(const char *p, const uint8_t *h, unsigned hn, const uint8_t *b, unsigned n);
int keep_host_copy(const char *to, const char *from);
static uint8_t krd8(uint32_t a) { return keep_host_rd8(a); }
static const char *kdir(void) { return keep_host_dir(); }
static int kexists(const char *p) { return keep_host_exists(p); }
static int kread(const char *p, uint8_t *h, unsigned hn, uint8_t *b, unsigned max) { return keep_host_read(p, h, hn, b, max); }
static int kwrite(const char *p, const uint8_t *h, unsigned hn, const uint8_t *b, unsigned n) { return keep_host_write(p, h, hn, b, n); }
static int kcopy(const char *to, const char *from) { return keep_host_copy(to, from); }
#else
#define KF_OPEN 0x40016864u                 // (fo, path, mode, buffer, size) -> < 0 failed
#define KF_CLOSE 0x4001677cu
#define KF_READ 0x40016564u                 // (fo, dst, n) -> 1 done
#define KF_WRITE 0x400166b8u
#define KF_COPY 0x40016388u                 // (to, from, 0) -> < 0 failed, -12 no such file
static uint8_t kfo[24], kio[0x1000];
typedef int kopen_t(void *, const char *, const char *, void *, unsigned);
typedef int kio_t(void *, void *, unsigned);
static uint8_t krd8(uint32_t a) { return U8(a); }
static const char *kdir(void) { return ((const char *(*)(int, int))(uintptr_t)0x40025230u)(0, 0); }
static int kexists(const char *p) { return ((int (*)(const char *))(uintptr_t)U32(0x46c823fau))(p) != 0; }
static int kclose(void) { return ((int (*)(void *))(uintptr_t)KF_CLOSE)(kfo); }
static unsigned keep_count(const uint8_t *h);
static int kread(const char *p, uint8_t *h, unsigned hn, uint8_t *b, unsigned max)
{
    if (((kopen_t *)(uintptr_t)KF_OPEN)(kfo, p, "r", kio, sizeof kio) < 0) return 0;
    int ok = ((kio_t *)(uintptr_t)KF_READ)(kfo, h, hn) == 1;
    unsigned n = ok ? keep_count(h) * sizeof(struct keep) : 0;
    if (ok && n && n <= max) ok = ((kio_t *)(uintptr_t)KF_READ)(kfo, b, n) == 1;
    kclose();
    return ok;
}
static int kwrite(const char *p, const uint8_t *h, unsigned hn, const uint8_t *b, unsigned n)
{
    if (((kopen_t *)(uintptr_t)KF_OPEN)(kfo, p, "w", kio, sizeof kio) < 0) return 0;
    int ok = ((kio_t *)(uintptr_t)KF_WRITE)(kfo, (void *)(uintptr_t)h, hn) == 1;
    if (ok && n) ok = ((kio_t *)(uintptr_t)KF_WRITE)(kfo, (void *)(uintptr_t)b, n) == 1;
    return kclose() >= 0 && ok;
}
static int kcopy(const char *to, const char *from)
{
    int rc = ((int (*)(const char *, const char *, int))(uintptr_t)KF_COPY)(to, from, 0);
    return rc >= 0 ? 1 : rc == -12 ? 0 : -1;
}
#endif

static void keep_clear(void);
static uint32_t keep_name(void)             /* a sum of the project's name */
{
    uint32_t n = 5381u;
    for (uint32_t i = 0; i < 256u; ++i) {
        uint8_t c = krd8(CUR_NAME + i);
        if (!c) break;
        n = n * 33u + c;
    }
    return n;
}
/* Stock's new-project step empties the table only once the project's name changed: up to base 0.8.8 leaving USB DISK MODE
 * raises that hook too, with the same project still loaded, and its borrowed tracks still need their originals. */
static void keep_fresh(void)
{
    if (!kp.fresh) return;
    if (keep_name() != kp.name) { keep_clear(); kp.dir[0] = 0; kp.name = keep_name(); kp.fresh = 0; }
    else if (kp.ticks - kp.fresh_at > 600u) kp.fresh = 0;
}

/* ---- the table */
static uint16_t keep_sum(const struct keep *k)
{
    uint32_t n = 0x5a17u + k->stamp * 257u + (k->track & 7u) * 31u;
    for (unsigned i = 0; i < KEEP_DATA; ++i) n = n * 3u + k->data[i];
    for (unsigned i = 0; i < 512u; ++i) n = n * 3u + k->scenes[i];
    return (uint16_t)(n ^ n >> 16);
}
static unsigned keep_users(const struct keep *k) { return k->track >> 3; }
static struct keep *keep_find(unsigned t, unsigned stamp)
{
    if (!stamp || stamp > 127u || !kp.loaded) return 0;
    for (unsigned i = 0; i < KEEPS; ++i) {
        struct keep *k = &kp.rec[i];
        if (k->stamp == stamp && (k->track & 7u) == t && k->sum == keep_sum(k)) return k;
    }
    return 0;
}
/* A record that no Part uses: an empty one, else the oldest given back. */
static struct keep *keep_room(void)
{
    struct keep *best = 0;
    unsigned top = 0;
    for (unsigned i = 0; i < KEEPS; ++i) {
        struct keep *k = &kp.rec[i];
        if (!k->stamp) return k;
        if (keep_users(k)) continue;
        unsigned age = (kp.last + 127u - k->stamp) % 127u + 1u;
        if (age > top) best = k, top = age;
    }
    return best;
}
static int keep_same(const struct keep *a, const struct keep *b)
{
    for (unsigned i = 0; i < KEEP_DATA; ++i) if (a->data[i] != b->data[i]) return 0;
    for (unsigned i = 0; i < 512u; ++i) if (a->scenes[i] != b->scenes[i]) return 0;
    return 1;
}
/* Takes the original in *from (data and scenes filled in) for track t. Returns its stamp, or 0 with no room. */
static unsigned keep_take(const struct keep *from, unsigned t)
{
    keep_fresh();
    if (!kp.loaded || kp.nowrite) return 0;
    for (unsigned i = 0; i < KEEPS; ++i) {
        struct keep *k = &kp.rec[i];
        if (!k->stamp || (k->track & 7u) != t || k->sum != keep_sum(k) || !keep_same(k, from)) continue;
        if (keep_users(k) < 31u) k->track = (uint8_t)(k->track + 8u);
        kp.dirty = 1; kp.quiet = 0;
        return k->stamp;
    }
    struct keep *k = keep_room();
    if (!k) return 0;
    k->stamp = 0;
    unsigned s = kp.last;
    for (unsigned used = 1; used;) {
        s = s % 127u + 1u;
        used = 0;
        for (unsigned i = 0; i < KEEPS; ++i) if (kp.rec[i].stamp == s) used = 1;
    }
    for (unsigned i = 0; i < KEEP_DATA; ++i) k->data[i] = from->data[i];
    for (unsigned i = 0; i < 512u; ++i) k->scenes[i] = from->scenes[i];
    k->track = (uint8_t)(t | 8u);
    k->stamp = kp.last = (uint8_t)s;
    k->sum = keep_sum(k);
    kp.dirty = 1; kp.quiet = 0;
    return s;
}
/* One Part gave the track back. The record stays readable until its room is needed: a copied Part may still name it. */
static void keep_back(struct keep *k)
{
    if (keep_users(k) && keep_users(k) < 31u) k->track = (uint8_t)(k->track - 8u);
    kp.dirty = 1; kp.quiet = 0;
}

/* ---- the file: 'MPK2', the number of records, the last stamp, then the records */
static unsigned keep_count(const uint8_t *h)
{
    return h[0] == 'M' && h[1] == 'P' && h[2] == 'K' && h[3] == '2' && h[4] <= KEEPS && h[5] < 128u ? h[4] : 0u;
}
static char kpath[260], kpath2[260];
static void keep_path(char *out, const char *dir, const char *ext)
{
    const char *name = "/multi.";
    char *t = out;
    while (*dir && t < out + 240) *t++ = *dir++;
    while (*name) *t++ = *name++;
    while (*ext) *t++ = *ext++;
    *t = 0;
}
static int keep_dir_same(const char *a, const char *b) { while (*a && *a == *b) ++a, ++b; return *a == *b; }
static void keep_dir(void)
{
    const char *d = kdir();
    unsigned i = 0;
    while (d[i] && i + 1u < sizeof kp.dir) kp.dir[i] = d[i], ++i;
    kp.dir[i] = 0;
    kp.name = keep_name();
}
static void keep_clear(void)
{
    for (unsigned i = 0; i < KEEPS; ++i) kp.rec[i].stamp = kp.rec[i].track = 0;
    kp.last = 0; kp.dirty = 0; kp.nowrite = 0; kp.has_file = 0;
}
/* Mid-load, stock's project directory still names the last project: compared only while a load runs. */
static int keep_other(void)
{
    if (!krd8(JOB_NAME)) return 0;
    for (uint32_t i = 0; i < 256u; ++i) {
        uint8_t a = krd8(CUR_NAME + i), b = krd8(JOB_NAME + i);
        if (a != b) return 1;
        if (!a) return 0;
    }
    return 0;
}
/* A file that is there but does not read is never written over: VOIC then borrows nothing in that project. */
static void keep_read(void)
{
    if (!kp.pending || (kp.loading && keep_other())) return;
    keep_clear();
    keep_path(kpath, kdir(), "work");
    kp.has_file = (uint8_t)(kexists(kpath) ? 1 : 0);
    if (kp.has_file) {
        int ok = kread(kpath, kp.head, KEEP_HEAD, (uint8_t *)kp.rec, sizeof kp.rec) && kp.head[0] == 'M' && kp.head[1] == 'P' &&
            kp.head[2] == 'K' && kp.head[3] == '2' && kp.head[4] <= KEEPS && kp.head[5] < 128u;
        for (unsigned i = 0; ok && i < kp.head[4]; ++i)
            if (kp.rec[i].stamp > 127u || (kp.rec[i].stamp && kp.rec[i].sum != keep_sum(&kp.rec[i]))) ok = 0;
        if (ok) kp.last = kp.head[5];
        else { keep_clear(); kp.has_file = 1; kp.nowrite = 1; }
    }
    keep_dir();
    kp.pending = 0;
    kp.loaded = 1;
}
static void keep_write(void)
{
    keep_fresh();
    if (!kp.loaded || kp.pending || kp.nowrite) return;
    /* SAVE TO NEW: stock now writes into another folder. The table goes along, also when nothing changed. */
    if (kp.dir[0] && !keep_dir_same(kp.dir, kdir())) {
        keep_path(kpath, kdir(), "work");
        if (kp.has_file) kp.dirty = 1;
        kp.has_file = 0;
        if (kexists(kpath) && !kp.dirty) { keep_dir(); return; }
    }
    if (kp.dirty) {
        unsigned n = KEEPS;
        while (n && !kp.rec[n - 1u].stamp) --n;
        kp.dirty = 0;                       // before the write: an edit from the UI task meanwhile stays dirty
        for (unsigned i = 0; i < KEEP_HEAD; ++i) kp.head[i] = 0;
        kp.head[0] = 'M'; kp.head[1] = 'P'; kp.head[2] = 'K'; kp.head[3] = '2';
        kp.head[4] = (uint8_t)n; kp.head[5] = kp.last;
        keep_path(kpath, kdir(), "work");
        if (kwrite(kpath, kp.head, KEEP_HEAD, (const uint8_t *)kp.rec, n * sizeof(struct keep))) kp.has_file = 1;
        else kp.dirty = 1;
    }
    keep_dir();
}

/* ---- the base's project hooks (stock's card task) */
unsigned keep_ev_banks_load(void)
{
    if (kp.loaded && kp.dirty && keep_dir_same(kp.dir, kdir())) keep_write();     // still the last project's folder here
    kp.loaded = 0;                          // the UI task stops using the table
    kp.loading = 1; kp.loading_at = kp.ticks; kp.pending = 1; kp.dir[0] = 0; kp.dirty = 0;
    return 0;
}
unsigned keep_ev_banks_loaded(void) { keep_read(); return 0; }
void keep_ev_project_new(void)
{
    int load = kp.loading && kp.ticks - kp.loading_at < KEEP_LOAD_TICKS;       // LOAD and RELOAD raise it too
    kp.loading = load ? kp.loading : 0;
    if (load) { keep_read(); kp.loading = 0; return; }
    if (!kp.loaded) { keep_clear(); kp.dir[0] = 0; kp.pending = 0; kp.name = keep_name(); kp.loaded = 1; return; }
    kp.fresh = 1; kp.fresh_at = kp.ticks;
    keep_fresh();
}
unsigned keep_ev_bank_written(void) { keep_read(); keep_write(); return 0; }
void keep_ev_project_store(void) { keep_read(); keep_write(); }
unsigned keep_ev_project_stored(void)
{
    if (!kp.loaded || kp.pending || kp.nowrite || !kp.has_file) return 0;
    keep_path(kpath, kdir(), "strd");
    keep_path(kpath2, kdir(), "work");
    kcopy(kpath, kpath2);
    return 0;
}
/* RELOAD PROJECT: the saved table comes back. With none saved, the one in memory stays: it holds every original. */
unsigned keep_ev_project_reloaded(void)
{
    keep_path(kpath, kdir(), "work");
    keep_path(kpath2, kdir(), "strd");
    int rc = kcopy(kpath, kpath2);
    if (rc <= 0) { keep_write(); return 0; }
    kp.loading = 1; kp.loading_at = kp.ticks;
    kp.loaded = 0; kp.pending = 1;
    keep_read();
    return 0;
}
/* Installed, or the set changed: the project is loaded already. */
unsigned keep_ev_modules_ready(void)
{
    if (!kp.loaded && !kp.pending) { kp.pending = 1; keep_read(); }
    return 0;
}
int keep_key(int code, int pressed) { (void)code; (void)pressed; kp.quiet = 0; return 0; }

#ifndef KEEP_HOST
/* UI task. Stock keeps the Part in battery RAM, so a borrowed track survives a power cycle without a save: its original has
 * to be on the card by then. Once stopped and two seconds without a key, Multi posts stock's SYNC TO CARD job, whose bank
 * writer raises ev_bank_written, and closes its NOW SAFE TO EJECT! (as Kits does). */
static void keep_tick(void)
{
    ++kp.ticks;
    keep_fresh();
    if (kp.hush) {
        if (U32(0x460d1e70u)) { ((void (*)(void))(uintptr_t)0x40056becu)(); kp.hush = 0; }
        else if (++kp.hush > 600u) kp.hush = 0;
        return;
    }
    if (!kp.dirty || !kp.loaded || kp.pending || kp.nowrite || U32(0x800065b8u) || U32(0x460d1e70u) || U32(0x460e5e30u)) { kp.quiet = 0; return; }
    if (++kp.quiet < KEEP_QUIET) return;
    kp.quiet = 0;
    if (((int (*)(int))(uintptr_t)0x40022cd4u)(0) >= 0) kp.hush = 1;
}
#endif
