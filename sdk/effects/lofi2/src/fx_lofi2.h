/* SPDX-License-Identifier: MIT */
/* LOFI2 for the Digitakt II sound chip (ADSP-21569 SHARC+, float, one 32-frame stereo block a call).
 *
 * LOFI2 was designed and written by Bryan T (https://github.com/bryantysinger) and contributed to octabam,
 * Copyright (c) 2026 Sam Banks, MIT License; the full text is in sdk/octatrack/modules/lofi2/LICENSE. This C
 * port of that module (lofi2.asm and the formulas in its manifest.py) is distributed under the same MIT terms.
 * tests/lofi2_model.py (flavour "dt2") is the specification; this is its arithmetic in single precision.
 *
 * One modulator (ring, or a stereo frequency shifter DOWN or UP), then MIX, sample-rate reduction, bit
 * reduction and a -12 dB high shelf, in that order:  dry -> modulator -> MIX -> SRR -> BRR -> LPF -> out.
 * MIX is the modulator's depth: SRR, BRR and LPF stay in circuit at MIX 0, as in stock LO-FI. The defaults
 * (MIX, FREQ, FDBK, SRR, BRR 0, AMPH 64, LPF 127) are an exact passthrough, bit for bit.
 *
 * The call (the base's C insert contract, src/engine/elektron/dt2-sharc.ts above Dt2InsertEffect):
 *   fx_lofi2(bus, state, params)   bus: 32 left floats then 32 right, processed in place.
 *   fx_lofi2_init(state, params)   before the first block on a track, and whenever its effect changes.
 * params: the track's row of 16 words, each a value as stock's: the knob's value << 8, bits 7-0 the fraction
 * an LFO leaves (FREQ, MIX, FDBK, SRR, BRR, LPF and AMPH use it; RNGE and MODE read the knob's whole value).
 * Out-of-range words are clamped to 0..0x7fff.
 *
 *   slot  knob     name  range          what the number means                                     initial
 *   0     main 1   FREQ  0-127          carrier, six octaves up from RNGE's base, exponential       0
 *                                       RING 2-128 Hz (LOW), 60-3,840 Hz (HIGH);
 *                                       DOWN/UP 2-128 Hz (LOW), 31.25-2,000 Hz (HIGH). 0 = the base.
 *   1     main 2   MIX   0-127          the modulator's depth, k/127 (127 fully wet; a send pins it)  0
 *   2     main 3   FDBK  0-127          DOWN/UP: feedback k/128 x 0.40; RING: GAIN 2^(k/64),         0
 *                                       0 dB at 0, +6 dB at 64, +11.9 dB at 127
 *   3     main 4   SRR   0-127          hold at stock LO-FI's measured rates: none to 7, 8,018 Hz      0
 *                                       at 64, 3,564 Hz at 127
 *   4     main 5   BRR   0-127          quantiser step, stock LO-FI's curve in bits above a 24-bit     0
 *                                       LSB: 0 to 3 off, 13.46 bits at 64, 20.84 at 127
 *   5     main 6   LPF   0-127          high shelf -12 dB above 100 Hz (0) .. 16 kHz (126);          127
 *                                       127 is out of circuit, bit for bit
 *   6     setup 1  RNGE  LOW / HIGH     value * 2 / 128: 0-63 LOW (sub-audio), 64-127 HIGH            64
 *   8     setup 3  MODE  RING/DOWN/UP   value * 3 / 128: 0-42 RING, 43-85 DOWN, 86-127 UP             0
 *                                       a change ducks the modulator out and back over 5 ms each way
 *   10    setup 5  AMPH  -64..+63       ring carrier's R phase against L: (k-64)/256 of a cycle,      64
 *                                       -90 to +88.6 degrees, + puts R ahead; RING only
 *   7, 9, 11-15                          unused
 *
 * Memory: sizeof(struct fx_lofi2) is 236 bytes (59 words), plain data, no pointers: it may be cleared or
 * copied as a whole. No buffer, no scratch shared between tracks: reentrant. */
#ifndef FX_LOFI2_H
#define FX_LOFI2_H

#include <stdint.h>

#define FX_LOFI2_FRAMES 32              /* one block: bus[0..31] left, bus[32..63] right */
#define FX_LOFI2_PARAMS 16              /* words in a params row */

/* What decays once the input stops; flushed to exact 0 under 2^-50 once a block (and a NaN, an inf or a value
 * at 2^21 or over with it). */
struct fx_lofi2_tail {
    float held[2];                      /* SRR's held pair */
    float ap[2], x1[2];                 /* the shelf allpass: ap[n-1], x[n-1], per channel */
    float aprev[2];                     /* the shifter's chain A output, one sample late (I) */
    float lastwet[2];                   /* the shifter's feedback tap */
    float hil[2][18];                   /* [parity][channel x 9]: the chains' input, chain A's four outputs and
                                         * chain B's four, two samples back (the samples of that parity) */
};

struct fx_lofi2 {
    /* the glides' values in use (each moves toward its block's target as a linear ramp) */
    float mix, gain, fdbk, c, kd;       /* MIX 0..1, GAIN, feedback, the shelf's coefficient and depth */
    int32_t amph;                       /* AMPH: the R carrier's offset, a cycle = 2^32 */
    int32_t step;                       /* the carrier's step, a cycle = 2^32, negative in DOWN */
    int32_t inc;                        /* SRR's rate, a hold = 2^30 */
    float e;                            /* the MODE duck: 0 none .. 1 the modulator fully out */
    uint32_t phase;                     /* the carrier, a cycle = 2^32 */
    int32_t srr;                        /* SRR's phase, 0 .. 2^30 */
    int32_t running;                    /* the MODE playing: 0 RING, 1 DOWN, 2 UP */
    int32_t bexp;                       /* BRR's step exponent in use, bits << 13 */
    struct fx_lofi2_tail z;
};

void fx_lofi2_init(struct fx_lofi2 *s, const int32_t *params);
void fx_lofi2(float *bus, struct fx_lofi2 *s, const int32_t *params);

#endif
