/* SPDX-License-Identifier: MIT
 * VIBRATO for the Digitakt II sound chip (ADSP-21569, 32-bit float, 48 kHz, one 32-frame stereo block a call).
 * VIBRATO's design, its DSP56300 code and its float reference (vibrato_ref.py) are by Bryan T (bryantysinger),
 * contributed to octabam (pull request 1045, 5 November 2026), with his SPD and DEP glide the same day (commit
 * 0869753f), which this port implements, under octabam's MIT License, Copyright (c) 2026 Sam Banks.
 * C port Copyright (c) 2026 repeat98, MIT, under the same terms: LICENSE beside src/ holds the
 * notice and the full text (also in sdk/octatrack/modules/vibrato/LICENSE). This C port follows that reference
 * at 48 kHz.
 *
 * Parameter slots (the effect record's, the Octatrack module's slot numbers). Each slot takes a word as stock's
 * (the knob's value << 8, with fraction bits under an LFO; fx_vibrato_set takes the plain value 0..127):
 *   0  SPD   rate, 0.25 Hz at 0 to 15.5 Hz at 127, exponential (2 Hz at 64, 3.4 Hz at 80)       default 80
 *   1  DEP   peak pitch deviation 100 (DEP/127)^2 cents (14 at 48, 25 at 64, 100 at 127)          default 48
 *   2  SLEW  rounds the shape: a one-pole of SLEW/512 of a cycle on the delay's offset            default 0
 *   3  WID   right channel's lead, WID/256 of a cycle; on RND the right's random pitch independence default 0
 *   4  -     unused
 *   5  MIX   dry/wet, MIX/128, 127 is the vibrato alone and 0 the dry input, both exactly          default 127
 *   6  SHP   setup: SINE, TRI, SQR, RND (value * 4 / 128); a change ducks the wet, switches, returns default 0
 *   7..11    unused
 *
 * Memory: two delay lines of FX_VIBRATO_LINE floats in the state; no pointers, plain data (it may be cleared
 * or copied as a whole). sizeof(struct fx_vibrato) is 9,012 bytes on the SHARC and the host (8,896 of it the
 * lines). The stack: fx_vibrato's frame is 46 words (184 bytes). */
#ifndef FX_VIBRATO_H
#define FX_VIBRATO_H

#include <stdint.h>

#ifndef FX_VIBRATO_FS
#define FX_VIBRATO_FS 48000             /* 44100 builds the Octatrack's timing, for the tests only */
#endif
#define FX_VIBRATO_FRAMES 32            /* one call: bus[0..31] left, bus[32..63] right */
#define FX_VIBRATO_BLOCK 16             /* the knots' interval: two a call, as the Octatrack's 16-sample block */
#define FX_VIBRATO_LINE 1112            /* a channel's line: the longest tap is 1,106 samples at 48 kHz */
#define FX_VIBRATO_WORDS 7              /* slots 0..6 are read; 7..11 are unused */

struct fx_vibrato {
    int32_t word[FX_VIBRATO_WORDS];     /* the slots' words, clamped to 0 .. 127 << 8 | 255 */
    float gs[2], gd[2];                 /* SPD's and DEP's glides, two one-poles each, in knob units */
    uint32_t phase;                     /* the LFO, a cycle is 2^32 */
    uint32_t noise;                     /* RND's 24-bit Galois LFSR */
    int32_t running;                    /* the shape that sounds (SHP's choice once the duck is down) */
    int32_t ei;                         /* the duck, 0 (open) .. FX_VB_DUCK_FULL (wet gone) */
    int32_t primed;                     /* 0 until the first block, and on a shape switch's block */
    int32_t w;                          /* the lines' write position */
    float off[2];                       /* the knots' offsets after SLEW */
    float d[2], slope[2];               /* the read taps' delays and their walk a sample */
    float x[2], u[2];                   /* RND's integrated pitch and its slope */
    float mi, mstep;                    /* MIX's run and its step a sample */
    float line[2][FX_VIBRATO_LINE];
};

/* The Octatrack module's interface, as the other ports have it. */
void fx_vibrato_init(struct fx_vibrato *s);
void fx_vibrato_set(struct fx_vibrato *s, int index, int value);
void fx_vibrato_set_word(struct fx_vibrato *s, int index, int32_t word);
void fx_vibrato(float *bus, struct fx_vibrato *s);

/* The insert contract (dt2-sharc.ts, Dt2InsertEffect): init(state, params) when a track's effect becomes this
 * one, then c(bus, state, params) every block; params is the track's row of 16 words. fx_vibrato_start is
 * fx_vibrato_init plus the words: RND's seed does not depend on the state's address. */
void fx_vibrato_start(struct fx_vibrato *s, const int32_t *params);
void fx_vibrato_run(float *bus, struct fx_vibrato *s, const int32_t *params);

#endif
