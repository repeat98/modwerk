/* SPDX-License-Identifier: GPL-3.0-or-later
 * Host check of modset.c's sector store and load (MODWERK_HOST_CARD) on a pretend card that loses power and fails reads.
 * The power is cut before every stock file call a save makes (each sector of the set and of the shelf, the close, the
 * read back and its close), with a file's length landing sector by sector or only at its close. After every cut the next
 * start runs the previous whole set or the new one, never a mix, and the next save wins at the start after it.
 * A slot that is missing or empty is absent. One that cannot be opened, or any of whose reads fails, is unreadable:
 * nothing restores from it, the start reports DAMAGED rather than "nothing saved", and the next save overwrites it
 * before it counts as saved, so what it held can never come back over a newer Keep. SYNTHETIC: no card, file system or
 * loader code is established here. */
#include "sha256.c"
#include "modset.c"
#include <setjmp.h>
#include <stdio.h>
#include <string.h>

static unsigned failures;
#define CHECK(x) do { if (!(x)) { ++failures; fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #x); } } while (0)
const uint8_t modwerk_base_digest[32] = {7, 8, 9};
uint8_t modwerk_test_card_io[512];
static unsigned set_records;
static uint32_t refused_m, refused_c, refused_used, refused_largest, refused_check;
void modwerk_diag_set(void) { ++set_records; }
void modwerk_diag_refused(uint32_t module, uint32_t refusal, uint32_t used, uint32_t largest, uint32_t check)
{
    refused_m = module, refused_c = refusal, refused_used = used, refused_largest = largest, refused_check = check;
}
uint32_t modwerk_runtime_free(uint32_t *largest) { if (largest) *largest = RUNTIME_POOL_BYTES; return RUNTIME_POOL_BYTES; }
enum runtime_check modwerk_runtime_refused_check(void) { return RUNTIME_CHECK_NONE; }
enum runtime_refusal modwerk_runtime_refusal(void) { return RUNTIME_BUSY; }
void modwerk_runtime_refused(enum runtime_refusal why, unsigned place) { (void)why, (void)place; }

/* The card: two files written in place. A read open of a missing file gives -12 and of an empty one -10, as the base's
 * logger reads stock's open (stock_140c.c); any other failure is an I/O error. */
#define CARD_BYTES (SET_BYTES + 512u)
static uint8_t card[2][CARD_BYTES];
static uint32_t card_length[2];
static int card_exists[2], open_error[2]; /* open_error: what a read open of the file gives instead, 0 none */
static unsigned bad_sector[2];            /* 1 + the sector whose read fails, 0 none */
static uint32_t card_room[2];             /* bytes a file can grow to before a write fails (a full card), 0 any */
static unsigned read_opens[2], fail_after[2]; /* read opens of each file; past fail_after of them (0: never) they fail */
static uint32_t fail_opens[2];            /* which of the next read opens of each file fail: bit 0 is the next one */
static int length_at_close;               /* a file's length lands only at its close, not with each sector */
static unsigned steps, cut_at, writes_to[2]; /* stock calls so far; the one the power cut stops (0: none) */
static jmp_buf power;
static unsigned play_at;                  /* the stock call during which the musician presses PLAY (0: none) */
static void play(void) { modwerk_test_gate = 0, modwerk_test_playing = 1; }
static void stop(void) { modwerk_test_gate = 1, modwerk_test_playing = 0; }
static void step(void) { if (++steps == cut_at) longjmp(power, 1); if (steps == play_at) play(); }
int olog_stock_open(struct file_object *f, const char *path, const char *mode, void *io, unsigned n)
{
    unsigned which = path[8] == '1';
    CHECK(io == modwerk_test_card_io && n == 512u && (path[8] == '0' || path[8] == '1') && (mode[0] == 'r' || mode[0] == 'w'));
    step();
    f->word[0] = which, f->word[1] = 0, f->word[2] = mode[0] == 'w', f->word[4] = 0;
    if (f->word[2]) { card_exists[which] = 1; return 0; }
    uint32_t fails = fail_opens[which];
    fail_opens[which] = fails >> 1;
    if (fails & 1u) return -5;
    if (fail_after[which] && ++read_opens[which] > fail_after[which]) return -5;
    return !card_exists[which] ? -12 : open_error[which] ? open_error[which] : !card_length[which] ? -10 : 0;
}
int modwerk_test_card_size(struct file_object *f) { return (int)card_length[f->word[0]]; }
int olog_stock_read(struct file_object *f, void *out, unsigned n)
{
    step();
    unsigned which = f->word[0];
    if (bad_sector[which] == f->word[1] / 512u + 1u) return -1;
    if (f->word[1] + n > card_length[which]) return 0;
    memcpy(out, card[which] + f->word[1], n), f->word[1] += n;
    return 1;
}
int olog_stock_write(struct file_object *f, const void *data, unsigned n)
{
    step();
    unsigned which = f->word[0];
    if (f->word[1] + n > CARD_BYTES || (card_room[which] && f->word[1] + n > card_room[which])) return 0;
    memcpy(card[which] + f->word[1], data, n), f->word[1] += n, ++writes_to[which];
    if (f->word[1] > f->word[4]) f->word[4] = f->word[1];
    if (!length_at_close && f->word[1] > card_length[which]) card_length[which] = f->word[1];
    return 1;
}
/* As stock's: the length from word 4. A shorter one would leave the file's chain ending in freed clusters (#1830). */
int olog_stock_close(struct file_object *f)
{
    step();
    if (f->word[2]) { CHECK(f->word[4] >= card_length[f->word[0]]); card_length[f->word[0]] = f->word[4]; }
    return 0;
}

/* The loader: which modules run. */
static uint32_t running[8], offered;
static unsigned running_count;
static int offered_removal;
static int enter(void *u) { (void)u; return 1; }
static int prepare(void *u, const uint8_t *d, uint32_t n) { (void)u; offered = be32(d + 28), offered_removal = removes(d, n); return 1; }
static int discard(void *u) { (void)u; return 1; }
static enum mu_publication publish(void *u) { (void)u; return MU_APPLIED; }
static int retire(void *u)
{
    (void)u;
    unsigned k = 0;
    for (unsigned i = 0; i < running_count; ++i) if (running[i] != offered) running[k++] = running[i];
    if (!offered_removal) running[k++] = offered;
    running_count = k;
    return 1;
}
const struct mu_backend modwerk_runtime_backend = {0, enter, enter, enter, prepare, discard, publish, enter, retire};

/* Six modules, two of them over a sector, and the package that removes each. */
#define MODULES 6u
static uint8_t packages[MODULES][1400], removal[MODULES][32];
static const uint32_t sizes[MODULES] = {72, 1400, 468, 600, 96, 1100};
static uint32_t id_of(unsigned k) { return 0x401u + k; }
static void make_packages(void)
{
    for (unsigned k = 0; k < MODULES; ++k) {
        memset(packages[k], (int)(0x40u + k), sizes[k]), memset(packages[k], 0, 80);
        memcpy(packages[k], "MWRM", 4), packages[k][5] = 6, put32(packages[k] + 8, 4), put32(packages[k] + 28, id_of(k));
        memset(removal[k], 0, 32), memcpy(removal[k], "MWRM", 4), removal[k][5] = 4, put32(removal[k] + 28, id_of(k));
    }
}
/* The restore of a start, with its later tries at a file that did not read. */
static void start(void)
{
    modwerk_modset_service();
    while (!restored && unread) modwerk_test_ticks += RESTORE_RETRY, modwerk_modset_service();
}
static void power_on(void) /* RAM gone, the card kept */
{
    memset(set, 0, sizeof set), memset(&modwerk_test_guard, 0, sizeof modwerk_test_guard);
    off_bytes = 0, restored = pending = slot = 0, restore_tries = 0, candidate = 0, switch_asked = 0, running_count = 0;
    reread[0] = reread[1] = waited = 0, reread_at = 0, store_logged = 0, store_records = store_refused = 0;
    modwerk_modset_result = 0, modwerk_test_ticks = 200, cut_at = 0;
    start();
}
static void fresh_card(void)
{
    memset(card, 0, sizeof card), memset(card_length, 0, sizeof card_length), memset(card_exists, 0, sizeof card_exists);
    memset(open_error, 0, sizeof open_error), memset(bad_sector, 0, sizeof bad_sector), memset(card_room, 0, sizeof card_room);
    power_on();
}
/* Saves until the card has the set (a save may write both files), at most four tries. */
static void save(void) { for (unsigned i = 0; i < 4u && pending; ++i) modwerk_test_ticks += 600u, modwerk_modset_service(); }
/* A host installs module k, or removes it. */
static void install(unsigned k)
{
    modwerk_modset_candidate(packages[k], sizes[k]), (void)prepare(0, packages[k], sizes[k]), (void)retire(0), modwerk_modset_accepted();
}
static void remove_module(unsigned k)
{
    modwerk_modset_candidate(removal[k], 32), (void)prepare(0, removal[k], 32), (void)retire(0), modwerk_modset_accepted();
}
static int runs(uint32_t id) { for (unsigned i = 0; i < running_count; ++i) if (running[i] == id) return 1; return 0; }
/* What runs and what is on the shelf, as bits (module k: bit k running, bit 8 + k off); -1 unless each module is in at
 * most one place, the set names exactly what runs with each package's own bytes, and the shelf is whole. */
static int state(void)
{
    int bits = 0;
    for (unsigned k = 0; k < MODULES; ++k) {
        const uint8_t *r = off_find(id_of(k)), *on = 0;
        for (uint32_t at = HEADER; at < used(); at += 8u + ((be32(set + at + 4) + 3u) & ~3u)) if (be32(set + at) == id_of(k)) on = set + at;
        if ((r && on) || !!on != runs(id_of(k))) return -1;
        if (on && (be32(on + 4) != sizes[k] || memcmp(on + 8, packages[k], sizes[k]))) return -1;
        if (r && (be32(r + 4) != sizes[k] || memcmp(r + OFF_RECORD, packages[k], sizes[k]))) return -1;
        bits |= on ? 1 << k : r ? 1 << (8 + k) : 0;
    }
    return off_bytes && !off_whole(OFF, off_bytes) ? -1 : bits;
}

/* The changes the power cuts are made in, from a fresh card: install, remove, switch off and on, each saved. Between
 * them the shelf appears, grows, shrinks and empties, and the set grows past a file's length and shrinks below it. */
enum { INSTALL, REMOVE, OFF_SWITCH, ON_SWITCH };
static const uint8_t script[][2] = {
    {INSTALL, 0}, {INSTALL, 1}, {INSTALL, 2}, {OFF_SWITCH, 1}, {INSTALL, 3}, {OFF_SWITCH, 0}, {REMOVE, 2}, {ON_SWITCH, 1},
    {INSTALL, 5}, {ON_SWITCH, 0}, {REMOVE, 3},
};
#define SCRIPT_STEPS (sizeof script / sizeof script[0])
static void change(unsigned n)
{
    unsigned k = script[n][1];
    if (script[n][0] == INSTALL) install(k);
    else if (script[n][0] == REMOVE) remove_module(k);
    else { CHECK(modwerk_modset_switch(id_of(k), script[n][0] == ON_SWITCH)); modwerk_modset_service(); CHECK(modwerk_modset_switch_result == MODSET_SWITCHED); }
    save();
}
static void replay(unsigned n) { fresh_card(); for (unsigned i = 0; i < n; ++i) { change(i); CHECK(!pending); } }

static unsigned power_cuts(void)
{
    unsigned cuts = 0;
    for (unsigned n = 0; n < SCRIPT_STEPS; ++n) {
        replay(n);
        int before = state();
        unsigned from = steps;
        change(n);
        int after = state();
        unsigned calls = steps - from;
        CHECK(before >= 0 && after >= 0 && after != before && !pending && modwerk_modset_result == SAVED && calls);
        power_on(); CHECK(state() == after && modwerk_modset_result == RESTORED); /* and it is what the card holds */
        for (unsigned k = 1; k <= calls; ++k, ++cuts) {
            replay(n);
            cut_at = steps + k;
            if (!setjmp(power)) { change(n); CHECK(0); }
            power_on();
            int now = state();
            /* The previous whole set, or the new one once every sector of it has landed; on a fresh card a first save
             * cut short leaves nothing whole, so nothing restores. */
            CHECK(now == before || now == after);
            CHECK(n ? modwerk_modset_result == RESTORED : modwerk_modset_result == RESTORED || modwerk_modset_result == NONE_SAVED || modwerk_modset_result == DAMAGED);
            if (now != before && now != after) fprintf(stderr, "change %u, cut at call %u of %u (length %s): state %d, before %d, after %d\n",
                                                        n, k, calls, length_at_close ? "at close" : "per sector", now, before, after);
            /* The next save wins at the next start, whatever the cut left in the file it was writing (module 4 is not
             * in the script). */
            install(4), save();
            int saved = state();
            CHECK(!pending && modwerk_modset_result == SAVED && saved >= 0 && (saved & 1 << 4));
            power_on(); CHECK(state() == saved && modwerk_modset_result == RESTORED);
        }
    }
    return cuts;
}

/* The card after `n` steps of the script, saved twice more so both files hold a whole set: the newer in `newer`. */
static void two_sets(unsigned n, unsigned *newer)
{
    replay(n);
    install(4), save(); remove_module(4), save();
    power_on();
    *newer = slot;
    CHECK(modwerk_modset_result == RESTORED && card_length[0] && card_length[1] && be32(card[slot] + 8) == be32(card[slot ^ 1u] + 8) + 1u);
}
/* The read failures of this start pass (the card reads again), a Keep of module 5 on whatever this start runs is
 * saved, and the unit starts again. */
static int keep_then_restart(int *kept)
{
    memset(open_error, 0, sizeof open_error), memset(bad_sector, 0, sizeof bad_sector);
    install(5); save();
    *kept = state();
    int ok = !pending && modwerk_modset_result == SAVED && *kept >= 0 && (*kept & 1 << 5);
    power_on();
    return ok;
}

static void read_errors(void)
{
    unsigned newer, w0, w1;
    int kept, old;
    /* Missing and empty files are absent: nothing saved, not damaged. */
    fresh_card(); CHECK(modwerk_modset_result == NONE_SAVED && !running_count);
    card_exists[0] = card_exists[1] = 1; power_on(); CHECK(modwerk_modset_result == NONE_SAVED && !running_count);

    /* Both files unreadable at a start (an I/O error opening each): nothing restores and the start says DAMAGED, not
     * "nothing saved". A Keep then overwrites both before it counts as saved; with the card reading again, it wins. */
    two_sets(3, &newer); old = state();
    open_error[0] = open_error[1] = -5; power_on();
    CHECK(modwerk_modset_result == DAMAGED && !running_count && used() == HEADER);
    w0 = writes_to[0], w1 = writes_to[1];
    CHECK(keep_then_restart(&kept) && writes_to[0] > w0 && writes_to[1] > w1);
    CHECK(modwerk_modset_result == RESTORED && state() == kept && state() != old);
    /* The same with the first sector of each unreadable. */
    two_sets(3, &newer);
    bad_sector[0] = bad_sector[1] = 1; power_on();
    CHECK(modwerk_modset_result == DAMAGED && !running_count);
    CHECK(keep_then_restart(&kept) && modwerk_modset_result == RESTORED && state() == kept);
    /* Still unreadable when the Keep is written: its read back fails, so it is not saved, and says so. */
    two_sets(3, &newer);
    open_error[0] = open_error[1] = -5; power_on(); install(5), save();
    CHECK(pending && modwerk_modset_result == SAVE_FAILED);

    /* The newer file unreadable, the older whole: the older restores, the Keep goes into the unreadable file, and with
     * the card reading again the Keep wins over what that file held. */
    two_sets(4, &newer); old = state();
    open_error[newer] = -5; power_on();
    CHECK(modwerk_modset_result == RESTORED && slot == (newer ^ 1u) && state() != old);
    w0 = writes_to[newer], w1 = writes_to[newer ^ 1u];
    CHECK(keep_then_restart(&kept) && writes_to[newer] > w0 && writes_to[newer ^ 1u] == w1);
    CHECK(modwerk_modset_result == RESTORED && state() == kept);

    /* One file unreadable, the other missing: the save goes into the unreadable one, once. */
    two_sets(2, &newer);
    card_exists[newer ^ 1u] = 0, card_length[newer ^ 1u] = 0, open_error[newer] = -5; power_on();
    CHECK(modwerk_modset_result == DAMAGED && !running_count);
    w0 = writes_to[newer], w1 = writes_to[newer ^ 1u];
    CHECK(keep_then_restart(&kept) && writes_to[newer] > w0 && writes_to[newer ^ 1u] == w1);
    CHECK(modwerk_modset_result == RESTORED && state() == kept);

    /* One file unreadable, the other another base's set: that one restores, the Keep goes into the unreadable one and wins. */
    two_sets(2, &newer);
    card[newer ^ 1u][20] ^= 1, open_error[newer] = -5; power_on();
    CHECK(modwerk_modset_result == RESTORED && running_count);
    w1 = writes_to[newer ^ 1u];
    CHECK(keep_then_restart(&kept) && writes_to[newer ^ 1u] == w1 && modwerk_modset_result == RESTORED && state() == kept);

    /* The newer file's header reads, a later sector does not, and the older file is missing: DAMAGED, and the Keep goes
     * into the file that failed, so with the card reading again the Keep wins. */
    two_sets(3, &newer);
    card_exists[newer ^ 1u] = 0, card_length[newer ^ 1u] = 0, bad_sector[newer] = 2; power_on();
    CHECK(modwerk_modset_result == DAMAGED && !running_count);
    CHECK(keep_then_restart(&kept) && modwerk_modset_result == RESTORED && state() == kept);

    /* PROJ held at a start that read neither file: nothing installs, and a Keep after it still wins. */
    two_sets(3, &newer);
    open_error[0] = open_error[1] = -5; modwerk_test_keys[0x1c >> 3] |= 1u << (0x1c & 7); power_on(); memset(modwerk_test_keys, 0, sizeof modwerk_test_keys);
    CHECK(modwerk_modset_result == SKIPPED && !running_count);
    CHECK(keep_then_restart(&kept) && modwerk_modset_result == RESTORED && state() == kept);

    /* The newer file reads whole, then fails when it is read again to restore: the start tries again half a second later,
     * finds it unreadable, and restores the older file's set as for any unreadable newer file; the next save goes over
     * the unreadable one first, so a Keep wins. */
    two_sets(3, &newer);
    if (newer) install(4), save(), power_on(), newer = slot;
    CHECK(!newer && modwerk_modset_result == RESTORED);
    read_opens[0] = 0, fail_after[0] = 1; power_on();
    CHECK(!restored && reread[0] == 1 && !running_count);
    modwerk_test_ticks += RESTORE_RETRY; start(); fail_after[0] = 0;
    CHECK(modwerk_modset_result == RESTORED && running_count && (unread & 1u));
    CHECK(keep_then_restart(&kept) && modwerk_modset_result == RESTORED && state() == kept);

    /* A card that fails to read once at power-on, either file or both: the newest set all the same. */
    for (unsigned files = 1; files < 4u; ++files) {
        two_sets(3, &newer), power_on(), kept = state();
        fail_opens[0] = files & 1u, fail_opens[1] = files >> 1; power_on();
        CHECK(modwerk_modset_result == RESTORED && state() == kept && !unread && !fail_opens[0] && !fail_opens[1]);
    }
    /* The older file never reads, and one read of the newest set fails, at any of its places: that set all the same. */
    for (unsigned at = 0; at < 6u; ++at) for (unsigned other = 0; other < 2u; ++other) {
        two_sets(3, &newer);
        if (other) install(4), save(), power_on(), newer = slot; /* the newest set in the other file */
        kept = state(), open_error[newer ^ 1u] = -5, fail_opens[newer] = 1u << at; power_on();
        CHECK(modwerk_modset_result == RESTORED && state() == kept);
        fail_opens[newer] = 0;
    }
}

/* #2255: a save that fails says where, in a set record (SAVE_FAIL): the step, stock's answer and the sector, the bytes
 * it wrote, the file's length before and which file. A save that keeps failing the same way logs it once, a changed
 * failure again, at most SAVE_FAIL_RECORDS a start; a save that lands logs the next failure again. A write that fails
 * part way never shortens the file at its close (the pretend close's check, #1830). */
static void save_failures(void)
{
    fresh_card();
    install(0), save(); /* one small module saved */
    CHECK(!pending && modwerk_modset_result == SAVED);
    uint32_t file = slot ^ 1u, had = card_length[file], records = set_records;
    card_room[0] = card_room[1] = 1024u; /* a card with room for two sectors of either file */
    install(1), save(); /* 1,400 bytes more: the third sector of the next file does not fit */
    CHECK(pending && modwerk_modset_result == SAVE_FAILED);
    CHECK(set_records == records + 1u && refused_c == SAVE_FAIL);
    CHECK((refused_m & 0xffu) == STORE_WRITE && (refused_m >> 8 & 0xffu) == 0u && refused_m >> 16 == 2u);
    CHECK(refused_used == ((used() + 511u) & ~511u) + off_bytes && refused_largest == had && refused_check == 1u + file);
    /* The same failure on every retry: no more records. */
    for (unsigned i = 0; i < 6u; ++i) modwerk_test_ticks += 600u, modwerk_modset_service();
    CHECK(pending && set_records == records + 1u);
    /* Each changed failure logs again: the read back's open refused (stock's -5), its first sector unreadable (-1), the
     * second sector's write; then the cap holds. */
    card_room[file] = 0, open_error[file] = -5;
    modwerk_test_ticks += 600u, modwerk_modset_service();
    CHECK(set_records == records + 2u && (refused_m & 0xffu) == STORE_REOPEN && (refused_m >> 8 & 0xffu) == 0xfbu);
    open_error[file] = 0, bad_sector[file] = 1;
    modwerk_test_ticks += 600u, modwerk_modset_service();
    CHECK(set_records == records + 3u && (refused_m & 0xffu) == STORE_READ && (refused_m >> 8 & 0xffu) == 0xffu && refused_m >> 16 == 0u);
    bad_sector[file] = 0, card_room[file] = 512u;
    modwerk_test_ticks += 600u, modwerk_modset_service();
    CHECK(set_records == records + 4u && (refused_m & 0xffu) == STORE_WRITE && refused_m >> 16 == 1u);
    card_room[file] = 1024u;
    modwerk_test_ticks += 600u, modwerk_modset_service();
    CHECK(pending && set_records == records + 4u && refused_m >> 16 == 1u); /* a fifth failure this start: past the cap */
    /* Room again: the save lands and is logged as the set; a later failure logs again (the cap is the start's). */
    memset(card_room, 0, sizeof card_room);
    save();
    CHECK(!pending && modwerk_modset_result == SAVED && set_records == records + 5u);
    power_on(); /* a new start: the cap starts again */
    records = set_records;
    card_room[0] = card_room[1] = 512u; install(2), save();
    CHECK(pending && set_records == records + 1u && refused_c == SAVE_FAIL);
    memset(card_room, 0, sizeof card_room); save();
    CHECK(!pending && modwerk_modset_result == SAVED);
}

/* The base's tick wakes the engine twice a second while something is due: n half seconds, or until the card has the set;
 * how many passed. */
static unsigned halves(unsigned n)
{
    unsigned i = 0;
    for (; i < n && pending; ++i) { modwerk_test_ticks += 30u; if (modwerk_modset_due()) modwerk_modset_service(); }
    return i;
}
static int said(const char *text) { int yes = modwerk_test_said && !strcmp(modwerk_test_said, text); modwerk_test_said = 0; return yes; }
/* A set that is not on the card yet: the unit says what it waits for, once, and saves soon after it can. */
static void save_waits(void)
{
    /* PLAY before the save: asked for the STOP at once, not again; a pause asks again; the STOP saves. */
    fresh_card(); install(0), save(); install(1); modwerk_test_said = 0;
    play(); halves(1); CHECK(pending && said("STOP TO SAVE MODULES"));
    halves(3600); CHECK(pending && !modwerk_test_said);
    modwerk_test_playing = 0, modwerk_test_paused = 1; halves(1); CHECK(pending && said("STOP TO SAVE MODULES"));
    modwerk_test_paused = 0; stop(); CHECK(halves(4) <= 1u && !pending && modwerk_modset_result == SAVED && !modwerk_test_said);
    power_on(); CHECK(modwerk_modset_result == RESTORED && runs(id_of(1)));
    /* PLAY during the save, at each of its stock calls: said, and saved within a second of the STOP. */
    for (unsigned at = 1; at < 8u; ++at) {
        fresh_card(); install(0), save(); install(1); modwerk_test_said = 0;
        play_at = steps + at; halves(1); play_at = 0;
        if (pending) { halves(4); CHECK(modwerk_modset_result == SAVE_FAILED && said("STOP TO SAVE MODULES")); }
        stop(); CHECK(halves(8) <= 2u && !pending && modwerk_modset_result == SAVED);
    }
    /* STOP left a track running by itself: after three seconds the unit names the tracks, once. Never while the pattern
     * plays, nor for a card that is not there, which no STOP brings back. */
    fresh_card(); install(0), save(); install(1); modwerk_test_said = 0;
    play(); halves(20); CHECK(said("STOP TO SAVE MODULES"));
    modwerk_test_playing = 2; halves(6); CHECK(pending && !modwerk_test_said);
    halves(1); CHECK(pending && said("STOP ALL TRACKS TO SAVE"));
    halves(100); CHECK(pending && !modwerk_test_said);
    stop(); CHECK(halves(2) <= 1u && !pending);
    install(2); modwerk_test_gate = 0; halves(8); CHECK(pending && said("STOP ALL TRACKS TO SAVE")); /* a recorder's row */
    stop(); halves(2); install(3); modwerk_test_gate = 0, modwerk_test_no_card = 1; halves(100); CHECK(pending && !modwerk_test_said);
    modwerk_test_no_card = 0; stop(); halves(2); CHECK(!pending);
    /* A full card: tried again half a second later, then said, once, and tried every ten seconds. */
    card_room[0] = card_room[1] = 512u; install(4); halves(1); CHECK(pending && !modwerk_test_said);
    halves(1); CHECK(pending && said("MODULES NOT SAVED"));
    unsigned tries = writes_to[0] + writes_to[1]; /* one sector each */
    halves(200); CHECK(pending && !modwerk_test_said && writes_to[0] + writes_to[1] == tries + 10u);
    memset(card_room, 0, sizeof card_room); halves(20); CHECK(!pending && modwerk_modset_result == SAVED);
}
/* A box of status.c's covers the popup (MEMORY USED after a sync, CPU IS BUSY): what the unit asks for is said once that
 * closes, whether it was open already or opened over the text; not again for one that opens later. */
static void box_covers(void)
{
    fresh_card(); install(0), save(); install(1); modwerk_test_said = 0;
    play(); halves(1); CHECK(said("STOP TO SAVE MODULES"));
    modwerk_test_dialog = 1; halves(3); CHECK(pending && !modwerk_test_said);
    modwerk_test_dialog = 0; halves(1); CHECK(said("STOP TO SAVE MODULES"));
    halves(6), modwerk_test_dialog = 1, halves(3), modwerk_test_dialog = 0, halves(6); CHECK(pending && !modwerk_test_said);
    stop(); halves(2); CHECK(!pending);
    install(2), modwerk_test_dialog = 1; play(); halves(20); CHECK(pending && !modwerk_test_said);
    modwerk_test_dialog = 0; halves(1); CHECK(said("STOP TO SAVE MODULES"));
    modwerk_test_dialog = 1; halves(1); stop(); halves(2); modwerk_test_dialog = 0; halves(2); CHECK(!pending && !modwerk_test_said);
}
/* One write fails and the card takes the next (a fault that passes): saved half a second later, so a PLAY two seconds on
 * finds it on the card and nothing is said. A PLAY before that asks for the STOP, and the STOP saves. */
static void one_refusal(void)
{
    for (unsigned soon = 0; soon < 2u; ++soon) {
        fresh_card(); install(0), save(); modwerk_test_said = 0;
        card_room[0] = card_room[1] = 512u; install(1); halves(1); CHECK(pending && modwerk_modset_result == SAVE_FAILED);
        memset(card_room, 0, sizeof card_room);
        if (soon) { play(); halves(100); CHECK(pending && said("STOP TO SAVE MODULES")); stop(); }
        halves(4); CHECK(!pending && modwerk_modset_result == SAVED && !modwerk_test_said);
        power_on(); CHECK(modwerk_modset_result == RESTORED && runs(id_of(1)));
    }
    /* Two files that must both be written: each may refuse once. */
    open_error[0] = open_error[1] = -5; power_on(); open_error[0] = open_error[1] = 0; modwerk_test_said = 0;
    CHECK(unread == 3u); install(1);
    for (unsigned i = 0; i < 4u; ++i) { CHECK(pending); card_room[0] = card_room[1] = i & 1u ? 0 : 512u; halves(1); }
    CHECK(!pending && modwerk_modset_result == SAVED && !modwerk_test_said);
}
/* No STOP saves a set the card refuses twice in a row, or one without a card, so no PLAY asks for one. Every set the card
 * refuses so is said, whatever the log still takes. */
static void card_refuses(void)
{
    fresh_card(); install(0), save(); modwerk_test_said = 0;
    card_room[0] = card_room[1] = 512u; install(1); halves(2); CHECK(pending && said("MODULES NOT SAVED"));
    for (unsigned i = 0; i < 10u; ++i) play(), halves(4), stop(), halves(40);
    CHECK(pending && !modwerk_test_said);
    install(4); halves(2); CHECK(pending && said("MODULES NOT SAVED")); /* the next set, refused the same way */
    /* A try that a PLAY cuts short may land after a STOP; when the card refuses that one too, it is said again. */
    modwerk_test_ticks += 600u, play_at = steps + 1u; halves(1), play_at = 0;
    halves(1); CHECK(pending && said("STOP TO SAVE MODULES"));
    stop(); halves(2); CHECK(pending && said("MODULES NOT SAVED"));
    /* A set accepted while it plays has not been tried yet. */
    play(); halves(4); CHECK(!modwerk_test_said);
    remove_module(1); halves(1); CHECK(pending && said("STOP TO SAVE MODULES"));
    memset(card_room, 0, sizeof card_room); stop(); halves(2); CHECK(!pending && modwerk_modset_result == SAVED);
    /* Saves cut short by a PLAY, each at another sector, used up the start's log records: a refusal is still said. */
    fresh_card(); install(1), save();
    for (unsigned k = 0; k < SAVE_FAIL_RECORDS; ++k) {
        install(5), play_at = steps + 2u + k; halves(1), play_at = 0;
        CHECK(pending && store_records == k + 1u);
        stop(); halves(4); CHECK(!pending);
    }
    card_room[0] = card_room[1] = 512u, modwerk_test_said = 0; install(4); halves(2); CHECK(pending && said("MODULES NOT SAVED"));
    /* No card: nothing, until one is there while it plays. */
    fresh_card(); install(0), save(); install(1); modwerk_test_said = 0;
    modwerk_test_no_card = 1;
    for (unsigned i = 0; i < 10u; ++i) play(), halves(4), modwerk_test_playing = 0, halves(4);
    CHECK(pending && !modwerk_test_said);
    play(); halves(1); modwerk_test_no_card = 0; halves(1); CHECK(pending && said("STOP TO SAVE MODULES"));
    stop(); halves(2); CHECK(!pending && modwerk_modset_result == SAVED);
}

int main(void)
{
    make_packages();
    unsigned cuts = 0;
    for (length_at_close = 0; length_at_close < 2; ++length_at_close) cuts += power_cuts();
    length_at_close = 0;
    read_errors();
    save_failures();
    save_waits();
    box_covers();
    one_refusal();
    card_refuses();
    if (failures) { fprintf(stderr, "%u saved-set card checks failed\n", failures); return 1; }
    printf("Saved set on a card: %u power cuts, each start ran the previous whole set or the new one and the next save won; "
           "unreadable files reported damaged and overwritten by the next save before it counted as saved, and a save that waits says what for.\n", cuts);
    return 0;
}
