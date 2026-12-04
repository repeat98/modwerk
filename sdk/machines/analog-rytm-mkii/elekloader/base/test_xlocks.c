// SPDX-License-Identifier: GPL-2.0-or-later
// Host test of the Rytm base's extra step locks (xlocks.c) and of the lock savers around stock's (locks.c), run by
// sdk/tests/test_machine_base.py:
//     cc -std=c99 -Wall -Wextra -Werror -pedantic -DMODWERK_HOST -I ../../include xlocks.c locks.c test_xlocks.c -o t && ./t
// The 129 patterns and the audio interrupt's target words are host buffers. Every offset and lane byte checked here
// is written out from the format, not taken from xlocks.c, so the test pins what a saved pattern holds.

#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "modwerk/xlocks.h"

uint8_t host_patterns[129u * 85760u];
uint16_t host_targets[13 * 42];
// stock's Clipboard object and what its slots point at: addresses of the unit's, kept in a host buffer
#define HEAP_AT 0x41a00000u
static uint8_t host_heap[0x20000];
uint32_t host_clipboard;
const uint8_t *host_at(uint32_t address)
{
    return address >= HEAP_AT && address - HEAP_AT < sizeof host_heap ? host_heap + (address - HEAP_AT) : 0;
}
static void heap32(uint32_t address, uint32_t v) { memcpy(host_heap + (address - HEAP_AT), &v, 4); }
static void heap16(uint32_t address, unsigned v) { uint16_t x = (uint16_t)v; memcpy(host_heap + (address - HEAP_AT), &x, 2); }

extern int mw_xl_save_track(uint8_t *lanes, uint8_t *live, int track);
extern void mw_xl_save_all(uint8_t *lanes, uint8_t *live);
extern void mw_xl_load(uint8_t *live, const uint8_t *lanes);

extern int core_lk_save_one(uint8_t *lanes, uint8_t *live, int a, int word, int track);
extern int core_lk_save_all(uint8_t *lanes, uint8_t *live, int a);
extern int core_lk_load(uint8_t *live, uint8_t *lanes);

static int fails;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "line %d: %s\n", __LINE__, #c); fails++; } } while (0)

// pattern k of 0..127 (0 in host_patterns is the SAVE/RELOAD copy)
static uint8_t *live_of(int k) { return host_patterns + 85760u * (unsigned)(k + 1) + 11921u; }
static uint8_t *step_of(uint8_t *live, int t, int s) { return live + 5674 * t + 88 * s; }
// words and counts in the host's byte order (the unit's are big-endian, as xlocks.c reads them there)
static unsigned word(uint8_t *live, int t, int s, int w) { uint16_t v; memcpy(&v, step_of(live, t, s) + 2 * w, 2); return v; }
static void set_word(uint8_t *live, int t, int s, int w, unsigned v) { uint16_t x = (uint16_t)v; memcpy(step_of(live, t, s) + 2 * w, &x, 2); }
static unsigned count(uint8_t *live, int t, int s) { uint32_t v; memcpy(&v, step_of(live, t, s) + 84, 4); return v; }
static void set_count(uint8_t *live, int t, int s, unsigned n) { uint32_t x = n; memcpy(step_of(live, t, s) + 84, &x, 4); }

static void clear_patterns(void)
{
    int k, t, s, w;
    memset(host_patterns, 0, sizeof host_patterns);
    for (k = -1; k < 128; k++)
        for (t = 0; t < 13; t++)
            for (s = 0; s < 64; s++)
                for (w = 0; w < 42; w++)
                    set_word(live_of(k), t, s, w, 0xffff);
}

static struct mw_xlock make(unsigned mask, unsigned seed)
{
    struct mw_xlock x;
    int k;
    x.mask = (uint8_t)mask;
    for (k = 0; k < 8; k++)
        x.v[k] = (uint8_t)(seed >> (k & 3) * 8 ^ (unsigned)k * 37u);
    return x;
}

static const uint8_t *lane(const uint8_t *lanes, int tag, int t)
{
    int i;
    for (i = 0; i < 72; i++)
        if (lanes[66 * i] == tag && lanes[66 * i + 1] == t)
            return lanes + 66 * i;
    return 0;
}

static int lanes_used(const uint8_t *lanes)
{
    int i, n = 0;
    for (i = 0; i < 72; i++)
        n += lanes[66 * i] != 0xff && lanes[66 * i + 1] != 0xff;
    return n;
}

// Stock's three routines, as locks.c calls them. The every-lock save must find no lock in the words the base
// saves itself: the sound tracks' word 0 and the FX track's words 38 to 41.
static int stock_one, stock_all, stock_load, stock_saw_blank;

int lk_save_one_body(uint8_t *lanes, uint8_t *live, int a, int w, int track)
{
    (void)lanes; (void)live; (void)a; (void)w; (void)track;
    stock_one++;
    return 7;
}

int lk_save_all_body(uint8_t *lanes, uint8_t *live, int a)
{
    int t, s, w;
    (void)a;
    stock_all++;
    stock_saw_blank = 1;
    for (t = 0; t < 12; t++)
        for (s = 0; s < 64; s++)
            if (word(live, t, s, 0) != 0xffff)
                stock_saw_blank = 0;
    for (s = 0; s < 64; s++)
        for (w = 38; w < 42; w++)
            if (word(live, 12, s, w) != 0xffff)
                stock_saw_blank = 0;
    if (word(live, 12, 2, 0) != 0x0300 || word(live, 3, 7, 5) != 0x4000)    // every other word as it is
        stock_saw_blank = 0;
    lanes[0] = 5; lanes[1] = 3;                                 // stock's lane for track 3's word 5
    return 1;
}

int lk_load_body(uint8_t *live, uint8_t *lanes)
{
    (void)live; (void)lanes;
    stock_load++;
    return 1;
}

int main(void)
{
    static uint8_t lanes[72 * 66];
    struct mw_xlock x, y;
    unsigned h, h2, i, made = 0, kept[4], was[64];
    uint8_t *live;
    int t, s;

    clear_patterns();

    // a set, its handle, the same set again
    x = make(0x05, 0x11223344);
    h = mw_xlock_put(&x);
    CHECK(h && h < 0x8000 && (h >> 11) >= 1 && (h & 0xff));
    CHECK(mw_xlock_get(h, &y) && y.mask == 0x05 && y.v[0] == x.v[0] && y.v[2] == x.v[2]);
    CHECK(y.v[1] == 0 && y.v[7] == 0);                          // an unlocked slot's value is not kept
    y = x; y.v[1] ^= 0x5a; y.v[6] ^= 0xff;
    CHECK(mw_xlock_put(&y) == h);                               // and does not make another set
    y = x; y.v[2] ^= 1;
    h2 = mw_xlock_put(&y);
    CHECK(h2 && h2 != h);
    y.mask = 0;
    CHECK(mw_xlock_put(&y) == 0);                               // no lock is no set
    // what is no handle: 0 (a kit's word 0), a stock knob's value << 8, a wrong generation, 0xFFFF
    memset(&y, 0xee, sizeof y);
    CHECK(!mw_xlock_get(0, &y) && y.mask == 0xee);
    for (i = 0; i < 128; i++)
        CHECK(!mw_xlock_get(i << 8, &y));
    CHECK(!mw_xlock_get(h ^ 0x0800, &y) && !mw_xlock_get(h ^ 0x4000, &y) && !mw_xlock_get(0xffff, &y) && !mw_xlock_get(h | 0x8000, &y));
    // the playing handle is the track's target word 0 (0x8000e5b0 + 84 t on the unit)
    host_targets[42 * 3] = (uint16_t)h;
    CHECK(mw_xlock_playing(3) == h && mw_xlock_playing(4) == 0 && mw_xlock_playing(12) == 0 && mw_xlock_playing(-1) == 0);
    host_targets[42 * 3] = 0;

    // every place taken by sets that patterns hold: the next finds none, even after a collection
    made = 2;                                                   // h and h2 are in no pattern
    for (i = 0; made < MW_XLOCK_SETS + 8; i++) {
        y = make(0xff, 0x9e3779b9u * (i + 1));
        y.v[7] = (uint8_t)i; y.v[6] = (uint8_t)(i >> 8);
        h2 = mw_xlock_put(&y);
        if (!h2)
            break;
        CHECK((h2 & 0xff) != 0);
        set_word(live_of((int)(i % 128)), (int)(i / 128 % 12), (int)(i / 1536), 0, h2);
        if (i < 4)
            kept[i] = h2;
        made++;
    }
    CHECK(made == MW_XLOCK_SETS + 2);                           // 2040 places, and the two h and h2 held: a collection freed them
    y = make(0x01, 0x7777);
    CHECK(mw_xlock_put(&y) == 0);
    // three steps cleared, one handle only in the SAVE/RELOAD copy, one only playing: a collection frees two places
    set_word(live_of(0), 0, 0, 0, 0xffff);
    set_word(live_of(1), 0, 0, 0, 0xffff);
    set_word(live_of(2), 0, 0, 0, 0xffff);
    set_word(live_of(3), 0, 0, 0, 0xffff);
    set_word(live_of(-1), 5, 9, 0, kept[2]);
    host_targets[42 * 7] = (uint16_t)kept[3];
    h2 = mw_xlock_put(&y);
    CHECK(h2 != 0);
    CHECK(!mw_xlock_get(kept[0], &x));                          // collected: its handle is no set's now
    CHECK(mw_xlock_get(kept[2], &x) && mw_xlock_get(kept[3], &x));
    y = make(0x02, 0x8888);
    h = mw_xlock_put(&y);
    CHECK(h != 0 && h != h2);
    CHECK((h & 0x7ff) == (kept[0] & 0x7ff) || (h & 0x7ff) == (kept[1] & 0x7ff));
    CHECK(h >> 11 == 2 && !mw_xlock_get(kept[0], &x) && !mw_xlock_get(kept[1], &x)); // the place again, another generation
    set_word(live_of(0), 0, 0, 0, h);
    set_word(live_of(1), 0, 0, 0, h2);
    y = make(0x04, 0x9999);
    CHECK(mw_xlock_put(&y) == 0);                               // full again

    // A set held by nothing is freed at the second collection that finds it so. The first collection has nothing
    // from before to free, so it frees every other one of the four let go here (the first and the third by place).
    for (i = 0; i < 4; i++) {
        was[i] = word(live_of((int)(4 + i)), 0, 0, 0);
        set_word(live_of((int)(4 + i)), 0, 0, 0, 0xffff);
    }
    y = make(0x10, 0x5000);
    h = mw_xlock_put(&y);                                       // runs the collection
    CHECK(h && !mw_xlock_get(was[0], &x) && !mw_xlock_get(was[2], &x));
    CHECK(mw_xlock_get(was[1], &x) && mw_xlock_get(was[3], &x)); // these two still read: a paste could bring them back
    CHECK((h & 0x7ff) == (was[0] & 0x7ff) || (h & 0x7ff) == (was[2] & 0x7ff));
    set_word(live_of(4), 0, 0, 0, h);
    set_word(live_of(5), 0, 0, 0, was[1]);                      // the paste: held again
    y = make(0x10, 0x5001);
    h = mw_xlock_put(&y);                                       // the other freed place, no collection
    CHECK(h && mw_xlock_get(was[3], &x));
    set_word(live_of(6), 0, 0, 0, h);
    for (i = 0; i < 8; i++)
        CHECK(mw_xlock_get(kept[2], &x) && mw_xlock_put(&x) == kept[2]);    // eight handed out since
    was[4] = word(live_of(8), 0, 0, 0);
    set_word(live_of(8), 0, 0, 0, 0xffff);                      // one more let go
    y = make(0x10, 0x5002);
    h = mw_xlock_put(&y);                                       // the second collection: was[3] goes, was[4] waits
    CHECK(h && (h & 0x7ff) == (was[3] & 0x7ff) && h >> 11 == (was[3] >> 11) + 1);
    CHECK(!mw_xlock_get(was[3], &x) && mw_xlock_get(was[1], &x) && mw_xlock_get(was[4], &x));
    // the last few handed out are held though no pattern holds them: h, in no pattern, stays through a collection
    was[5] = word(live_of(9), 0, 0, 0);
    set_word(live_of(9), 0, 0, 0, 0xffff);
    y = make(0x10, 0x5003);
    h2 = mw_xlock_put(&y);                                      // the third: was[4] goes, was[5] waits, h is kept
    CHECK(h2 && (h2 & 0x7ff) == (was[4] & 0x7ff) && mw_xlock_get(h, &x) && mw_xlock_get(was[5], &x));
    set_word(live_of(7), 0, 0, 0, h);
    set_word(live_of(8), 0, 0, 0, h2);
    // A set idle at one collection and handed out again is not idle any more: was[5] waited through the third
    // collection and is put again (the same handle, as a lock made again would), with no step holding it. The
    // fourth collection finds nothing idle from before, so it frees every other set held by nothing: the one
    // below was[5], let go here. was[5] still reads.
    CHECK(mw_xlock_get(was[5], &x) && mw_xlock_put(&x) == was[5]);
    for (i = 0; i < 8; i++)
        CHECK(mw_xlock_get(kept[2], &x) && mw_xlock_put(&x) == kept[2]);    // out of the last few handed out
    set_word(live_of(8), 0, 0, 0, 0xffff);                      // h2, on the place below was[5]'s
    y = make(0x10, 0x5004);
    h = mw_xlock_put(&y);                                       // the fourth
    CHECK(h && (h & 0x7ff) == (h2 & 0x7ff) && !mw_xlock_get(h2, &x) && mw_xlock_get(was[5], &x));
    set_word(live_of(8), 0, 0, 0, h);
    // One place taken again and again: the generation goes 1..15 and round, a handle is never 0 and never has
    // bit 15 or a zero low byte; one from before reads as no set, and after 15 times it is the new set's handle.
    for (i = 6; i < 46; i++) {
        unsigned k;
        for (k = 0; k < 8; k++)
            CHECK(mw_xlock_get(kept[2], &x) && mw_xlock_put(&x) == kept[2]);
        was[i] = word(live_of(9), 0, 0, 0);                     // 0xffff the first time: was[5] is the one that goes
        set_word(live_of(9), 0, 0, 0, 0xffff);
        y = make(0x10, 0x5000 + i);
        h = mw_xlock_put(&y);
        CHECK(h && h < 0x8000 && (h & 0xff) && (h >> 11) >= 1 && (h >> 11) <= 15);
        CHECK(mw_xlock_get(h, &x) && x.mask == 0x10 && x.v[4] == y.v[4]);
        set_word(live_of(9), 0, 0, 0, h);
        if (i >= 8) {
            CHECK((h & 0x7ff) == (was[i] & 0x7ff) && h >> 11 == (was[i] >> 11) % 15 + 1);
            CHECK(!mw_xlock_get(was[i], &x));                   // the only one let go, and nothing from before: it goes at once
        }
        if (i >= 24)
            CHECK(h == was[i - 14]);                            // the 15th time on this place
    }

    // What stock holds to paste and to undo. Four sets are let go. One is in a copied track (the Clipboard's
    // slot + 4, a TrackCopy: its 64 steps from + 921), one in the snapshot of a pattern that a paste can undo (slot
    // + 12, a PatternCopy: the pattern from + 4): both stay through two collections, the other two go.
    {
        const uint32_t board = HEAP_AT, track = HEAP_AT + 0x100, pattern = HEAP_AT + 0x2000, trigs = HEAP_AT + 0x1a000;
        unsigned c[4], w, k;
        memset(host_heap, 0xff, sizeof host_heap);
        heap32(board, 0x401d6240);
        heap32(board + 4, track);
        heap32(board + 12, pattern);
        heap32(track, 0x401e0ae8);
        heap32(pattern, 0x401dd338);
        for (i = 0; i < 4; i++) {
            c[i] = word(live_of((int)(20 + i)), 0, 0, 0);
            CHECK(mw_xlock_get(c[i], &x));
            set_word(live_of((int)(20 + i)), 0, 0, 0, 0xffff);
        }
        heap16(track + 921 + 88 * 5, c[0]);
        heap16(pattern + 4 + 11921 + 5674 * 3 + 88 * 7, c[1]);
        host_clipboard = board;
        for (k = 0; k < 8; k++)
            CHECK(mw_xlock_get(kept[2], &x) && mw_xlock_put(&x) == kept[2]);
        y = make(0x10, 0x5080);
        h = mw_xlock_put(&y);                                   // a collection: every other of c[2] and c[3] goes
        CHECK(h && (h & 0x7ff) == (c[2] & 0x7ff) && mw_xlock_get(c[3], &x));
        set_word(live_of(22), 0, 0, 0, h);
        y = make(0x10, 0x5081);
        h = mw_xlock_put(&y);                                   // the next: c[3] goes
        CHECK(h && (h & 0x7ff) == (c[3] & 0x7ff));
        set_word(live_of(23), 0, 0, 0, h);
        CHECK(mw_xlock_get(c[0], &x) && mw_xlock_get(c[1], &x));
        // COPY TRIGS replaces what was copied and drops the snapshot: two step records of 64 bytes, the second
        // with two lock records of 12 bytes, word 5 at a value that is c[1]'s handle and word 0 at c[0].
        heap32(board + 4, trigs);
        heap32(board + 12, 0);
        heap32(trigs, 0x401e0b18);
        heap32(trigs + 4, trigs + 0x100);
        heap32(trigs + 8, trigs + 0x100 + 2 * 64);
        heap32(trigs + 0x100 + 52, 0);
        heap32(trigs + 0x100 + 56, 0);
        heap32(trigs + 0x140 + 52, trigs + 0x400);
        heap32(trigs + 0x140 + 56, trigs + 0x400 + 2 * 12);
        heap32(trigs + 0x400, c[1]);
        heap32(trigs + 0x400 + 4, 5);
        heap32(trigs + 0x40c, 0xffff0000u | c[0]);              // stock keeps the word sign-extended
        heap32(trigs + 0x40c + 4, 0);
        w = word(live_of(24), 0, 0, 0);
        set_word(live_of(24), 0, 0, 0, 0xffff);
        for (k = 0; k < 8; k++)
            CHECK(mw_xlock_get(kept[2], &x) && mw_xlock_put(&x) == kept[2]);
        y = make(0x10, 0x5082);
        h = mw_xlock_put(&y);                                   // c[1] and w are held by nothing: c[1], the lower, goes
        CHECK(h && (h & 0x7ff) == (c[1] & 0x7ff) && mw_xlock_get(c[0], &x) && mw_xlock_get(w, &x));
        set_word(live_of(21), 0, 0, 0, h);
        // nothing copied any more: c[0] waits one collection, as any set let go, and goes at the next
        heap32(board + 4, 0);
        y = make(0x10, 0x5083);
        h = mw_xlock_put(&y);
        CHECK(h && (h & 0x7ff) == (w & 0x7ff) && mw_xlock_get(c[0], &x));
        set_word(live_of(24), 0, 0, 0, h);
        y = make(0x10, 0x5084);
        h = mw_xlock_put(&y);
        CHECK(h && (h & 0x7ff) == (c[0] & 0x7ff) && !mw_xlock_get(c[0], &x));
        set_word(live_of(20), 0, 0, 0, h);
        host_clipboard = 0;
    }

    // the saved form
    clear_patterns();
    host_targets[42 * 7] = 0;
    live = live_of(40);
    memset(lanes, 0xff, sizeof lanes);
    lanes[0] = 3; lanes[1] = 2; lanes[2 + 5] = 0x40;            // a stock lane {slot 3, track 2}
    lanes[66] = 41; lanes[67] = 2; lanes[68 + 5] = 0x12;        // stock's lane for word 0 of track 2, with a fine lane
    lanes[132] = 0x80; lanes[133] = 0x80;
    lanes[198] = 7; lanes[199] = 2;
    lanes[264] = 41; lanes[265] = 5;                            // and one for track 5 with no fine lane after it
    lanes[330] = 9; lanes[331] = 5;
    x = make(0x81, 0xa1b2c3d4);                                 // slots 0 and 7
    x.v[0] = 0xff; x.v[7] = 0x00;
    h = mw_xlock_put(&x);
    y = make(0x01, 0x01020304);                                 // slot 0
    h2 = mw_xlock_put(&y);
    CHECK(h && h2);
    set_word(live, 2, 5, 0, h);  set_count(live, 2, 5, 1);
    set_word(live, 2, 63, 0, h2); set_count(live, 2, 63, 3);
    set_word(live, 2, 6, 0, 0x1200); set_count(live, 2, 6, 1);  // no handle: saved as no extra lock
    mw_xl_save_all(lanes, live);
    CHECK(lanes_used(lanes) == 6 && !lane(lanes, 41, 2) && !lane(lanes, 41, 5) && !lane(lanes, 0x80, 0x80));
    CHECK(lanes[0] == 3 && lanes[1] == 2 && lanes[66] == 7 && lanes[67] == 2 && lanes[132] == 9 && lanes[133] == 5);   // stock's lanes stay first, in order
    {
        const uint8_t *m = lane(lanes, 0x48, 2), *v0 = lane(lanes, 0x50, 2), *v7 = lane(lanes, 0x57, 2);
        CHECK(m && v0 && v7 && !lane(lanes, 0x51, 2) && !lane(lanes, 0x48, 3));
        if (m && v0 && v7) {
            CHECK(m[2 + 5] == 0x81 && m[2 + 63] == 0x01 && m[2 + 6] == 0 && m[2] == 0);
            CHECK(v0[2 + 5] == 0xff && v0[2 + 63] == y.v[0] && v0[2 + 6] == 0);
            CHECK(v7[2 + 5] == 0x00 && v7[2 + 63] == 0);
        }
    }
    // loaded into another pattern, where stock's loader left a word 0 lock of its own
    live = live_of(41);
    set_word(live, 2, 9, 0, 0x1200); set_count(live, 2, 9, 2);
    set_word(live, 11, 1, 0, 0x0300); set_count(live, 11, 1, 1);
    set_word(live, 12, 1, 0, 0x0300); set_count(live, 12, 1, 1); // the FX track's word 0 is its own parameter
    set_count(live, 2, 5, 4);
    mw_xl_load(live, lanes);
    CHECK(word(live, 2, 9, 0) == 0xffff && count(live, 2, 9) == 1 && word(live, 11, 1, 0) == 0xffff && count(live, 11, 1) == 0);
    CHECK(word(live, 12, 1, 0) == 0x0300 && count(live, 12, 1) == 1);
    CHECK(word(live, 2, 5, 0) == h && count(live, 2, 5) == 5 && word(live, 2, 63, 0) == h2 && count(live, 2, 63) == 1);
    CHECK(word(live, 2, 6, 0) == 0xffff && word(live, 2, 5, 1) == 0xffff);
    // one slot's last lock gone: its lane goes; the last extra lock gone: the mask lane goes
    live = live_of(40);
    set_word(live, 2, 5, 0, 0xffff);
    CHECK(mw_xl_save_track(lanes, live, 2) == 1 && lanes_used(lanes) == 5 && !lane(lanes, 0x57, 2) && lane(lanes, 0x50, 2));
    set_word(live, 2, 63, 0, 0xffff);
    CHECK(mw_xl_save_track(lanes, live, 2) == 1 && lanes_used(lanes) == 3 && !lane(lanes, 0x48, 2) && !lane(lanes, 0x50, 2));
    // no lane free: a slot's locks are dropped, then all of the track's
    for (i = 2; i < 70; i++) { lanes[66 * i] = 1; lanes[66 * i + 1] = (uint8_t)(i % 12); }
    set_word(live, 4, 0, 0, h);
    CHECK(mw_xl_save_track(lanes, live, 4) == 0 && lanes_used(lanes) == 72);
    CHECK(lane(lanes, 0x48, 4) && lane(lanes, 0x50, 4) && !lane(lanes, 0x57, 4) && lane(lanes, 0x48, 4)[2] == 0x01);
    for (t = 0; t < 12; t++)
        for (s = 0; s < 64; s++)
            set_word(live_of(42), t, s, 0, 0xffff);
    mw_xl_load(live_of(42), lanes);
    CHECK(mw_xlock_get(word(live_of(42), 4, 0, 0), &x) && x.mask == 0x01 && x.v[0] == 0xff);
    lanes[66 * 71] = 1; lanes[66 * 71 + 1] = 0;                 // stock took the value lane's place
    lanes[66 * 70] = 1; lanes[66 * 70 + 1] = 0;
    CHECK(mw_xl_save_track(lanes, live, 4) == 0 && !lane(lanes, 0x48, 4) && !lane(lanes, 0x50, 4));

    // locks.c around stock's savers: stock's every-lock save sees no lock in the base's words, which are as before
    // after it; a single lock's save of word 0 is the base's alone; a load brings both kinds back
    clear_patterns();
    live = live_of(60);
    memset(lanes, 0xff, sizeof lanes);
    x = make(0x03, 0x0a0b0c0d);
    h = mw_xlock_put(&x);
    set_word(live, 0, 0, 0, h); set_count(live, 0, 0, 1);
    set_word(live, 11, 63, 0, h); set_count(live, 11, 63, 1);
    set_word(live, 3, 7, 5, 0x4000); set_count(live, 3, 7, 1);
    set_word(live, 12, 2, 0, 0x0300); set_count(live, 12, 2, 2);
    set_word(live, 12, 2, 39, 0x1234);
    CHECK(core_lk_save_all(lanes, live, 0) == 1 && stock_all == 1 && stock_saw_blank);
    CHECK(word(live, 0, 0, 0) == h && word(live, 11, 63, 0) == h && word(live, 12, 2, 39) == 0x1234 && word(live, 12, 2, 0) == 0x0300);
    CHECK(lanes[0] == 5 && lanes[1] == 3 && lane(lanes, 0x48, 0) && lane(lanes, 0x50, 0) && lane(lanes, 0x51, 11));
    CHECK(lane(lanes, 0x42, 12) && lane(lanes, 0x43, 12) && lane(lanes, 0x42, 12)[2 + 2] == 0x12 && lane(lanes, 0x43, 12)[2 + 2] == 0x34);
    CHECK(lanes_used(lanes) == 9 && !lane(lanes, 41, 0));
    set_word(live, 0, 0, 0, 0xffff);
    CHECK(core_lk_save_one(lanes, live, 0, 0, 0) == 1 && stock_one == 0 && !lane(lanes, 0x48, 0) && lane(lanes, 0x48, 11));
    CHECK(core_lk_save_one(lanes, live, 0, 5, 3) == 7 && stock_one == 1);
    CHECK(core_lk_save_one(lanes, live, 0, 0, 12) == 7 && stock_one == 2);     // the FX track's word 0 is stock's
    live = live_of(61);
    CHECK(core_lk_load(live, lanes) == 1 && stock_load == 1);
    CHECK(word(live, 11, 63, 0) == h && count(live, 11, 63) == 1 && word(live, 0, 0, 0) == 0xffff);
    CHECK(word(live, 12, 2, 39) == 0x1234 && count(live, 12, 2) == 1);

    if (fails)
        return 1;
    puts("xlocks: ok");
    return 0;
}
