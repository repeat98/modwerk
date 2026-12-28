/* SPDX-License-Identifier: MIT
 * MACKITY for the Digitakt II sound chip (ADSP-21569 SHARC+), in C.
 * Copyright (c) 2018 Chris Johnson (Airwindows), MIT; C port for Modwerk, same terms (LICENSE).
 * Upstream: airwindows/airwindows e718c9bcfcdd736deeddb08bffe6bce2aa8e0eea, plugins/LinuxVST/src/Mackity.
 *
 * One track's insert. The bus is one 32-sample stereo block in place: bus[0..31] left, bus[32..63] right.
 * The struct is plain data (no pointers, no buffer): 112 bytes, one per track.
 *
 * The twelve values (fx_mackity_set index; the Octatrack module's knobs; DT2 knob):
 *   index  DT2 knob  name  range  default  what it does
 *   0      A         TRIM  0-127  13       In Trim, gain (TRIM/13)^2: 13 is 0 dB, 26 +12 dB, 127 +39.6 dB,
 *                                          0 silence (Octatrack knob A)
 *   1      B         PAD   0-127  127      Out Pad, level PAD/128: 127 is exactly 0 dB, 64 -6 dB
 *                                          (Octatrack knob B)
 *   2-5    C E F G   -                     unused (Mackity has two knobs)
 *   6-11   setup     -                     unused (no setup values)
 * fx_mackity_init sets the defaults, so a base that never calls fx_mackity_set hears TRIM 13, PAD 127. */
#ifndef FX_MACKITY_H
#define FX_MACKITY_H

#define FX_MACKITY_FRAMES 32

struct fx_mackity_ch {
    float ia;                  /* high-pass in (13 Hz), one-pole state */
    float a1, a2;              /* biquad A, transposed direct form 2 */
    float b1, b2;              /* biquad B, transposed direct form 2 */
    float ib;                  /* high-pass out (2 Hz), one-pole state */
};

struct fx_mackity {
    float k[11];               /* the filter and curve constants, set by fx_mackity_init (read from memory
                                  in the loop, which selcc pairs with arithmetic; immediates it cannot) */
    float trim_t, pad_t;       /* targets, set by fx_mackity_set: gain into the clip, output level */
    float trim, pad;           /* the running values at the end of the last block, gliding to the targets */
    int seeded;                /* 0 after init: the first block starts on the targets */
    struct fx_mackity_ch ch[2];
};

/* Defaults: TRIM 13 (0 dB), PAD 127 (0 dB), all state clear. */
void fx_mackity_init(struct fx_mackity *s);

/* index 0 TRIM, 1 PAD (the Octatrack module's knobs A and B); 2-11 are ignored.
 * value 0..127 like a Digitakt II knob (clamped). */
void fx_mackity_set(struct fx_mackity *s, int index, int value);

/* One 32-sample stereo block in place, 48 kHz. */
void fx_mackity(float *bus, struct fx_mackity *s);

#endif
