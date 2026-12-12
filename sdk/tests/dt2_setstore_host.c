/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The Digitakt II's stored set (base/setstore.c) on a fake +Drive: every write and delete stays inside /MODWERK under
 * our names, a foreign /MODWERK or file is never written, the reserve holds, a power cut before any file call of a
 * save leaves the old set or the new one whole, a damaged index restores nothing, SETTINGS skips. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#define RUNTIME_POOL_BYTES 0xa0000u
#include "loader.h"
uint8_t mw_set_host_staging[0x70000];
#define STAGING_AT 0
#define STAGING_BYTES 0x70000u
#include "../machines/digitakt-ii/elekloader/base/setstore.c"
#include "sha256.c"
void mw_set_host_reboot(void);

/* ---- the fake +Drive ---- */
#define FILES 32
static struct { char path[40]; uint8_t data[4096]; uint32_t size; int used; } file[FILES];
static int dir_made, dir_foreign, calls, cut_at = -1, fail_read_of = -1;
static int64_t free_bytes = 1ll << 33;
static int cut(void) { return cut_at >= 0 && calls++ >= cut_at; }
static int find(const char *path) { for (int i = 0; i < FILES; ++i) if (file[i].used && !strcmp(file[i].path, path)) return i; return -1; }
static void allowed(const char *path) /* every write and delete: our folder, our names */
{
    assert(!strncmp(path, "/MODWERK/", 9) && magic_of(path + 9));
}
int mw_fs_ready(void) { return 1; }
int mw_fs_mkdir(const char *path)
{
    assert(!strcmp(path, "/MODWERK"));
    if (cut()) return -5;
    if (dir_made || dir_foreign) return 1;
    return dir_made = 1, 0;
}
int mw_fs_open(struct mw_file *f, const char *path, int write)
{
    if (cut()) return -5;
    int i = find(path);
    if (write) {
        allowed(path);
        assert(dir_made);
        if (i < 0) { for (i = 0; file[i].used; ++i) {} file[i].used = 1, strcpy(file[i].path, path), file[i].size = 0; }
        /* as stock: an existing file opens at 0 and is not truncated */
    } else if (i < 0) return MW_FS_MISSING;
    if (!write && i == fail_read_of) return -7;
    f->word[0] = (uint32_t)i, f->word[1] = 0, f->word[2] = (uint32_t)write;
    return 0;
}
int mw_fs_read(struct mw_file *f, void *to, uint32_t n)
{
    if (cut()) return -5;
    uint32_t i = f->word[0], at = f->word[1], k = file[i].size - at < n ? file[i].size - at : n;
    memcpy(to, file[i].data + at, k), f->word[1] += k;
    return (int)k;
}
int mw_fs_write(struct mw_file *f, const void *from, uint32_t n)
{
    uint32_t i = f->word[0];
    uint32_t at = f->word[1];
    assert(f->word[2] && at + n <= sizeof file[i].data);
    if (cut()) { memcpy(file[i].data + at, from, n / 2); if (at + n / 2 > file[i].size) file[i].size = at + n / 2; return -5; } /* torn */
    memcpy(file[i].data + at, from, n), f->word[1] += n;
    if (at + n > file[i].size) file[i].size = at + n;
    free_bytes -= n;
    return (int)n;
}
int mw_fs_close(struct mw_file *f) { (void)f; return cut() ? -5 : 0; }
int mw_fs_delete(const char *path)
{
    allowed(path);
    if (cut()) return -5;
    int i = find(path);
    if (i < 0) return -2;
    free_bytes += file[i].size, file[i].used = 0;
    return 0;
}
int64_t mw_fs_free_bytes(void) { return free_bytes; }
static int func;
int mw_skip_held(void) { return func; }
int mw_link_idle(void) { return 1; }

/* ---- the loader: positions of live modules, each a package's id and hash ---- */
static struct runtime_module mods[RUNTIME_MODULES];
static int live_at[RUNTIME_MODULES];
const struct runtime_module *modwerk_runtime_module(unsigned p) { return live_at[p] ? &mods[p] : 0; }
static int installs;
static uint32_t id_of(const uint8_t *p) { return be32(p + 4); }
static void go_live(const uint8_t *package, uint32_t n)
{
    unsigned p = 0;
    while (live_at[p]) ++p;
    live_at[p] = 1, mods[p].id = id_of(package);
    mu_sha256(package, n, mods[p].dsp.package_sha256);
    memset(mods[p].dsp.name, 0, 16), mods[p].dsp.name[0] = 'M', mods[p].dsp.name[1] = (char)('0' + (id_of(package) & 15u));
}
static int b_enter(void *u) { (void)u; return 1; }
static int b_prepare(void *u, const uint8_t *d, uint32_t n)
{
    (void)u;
    if (n == 32u && d[5] == 4u) {                     /* a removal: the module's id at +28 */
        uint32_t id = be32(d + 28);
        for (unsigned p = 0; p < RUNTIME_MODULES; ++p) if (live_at[p] && mods[p].id == id) live_at[p] = 0;
        return 1;
    }
    go_live(d, n); ++installs; return 1;
}
static enum mu_publication b_publish(void *u) { (void)u; return MU_APPLIED; }
static int b_ok(void *u) { (void)u; return 1; }
const struct mu_backend modwerk_runtime_backend = {0, b_enter, b_ok, b_ok, b_prepare, b_ok, b_publish, b_ok, b_ok};

/* A package: "MWRM", its id, then filler. */
static uint8_t pkg[3][600];
static void make(int k) { memcpy(pkg[k], "MWRM", 4), put32(pkg[k] + 4, 0x100u + (uint32_t)k); for (int i = 8; i < 600; ++i) pkg[k][i] = (uint8_t)(k * 31 + i); }
static void boot(void) { mw_set_host_reboot(); memset(live_at, 0, sizeof live_at); installs = 0; cut_at = -1; for (int i = 0; i < 200; ++i) mw_set_tick(); }
static void keep(int k) { go_live(pkg[k], 600); memcpy(mw_set_host_staging, pkg[k], 600); mw_set_kept(mw_set_host_staging, 600); mw_set_tick(); }
static void drop(uint32_t id) { for (unsigned p = 0; p < RUNTIME_MODULES; ++p) if (live_at[p] && mods[p].id == id) live_at[p] = 0; mw_set_kept(0, 0); mw_set_tick(); }
static int live_has(uint32_t id) { for (unsigned p = 0; p < RUNTIME_MODULES; ++p) if (live_at[p] && mods[p].id == id) return 1; return 0; }
static unsigned live_count(void) { unsigned n = 0; for (unsigned p = 0; p < RUNTIME_MODULES; ++p) n += (unsigned)live_at[p]; return n; }
#define RESULT() ((int)(mw_set_state() & 0xffu))
static void wipe(void) { memset(file, 0, sizeof file); dir_made = dir_foreign = 0; free_bytes = 1ll << 33; fail_read_of = -1; func = 0; }

int main(void)
{
    for (int k = 0; k < 3; ++k) make(k);

    /* An empty +Drive: nothing to restore; the first Keep makes /MODWERK and its mark. */
    wipe(); boot();
    assert(RESULT() == MW_SET_EMPTY && mw_set_restoring() == 0);
    keep(0);
    assert(RESULT() == MW_SET_SAVED && find("/MODWERK/MODWERK.ID") >= 0 && find("/MODWERK/S0.MWS") >= 0);
    boot();
    assert(RESULT() == MW_SET_RESTORED && installs == 1 && live_has(0x100));

    /* A second module, then the first removed: each saved, the other index kept as the fallback. */
    keep(1);
    assert(RESULT() == MW_SET_SAVED && find("/MODWERK/S1.MWS") >= 0);
    boot();
    assert(RESULT() == MW_SET_RESTORED && live_count() == 2);
    drop(0x100);
    assert(RESULT() == MW_SET_SAVED);
    boot();
    assert(live_count() == 1 && live_has(0x101));
    /* An Undo (the live set is the stored one) writes nothing. */
    int before = calls; cut_at = 1 << 30; calls = 0;
    mw_set_kept(0, 0); mw_set_tick();
    assert(RESULT() == MW_SET_SAVED && calls == 0); calls = before; cut_at = -1;

    /* A /MODWERK we did not make (no mark): never written. A file of ours by name but not by its first word: never. */
    wipe(); dir_foreign = 1; boot(); keep(0);
    assert(RESULT() == MW_SET_FOREIGN && find("/MODWERK/S0.MWS") < 0);
    wipe(); boot(); keep(0); boot();
    { int i = find("/MODWERK/S1.MWS"); assert(i < 0); for (i = 0; file[i].used; ++i) {} file[i].used = 1; strcpy(file[i].path, "/MODWERK/S1.MWS"); memcpy(file[i].data, "JUNK", 4); file[i].size = 4; }
    boot(); keep(1);
    assert(RESULT() == MW_SET_FOREIGN && !memcmp(file[find("/MODWERK/S1.MWS")].data, "JUNK", 4));

    /* The reserve: a +Drive under 64 MB free plus the write is never written to. */
    wipe(); free_bytes = (64ll << 20) + 100; boot(); keep(0);
    assert(RESULT() == MW_SET_FULL && find("/MODWERK/S0.MWS") < 0);

    /* SETTINGS held at start, let go before the restore runs: no file call at all that start, nothing installs, a Keep saves nothing. */
    wipe(); boot(); keep(0); func = 1;
    mw_set_host_reboot(); memset(live_at, 0, sizeof live_at); installs = 0; calls = 0; cut_at = 1 << 30;
    for (int i = 0; i < 200; ++i) { if (i == 10) func = 0; mw_set_tick(); }
    keep(1);
    assert(RESULT() == MW_SET_SKIPPED && installs == 0 && calls == 0); cut_at = -1;
    boot();
    assert(RESULT() == MW_SET_RESTORED && live_count() == 1 && live_has(0x100));

    /* An index that cannot be read: nothing restores; the next Keep rewrites both. */
    wipe(); boot(); keep(0); keep(1); fail_read_of = find("/MODWERK/S0.MWS"); boot();
    assert(RESULT() == MW_SET_DAMAGED && installs == 0);
    fail_read_of = -1; keep(2);
    assert(RESULT() == MW_SET_SAVED);
    boot();
    assert(RESULT() == MW_SET_RESTORED && live_count() == 1 && live_has(0x102));

    /* A power cut before every file call of a save: the next start restores the old set or the new one, whole. */
    int old_sets = 0, new_sets = 0;
    for (int at = 0; at < 40; ++at) {
        wipe(); boot(); keep(0); boot();                       /* stored: {0} */
        go_live(pkg[1], 600); memcpy(mw_set_host_staging, pkg[1], 600);
        calls = 0; cut_at = at; mw_set_kept(mw_set_host_staging, 600); mw_set_tick(); cut_at = -1;
        boot();
        assert(RESULT() == MW_SET_RESTORED);
        assert((live_count() == 1 && live_has(0x100)) || (live_count() == 2 && live_has(0x100) && live_has(0x101)));
        old_sets += live_count() == 1, new_sets += live_count() == 2;
    }
    assert(old_sets > 5 && new_sets > 5);                      /* the cut landed before and after the index's write */
    /* MODULES: switch one off (gone from the running set, kept on the +Drive as off), through a power cycle, on again. */
    wipe(); boot(); keep(0); keep(1);
    struct mw_set_module list[RUNTIME_MODULES];
    assert(mw_set_modules(list, RUNTIME_MODULES) == 2 && list[0].on && list[1].on && !strcmp(list[0].name, "M0"));
    assert(mw_set_switch(0x100, 0) == MW_SET_SAVED && !live_has(0x100) && live_has(0x101));
    assert(mw_set_modules(list, RUNTIME_MODULES) == 2);
    for (int i = 0; i < 2; ++i) assert(list[i].on == (list[i].id == 0x101));
    boot();
    assert(RESULT() == MW_SET_RESTORED && live_count() == 1 && live_has(0x101) && installs == 1);
    assert(mw_set_modules(list, RUNTIME_MODULES) == 2);
    for (int i = 0; i < 2; ++i) assert(list[i].on == (list[i].id == 0x101) && list[i].name[0] == 'M');
    keep(2);                                                   /* a Keep of another keeps the off one off */
    boot();
    assert(live_count() == 2 && !live_has(0x100) && mw_set_modules(list, RUNTIME_MODULES) == 3);
    assert(mw_set_switch(0x100, 1) == MW_SET_SAVED && live_has(0x100));
    boot();
    assert(RESULT() == MW_SET_RESTORED && live_count() == 3);
    func = 1; mw_set_host_reboot(); for (int i = 0; i < 200; ++i) mw_set_tick(); func = 0;
    assert(mw_set_switch(0x100, 0) == MW_SET_SKIPPED);         /* SETTINGS at start: no switch writes either */
    /* Full FX set. Replacing two live packages must not disturb their neighbours,
     * even if the host goes away after the last trial, before the final Keep. */
    wipe(); boot();
    uint8_t expected[14][MU_DIGEST_BYTES];
    for (unsigned i = 0; i < 14; ++i) {
        make(0);
        put32(pkg[0] + 4, 0x100u + i);
        mu_sha256(pkg[0], sizeof pkg[0], expected[i]);
        keep(0);
        assert(RESULT() == MW_SET_SAVED && mw_set_modules(list, RUNTIME_MODULES) == i + 1);
    }
    for (unsigned i = 0; i < 2; ++i) {
        assert(live_at[i] && mods[i].id == 0x100u + i);
        make(0);
        put32(pkg[0] + 4, mods[i].id);
        pkg[0][31] ^= 0x80;
        mu_sha256(pkg[0], sizeof pkg[0], expected[i]);
        live_at[i] = 0;
        keep(0);
        assert(RESULT() == MW_SET_SAVED && live_count() == 14);
    }
    pkg[0][31] ^= 0x40;
    live_at[1] = 0;
    go_live(pkg[0], sizeof pkg[0]);                       /* trial with no Keep */
    boot();
    assert(RESULT() == MW_SET_RESTORED && installs == 14 && mw_set_modules(list, RUNTIME_MODULES) == 14);
    for (unsigned i = 0; i < 14; ++i) {
        assert(list[i].id == 0x100u + i && list[i].on && list[i].live);
        assert(!memcmp(list[i].sha, expected[i], sizeof list[i].sha));
    }
    puts("setstore ok");
    return 0;
}
