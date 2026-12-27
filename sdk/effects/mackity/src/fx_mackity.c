/* SPDX-License-Identifier: MIT
 * MACKITY for the Digitakt II sound chip (ADSP-21569 SHARC+), in C.
 * Copyright (c) 2018 Chris Johnson (Airwindows), MIT; C port for Modwerk, same terms (see LICENSE, as
 * sdk/octatrack/modules/mackity). Upstream: airwindows/airwindows e718c9bcfcdd736deeddb08bffe6bce2aa8e0eea,
 * plugins/LinuxVST/src/Mackity/MackityProc.cpp.
 *
 * Per channel, as upstream: one-pole high-pass (13 Hz), IN TRIM, 19.16 kHz low-pass biquad (Q 0.4317),
 * clip at full scale, v - 0.1768 v^5, 19.16 kHz low-pass biquad (Q 1.1582), one-pole high-pass (2 Hz),
 * OUT PAD. The specification is the Octatrack module's reference.py: float_mackity (upstream's loop) and
 * the knob law and glide of its Model:
 *   TRIM k: gain (k/13)^2, upstream's (10 A)^2 with A = k/130; 13 is 0 dB, 127 is +39.6 dB, 0 is silence.
 *   PAD k:  output level k/128, 127 exactly 1.
 *   Both glide with the Model's time constant (1/64 a sample at 44.1 kHz, 1.45 ms) and snap onto their
 *   target at the start of a block once within the Model's 64 LSB; the first block after init starts on
 *   the targets. Here the glide is exact at every block boundary and linear within the block (the Model
 *   steps it per sample): at most 2.1 % of the step left at the block's start apart, never at rest. It
 *   saves 12 % of the call in L2 and 20 % in L1 against the per-sample glide (variants/v10_exactglide.c).
 *
 * 48 kHz: the constants come from upstream's own sample-rate formulas (gen_constants.py): the one-pole
 * amounts divided by overallscale = fs/44100, the biquads at 19160/fs, the glide at the same 1.45 ms.
 * Float, as upstream: no quarter scale, no +6 dBFS limit before the trim and no limit on the output (the
 * Octatrack's 24-bit fixed point needed them). Upstream's float dither and denormal noise are left out;
 * instead every state is flushed to zero once a block when it falls under 1e-30, so silence in ends in
 * exact silence out on any FPU (the SHARC also flushes denormals itself).
 *
 * The biquads are transposed direct form 2 (upstream: direct form 1; the same filter, two states instead
 * of four). The trim comes after biquad A, as in the Model (mackity.asm): both are linear, so it is the
 * same while the trim holds still, and the biquad's zero at Nyquist cancels before the +39.6 dB gain
 * instead of after it. The block runs in two passes over the bus, left and right together in each:
 * (1) high-pass in, biquad A, trim, clip and curve, (2) biquad B, high-pass out, pad. Fewer live values per loop is what
 * keeps selcc from spilling; the constants sit in the struct because selcc pairs a memory read with
 * arithmetic in one instruction but spends an instruction on every immediate.
 *
 * FX_MACKITY_FULL_SCALE: the bus value that is 0 dBFS (default 1.0). It is folded into the trim and pad
 * gains, so the clip sits at full scale whatever the bus's scale, at no cost per sample.
 * No divide, no library call, no inline asm and no static data: the insert links on its own. */
#include "fx_mackity.h"

#ifndef FX_MACKITY_RATE
#define FX_MACKITY_RATE 48000
#endif
#ifndef FX_MACKITY_FULL_SCALE
#define FX_MACKITY_FULL_SCALE 1.0f
#endif

/* gen_constants.py 48000 44100 */
#if FX_MACKITY_RATE == 48000
#define MK_IIR_A  1.709671575e-03f  /* 13 Hz one-pole high-pass in */
#define MK_IIR_B  2.641369356e-04f  /* 2 Hz one-pole high-pass out */
#define MK_A_B0   5.356611013e-01f  /* biquad A b0 = b2 (19.16 kHz, Q 0.4317) */
#define MK_A_B1   1.071322203e+00f  /* biquad A b1 */
#define MK_A_NA1  -9.561939240e-01f /* biquad A -a1 */
#define MK_A_NA2  -1.864504069e-01f /* biquad A -a2 */
#define MK_B_B0   7.191677690e-01f  /* biquad B b0 = b2 (19.16 kHz, Q 1.1582) */
#define MK_B_B1   1.438335538e+00f  /* biquad B b1 */
#define MK_B_NA1  -1.283766747e+00f /* biquad B -a1 */
#define MK_B_NA2  -5.929044485e-01f /* biquad B -a2 */
#define MK_GLIDE32 6.293915510e-01f  /* what is left of a knob step after a block: (1 - glide)^32 */
#elif FX_MACKITY_RATE == 44100
#define MK_IIR_A  1.860867022e-03f  /* 13 Hz one-pole high-pass in */
#define MK_IIR_B  2.874959901e-04f  /* 2 Hz one-pole high-pass out */
#define MK_A_B0   6.547144651e-01f  /* biquad A b0 = b2 (19.16 kHz, Q 0.4317) */
#define MK_A_B1   1.309428930e+00f  /* biquad A b1 */
#define MK_A_NA1  -1.252321243e+00f /* biquad A -a1 */
#define MK_A_NA2  -3.665366769e-01f /* biquad A -a2 */
#define MK_B_B0   8.170472980e-01f  /* biquad B b0 = b2 (19.16 kHz, Q 1.1582) */
#define MK_B_B1   1.634094596e+00f  /* biquad B b1 */
#define MK_B_NA1  -1.562827349e+00f /* biquad B -a1 */
#define MK_B_NA2  -7.053619027e-01f /* biquad B -a2 */
#define MK_GLIDE32 6.041411757e-01f  /* what is left of a knob step after a block: (1 - glide)^32 */
#else
#error "FX_MACKITY_RATE: run gen_constants.py for this rate"
#endif

#define MK_CURVE  0.1768f
#define MK_FS     (FX_MACKITY_FULL_SCALE)
/* The Octatrack's snap: 64 LSB of its trim word (gain/128) and of its pad word (pad/2). */
#define MK_SNAP_TRIM (9.765625e-04f / MK_FS)
#define MK_SNAP_PAD  (1.52587890625e-05f * MK_FS)
#define MK_TINY   1e-30f
/* 1/169 in float: 169 * it rounds to exactly 1.0f, and k*k times it is within 1 ulp of k*k/169 for every
 * k (no divide: the insert links without the library's ___fdiv). */
#define MK_TRIM_K (5.91715984e-03f / MK_FS)

/* s->k[]: the order the loops read them in */
enum { K_IIR_A, K_A_B0, K_A_B1, K_A_NA1, K_A_NA2, K_CURVE, K_B_B0, K_B_B1, K_B_NA1, K_B_NA2, K_IIR_B };

#define MK_ABS(v)   __builtin_fmaxf((v), -(v))
#define MK_FLUSH(v) ((v) = MK_ABS(v) < MK_TINY ? 0.0f : (v))

#pragma section("seg_l2_swco")
void fx_mackity_init(struct fx_mackity *s)
{
    s->k[K_IIR_A] = MK_IIR_A;
    s->k[K_A_B0] = MK_A_B0;
    s->k[K_A_B1] = MK_A_B1;
    s->k[K_A_NA1] = MK_A_NA1;
    s->k[K_A_NA2] = MK_A_NA2;
    s->k[K_CURVE] = MK_CURVE;
    s->k[K_B_B0] = MK_B_B0;
    s->k[K_B_B1] = MK_B_B1;
    s->k[K_B_NA1] = MK_B_NA1;
    s->k[K_B_NA2] = MK_B_NA2;
    s->k[K_IIR_B] = MK_IIR_B;
    s->trim_t = s->trim = 1.0f / MK_FS;
    s->pad_t = s->pad = MK_FS;
    s->seeded = 0;
    for (int c = 0; c < 2; ++c) {
        struct fx_mackity_ch *h = &s->ch[c];
        h->ia = h->a1 = h->a2 = h->b1 = h->b2 = h->ib = 0.0f;
    }
}

#pragma section("seg_l2_swco")
void fx_mackity_set(struct fx_mackity *s, int index, int value)
{
    if (value < 0)
        value = 0;
    if (value > 127)
        value = 127;
    float v = (float)value;
    if (index == 0)
        s->trim_t = v * v * MK_TRIM_K;                     /* (k/13)^2: 13 is exactly 1 */
    else if (index == 1)
        s->pad_t = (value >= 127 ? 1.0f : v * 0.0078125f) * MK_FS;
}

#pragma section("seg_l2_swco")
void fx_mackity(float *bus, struct fx_mackity *s)
{
    const float trim_t = s->trim_t, pad_t = s->pad_t;
    float g = s->trim, p = s->pad;
    if (!s->seeded) {
        g = trim_t;
        p = pad_t;
        s->seeded = 1;
    }
    if (MK_ABS(trim_t - g) < MK_SNAP_TRIM)
        g = trim_t;
    if (MK_ABS(pad_t - p) < MK_SNAP_PAD)
        p = pad_t;
    /* the glide: exact one-pole values at the block's ends, linear between them */
    const float g_end = trim_t + (g - trim_t) * MK_GLIDE32, p_end = pad_t + (p - pad_t) * MK_GLIDE32;
    const float dg = (g_end - g) * 0.03125f, dp = (p_end - p) * 0.03125f;

    struct fx_mackity_ch *hl = &s->ch[0], *hr = &s->ch[1];
    float *xl = bus, *xr = bus + FX_MACKITY_FRAMES;
    const float *k = s->k;
    {   /* high-pass in, biquad A, trim, clip and curve */
        float ial = hl->ia, a1l = hl->a1, a2l = hl->a2;
        float iar = hr->ia, a1r = hr->a1, a2r = hr->a2;
        for (int i = 0; i < FX_MACKITY_FRAMES; ++i) {
            g += dg;
            float vl = xl[i], vr = xr[i];
            ial += k[K_IIR_A] * (vl - ial);
            iar += k[K_IIR_A] * (vr - iar);
            vl -= ial;
            vr -= iar;
            float kl = k[K_A_B0] * vl, kr = k[K_A_B0] * vr;
            float ol = kl + a1l, or_ = kr + a1r;
            a1l = k[K_A_B1] * vl + k[K_A_NA1] * ol + a2l;
            a1r = k[K_A_B1] * vr + k[K_A_NA1] * or_ + a2r;
            a2l = kl + k[K_A_NA2] * ol;
            a2r = kr + k[K_A_NA2] * or_;
            ol *= g;
            or_ *= g;
            vl = ol > 1.0f ? 1.0f : ol;
            vr = or_ > 1.0f ? 1.0f : or_;
            vl = vl < -1.0f ? -1.0f : vl;
            vr = vr < -1.0f ? -1.0f : vr;
            float ql = vl * vl, qr = vr * vr;
            xl[i] = vl - k[K_CURVE] * (ql * ql) * vl;
            xr[i] = vr - k[K_CURVE] * (qr * qr) * vr;
        }
        MK_FLUSH(ial); MK_FLUSH(a1l); MK_FLUSH(a2l);
        MK_FLUSH(iar); MK_FLUSH(a1r); MK_FLUSH(a2r);
        hl->ia = ial; hl->a1 = a1l; hl->a2 = a2l;
        hr->ia = iar; hr->a1 = a1r; hr->a2 = a2r;
    }
    {   /* biquad B, high-pass out, pad */
        float b1l = hl->b1, b2l = hl->b2, ibl = hl->ib;
        float b1r = hr->b1, b2r = hr->b2, ibr = hr->ib;
        for (int i = 0; i < FX_MACKITY_FRAMES; ++i) {
            p += dp;
            float vl = xl[i], vr = xr[i];
            float kl = k[K_B_B0] * vl, kr = k[K_B_B0] * vr;
            float ol = kl + b1l, or_ = kr + b1r;
            b1l = k[K_B_B1] * vl + k[K_B_NA1] * ol + b2l;
            b1r = k[K_B_B1] * vr + k[K_B_NA1] * or_ + b2r;
            b2l = kl + k[K_B_NA2] * ol;
            b2r = kr + k[K_B_NA2] * or_;
            ibl += k[K_IIR_B] * (ol - ibl);
            ibr += k[K_IIR_B] * (or_ - ibr);
            xl[i] = (ol - ibl) * p;
            xr[i] = (or_ - ibr) * p;
        }
        MK_FLUSH(b1l); MK_FLUSH(b2l); MK_FLUSH(ibl);
        MK_FLUSH(b1r); MK_FLUSH(b2r); MK_FLUSH(ibr);
        hl->b1 = b1l; hl->b2 = b2l; hl->ib = ibl;
        hr->b1 = b1r; hr->b2 = b2r; hr->ib = ibr;
    }
    s->trim = g_end;
    s->pad = p_end;
}
