// SPDX-License-Identifier: GPL-3.0-or-later
// Host test of sample.c: the pool loads what sounds on sample machines name, mono and stereo, over several ticks; the
// audio side takes a loaded sample by the note's sound or the preview copy and keeps it; slots nobody names go back
// once no voice played from them; a moved file is found by its id, a missing one is tried again; a locked or busy
// drive waits; a full pool waits for room; without a sample machine nothing is scanned or kept. A sound names its
// sample by a number in k 27 that a saved record's +96 turns into the file's id and back. A choice, a loaded record or a
// change of the machine table makes the next tick look at every sound; otherwise a tick looks at one part, and a copy
// that passes the base is found within a pass in parts. A file previewed in the PRESET browser takes no number; once
// every number is given, a new id leaves the sound as it was (or without a sample, on a load) and the screen says so. A
// stock machine's record names a file only by an id that has a number or is in the +Drive's index.
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "mc/sample.h"

#define CHECK(c)                                                                                                    \
    do {                                                                                                            \
        if (!(c)) {                                                                                                 \
            fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c);                                                 \
            return 1;                                                                                               \
        }                                                                                                           \
    } while (0)

void mw_sample_tick(void *ctrl);
void mw_sample_saved(uint8_t *rec, const uint8_t *sound);
void mw_sample_loaded(uint8_t *sound, const uint8_t *rec);
void mw_sample_converted(uint8_t *rec);
void mw_sample_read(uint8_t *rec, const uint32_t *entry);
extern uint32_t mw_test_notes;
#define PARTS (96 + 2)
int mw_sample_browse(void **result, const uint32_t *h, int32_t track, int32_t preview);
void mw_sample_draw(void *bmp, void *ctrl);
#define PREVIEW (MW_SAMPLE_NUMBERS + 1u)

// ---------------------------------------------------------------- the OS, played by the test

#define POOL_BYTES (1u << 20)
char mw_test_pool[POOL_BYTES] __attribute__((aligned(4)));
uint32_t mw_test_pool_bytes = POOL_BYTES;
char mw_test_voices[6 * 0x31c];
uint8_t *mw_test_playing_sound[6];
uint8_t mw_test_note_copy[6][66];
uint32_t mw_load_blocks;

static uint8_t live[6][100];
static int live_on;
uint8_t *mw_test_track_sound(int32_t t) { return live_on ? live[t] : 0; }
uint8_t *mw_test_marked;                         // the sound the PRESET browser marks (0x40fb5a04)

uint8_t fw_kits[96 * 7094];
uint8_t *volatile fw_play_kit;
volatile uint32_t fw_fs_mounted = 1;
uint32_t fw_fs_lock_word[4];
void *volatile fw_running_task = (void *)0x1234;
static int locked, lock_calls;
void fw_fs_lock(uint32_t *lock) { (void)lock; locked++; lock_calls++; }
void fw_fs_unlock(uint32_t *lock) { (void)lock; locked--; }

// The screen: the text last drawn, and how many draws drew it.
static char drawn[40];
static int draws;
const char fw_font_small[1];
void fw_fill(void *bmp, int32_t x0, int32_t y0, int32_t x1, int32_t y1, int32_t colour, int32_t step)
{
    (void)bmp, (void)x0, (void)y0, (void)x1, (void)y1, (void)colour, (void)step;
}
void fw_font_make(void *font, const void *glyphs) { ((uint32_t *)font)[1] = glyphs == fw_font_small ? 0x5a5au : 0; }
void fw_font_drop(void *font) { ((uint32_t *)font)[1] = 0; }
void fw_text(void *bmp, const void *font, int32_t x, int32_t y, int32_t flags, const char *fmt, ...)
{
    va_list ap;
    (void)bmp, (void)x, (void)y, (void)flags;
    if (((const uint32_t *)font)[1] != 0x5a5au)  // drawn with the small font, made and not dropped yet
        return;
    va_start(ap, fmt);
    vsnprintf(drawn, sizeof drawn, fmt, ap);
    va_end(ap);
    draws++;
}
// A tick with the OS's control block: 1 when it asked for a redraw; then a draw.
static int tick_drawn(void)
{
    uint8_t ctrl[0x40] = { 0 };
    mw_sample_tick(ctrl);
    drawn[0] = 0;
    mw_sample_draw(0, 0);
    return ctrl[0x20];
}

#define FILES 8
static struct { uint32_t ino, id, size; uint8_t data[420000]; } files[FILES];
static int reads;
uint32_t fw_fs_ids[2 * FILES];
static int ids;

int32_t fw_fs_entry(uint32_t inode, uint32_t *h)
{
    for (int i = 0; i < FILES; i++)
        if (files[i].ino && files[i].ino == inode) {
            h[0] = inode, h[1] = files[i].id, h[2] = files[i].size, h[3] = 0;
            return 0;
        }
    return -1;
}

int32_t fw_fs_read(void *buf, uint32_t len, uint32_t *fh)
{
    reads++;
    for (int i = 0; i < FILES; i++)
        if (files[i].ino && files[i].ino == fh[0]) {
            if (fh[1] + len > files[i].size)
                return -1;
            memcpy(buf, files[i].data + fh[1], len);
            fh[1] += len;
            return (int32_t)len;
        }
    return -1;
}

int32_t fw_fs_find_id(uint32_t id)
{
    if (!locked && fw_fs_lock_word[0] != (uint32_t)(uintptr_t)fw_running_task)
        return -2;                               // must be called under the lock, or inside the file system's work
    for (int i = 0; i < ids; i++)
        if (fw_fs_ids[2 * i] == id)
            return i;
    return -1;
}

static void index_files(void)
{
    ids = 0;
    for (int i = 0; i < FILES; i++)
        if (files[i].ino) {
            fw_fs_ids[2 * ids] = files[i].id;
            fw_fs_ids[2 * ids + 1] = files[i].ino;
            ids++;
        }
}

// A sample file: 64-byte header, then big-endian frames whose value is frame * 3 - 1000 (left) and frame (right).
static void put_file(int i, uint32_t ino, uint32_t id, uint32_t frames, int stereo, uint32_t rate)
{
    uint32_t bytes = frames * (stereo ? 4u : 2u);
    uint8_t *d = files[i].data;
    memset(d, 0, 64);
    d[1] = stereo ? 1 : 0;
    d[4] = (uint8_t)(bytes >> 24), d[5] = (uint8_t)(bytes >> 16), d[6] = (uint8_t)(bytes >> 8), d[7] = (uint8_t)bytes;
    d[8] = (uint8_t)(rate >> 24), d[9] = (uint8_t)(rate >> 16), d[10] = (uint8_t)(rate >> 8), d[11] = (uint8_t)rate;
    for (uint32_t f = 0; f < frames; f++) {
        int16_t l = (int16_t)(f * 3 - 1000), r = (int16_t)f;
        uint8_t *p = d + 64 + f * (stereo ? 4 : 2);
        p[0] = (uint8_t)((uint16_t)l >> 8), p[1] = (uint8_t)l;
        if (stereo)
            p[2] = (uint8_t)((uint16_t)r >> 8), p[3] = (uint8_t)r;
    }
    memset(d + 64 + bytes, 0, 16);
    files[i].ino = ino, files[i].id = id, files[i].size = 64 + bytes + 16;
    index_files();
}

// The machine table: slot 6 plays samples, slot 7 does not.
static struct mw_machine sampler = { .abi = MW_MACHINE_ABI, .slot = 6, .name = "SMPL", .flags = MW_MACHINE_SAMPLES };
static struct mw_machine other = { .abi = MW_MACHINE_ABI, .slot = 7, .name = "OTHER" };
static int installed = 1;
const struct mw_machine *mw_machine_at(unsigned slot)
{
    return !installed ? 0 : slot == 6 ? &sampler : slot == 7 ? &other : 0;
}

static uint8_t *kit_sound(int kit, int t) { return fw_kits + 7094 * kit + 28 + 100 * t; }
static uint8_t *kit_pool(int kit, int i) { return fw_kits + 7094 * kit + 694 + 100 * i; }

static void put32(uint8_t *a, uint32_t v) { a[0] = (uint8_t)(v >> 24), a[1] = (uint8_t)(v >> 16), a[2] = (uint8_t)(v >> 8), a[3] = (uint8_t)v; }
static uint32_t get32(const uint8_t *a) { return (uint32_t)a[0] << 24 | (uint32_t)a[1] << 16 | (uint32_t)a[2] << 8 | a[3]; }
static unsigned number(const uint8_t *sound) { return (unsigned)sound[74] << 8 | sound[75]; }

// A sound on a machine, loaded from a record that names the id (0: stock's end mark, no sample).
static void name(uint8_t *sound, unsigned machine, uint32_t id)
{
    uint8_t rec[100];
    memset(rec, 0, sizeof rec);
    put32(rec + 96, id ? id : 0xbacef00cu);
    sound[38] = (uint8_t)machine;
    mw_sample_loaded(sound, rec);
}

// A preview note on track t: its copy of k 0 .. 32 holds number n in k 27 (+54).
static void preview(int t, unsigned n)
{
    mw_test_playing_sound[t] = 0;
    mw_test_note_copy[t][54] = (uint8_t)(n >> 8), mw_test_note_copy[t][55] = (uint8_t)n;
}

static void ticks(int n)
{
    while (n--) {
        mw_sample_tick(0);
        mw_load_blocks += 3;                     // the audio runs on between ticks
    }
}

static char *voice(int t) { return mw_test_voices + 0x31c * t; }

int main(void)
{
    const struct mw_sample *s, *s2;

    // Nothing named: nothing loads; the even id 0 is "no sample".
    ticks(3);
    CHECK(reads == 0);
    CHECK(mw_sample_state(0) == MW_SAMPLE_NONE);

    // A mono file named by a pool sound of kit 3 on the sample machine loads over two ticks (header, then frames).
    put_file(0, 10, 0x1235, 1000, 0, 48000);
    name(kit_pool(3, 5), 6, 0x1235);
    mw_sample_tick(0);
    CHECK(mw_sample_state(0x1235) == MW_SAMPLE_LOADING);
    ticks(2);
    CHECK(mw_sample_state(0x1235) == MW_SAMPLE_READY);

    // The audio side: a voice whose note plays a sound naming it.
    mw_test_playing_sound[2] = kit_pool(3, 5);
    s = mw_sample_take(voice(2));
    CHECK(s && s->id == 0x1235 && s->frames == 1000 && s->channels == 1 && s->rate_q16 == 0x10000);
    CHECK(s->pcm[0] == -1000 && s->pcm[999] == 1997);
    CHECK((char *)s->pcm >= mw_test_pool && (char *)s->pcm < mw_test_pool + POOL_BYTES);
    // A preview note (no sound): the copy of k 0 .. 32 holds the number.
    preview(4, number(kit_pool(3, 5)));
    CHECK(number(kit_pool(3, 5)) != 0 && mw_sample_take(voice(4)) == s);
    // Not a voice, no number, a number not given yet.
    CHECK(mw_sample_take(mw_test_voices + 6 * 0x31c) == 0);
    preview(4, 0);
    CHECK(mw_sample_take(voice(4)) == 0);
    preview(4, 777);
    CHECK(mw_sample_take(voice(4)) == 0);

    // A sound on another machine naming a file loads nothing.
    put_file(1, 11, 0x2001, 500, 0, 48000);
    name(kit_sound(0, 1), 7, 0x2001);
    ticks(4);
    CHECK(mw_sample_state(0x2001) == MW_SAMPLE_NONE);

    // A stereo file at 44.1 kHz on a live track sound: mixed to mono, its rate as a ratio, over several ticks (> 128 KB).
    put_file(2, 12, 0x3003, 90000, 1, 44100);
    live_on = 1;
    name(live[0], 6, 0x3003);
    ticks(2);
    CHECK(mw_sample_state(0x3003) == MW_SAMPLE_LOADING);
    ticks(6);                                    // 360 KB at 64 KB a tick, after the header's tick
    CHECK(mw_sample_state(0x3003) == MW_SAMPLE_READY);
    mw_test_playing_sound[0] = live[0];
    s2 = mw_sample_take(voice(0));
    CHECK(s2 && s2->channels == 2 && s2->frames == 90000 && s2->rate_q16 == (44100u << 16) / 48000u);
    CHECK(s2->pcm[0] == (int16_t)((-1000 + 0) >> 1) && s2->pcm[89999] == (int16_t)(((int16_t)(89999 * 3 - 1000) + (int16_t)89999) >> 1));
    CHECK((char *)s2->pcm >= (char *)s->pcm + 2000 || (char *)s2->pcm + 180000 <= (char *)s->pcm);   // no overlap

    // Nobody names the mono file any more: it goes back once no voice played from it for two blocks; while a voice
    // keeps it, it stays, and no new note takes it.
    name(kit_pool(3, 5), 6, 0);
    mw_sample_keep(s);
    mw_sample_tick(0);                           // RETIRING: kept in this block
    CHECK(mw_sample_state(0x1235) == MW_SAMPLE_READY);
    name(mw_test_playing_sound[2] = live[3], 6, 0x1235);
    preview(4, number(live[3]));
    name(live[3], 6, 0);                         // the note's sound names it no more either
    CHECK(mw_sample_take(voice(4)) == 0);       // RETIRING: no new note
    mw_sample_keep(s);
    mw_sample_tick(0);
    CHECK(mw_sample_state(0x1235) == MW_SAMPLE_READY);
    mw_load_blocks += 2;
    mw_sample_tick(0);
    CHECK(mw_sample_state(0x1235) == MW_SAMPLE_NONE);

    // Named again while RETIRING: back to READY, and a new note takes it again.
    name(live[0], 6, 0);
    mw_sample_keep(s2);
    mw_sample_tick(0);                           // nobody names it, a voice kept it: RETIRING
    name(kit_pool(7, 0), 6, 0x3003);
    mw_test_playing_sound[0] = kit_pool(7, 0);
    CHECK(mw_sample_take(voice(0)) == 0);
    mw_sample_tick(0);
    CHECK(mw_sample_take(voice(0)) == s2);

    // A file that moved to another inode is found by its id.
    put_file(3, 20, 0x4005, 300, 0, 48000);
    name(kit_sound(10, 3), 6, 0x4005);
    ticks(3);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);
    name(kit_sound(10, 3), 6, 0);
    ticks(3);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_NONE);
    files[3].ino = 21;
    index_files();
    name(kit_sound(10, 3), 6, 0x4005);
    ticks(3);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);
    CHECK(locked == 0);

    // Missing: MISSING, tried again about every 64 ticks, loads once it is there. A bad rate stays MISSING.
    name(kit_sound(11, 0), 6, 0x5007);
    ticks(2);
    CHECK(mw_sample_state(0x5007) == MW_SAMPLE_MISSING);
    put_file(4, 30, 0x5007, 100, 0, 48000);
    ticks(70);
    CHECK(mw_sample_state(0x5007) == MW_SAMPLE_READY);
    put_file(5, 31, 0x6009, 100, 0, 1000);
    name(kit_sound(11, 1), 6, 0x6009);
    ticks(3);
    CHECK(mw_sample_state(0x6009) == MW_SAMPLE_MISSING);

    // The drive: not mounted, or held by the task that runs the tick: no read.
    name(kit_sound(11, 2), 6, 0x700b);
    put_file(6, 40, 0x700b, 100, 0, 48000);
    fw_fs_lock_word[0] = (uint32_t)(uintptr_t)fw_running_task;
    reads = 0;
    ticks(3);
    CHECK(reads == 0 && mw_sample_state(0x700b) == MW_SAMPLE_LOADING);
    fw_fs_lock_word[0] = 0;
    fw_fs_mounted = 0;
    ticks(3);
    CHECK(reads == 0);
    fw_fs_mounted = 1;
    ticks(3);
    CHECK(mw_sample_state(0x700b) == MW_SAMPLE_READY);

    // A full pool: a file that does not fit waits until room comes back.
    name(kit_sound(11, 2), 6, 0);
    name(kit_sound(11, 0), 6, 0);
    name(kit_sound(11, 1), 6, 0);
    name(kit_sound(10, 3), 6, 0);
    mw_test_playing_sound[0] = 0;
    put_file(7, 50, 0x800d, 200000, 0, 48000);  // 400 KB beside the 180 KB stereo one
    name(kit_sound(12, 0), 6, 0x800d);
    ticks(8);
    CHECK(mw_sample_state(0x800d) == MW_SAMPLE_READY);
    put_file(6, 41, 0x900f, 190000, 0, 48000);  // 380 KB more: 960 KB of 1 MB, still fits
    name(kit_sound(12, 1), 6, 0x900f);
    ticks(8);
    CHECK(mw_sample_state(0x900f) == MW_SAMPLE_READY);
    put_file(5, 42, 0xa011, 60000, 0, 48000);   // 120 KB: no room
    name(kit_sound(12, 2), 6, 0xa011);
    ticks(8);
    CHECK(mw_sample_state(0xa011) == MW_SAMPLE_LOADING);
    name(kit_pool(7, 0), 6, 0);                  // the stereo one goes, its room comes back
    ticks(8);
    CHECK(mw_sample_state(0x3003) == MW_SAMPLE_NONE && mw_sample_state(0xa011) == MW_SAMPLE_READY);

    // Without a choice or a loaded record a tick looks at one part (at most a kit's 70 sounds); after one, at all.
    ticks(1);
    mw_test_notes = 0;
    mw_sample_tick(0);
    CHECK(mw_test_notes <= 70);
    name(kit_sound(20, 0), 6, 0x4005);
    mw_test_notes = 0;
    mw_sample_tick(0);
    CHECK(mw_test_notes >= 96 * 70);
    ticks(3);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);

    // A copy that passes the base (a paste) and the original overwritten: the copy keeps the sample over passes.
    memcpy(kit_pool(60, 9), kit_sound(20, 0), 100);
    kit_sound(20, 0)[74] = kit_sound(20, 0)[75] = 0;
    ticks(3 * PARTS);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);
    // The copy overwritten too, again without the base: still kept for a pass, gone within three.
    kit_pool(60, 9)[74] = kit_pool(60, 9)[75] = 0;
    ticks(PARTS);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);
    ticks(2 * PARTS + 1);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_NONE);
    // A copy that names a sample nobody loaded yet: found within a pass in parts.
    name(kit_sound(21, 0), 6, 0x4005);
    ticks(3);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);
    memcpy(kit_pool(61, 2), kit_sound(21, 0), 100);
    mw_sample_choose(kit_sound(21, 0), 0);       // a choice: no sample; the copy still names it
    ticks(3 * PARTS);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_READY);
    // A choice that leaves no sound naming it: back at the next tick (whole pass, never played).
    kit_pool(61, 2)[74] = kit_pool(61, 2)[75] = 0;
    mw_sample_choose(kit_sound(21, 0), 0);
    mw_sample_tick(0);
    CHECK(mw_sample_state(0x4005) == MW_SAMPLE_NONE);
    // A change of the machine table: the next tick looks at all, and the one after at one part again.
    ticks(1);
    other.flags = MW_MACHINE_SAMPLES;
    mw_test_notes = 0;
    mw_sample_tick(0);
    CHECK(mw_test_notes >= 96 * 70);
    mw_test_notes = 0;
    mw_sample_tick(0);
    CHECK(mw_test_notes <= 70);
    CHECK(mw_sample_state(0x2001) != MW_SAMPLE_NONE);    // kit 0's sound on machine 7 now plays samples
    other.flags = 0;
    ticks(3);
    CHECK(mw_sample_state(0x2001) == MW_SAMPLE_NONE);

    // The PRESET browser: a sample file on a track whose machine plays samples gives the track's sound naming it.
    {
        void *result[2] = { 0, (void *)1 };
        uint32_t h[4] = { 60, 0xb013, 0, 0 };
        uint8_t *b;
        put_file(4, 60, 0xb013, 100, 0, 48000);
        h[2] = files[4].size;
        memset(live[1], 0x11, 100);
        live[1][38] = 6;
        live[1][74] = live[1][75] = 0;
        CHECK(mw_sample_browse(result, h, 1, 0) == 1 && result[1] == 0);
        b = result[0];
        CHECK(b && mw_sample_of(b) == 0xb013);
        CHECK(memcmp(b, live[1], 74) == 0 && memcmp(b + 76, live[1] + 76, 24) == 0);   // the rest is the track's sound
        CHECK(mw_sample_of(live[1]) == 0);       // the OS copies it in, not the base
        result[0] = 0;
        live[1][38] = 7;                         // a machine that plays no samples: a preset, as before
        CHECK(mw_sample_browse(result, h, 1, 0) == 0);
        live[1][38] = 2;                         // a stock machine
        CHECK(mw_sample_browse(result, h, 1, 0) == 0);
        live[1][38] = 6;
        put_file(4, 60, 0xb013, 40, 0, 48000);   // 160 bytes, a preset's size, even with a sample's header
        h[2] = files[4].size;
        CHECK(h[2] == 160 && mw_sample_browse(result, h, 1, 0) == 0);
        put_file(4, 60, 0xb013, 100, 0, 48000);
        h[2] = files[4].size;
        h[1] = 0xb012;                           // no file id
        CHECK(mw_sample_browse(result, h, 1, 0) == 0);
        h[1] = 0xb013;
        CHECK(mw_sample_browse(result, h, 6, 0) == 0 && mw_sample_browse(result, h, -1, 0) == 0);
        fw_fs_mounted = 0;
        CHECK(mw_sample_browse(result, h, 1, 0) == 0);
        fw_fs_mounted = 1;
        fw_fs_lock_word[0] = (uint32_t)(uintptr_t)fw_running_task;   // inside the file system's work already
        CHECK(mw_sample_browse(result, h, 1, 0) == 0);
        fw_fs_lock_word[0] = 0;
        files[4].data[10] = 0x03, files[4].data[11] = 0xe8;          // 1 kHz: not a sample file
        CHECK(mw_sample_browse(result, h, 1, 0) == 0 && result[0] == 0);
        put_file(4, 60, 0xb013, 100, 0, 48000);

        // The sound the browser marks loads while it is marked; a pad's note plays it; it goes once nothing is marked.
        ticks(1);                                // the browse asked for a whole look: done, back to parts
        mw_test_marked = b;                      // the OS marks the copy: the next tick looks at all again
        mw_test_notes = 0;
        mw_sample_tick(0);
        CHECK(mw_test_notes >= 96 * 70);
        ticks(3);
        CHECK(mw_sample_state(0xb013) == MW_SAMPLE_READY);
        preview(1, number(b));
        s = mw_sample_take(voice(1));
        CHECK(s && s->id == 0xb013 && s->frames == 100);
        mw_test_marked = 0;                      // the cursor moved on: gone two blocks after the last note,
        ticks(4);                                // not a pass or two later
        CHECK(mw_sample_state(0xb013) == MW_SAMPLE_NONE);

        // A preview takes no number: its sound names the file under the cursor by PREVIEW, which follows the cursor.
        {
            unsigned opened = number(b);
            uint8_t marked[100];
            put_file(5, 61, 0xc015, 100, 0, 48000);
            CHECK(mw_sample_browse(result, h, 1, 1) == 1);
            memcpy(marked, result[0], 100);      // the OS copies it into its preview buffer and marks it
            CHECK(number(marked) == PREVIEW && mw_sample_of(marked) == 0xb013);
            mw_test_marked = marked;
            ticks(3);
            CHECK(mw_sample_state(0xb013) == MW_SAMPLE_READY);
            preview(1, PREVIEW);                 // a pad's note plays it
            s = mw_sample_take(voice(1));
            CHECK(s && s->id == 0xb013);
            h[0] = 61, h[1] = 0xc015, h[2] = files[5].size;
            CHECK(mw_sample_browse(result, h, 1, 1) == 1);
            CHECK(mw_sample_of(marked) == 0xc015);   // the marked copy follows the cursor at once
            memcpy(marked, result[0], 100);      // the cursor moved on: the same buffer, the next file
            CHECK(number(marked) == PREVIEW && mw_sample_of(marked) == 0xc015);
            mw_test_notes = 0;
            mw_sample_tick(0);                   // the browse asked for a whole look
            CHECK(mw_test_notes >= 96 * 70);
            ticks(4);
            CHECK(mw_sample_state(0xc015) == MW_SAMPLE_READY && mw_sample_state(0xb013) == MW_SAMPLE_NONE);
            CHECK(mw_sample_browse(result, h, 1, 0) == 1);   // YES: the file opened takes its number now
            CHECK(number(result[0]) != PREVIEW && number(result[0]) != 0 && number(result[0]) != opened);
            CHECK(mw_sample_of(result[0]) == 0xc015);
            mw_test_marked = 0;
            mw_test_playing_sound[1] = 0;
            preview(1, 0);
            ticks(4);
            h[0] = 60, h[1] = 0xb013, h[2] = files[4].size;
        }
    }

    // Without a sample machine in the table, every slot goes back and nothing is read.
    installed = 0;
    reads = 0;
    ticks(3);
    CHECK(mw_sample_state(0x800d) == MW_SAMPLE_NONE && mw_sample_state(0xa011) == MW_SAMPLE_NONE && reads == 0);

    // The record: a save writes the id over stock's end mark; without a sample the mark stays, byte for byte.
    {
        uint8_t rec[100], sound[100], back[100], other[100];
        memset(sound, 0, sizeof sound);
        name(sound, 6, 0x4005);
        name(other, 7, 0x4005);
        CHECK(number(sound) != 0 && number(sound) == number(other) && mw_sample_of(sound) == 0x4005);   // one id, one number
        memset(rec, 0x55, sizeof rec);
        put32(rec + 96, 0xbacef00cu);
        mw_sample_saved(rec, sound);
        CHECK(get32(rec + 96) == 0x4005 && rec[95] == 0x55);
        memset(back, 0, sizeof back);
        mw_sample_loaded(back, rec);
        CHECK(number(back) == number(sound) && mw_sample_of(back) == 0x4005);
        name(sound, 0, 0);                       // no sample, whatever the machine
        CHECK(number(sound) == 0 && mw_sample_of(sound) == 0 && mw_sample_of(0) == 0);
        put32(rec + 96, 0xbacef00cu);
        mw_sample_saved(rec, sound);
        CHECK(get32(rec + 96) == 0xbacef00cu);
        sound[74] = 0x03, sound[75] = 0xff;      // a number never given: no id
        mw_sample_saved(rec, sound);
        CHECK(get32(rec + 96) == 0xbacef00cu && mw_sample_of(sound) == 0);
        mw_sample_choose(sound, 0x4005);         // a browser's choice: the same number as the record's
        CHECK(number(sound) == number(other));
        mw_sample_choose(sound, 0x4004);         // no id
        CHECK(number(sound) == 0);
        mw_sample_choose(0, 0x4005);             // no sound: nothing
        put32(rec + 96, 0x12345678u);            // an even word (no id) loads as none
        mw_sample_loaded(back, rec);
        CHECK(number(back) == 0);

        // A stock machine's record names a file only by an id with a number or in the +Drive's index: stock leaves +96
        // unset when it converts an older record, and a short preset leaves the rest of its read buffer there.
        put_file(4, 70, 0xe01b, 100, 0, 48000);  // on the drive, no number yet
        name(back, 0, 0xe01d);                   // neither: no number
        CHECK(number(back) == 0 && mw_sample_of(back) == 0);
        lock_calls = 0;
        name(back, 0, 0xe01b);                   // in the index: its number, the index read under the lock
        CHECK(number(back) != 0 && mw_sample_of(back) == 0xe01b && lock_calls == 1 && locked == 0);
        name(back, 7, 0xe01f);                   // an added machine's record: its number, the drive not asked
        CHECK(number(back) != 0 && mw_sample_of(back) == 0xe01f);
        fw_fs_mounted = 0;
        name(back, 0, 0xe01f);                   // a number already: kept without the drive
        CHECK(mw_sample_of(back) == 0xe01f);
        put_file(4, 71, 0xe021, 100, 0, 48000);
        name(back, 0, 0xe021);                   // no drive: no number
        CHECK(number(back) == 0);
        fw_fs_mounted = 1;
        fw_fs_lock_word[0] = (uint32_t)(uintptr_t)fw_running_task;   // inside the file system's work: a project load
        lock_calls = 0;
        name(back, 0, 0xe021);
        CHECK(mw_sample_of(back) == 0xe021 && lock_calls == 0 && locked == 0);
        fw_fs_lock_word[0] = 0;

        // The reader's buffer after a preset that names a sample (0xe01b has a number now): a short preset read next
        // gets stock's end mark at +96 and leaves a stock machine's track without a sample; a whole one keeps its word.
        // A record stock converted gets the mark too. Nothing else in the record changes.
        {
            uint32_t entry[4] = { 70, 0xe023, 0, 0 };
            for (uint32_t size = 48; size <= 160; size++) {
                memset(rec, 0x55, sizeof rec);
                put32(rec + 96, 0xe01b);
                entry[2] = size;
                mw_sample_read(rec, entry);
                CHECK(get32(rec + 96) == (size < 148 ? 0xbacef00cu : 0xe01bu) && rec[95] == 0x55);
            }
            put32(rec + 96, 0xe01b);
            entry[2] = 140;
            mw_sample_read(rec, entry);
            name(back, 0, 0);
            mw_sample_loaded(back, rec);
            CHECK(number(back) == 0 && mw_sample_of(back) == 0);
            memset(rec, 0x55, sizeof rec);
            put32(rec + 96, 0xe01b);             // what the converter's fresh memory held: a sample's id
            mw_sample_converted(rec);
            CHECK(get32(rec + 96) == 0xbacef00cu && rec[95] == 0x55);
            mw_sample_loaded(back, rec);
            CHECK(number(back) == 0);
        }

        // Every number given: a new id gets none, a known one keeps its own, and the screen says so for about 3 s.
        unsigned first = number(other);
        ticks(100);
        CHECK(tick_drawn() == 0 && drawn[0] == 0);   // nothing on screen while numbers are left
        for (uint32_t id = 0x10001; id < 0x10001 + 2 * MW_SAMPLE_NUMBERS; id += 2)
            name(sound, 6, id);
        CHECK(number(sound) == 0);               // a load: the sound has no sample
        name(sound, 6, 0x4005);
        CHECK(number(sound) == first && first != 0);
        draws = 0;
        CHECK(tick_drawn() == 1 && strcmp(drawn, "Too many samples!") == 0);
        for (int i = 0; i < 88; i++)
            CHECK(tick_drawn() == 1 && draws == i + 2);
        CHECK(tick_drawn() == 1 && drawn[0] == 0);   // over: one more redraw clears it
        CHECK(tick_drawn() == 0 && drawn[0] == 0);
        // A choice of a new id leaves the sound as it was, and shows it again.
        mw_sample_choose(sound, 0x7ffff);
        CHECK(number(sound) == first);
        CHECK(tick_drawn() == 1 && strcmp(drawn, "Too many samples!") == 0);
        // The browser: a new file opened leaves the track's sound as it was; a preview still plays it.
        {
            void *result[2] = { 0, (void *)1 };
            uint32_t h[4] = { 60, 0xd017, 0, 0 };
            put_file(4, 60, 0xd017, 100, 0, 48000);
            h[2] = files[4].size;
            installed = 1;
            live_on = 1;
            memset(live[2], 0x22, 100);
            live[2][38] = 6;
            mw_sample_choose(live[2], 0x4005);
            CHECK(mw_sample_browse(result, h, 2, 0) == 1);
            CHECK(memcmp(result[0], live[2], 100) == 0 && mw_sample_of(result[0]) == 0x4005);
            CHECK(mw_sample_browse(result, h, 2, 1) == 1);
            CHECK(number(result[0]) == PREVIEW && mw_sample_of(result[0]) == 0xd017);
        }
    }
    return 0;
}
