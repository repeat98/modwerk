// SPDX-License-Identifier: GPL-3.0-or-later
// fallback.c on the host (sdk/tests/test_machine_base.py): an added machine saved as CHORD where stock reads it, in a
// sound record and in a pattern's p-locks, and put back on a load; what stock would read of both.
// cc -std=c11 -I <include> fallback.c test_fallback.c
#include <stdio.h>
#include <string.h>
#include <stdint.h>

void mw_fallback_saved(uint8_t *rec, const uint8_t *sound);
void mw_fallback_loaded(uint8_t *sound, const uint8_t *rec);
void mw_fallback_locks_saved(uint8_t *file, const uint8_t *ram);
void mw_fallback_locks_loaded(uint8_t *ram, const uint8_t *file);

static int failed;
#define CHECK(c) do { if (!(c)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #c); failed = 1; } } while (0)

static unsigned be16(const uint8_t *a) { return (unsigned)a[0] << 8 | a[1]; }
static void put16(uint8_t *a, unsigned v) { a[0] = (uint8_t)(v >> 8), a[1] = (uint8_t)v; }

enum { RECORDS = 80, RECORD = 130, TRACK = 4385, STEP = 68 };
static uint8_t file[RECORDS * RECORD], ram[6 * TRACK], back[6 * TRACK];
static uint8_t *rec_at(unsigned i) { return file + RECORD * i; }
static uint8_t *lock(uint8_t *r, unsigned t, unsigned s, unsigned k) { return r + TRACK * t + STEP * s + 2 * k; }

// stock's full save (0x4005b95c): every (k, track) with locks, k -> index as the base's table, records in use first
static const uint8_t PTAB[33] = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 19, 20, 21, 22, 23,
                                  24, 25, 26, 27, 28, 29, 30, 31, 32, 18 };
static void stock_save(void)
{
    unsigned n = 0;
    for (unsigned i = 0; i < RECORDS; i++)
        rec_at(i)[0] = rec_at(i)[1] = 0xff;
    for (unsigned k = 0; k < 33; k++)
        for (unsigned t = 0; t < 6; t++)
            if (ram[TRACK * t + 4352 + k] && n <= 78) {
                uint8_t *r = rec_at(n++);
                r[0] = PTAB[k], r[1] = (uint8_t)t;
                for (unsigned s = 0; s < 64; s++)
                    put16(r + 2 + 2 * s, be16(lock(ram, t, s, k)));
            }
}

// stock's load (0x4005b766): every word -1, then the rows of index 0 .. 32, k from the index
static void stock_load(uint8_t *to)
{
    memset(to, 0, 6 * TRACK);
    for (unsigned t = 0; t < 6; t++)
        for (unsigned s = 0; s < 64; s++)
            for (unsigned k = 0; k < 33; k++)
                put16(lock(to, t, s, k), 0xffff);
    for (unsigned i = 0; i < RECORDS; i++) {
        uint8_t *r = rec_at(i);
        unsigned k = 0;
        if (r[0] > 32 || r[1] > 5)
            continue;
        while (k < 33 && PTAB[k] != r[0])
            k++;
        for (unsigned s = 0; s < 64; s++)
            if (!(r[2 + 2 * s] & 0x80))
                put16(lock(to, r[1], s, k), be16(r + 2 + 2 * s));
        to[TRACK * r[1] + 4352 + k] = 1;
    }
}

static unsigned in_use(void)
{
    unsigned n = 0;
    while (n < RECORDS && rec_at(n)[0] != 0xff)
        n++;
    return n;
}

int main(void)
{
    // a sound: SINE (6) saved as CHORD, its number in slot 0; back on a load
    uint8_t sound[100] = { 0 }, rec[100], loaded[100];
    sound[38] = 6;
    memset(rec, 0x11, sizeof rec);
    put16(rec + 46, 6 << 8);                     // what stock's save wrote: k 9 in slot 9
    mw_fallback_saved(rec, sound);
    CHECK(be16(rec + 46) == 5 << 8 && be16(rec + 28) == 0x4d06);
    memset(loaded, 0, sizeof loaded);
    loaded[38] = 5;                              // what stock's load put in k 9
    mw_fallback_loaded(loaded, rec);
    CHECK(loaded[38] == 6);

    // a stock machine: slot 9 as it is, slot 0 cleared; a load leaves it
    sound[38] = 2;
    put16(rec + 46, 2 << 8), put16(rec + 28, 0x4d07);
    mw_fallback_saved(rec, sound);
    CHECK(be16(rec + 46) == 2 << 8 && be16(rec + 28) == 0);
    loaded[38] = 2;
    mw_fallback_loaded(loaded, rec);
    CHECK(loaded[38] == 2);

    // a CHORD sound with a stale mark (a stock save of k 0) stays CHORD unless the mark names an added machine
    put16(rec + 46, 5 << 8), put16(rec + 28, 0x4d05);
    loaded[38] = 5;
    mw_fallback_loaded(loaded, rec);
    CHECK(loaded[38] == 5);
    put16(rec + 28, 0x1234);
    mw_fallback_loaded(loaded, rec);
    CHECK(loaded[38] == 5);

    // a pattern: track 2 locks the machine to SINE on step 0, KICK on step 3, slot 13 on step 63; track 4 locks KICK
    // only; track 1 locks k 23 (P1)
    for (unsigned t = 0; t < 6; t++)
        for (unsigned s = 0; s < 64; s++)
            for (unsigned k = 0; k < 33; k++)
                put16(lock(ram, t, s, k), 0xffff);
    put16(lock(ram, 2, 0, 9), 6 << 8), put16(lock(ram, 2, 3, 9), 0), put16(lock(ram, 2, 63, 9), 13 << 8);
    ram[TRACK * 2 + 4352 + 9] = 1;
    put16(lock(ram, 4, 5, 9), 0);
    ram[TRACK * 4 + 4352 + 9] = 1;
    put16(lock(ram, 1, 7, 23), 70 << 8);
    ram[TRACK * 1 + 4352 + 23] = 1;
    stock_save();
    mw_fallback_locks_saved(file, ram);
    CHECK(in_use() == 4);                        // k 9 of tracks 2 and 4, k 23 of track 1, row 33 of track 2

    // what stock loads: CHORD where SINE and slot 13 were, KICK as it was, nothing past index 32
    stock_load(back);
    CHECK(be16(lock(back, 2, 0, 9)) == 5 << 8 && be16(lock(back, 2, 63, 9)) == 5 << 8);
    CHECK(be16(lock(back, 2, 3, 9)) == 0 && be16(lock(back, 2, 1, 9)) == 0xffff);
    CHECK(be16(lock(back, 4, 5, 9)) == 0 && be16(lock(back, 1, 7, 23)) == 70 << 8);

    // the base's load: the machines back, the rest as stock loaded it
    mw_fallback_locks_loaded(back, file);
    CHECK(be16(lock(back, 2, 0, 9)) == 6 << 8 && be16(lock(back, 2, 63, 9)) == 13 << 8);
    CHECK(be16(lock(back, 2, 3, 9)) == 0 && be16(lock(back, 2, 1, 9)) == 0xffff && be16(lock(back, 4, 5, 9)) == 0);
    for (unsigned t = 0; t < 6; t++)
        for (unsigned s = 0; s < 64; s++)
            CHECK(be16(lock(back, t, s, 9)) == be16(lock(ram, t, s, 9)));

    // saving again (an update of one p-lock ends in the full save, or leaves the file as it is): one row 33, the same
    mw_fallback_locks_saved(file, ram);
    mw_fallback_locks_saved(file, ram);
    CHECK(in_use() == 4);
    stock_load(back);
    mw_fallback_locks_loaded(back, file);
    CHECK(be16(lock(back, 2, 0, 9)) == 6 << 8);

    // the update of one p-lock appends at the count in use: the file stays packed after row 33 goes
    put16(lock(ram, 2, 0, 9), 0);                // both added machines' locks now KICK: no row 33 any more
    put16(lock(ram, 2, 63, 9), 0);
    stock_save();
    mw_fallback_locks_saved(file, ram);
    CHECK(in_use() == 3);
    for (unsigned i = 0; i < in_use(); i++)
        CHECK(rec_at(i)[0] != 33 || rec_at(i)[1] == 2);
    put16(lock(ram, 2, 0, 9), 7 << 8);
    mw_fallback_locks_saved(file, ram);          // the row of k 9 still holds SINE's old CHORD: a fresh row 33
    CHECK(in_use() == 4);

    // a full file: row 33 has no room; the row of k 9 still reads CHORD, so stock never opens an added machine
    stock_save();
    for (unsigned i = in_use(); i < RECORDS; i++)
        rec_at(i)[0] = 40, rec_at(i)[1] = 0;     // filled by others (indices stock drops, kept by nobody here)
    mw_fallback_locks_saved(file, ram);
    unsigned nines = 0;
    for (unsigned i = 0; i < RECORDS; i++) {
        CHECK(rec_at(i)[0] != 33);               // no room was made by dropping another row
        if (rec_at(i)[0] == 9 && rec_at(i)[1] == 2) {
            CHECK(be16(rec_at(i) + 2) == 5u << 8);   // CHORD, the lock's value byte 0
            nines++;
        }
    }
    CHECK(nines == 1);

    if (!failed)
        printf("fallback: ok\n");
    return failed;
}
