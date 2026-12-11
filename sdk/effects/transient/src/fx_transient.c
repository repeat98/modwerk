/* SPDX-License-Identifier: MIT
 * TRANSIENT for the Digitakt II sound chip. See fx_transient.h.
 * TRANSIENT was written by Ignorato in the octabam project (Sam Banks' SDK, Copyright (c) 2026 Sam Banks, MIT);
 * this C port is under the same MIT License (LICENSE beside src/, the Octatrack module's).
 *
 * The law (DESIGN.md of the Octatrack module, in float):
 *   d   = max(|L|, |R|)
 *   pk  = max(d, pk * r, 2^-16)           instant attack, 10 ms release, -96 dBFS floor
 *   v   = log2(pk)                        bits
 *   F  += c * (v - F)   c = 0.5 ms up, 50 ms down
 *   S  += c * (v - S)   c = TIME up, 50 ms down;   S = max(S, F - 2)
 *   H  += c * (v - H)   c = 0.5 ms up, 500 ms down; on a new hit (v > F + 0.5), H = min(H, v - 0.5)
 *   g   = clamp(ATCK * max(F - S, 0) + SUST * max(H - max(F, v - 0.5), 0), -2, +2)
 *   out = x + MIX * (x * 2^g * trim - x)
 *
 * Two rearrangements that give the same v (to float rounding):
 * - The detector runs on squares: pk2 = max(L^2, R^2, pk2 * r^2, 2^-32) and v = log2(pk2) / 2.
 *   max(|L|, |R|)^2 = max(L^2, R^2), so no absolute values are needed.
 * - The reference floors after the peak detector, max(pk, 2^-16); here the floor is kept in
 *   the state itself: max(d, max(pk, fl) * r, fl) = max(d, pk * r, fl) for every input, and
 *   the state never goes denormal.
 *
 * No divide, no library call, no table, no inline asm: log2 and 2^x are polynomials on the
 * float's mantissa and the constants are immediates, so the code links into the base's
 * insert code range with nothing else.
 */
#include "fx_transient.h"

#define FRAMES 32

#ifndef FX_TRANSIENT_FS
#define FX_TRANSIENT_FS 48000
#endif

/* One-pole coefficients 1 - exp(-1 / (fs * ms / 1000)), and the squared peak release
 * exp(-2 / (fs * 10 ms)), computed in float64 and rounded to float. */
#if FX_TRANSIENT_FS == 44100
#define C_0_5MS   0.044338468f       /* 0.5 ms */
#define C_50MS    0.00045341192f     /* 50 ms */
#define C_500MS   4.5350447e-05f     /* 500 ms */
#define PEAK_R2   0.99547511f        /* (10 ms release)^2 */
#define INV_5MS   0.0045351475f      /* 1 / (fs * 5 ms) */
#elif FX_TRANSIENT_FS == 48000
#define C_0_5MS   0.040810544f
#define C_50MS    0.00041657986f
#define C_500MS   4.1665800e-05f
#define PEAK_R2   0.99584198f
#define INV_5MS   0.0041666669f
#else
#error "FX_TRANSIENT_FS: 48000 or 44100"
#endif

#define FLOOR2    2.3283064365386963e-10f   /* (2^-16)^2 = 2^-32: -96 dBFS */
#define LAG_BITS  2.0f               /* S may lag F by at most the gain clamp */
#define ONSET     0.5f               /* a new hit: v more than 0.5 bit (3 dB) above F */
#define RANGE     2.0f               /* gain clamp, +-2 bits = +-12 dB */

union fx_transient_bits { float f; int i; };

/* max and min as a compare and a conditional move. selcc's __builtin_fmaxf keeps fmaxf's NaN
 * rule and costs five instructions. Nothing in the loop is NaN unless the bus is, and a NaN
 * sample then leaves the detector state alone (a compare with NaN is false). */
#define FX_MAX(a, b) ((a) > (b) ? (a) : (b))
#define FX_MIN(a, b) ((a) < (b) ? (a) : (b))

/* x clamped to [-c, c] (c > 0): selcc has the chip's CLIP instruction for it. */
#ifdef __SELACHE__
#define FX_CLIP(x, c) __builtin_clipf((x), (c))
#else
static inline float fx_transient_clip(float x, float c)
{
    float y = FX_MAX(x, -c);
    return FX_MIN(y, c);
}
#define FX_CLIP(x, c) fx_transient_clip((x), (c))
#endif

/* log2(x) for a positive normal float: the exponent, plus a degree-5 polynomial for
 * log2(m), m in [1, 2), with p(1) = 0 exactly (max error 2.5e-5 bits). The exponent becomes
 * a float without an int-to-float conversion (five instructions in selcc): 2^23 + the biased
 * exponent, exact, minus 2^23 + 127. */
#pragma section("seg_l2_swco")
static inline float fx_transient_log2(float x)
{
    union fx_transient_bits u, k;
    u.f = x;
    k.i = (u.i >> 23) | 0x4b000000;
    float e = k.f - 8388735.0f;
    u.i = (u.i & 0x007fffff) | 0x3f800000;
    float t = u.f - 1.0f;
    float p = 4.214268923e-02f;
    p = p * t - 1.857276112e-01f;
    p = p * t + 4.084714055e-01f;
    p = p * t - 7.064912319e-01f;
    p = p * t + 1.441609383e+00f;
    return p * t + e;
}

/* 2^f for f in [0, 1): a degree-4 polynomial, p(0) = 1 exactly (max relative error 4.4e-6). */
#pragma section("seg_l2_swco")
static inline float fx_transient_exp2_frac(float f)
{
    float p = 1.345537044e-02f;
    p = p * f + 5.213788897e-02f;
    p = p * f + 2.413819283e-01f;
    p = p * f + 6.930165291e-01f;
    return p * f + 1.0f;
}

/* 2^n for an integer n in -126..127, built in the exponent field. */
#pragma section("seg_l2_swco")
static inline float fx_transient_pow2i(int n)
{
    union fx_transient_bits u;
    u.i = (n + 127) << 23;
    return u.f;
}

/* 2^y for any y in about -100..100 (used by _set only). */
#pragma section("seg_l2_swco")
static float fx_transient_exp2(float y)
{
    int n = (int)y;
    if ((float)n > y)
        n -= 1;
    return fx_transient_exp2_frac(y - (float)n) * fx_transient_pow2i(n);
}

#pragma section("seg_l2_swco")
void fx_transient_set(struct fx_transient *s, int index, int value)
{
    if (value < 0)
        value = 0;
    if (value > 127)
        value = 127;
    float b = (float)(value - 64) * 0.015625f;      /* bipolar: (value - 64) / 64 */
    switch (index) {
    case 0:
        s->atck = b;
        break;
    case 1:
        s->sust = b;
        break;
    case 2: {
        /* TIME: tau = 5 ms * 10^(value / 127); x = 1 / (fs * tau);
         * c = 1 - exp(-x) = x - x^2/2 + x^3/6 - x^4/24 (x <= 0.0046: exact to float). */
        float x = INV_5MS * fx_transient_exp2((float)value * -0.026156913f);   /* 10^(-v/127) */
        s->cs_up = x * (1.0f - x * (0.5f - x * (0.16666667f - x * 0.041666668f)));
        break;
    }
    case 3:
        s->trim = fx_transient_exp2(2.0f * b);      /* exactly 1.0 at 64 */
        break;
    case 4:
        s->mix = value >= 127 ? 1.0f : (float)value * 0.0078125f;   /* value / 128 */
        break;
    default:
        break;                                      /* 5..11 unused */
    }
}

#pragma section("seg_l2_swco")
void fx_transient_init(struct fx_transient *s)
{
    s->pk2 = FLOOR2;
    s->f = -16.0f;
    s->s = -16.0f;
    s->h = -16.0f;
    s->spare = 0.0f;
    fx_transient_set(s, 0, 64);
    fx_transient_set(s, 1, 64);
    fx_transient_set(s, 2, 40);
    fx_transient_set(s, 3, 64);
    fx_transient_set(s, 4, 127);
}

#pragma section("seg_l2_swco")
void fx_transient(float *bus, struct fx_transient *s)
{
    const float atck = s->atck, sust = s->sust, cs_up = s->cs_up;
    const float gt = s->trim, mix = s->mix;
    float pk2 = s->pk2, f = s->f, sl = s->s, h = s->h;
    float *right = bus + FRAMES;

    for (int i = 0; i < FRAMES; ++i) {
        float l = bus[i], r = right[i];
        /* detector on squares: stereo-linked peak, instant attack, 10 ms release, floored */
        float l2 = l * l, r2 = r * r;
        float d2 = FX_MAX(l2, r2);
        float dec = pk2 * PEAK_R2;
        pk2 = FX_MAX(d2, dec);
        pk2 = FX_MAX(pk2, FLOOR2);
        float v = 0.5f * fx_transient_log2(pk2);

        /* three asymmetric followers on v */
        f += (v > f ? C_0_5MS : C_50MS) * (v - f);
        sl += (v > sl ? cs_up : C_50MS) * (v - sl);
        float lag = f - LAG_BITS;
        sl = FX_MAX(sl, lag);
        h += (v > h ? C_0_5MS : C_500MS) * (v - h);
        float von = v - ONSET;
        float hc = FX_MIN(h, von);
        h = v > f + ONSET ? hc : h;

        /* shape signals and the gain in bits */
        float atk = FX_MAX(f - sl, 0.0f);
        float top = FX_MAX(f, von);
        float sus = FX_MAX(h - top, 0.0f);
        float g = FX_CLIP(atck * atk + sust * sus, RANGE);

        /* 2^g: t = g + 2 in [0, 4]; n = trunc(t), its float exact as (2^23 + n) - 2^23 */
        float t = g + RANGE;
        union fx_transient_bits k, p2;
        int n = (int)t;
        k.i = n | 0x4b000000;
        p2.i = (n + 125) << 23;                 /* 2^(n - 2) */
        float gain = fx_transient_exp2_frac(t - (k.f - 8388608.0f)) * p2.f * gt;

        bus[i] = l + mix * (l * gain - l);
        right[i] = r + mix * (r * gain - r);
    }
    s->pk2 = pk2;
    s->f = f;
    s->s = sl;
    s->h = h;
}
