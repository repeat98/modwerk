/* SPDX-License-Identifier: MIT
 * FET76 for the Digitakt II sound chip: see fx_fet76.h for the values and the calls. Copyright (c) 2026 Sam Banks
 * (octabam, MIT); the FET76 design is MaMarko's (Marko Brajkovic), written with Claude (Anthropic) in octabam. This
 * port follows sdk/octatrack/modules/fet76/fet76_ref.py (class FET76, the circuit in floats) in 32-bit float instead
 * of the Octatrack's 24-bit fixed point, and is under the same licence.
 *
 * Per sample, both channels share one gain (the stereo link):
 *   a = x GIN, limited at +-32 (the Octatrack's 30 dB of headroom)     A = max(|aL|, |aR|)
 *   C27 and C22 share their charge:  d = uA - uB;  uA -= d KXA;  uB += d KXB - uB kr      (kr: REL)
 *   the diode charges C27 when S A G0 - T > uA (G0 = 1 / (1 + uA)), the loop closed inside the sample and
 *   linearised at uA:  lam = ka S A / ((1 + uA)^2 + ka S A),
 *                      u' = (1 - lam)((1 - ka) uA - ka T) + lam (1 + 2 uA),
 *   limited to the side chain's rail (1 - ka) uA + ka EMAX, and never below uA                 (ka: ATK)
 *   G = 1 / (1 + uA);  the FET's residue e = eps uA G^3 a^2 less its 8 Hz mean;  v = a G + e - mean
 *   y = c - 0.02 c^3 with c = v GOUT limited at +-1 (the class-A output stage);  out = y MIX + x (1 - MIX)
 * The charge test is the model's multiplied through by 1 + uA (> 0), and both quotients are reciprocals by Newton's
 * method from a bit-pattern seed: no divide and no library call in the loop. The test is a select, not a branch, so
 * every sample costs the same (the dearest case is the only case).
 *
 * Once a block: the values are decoded from the row (tables at FX_FET76_FS, a fraction interpolating between two
 * knob values), and the states are tidied: below 2^-50 set to zero (silence ends in exact silence; nothing reaches
 * the subnormals), out of their range (a NaN or infinity reached the bus) reset. */
#include "fx_fet76.h"
#include "fx_fet76_consts.h"

#define N FX_FET76_FRAMES
#define WORD_MAX (127 << 8)

/* LIMIT(v, a) is v limited to +-a; ABS the magnitude. selcc makes __builtin_clipf and __builtin_copysignf the chip's
 * CLIP and COPYSIGN; the host's fminf/fmaxf give the same value for every number. */
#ifdef __SELACHE__
#define LIMIT(v, a) __builtin_clipf((v), (a))
#define ABS(v) __builtin_copysignf((v), 1.0f)
#else
#define LIMIT(v, a) __builtin_fmaxf(-(a), __builtin_fminf((a), (v)))
#define ABS(v) __builtin_fabsf(v)
#endif

union ft_bits { float f; uint32_t u; };

/* 1 / x for x >= 1: the bit pattern's seed (within 12.5 %) and three Newton steps (within 1e-7, then rounding). */
static inline float ft_rcp(float x)
{
    union ft_bits c;
    c.f = x;
    c.u = 0x7ef311c3u - c.u;
    float y = c.f;
    y = y * (2.0f - x * y);
    y = y * (2.0f - x * y);
    return y * (2.0f - x * y);
}

static const int32_t ft_defaults[16] = { 64 << 8, 64 << 8, 100 << 8, 64 << 8, 77 << 8, 127 << 8, 0 };

/* A table at a word: t[v] + f (t[v + 1] - t[v]), f the word's fraction / 256. */
#pragma section("seg_l2_swco")
static float ft_at(const float *t, int32_t w)
{
    w = w < 0 ? 0 : w > WORD_MAX ? WORD_MAX : w;
    const int32_t v = w >> 8, f = w & 255;
    const float t0 = t[v];
    return t0 + (float)f * (1.0f / 256.0f) * (t[v + 1] - t0);
}

#pragma section("seg_l2_swco")
static int32_t ft_value(int32_t w)
{
    return w < 0 ? 0 : w > WORD_MAX ? 127 : w >> 8;
}

#pragma section("seg_l2_swco")
void fx_fet76_init(struct fx_fet76 *s, const int32_t *params)
{
    (void)params;               /* the values are read every block */
    s->ua = 0.0f;
    s->ub = 0.0f;
    s->ml = 0.0f;
    s->mr = 0.0f;
}

#pragma section("seg_l2_swco")
void fx_fet76(float *bus, struct fx_fet76 *s, const int32_t *params)
{
    const int32_t *p = params ? params : ft_defaults;

    /* The values. RATI and REV: the record's zones (value x count / 128), the fraction ignored. ATK 0 is OFF: no
     * charge (S = 0 never passes the test); its time constant is ATK 1's, as the Octatrack's is. */
    const int32_t z = (ft_value(p[4]) * 5) >> 7, all = z == 4;
    const float gin = ft_at(FT_GAIN, p[0]);
    const float gout = ft_at(FT_GAIN, p[1]);
    const float ka = ft_at(all ? FT_KA_ALL : FT_KA, p[2]);
    const float kr = ft_at(FT_KR, p[3]);
    const float S = ft_value(p[2]) ? FT_S[z] : 0.0f;
    const float T = FT_T[z];
    const float ed = FT_ED[(ft_value(p[6]) * 2) >> 7][all];
    const int32_t mw = p[5] < 0 ? 0 : p[5];
    const float mix = mw >= WORD_MAX ? 1.0f : (float)mw * (1.0f / 32512.0f);
    const float dry = 1.0f - mix;
    const float oma = 1.0f - ka, kat = ka * T, kae = ka * FT_EMAX;

    float ua = s->ua, ub = s->ub, ml = s->ml, mr = s->mr;
    float *xl = bus, *xr = bus + N;
    for (int i = 0; i < N; ++i) {
        const float xa = xl[i], xb = xr[i];
        const float al = LIMIT(xa * gin, FT_IN_LIMIT), ar = LIMIT(xb * gin, FT_IN_LIMIT);
        const float pl = ABS(al), pr = ABS(ar);
        const float a = pl > pr ? pl : pr;
        /* C27 <-> C22, C22 released */
        const float d = ua - ub;
        ua = ua - d * FT_KXA;
        ub = ub + (d * FT_KXB - ub * kr);
        /* the diode: charge when S A > (uA + T)(1 + uA) */
        const float opu = 1.0f + ua;
        const float sa = S * a;
        const float ksa = ka * sa;
        const float lam = ksa * ft_rcp(opu * opu + ksa);
        float u = (1.0f - lam) * (oma * ua - kat) + lam * (1.0f + 2.0f * ua);
        const float rail = oma * ua + kae;
        u = u < rail ? u : rail;
        u = u > ua ? u : ua;
        ua = sa > (ua + T) * opu ? u : ua;
        /* the gain cell and the FET's residue */
        const float g = ft_rcp(1.0f + ua);
        const float dist = ed * ua * g * g * g;
        const float el = dist * al * al, er = dist * ar * ar;
        ml = ml + (el - ml) * FT_KDC;
        mr = mr + (er - mr) * FT_KDC;
        /* OUTPUT and the class-A stage, MIX */
        const float cl = LIMIT((al * g + el - ml) * gout, 1.0f);
        const float cr = LIMIT((ar * g + er - mr) * gout, 1.0f);
        const float yl = cl - 0.02f * (cl * (cl * cl));
        const float yr = cr - 0.02f * (cr * (cr * cr));
        xl[i] = yl * mix + xa * dry;
        xr[i] = yr * mix + xb * dry;
    }

    /* In range, or reset (written so that a NaN fails every test); then below 2^-50 is zero. */
    if (!(ua >= 0.0f && ua <= 8.0f && ub >= 0.0f && ub <= 8.0f && ABS(ml) < 64.0f && ABS(mr) < 64.0f))
        ua = ub = ml = mr = 0.0f;
    if (ua < 8.8817842e-16f) ua = 0.0f;
    if (ub < 8.8817842e-16f) ub = 0.0f;
    if (ABS(ml) < 8.8817842e-16f) ml = 0.0f;
    if (ABS(mr) < 8.8817842e-16f) mr = 0.0f;
    s->ua = ua;
    s->ub = ub;
    s->ml = ml;
    s->mr = mr;
}
