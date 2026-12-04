/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Modwerk's Analog Rytm MKII base: ev_params (base/params.s). Once an audio block, OS 1.74 rebuilds every track's
 * parameter words from the kit, its locks and slides, velocity and aftertouch, scenes and performances, then its
 * LFOs add to them and the voices read them. The base runs each ev_params handler between the two, lowest order
 * first: every word is final for the block but for stock's LFOs, which read their own words (MUL 1, WAV 2, MOD 3,
 * DST 4, SPD 5, FAD 6, SPH 7, DEP 8) right after. Subscribe a C function (build.json: "subscribe": [{"event":
 * "ev_params", "fn": "my_params", "order": 50}]):
 *     void my_params(void);
 * and add to the words in place, clamped to 0..0x7fff as stock clamps (MW_PARAMS_MAX). The words are rebuilt the
 * next block, so an add lasts one block and never accumulates. It runs in the audio interrupt for every block:
 * keep it short, with no call that blocks, at most a few hundred bytes of stack (audio-stack.json), and leave the
 * EMAC as you find it or not at all (the base sets MACSR 0x20 and clears the accumulators after the handlers).
 * The block's trig command per track is final there: MW_PARAMS_TRIG[t] is 1 for a trig that plays this block,
 * 2 for a release. Order: 10-39 handlers that move another modulator's knobs (an LFO's), 40-89 the rest. */
#ifndef MODWERK_PARAMS_H
#define MODWERK_PARAMS_H

#include <stdint.h>

#define MW_PARAMS_TRACKS 13                  /* 12 voice tracks, then the FX track (12) */
#define MW_PARAMS_WORDS 42                   /* a track's words; the FX track's are its own parameters */
#define MW_PARAMS_MAX 0x7fff                 /* 8.8 words, 0..127.99 */
/* Track t's words, 8.8: word w at MW_PARAMS_EFF + 42 t + w. */
#define MW_PARAMS_EFF ((volatile uint16_t *)0x8000f7a8)
#define MW_PARAMS_WORD(t, w) (MW_PARAMS_EFF[MW_PARAMS_WORDS * (t) + (w)])
/* The block's command per track (0x8000e508, 13 longs): 1 a trig that plays, 2 a release, else none. */
#define MW_PARAMS_TRIG ((volatile const int32_t *)0x8000e508)
/* Stock's LFO's words in a track (sound parameter ids 64..71 in id order: SPD MUL FAD DST WAV SPH MOD DEP). */
#define MW_LFO_MUL 1
#define MW_LFO_WAV 2
#define MW_LFO_MOD 3
#define MW_LFO_DST 4
#define MW_LFO_SPD 5
#define MW_LFO_FAD 6
#define MW_LFO_SPH 7
#define MW_LFO_DEP 8

typedef void mw_params_fn(void);

#endif
