/* SPDX-License-Identifier: MIT
 * TRANSIENT for the Digitakt II sound chip: a differential-envelope transient shaper.
 * TRANSIENT was written by Ignorato in the octabam project (Copyright (c) 2026 Sam Banks, MIT); this C port is
 * under the same MIT License (LICENSE).
 *
 * A C port of the Octatrack module sdk/octatrack/modules/transient (Ignorato, octabam,
 * MIT; DESIGN.md and transient_ref.py are the specification). Float in place of the
 * DSP56300's fixed point, 48 kHz in place of 44.1 kHz: every time constant is kept in
 * milliseconds and its coefficient recomputed for the sample rate.
 *
 * One struct per track. Plain data, no pointers, no buffers, 40 bytes.
 *
 * Values (0..127, as a DT2 knob sends them; bipolar ones are centred on 64):
 *   index 0  knob B  ATCK  bipolar, 64 = 0: onset gain, up to +-12 dB      default 64
 *   index 1  knob C  SUST  bipolar, 64 = 0: tail gain, up to +-12 dB       default 64
 *   index 2  knob D  TIME  5 ms at 0 to 50 ms at 127 (logarithmic)         default 40
 *   index 3  knob F  OUT   bipolar, 64 = 0 dB: output trim -12..+12 dB      default 64
 *   index 4  knob G  MIX   0 = dry (exact passthrough) .. 127 = wet         default 127
 *   index 5  knob H  unused
 *   (the knobs of a track's FX page, sdk/effects/README.md)
 *   index 6-11 (setup) unused: the Octatrack module has no setup values.
 * ATCK = SUST = OUT = 64 (or MIX = 0) passes the bus bit for bit.
 *
 * Cost, selcc/selsim at Selache e672ba3f1 (selsim -trace-pc, 10 December 2026), the same for
 * every value and signal (no branch in the loop): fx_transient 10,182 cycles a call with its
 * code in L2 (seg_l2_swco, selsim's model: instruction cache off), 5,279 with it in L1 block 0;
 * fx_transient_set at most 448 (TIME) from L2, 153 from L1; fx_transient_init 523 / 190.
 * Code 1,974 bytes (1,926 in seg_l2_swco, 48 of L1 entry stubs); selcc adds 596 bytes of
 * .sel_place text, which the insert link script places in mem_fx too. No SIMD, no data
 * section, no library call: it links alone against the insert link script.
 */
#ifndef FX_TRANSIENT_H
#define FX_TRANSIENT_H

struct fx_transient {
    /* coefficients, written by fx_transient_set */
    float atck;     /* ATCK as -1..+63/64 */
    float sust;     /* SUST as -1..+63/64 */
    float cs_up;    /* the slow follower's attack coefficient, from TIME */
    float trim;     /* OUT as a linear gain, 2^(2 * (OUT - 64) / 64) */
    float mix;      /* MIX as 0..1: value / 128, 127 pinned to 1 */
    /* state, per track */
    float pk2;      /* peak of max(L^2, R^2), floored at 2^-32 (-96 dBFS) */
    float f;        /* fast follower of log2(pk), in bits */
    float s;        /* slow-attack follower, in bits */
    float h;        /* hold follower, in bits */
    float spare;    /* keeps the struct a multiple of 8 bytes */
};

void fx_transient_init(struct fx_transient *s);
void fx_transient_set(struct fx_transient *s, int index, int value);
void fx_transient(float *bus, struct fx_transient *s);

#endif
