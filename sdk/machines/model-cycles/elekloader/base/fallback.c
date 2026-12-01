/* SPDX-License-Identifier: GPL-3.0-or-later
 * Modwerk's Model:Cycles base: what the stock OS reads of an added machine (include/mc/sound.h), OS 1.13.
 *
 * Stock 1.13 knows machines 0 .. 5. A number 6 .. 13 where it reads a machine makes it read a machine's record from
 * before its table (0x4004df5c and 0x4004df76 give -1 past their bound): opening the MACHINES list, which builds a
 * snapshot of all six tracks (0x400a2404 -> 0x400148dc), froze a unit on a pattern with one SINE track (30 November
 * 2026), and the knob lookup (0x4001e814) reads 104(a2)[machine] with no bound, from the track's sound or, with a trig
 * held, from the step's lock of k 9. So, as the Octatrack's base keeps a module machine's track FLEX and marks it
 * apart, the base saves an added machine as CHORD where stock reads it and keeps the real number where stock does not:
 *
 * - A sound record (switches.s, after a save that did its work): k 9 (the machine, slot 9 at +46) 6 .. 13 is saved as
 *   CHORD, and slot 0 (+28, k 0, which nothing reads) holds MARK | machine. A load puts the machine back when slot 0
 *   holds the mark and slot 9 CHORD. Stock loads CHORD and plays it; a stock save keeps CHORD for good.
 * - A pattern's p-locks (fallback.s, after 0x4005b95c, the full save, and 0x4005ba90, one p-lock): the row of k 9
 *   (index 9) holds CHORD on every step locked to 6 .. 13, and a row of index 33, which stock's load drops (index > 32,
 *   0x4005b766), holds the real values on those steps and "no lock" on the others. After a load the base puts them back.
 *
 * The p-lock file (OS 1.13): 80 records of 130 bytes, +0 the row's index, +1 the track (0xff, 0xff: free), +2 64 words,
 * one a step, 0xffff no lock. Records in use come first: the update of one p-lock appends at the count of records in
 * use. The pattern's locks in RAM: per track 4385 bytes, per step 68 (k's word at +2 k), at +4352 + k a byte that is 1
 * while the track has locks of k. */
#include <stdint.h>
#include "mc/machine.h"

#define FIRST MW_MACHINE_FIRST
#define LAST (MW_MACHINE_FIRST + MW_MACHINE_SLOTS - 1)
#define CHORD 5u
#define MARK 0x4d00u                     /* slot 0: MARK | the machine */
#define SLOT9 MW_RECORD_SLOT(9)
#define SLOT0 MW_RECORD_SLOT(0)
#define MACHINE_AT 38                    /* the sound's k 9, high byte */

#define RECORDS 80
#define RECORD 130
#define STEPS 64
#define TRACK_RAM 4385
#define STEP_RAM 68
#define FLAGS_RAM 4352
#define K_MACHINE 9
#define ROW_MACHINE 9                    /* stock's row of k 9 */
#define ROW_KEPT 33                      /* the base's row of the real values, past stock's 32 */
#define FREE 0xff

static unsigned rd16(const uint8_t *a) { return (unsigned)a[0] << 8 | a[1]; }
static void wr16(uint8_t *a, unsigned v) { a[0] = (uint8_t)(v >> 8), a[1] = (uint8_t)v; }
static int added(unsigned m) { return m >= FIRST && m <= LAST; }

/* ---------------------------------------------------------------- a sound */

/* After a save that did its work: an added machine as CHORD, its number in slot 0; else slot 0 zero (k 0's word, which
 * nothing reads, so that no stale word reads as a mark). */
void mw_fallback_saved(uint8_t *rec, const uint8_t *sound);
void mw_fallback_saved(uint8_t *rec, const uint8_t *sound)
{
    unsigned m = sound[MACHINE_AT];
    if (added(m)) {
        wr16(rec + SLOT9, CHORD << 8 | sound[MACHINE_AT + 1]);
        wr16(rec + SLOT0, MARK | m);
    } else {
        wr16(rec + SLOT0, 0);
    }
}

/* After a load that did its work: the machine slot 0 marks, where slot 9 holds CHORD. */
void mw_fallback_loaded(uint8_t *sound, const uint8_t *rec);
void mw_fallback_loaded(uint8_t *sound, const uint8_t *rec)
{
    unsigned mark = rd16(rec + SLOT0);
    if ((mark & 0xff00u) == MARK && added(mark & 0xffu) && rec[SLOT9] == CHORD)
        sound[MACHINE_AT] = (uint8_t)(mark & 0xffu);
}

/* ---------------------------------------------------------------- a pattern's p-locks */

static uint8_t *record(uint8_t *file, unsigned i) { return file + RECORD * i; }

/* The records in use: they come first. */
static unsigned in_use(const uint8_t *file)
{
    unsigned n = 0;
    while (n < RECORDS && file[RECORD * n] != FREE)
        n++;
    return n;
}

/* Takes every row of index 33 out, the records after it moved up. */
static void drop_kept(uint8_t *file)
{
    unsigned n = in_use(file), i = 0;
    while (i < n) {
        if (file[RECORD * i] != ROW_KEPT) {
            i++;
            continue;
        }
        for (unsigned j = i; j + 1 < n; j++)
            for (unsigned b = 0; b < RECORD; b++)
                record(file, j)[b] = record(file, j + 1)[b];
        record(file, --n)[0] = FREE;
        record(file, n)[1] = FREE;
    }
}

static uint8_t *row(uint8_t *file, unsigned index, unsigned track)
{
    for (unsigned i = 0, n = in_use(file); i < n; i++)
        if (file[RECORD * i] == index && file[RECORD * i + 1] == track)
            return record(file, i);
    return 0;
}

/* fallback.s, after a full save or the update of one p-lock that did its work: the rows of index 33 again, from the
 * pattern's locks in RAM; the row of k 9 CHORD on every step that locks an added machine, so stock never reads one.
 * A track whose row 33 finds no free record still gets CHORD there: its added machines are lost from the file (the
 * base loads those steps as CHORD too), never a frozen stock OS. */
void mw_fallback_locks_saved(uint8_t *file, const uint8_t *ram);
void mw_fallback_locks_saved(uint8_t *file, const uint8_t *ram)
{
    drop_kept(file);
    for (unsigned t = 0; t < 6; t++) {
        const uint8_t *locks = ram + TRACK_RAM * t;
        uint8_t *nine = row(file, ROW_MACHINE, t), *kept;
        unsigned n, any = 0;
        if (!locks[FLAGS_RAM + K_MACHINE] || !nine)
            continue;
        for (unsigned s = 0; s < STEPS; s++)
            any |= added(locks[STEP_RAM * s + 2 * K_MACHINE]) && !(locks[STEP_RAM * s + 2 * K_MACHINE] & 0x80u);
        if (!any)
            continue;
        n = in_use(file);
        kept = n < RECORDS ? record(file, n) : 0;   /* 0: no room for row 33 */
        if (kept) {
            kept[0] = ROW_KEPT;
            kept[1] = (uint8_t)t;
        }
        for (unsigned s = 0; s < STEPS; s++) {
            unsigned w = rd16(locks + STEP_RAM * s + 2 * K_MACHINE);
            int lost = !(w & 0x8000u) && added(w >> 8);
            if (kept)
                wr16(kept + 2 + 2 * s, lost ? w : 0xffffu);
            if (lost)
                wr16(nine + 2 + 2 * s, CHORD << 8 | (w & 0xffu));
        }
    }
}

/* fallback.s, after a load that did its work: each row of index 33 puts its steps' machines back into the locks of
 * k 9, where stock's row put CHORD. */
void mw_fallback_locks_loaded(uint8_t *ram, const uint8_t *file);
void mw_fallback_locks_loaded(uint8_t *ram, const uint8_t *file)
{
    for (unsigned i = 0; i < RECORDS; i++) {
        const uint8_t *r = file + RECORD * i;
        uint8_t *locks;
        if (r[0] != ROW_KEPT || r[1] > 5)
            continue;
        locks = ram + TRACK_RAM * r[1];
        for (unsigned s = 0; s < STEPS; s++) {
            unsigned w = rd16(r + 2 + 2 * s);
            uint8_t *word = locks + STEP_RAM * s + 2 * K_MACHINE;
            if (!(w & 0x8000u) && added(w >> 8) && word[0] == CHORD)
                wr16(word, w);
        }
    }
}
