/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Modwerk's Analog Rytm MKII base: extra step locks on the 12 sound tracks (base/xlocks.c), OS 1.74.
 *
 * A module's own knobs get per-step locks without a stock lock word each. A step's extra locks are one set: a
 * mask of the slots locked and a byte each. The base keeps every different set once, and the step holds the set's
 * handle in the sound track's lock word 0, which no stock parameter uses (parameter id 28, MW_XLOCK_PARAM). Word 0
 * is a stock lock like any other, so stock itself carries it: a step's copy, paste, undo and clear, pages, tracks
 * and patterns, rotate, the euclidean map, a pattern's SAVE and RELOAD, and the trig that plays it. The base saves
 * the sets with the pattern and loads them back (base/locks.c).
 *
 * Writing (UI task): build the step's new set and write its handle with stock's lock routines, as stock's pages do
 * for a held trig, on the active track:
 *     struct mw_xlock x;
 *     if (!mw_xlock_get(MW_LOCK_GET(MW_XLOCK_PARAM, step), &x)) x.mask = 0;     // the step's set so far
 *     x.mask |= 1 << slot; x.v[slot] = value;
 *     unsigned h = mw_xlock_put(&x);
 *     if (h) MW_LOCK_SET(MW_XLOCK_PARAM, h, step);                              // 0: no set is free
 * and with the last slot gone, MW_LOCK_CLEAR(MW_XLOCK_PARAM, step). A set is never changed in place: two steps
 * with one handle (a copy) hold the same values, and a step that changes takes another set.
 *
 * Playing (ev_params, the audio interrupt): mw_xlock_playing(track) is the handle of the track's playing step, or
 * the track's kit value of word 0 when the step has none; mw_xlock_get turns it into the set, 0 for no set. Stock
 * puts the kit's word back at the track's next trig without the lock, so the handle goes as a stock lock does.
 * Parameter slide does not reach it: a set starts at its trig.
 *
 * The slots are the modules' to share out: a module names the ones it takes in its README and conflicts with a
 * module that takes the same. A handle is 15 bits (a generation and a place among MW_XLOCK_SETS). When no place
 * is free the base collects: a set that no pattern in memory, no playing track, nothing stock holds to paste or
 * to undo (trigs, a page, a track, a pattern) and none of the last eight handles handed out holds at two
 * collections in a row is freed; when that frees no place, half of the sets nothing holds go at the first
 * already. A word 0 lock whose set is gone names no set and plays as none, and the next lock made on the step, or
 * CLEAR LOCKS, replaces it; it reads as no set until its place has been taken 15 times more.
 *
 * Saved: a pattern's 72 lock lanes take, per track with extra locks, one lane for the masks and one per slot
 * used; with no lane free the lock is dropped at the save, as stock drops a lock past 72. */
#ifndef MODWERK_XLOCKS_H
#define MODWERK_XLOCKS_H

#include <stdint.h>

#define MW_XLOCK_SLOTS 8
#define MW_XLOCK_SETS 2040
#define MW_XLOCK_PARAM 28                    /* the parameter id of a sound track's word 0 */

struct mw_xlock {
    uint8_t mask;                            /* bit n: slot n is locked */
    uint8_t v[MW_XLOCK_SLOTS];               /* a locked slot's value; an unlocked one's is ignored */
};

/* The handle of the set equal to x, kept by the base while a pattern in memory holds it; 0 for an empty mask or
 * when no set is free. UI task (it masks interrupts for the search of one hash chain; a collection, when one is
 * due, reads every pattern once, unmasked). */
unsigned mw_xlock_put(const struct mw_xlock *x);
/* The set a handle names into x: 1, or 0 for a value that is no set's handle (x is then left alone). Any context. */
int mw_xlock_get(unsigned handle, struct mw_xlock *x);
/* Track 0..11's lock word 0 as the audio interrupt plays it this block. */
unsigned mw_xlock_playing(int track);

/* Stock's lock routines for the active track (the sound's parameter container's, which never reads its own
 * pointer; id is a parameter id): a step's lock word, -1 for none (0x400ac588); write one, 0 past the track's
 * length (0x400c058c); remove one. UI task. */
#define MW_LOCK_GET(id, step) (((int (*)(void *, int, int))0x400a98b4)(0, (id), (step)))
#define MW_LOCK_SET(id, value, step) (((int (*)(void *, int, int, int))0x400a9926)(0, (id), (value), (step)))
#define MW_LOCK_CLEAR(id, step) (((int (*)(void *, int, int))0x400a99c2)(0, (id), (step)))

/* A module's own parameter ids as lockable knobs (table mw_lock_params; build.json: "contribute": [{"to":
 * "mw_lock_params", "order": 50, "data": "00000000", "relocs": [[0, "abs32", "sym:my_lock_params", 0]]}]).
 * Stock's pages lock a knob through three routines of the sound's parameter container, by parameter id: a held
 * trig's turn (the first makes the lock at the knob's value, the next add to it), its drawing as a locked knob,
 * a press, and NO + press, which clears it. The base asks the table first, so for ids first..last those are the
 * module's and stock's page code does the rest as for its own knobs. Values are the parameter's words, as the
 * page reads them; step is the held step on the active track. UI task.
 *     get: the step's lock, -1 for none.   set: 1 when the lock is written, 0 when not.   clear: removes it. */
struct mw_lock_param {
    int32_t first, last;
    int32_t (*get)(int32_t id, int32_t step);
    int32_t (*set)(int32_t id, int32_t value, int32_t step);
    int32_t (*clear)(int32_t id, int32_t step);
};

#endif
