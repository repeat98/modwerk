/* SPDX-License-Identifier: MIT
 * TUNED COMB for the Digitakt II sound chip (ADSP-21569 SHARC+, 32-bit float, 48 kHz): a per-track insert or send.
 * TUNED COMB is Bryan T's work (bryantysinger: the design, the Faust prototype comb.dsp and the float reference
 * tuned_comb_ref.py), contributed to octabam as pull request 1299 under octabam's MIT licence, Copyright (c) 2026
 * Sam Banks; see sdk/octatrack/modules/tuned-comb/LICENSE. This C port for the Digitakt II follows that module's
 * definition, carried to 48 kHz (tc48.py, the port's float model in tests/, is its specification), and is under the
 * same licence.
 *
 * Called as the base's dispatcher calls a C effect:
 *   fx_tuned_comb_init(state, params)  when the track's effect becomes TUNED COMB, before its first block
 *   fx_tuned_comb(bus, state, params)  every block: bus[0..31] left, bus[32..63] right, in place
 * params: the track's row of 16 words, each a value as stock's (the knob's value << 8, fraction bits under an
 * LFO); a null params reads the defaults. Slots (the Octatrack module's slot numbers; effect.json's knobs):
 *
 *   slot  knob     name  kind     default  what the number means
 *   0     main 1   PTCH  STEPPED  35       the note, 96 zones (value * 96 / 128): A#0 .. A8; 35 is C3
 *   1     main 2   FINE  BIPOLAR  64       (FINE - 64) / 64 semitones: -1 .. +0.98; 64 in tune
 *   2     main 3   LP    PLAIN    127      the loop's lowpass: 81 Hz at 0, an octave every 16 steps; 127 open
 *   3     main 4   FB    BIPOLAR  96       a decay time, T60 = 0.05 s x 600^(|FB - 64| / 63): 64 none,
 *                                          0.05 s next to it, 30 s at 1 and 127 (0 as 1); below 64 the
 *                                          polarity flips and the note sounds an octave down
 *   4     main 5   -                       unused
 *   5     main 6   MIX   PLAIN    0        dry/wet: 0 the dry track bit for bit, 127 the comb alone; glides
 *   6-11  setup    -                       unused (no setup values)
 * FINE, LP, FB and MIX follow an LFO's fraction bits; PTCH reads whole values.
 *
 * Memory: struct fx_tuned_comb is the whole instance, plain data with no pointers (it may be cleared as a whole):
 * 14,112 bytes, most of it the two delay lines of 1,752 floats (1,749 and 3 guard words each), as long as the
 * lowest note needs: A#0 with FINE 0 is A0, 27.5 Hz, a loop of 1,745.5 samples at 48 kHz. Nothing calls a library
 * (no divide, no math function, no conversion helper) and there is no data but the instance: the constants are
 * immediates in the code.
 */
#ifndef FX_TUNED_COMB_H
#define FX_TUNED_COMB_H

#include <stdint.h>

#define FX_TUNED_COMB_FRAMES 32         /* one block: bus[0..31] left, bus[32..63] right */
#define FX_TUNED_COMB_LINE 1749         /* a channel's line: the oldest tap at the longest loop (1,746) fits */
#define FX_TUNED_COMB_GUARD 3           /* words 0..2 mirrored past the end, so the four taps read ascending */
#define FX_TUNED_COMB_STRIDE (FX_TUNED_COMB_LINE + FX_TUNED_COMB_GUARD)

struct fx_tuned_comb {
    /* the knob words the solve is for: the note (0..95), FINE, LP, FB; w[0] < 0 before the first block */
    int32_t w[4];
    /* the solve: pitch, filter, polarity and gain (kept for the settling steps) */
    float P, phi0, a, b, kk, sn, cs, lg, g, lr;
    int32_t iterates, left;
    /* the loop: the solved length, the read position, MIX as it glides */
    float L, d, m;
    float y[2], dc[2];                  /* the lowpass and the DC blocker, left and right */
    int32_t wp;                         /* the last word written, 0..LINE-1 */
    float line[2][FX_TUNED_COMB_STRIDE];
};

void fx_tuned_comb_init(struct fx_tuned_comb *s, const int32_t *params);
void fx_tuned_comb(float *bus, struct fx_tuned_comb *s, const int32_t *params);

#endif
