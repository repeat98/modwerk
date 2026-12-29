/* SPDX-License-Identifier: MIT */
/* Copyright (c) 2026 repeat98 */
/* Midiverb I/II for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz): an insert or send effect.
 * A port of the Octatrack module sdk/octatrack/modules/midiverb (0.2.0-experimental): the Alesis Midiverb (Keith Barr),
 * from Eric Brombaugh's and thement's reverse engineering. All 225 programs of the Midiverb, Midiverb II and Midifex,
 * played as the module plays them, bit for bit: the module's verify.py model (run, half, mixed, lfo_update) is the
 * definition, tests/mv48.py adds only the Digitakt II's block and program pick.
 *
 * Called as the insert dispatcher calls a C effect (sdk/effects/README.md, "api": "params"):
 *   fx_midiverb_init(state, params)   when the track's (or send's) effect changes, before its first block
 *   fx_midiverb(bus, state, params)   once a 32-sample block: bus[0..31] left, bus[32..63] right, in place
 * params: the row of 16 words, a value as stock's (the knob's value << 8, fraction bits under an LFO); slots as the
 * Octatrack module's knobs (main 0-5, setup unused):
 *   0 PROG  STEPPED 102 zones, words 1..102: the bank's program through the module's value map     default 0 (1)
 *   1 LEVL  0..127   input level into the 12-bit converter, k/32: unity at 32, 64 is +6 dB         default 64
 *   2       unused
 *   3 BANK  STEPPED  3 zones: MV1, MV2, FEX                                                         default 0 (MV1)
 *   4       unused
 *   5 MIX   0..127   dry and wet: 0 passes the bus untouched, 127 wet only                           default 40
 * A STEPPED value's zone is value * count / 128, as the setup page cuts it (mk2/fx.h). LEVL and MIX are taken as the
 * Octatrack's words, fraction included (its engine multiplies by the whole word).
 *
 * Each instance owns its delay line. Its block is 35,520 bytes including the
 * 15,608 samples of 16-bit memory. The dispatcher must reserve a private block. */
#ifndef FX_MIDIVERB_H
#define FX_MIDIVERB_H

#include <stdint.h>

#define FX_MIDIVERB_RING_WORDS 15608
#ifdef FX_MIDIVERB_WIDE_RING
typedef int32_t fx_midiverb_cell; /* comparison builds only */
#else
typedef int16_t fx_midiverb_cell;
#endif

#define FX_MIDIVERB_FRAMES 32
#define FX_MIDIVERB_UNITS 180 /* the most words of units, rounded up (fx_midiverb_tables.h MV_UNITS_MAX) */

/* STOP's tail kill: the Octatrack's STOP, STOP, STOP silences the reverb and clears its ring, the program kept, until
 * the track plays again (verify.py model(), chunk 0xff). The Digitakt II's insert row carries no such signal yet; a
 * base that gets one defines FX_MIDIVERB_KILL(params) to read it (non-zero: the kill holds this block). */
#ifndef FX_MIDIVERB_KILL
#ifdef FX_MIDIVERB_TEST_KILL_SLOT /* the tests drive it from a spare row slot */
#define FX_MIDIVERB_KILL(params) ((params)[FX_MIDIVERB_TEST_KILL_SLOT] != 0)
#else
#define FX_MIDIVERB_KILL(params) 0
#endif
#endif

#define FX_MIDIVERB_ELEMENTS 60 /* fx_midiverb_tables.h MV_ELEMENTS_MAX, MV_STATIC_MAX, MV_INSIDE_MAX (+ 1) */
#define FX_MIDIVERB_STREAM (7 * FX_MIDIVERB_ELEMENTS + 2)
#define FX_MIDIVERB_STATIC 184
#define FX_MIDIVERB_INSIDE 58

/* A program runs from a stream compiled when it loads (fx_midiverb.c mv_compile): elements of 7 words (two reads'
 * offsets, a store's offset, three op words and a mask), then the two outputs' offsets. Its ring offsets are kept
 * relative to the sample's base, wrapped: the word at offset o is cell[p + o'], o' = o, or o - MV_RING where p + o
 * passes the ring's end, so a read is one load. Offsets outside the LFOs' SH pairs move one place a sample: ord[]
 * lists them by offset, and as p grows a cursor wraps them one by one. Those inside a pair (whose base also moves
 * with the LFO) are recomputed at each LFO tick, then checked for crossing the ring boundary. */
struct fx_midiverb {
    int32_t p;           /* the ring's base: the program's offsets are from here, modulo MV_RING */
    int32_t playing;     /* the program playing, or -1 */
    int32_t loading;     /* the program loaded and waiting for the counter, or -1 */
    int32_t loaded;      /* remaining preparation stages, 1 once ready, 0 while playing */
    int32_t counter;     /* quiet calls left; the ring clears 512 words a call meanwhile */
    int32_t fade;        /* calls left of the playing program's fade */
    int32_t kill;        /* the tail kill holds */
    int32_t wet_mix;     /* the wet's mix (falls during a fade) */
    int32_t step;        /* its fall a sample */
    int32_t y_prev[2];   /* the last two program samples' outputs, L and R, 24-bit */
    int32_t y_cur[2];
    int32_t lfo_count;   /* program samples to the next LFO update */
    int32_t lfo[4];      /* the two LFOs' state (verify.py lfo["state"]) */
    int32_t lfo_id;      /* the program's LFO block (fx_midiverb_tables.h mv_lfo), or MV_NO_LFO */
    int32_t in;          /* the input's ring offset (the program's word 1) */
    int32_t nu;          /* words of units */
    int32_t ne;          /* elements in the stream */
    int32_t pad_in;      /* reads of the input's word made up before the first store (the sample starts from minus) */
    int32_t ns;          /* offsets outside the pairs: e[ord[0 .. ns - 1]], by offset, rising */
    int32_t wrapped;     /* e[ord[wrapped .. ns - 1]] are wrapped for the base p */
    int32_t ni[2];       /* offsets inside pair l: e[at[l][i]] is ins[l][i] + shift[l], wrapped, i < ni[l] */
    int32_t shift[2];    /* the pairs' shifts ((RING - ww) % RING, the LFO's) */
    int32_t lfo_at[2][2]; /* the inside offsets each LFO writes (its SH reads), or FX_MIDIVERB_INSIDE - 1 */
    int32_t nwatch;      /* inside offsets that may pass the ring's end before the next LFO update: e[watch[i]] */
    int32_t u[FX_MIDIVERB_UNITS];  /* the program's units (the module's words 2 on), handler words as kind * 8 + reads */
    int32_t e[FX_MIDIVERB_STREAM]; /* the stream */
    uint16_t ord[FX_MIDIVERB_STATIC];
    int32_t at[2][FX_MIDIVERB_INSIDE];
    int32_t ins[2][FX_MIDIVERB_INSIDE];
    int32_t watch[2 * FX_MIDIVERB_INSIDE];
    fx_midiverb_cell ring[FX_MIDIVERB_RING_WORDS];
};

void fx_midiverb_init(struct fx_midiverb *s, const int32_t *params);
void fx_midiverb(float *bus, struct fx_midiverb *s, const int32_t *params);

#endif
