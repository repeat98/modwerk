/* SPDX-License-Identifier: MIT
 * VCA160 for the Digitakt II sound chip: see fx_vca160.h for the values, the calls and the state.
 * VCA160 is MaMarko's (braikomarko-hub), from octabam modules/vca160 (MIT, (c) 2026 Sam Banks); this port follows
 * the Octatrack module's float model (vca160_ref.py, VCA160) and tests/vca160_dt2.py, under the same licence.
 *
 * A sample, in bits (a bit of mean square is 3.01 dB, a bit of gain 6.02 dB):
 *   ms   = (L^2 + R^2) / 2, capped at 2^20, 0 below 2^-60
 *   S   += alpha (ms - S)                                 one pole, tau 34.7 ms at any sample rate
 *   over = log2(max(S, 2^-23)) - T
 *   oe   = HARD: max(over, 0); OVER: over past W/2, else d^2 / (2W), d = over + W/2 held to [0, W] (W = 10 dB)
 *   g    = 2^(OUT - (k / 2) oe), held to -96..+24 dB
 *   out  = x (MIX g + 1 - MIX), one g for both channels
 * T, k / 2, OUT, MIX move in a straight line over the block to the block's values. HARD is OVER with W = 0, so one
 * loop serves both knees and nothing in it branches on a value.
 *
 * No divide, no library call, no table, no inline asm: log2 and 2^x are polynomials on the float's bits
 * (fx_vca160_consts.h, fitted by tests/gen_consts.py), the int-to-float conversion of the exponent is a bit trick,
 * every limit is a compare or the chip's CLIP.
 */
#include "fx_vca160.h"
#include "fx_vca160_consts.h"

#define N FX_VCA160_FRAMES

union fx_vca160_bits { float f; int32_t i; };

/* CLIP(x, c): x held to [-c, c], c >= 0. selcc has the chip's CLIP for it; its fminf and fmaxf keep C's NaN rules
 * and cost five instructions each. */
#ifdef __SELACHE__
#define CLIP(x, c) __builtin_clipf((x), (c))
#else
static inline float fx_vca160_clip(float x, float c)
{
    float y = x > -c ? x : -c;
    return y < c ? y : c;
}
#define CLIP(x, c) fx_vca160_clip((x), (c))
#endif

struct fx_vca160_values { float tb, kh, oa, mx, dr; int32_t soft; };

static inline float fx_vca160_value(int32_t w)
{
    w = w < 0 ? 0 : w > 32767 ? 32767 : w;
    return (float)w * (1.0f / 256.0f);
}

/* A row's values: the threshold in bits of mean square, k / 2, OUT in bits of gain plus 16, MIX, 1 - MIX, KNEE. */
#pragma section("seg_l2_swco")
static void fx_vca160_values(const int32_t *w, struct fx_vca160_values *v)
{
    float x = fx_vca160_value(w[0]);
    x = x < 127.0f ? x : 127.0f;
    v->tb = VC_TH_LO + VC_TH_SPAN * x;
    x = fx_vca160_value(w[1]);
    x = x < 127.0f ? x : 127.0f;
    v->kh = x <= 100.0f ? VC_K_LO * x : 0.5f + VC_K_HI * (x - 100.0f);
    x = fx_vca160_value(w[2]);
    v->oa = 16.0f + (x - 64.0f) * VC_OUT_STEP;
    x = fx_vca160_value(w[4]);
    v->mx = x >= 127.0f ? 1.0f : x * (1.0f / 128.0f);
    v->dr = 1.0f - v->mx;
    int32_t k = w[6] < 0 ? 0 : w[6];
    v->soft = (k >> 8) >= 64;
}

#pragma section("seg_l2_swco")
void fx_vca160_init(struct fx_vca160 *s, const int32_t *params)
{
    struct fx_vca160_values v;
    s->s = 0.0f;
    /* The defaults, as words: THRS 96, RATI 50, OUT 64, (KEY), MIX 127, (unused), KNEE HARD. No table: the
     * code needs no data section. */
    s->word[0] = 96 << 8; s->word[1] = 50 << 8; s->word[2] = 64 << 8; s->word[3] = 0;
    s->word[4] = 127 << 8; s->word[5] = 0; s->word[6] = 0;
    fx_vca160_values(params ? params : s->word, &v);
    s->tb = v.tb; s->kh = v.kh; s->oa = v.oa; s->mx = v.mx; s->dr = v.dr;
    s->soft = v.soft;
    s->seeded = 1;
}

#pragma section("seg_l2_swco")
void fx_vca160_set(struct fx_vca160 *s, int index, int value)
{
    if (index < 0 || index > 6)
        return;
    value = value < 0 ? 0 : value > 127 ? 127 : value;
    s->word[index] = value << 8;
}

#pragma section("seg_l2_swco")
void fx_vca160(float *bus, struct fx_vca160 *s, const int32_t *params)
{
    struct fx_vca160_values v;
    fx_vca160_values(params ? params : s->word, &v);
    if (!s->seeded) {
        s->tb = v.tb; s->kh = v.kh; s->oa = v.oa; s->mx = v.mx; s->dr = v.dr;
        s->seeded = 1;
    }
    /* The block's lines: from the last block's values to this one's, reached on the last frame. */
    const float step = 1.0f / 32.0f;              /* N */
    const float dtb = (v.tb - s->tb) * step, dkh = (v.kh - s->kh) * step, doa = (v.oa - s->oa) * step;
    const float dmx = (v.mx - s->mx) * step, ddr = (v.dr - s->dr) * step;
    float tb = s->tb, kh = s->kh, oa = s->oa, mx = s->mx, dr = s->dr;
    /* HARD is the soft knee with W = 0: d is 0, so over > 0 ? over : 0. */
    const float w2 = v.soft ? VC_KNEE_HALF : 0.0f, iw = v.soft ? VC_KNEE_INV : 0.0f;
    float sd = s->s;
    float *xl = bus, *xr = bus + N;

    for (int i = 0; i < N; ++i) {
        const float l = xl[i], r = xr[i];
        tb += dtb; kh += dkh; oa += doa; mx += dmx; dr += ddr;

        /* The detector. A NaN or inf reads as the cap (a compare with NaN is false), so S stays finite. */
        float ms = 0.5f * (l * l + r * r);
        ms = ms < VC_MS_CAP ? ms : VC_MS_CAP;
        ms = ms > VC_TINY ? ms : 0.0f;
        sd += VC_ALPHA * (ms - sd);

        /* log2 of the floored state: the exponent (2^23 + the biased exponent, exact, less 2^23 + 127) plus the
         * mantissa's polynomial. */
        union fx_vca160_bits u, k;
        u.f = sd > VC_FLOOR ? sd : VC_FLOOR;
        k.i = (u.i >> 23) | 0x4b000000;
        const float e = k.f - 8388735.0f;
        u.i = (u.i & 0x007fffff) | 0x3f800000;
        const float t = u.f - 1.0f;
        float p = VC_L5;
        p = p * t + VC_L4;
        p = p * t + VC_L3;
        p = p * t + VC_L2;
        p = p * t + VC_L1;
        const float over = p * t + e - tb;

        /* The knee, then the gain in bits plus 16, held to -96..+24 dB (0.05..19.99). */
        const float d = w2 + CLIP(over, w2);
        const float soft = d * d * iw;
        const float oe = over > w2 ? over : soft;
        const float ga = VC_G_MID + CLIP((oa - kh * oe) - VC_G_MID, VC_G_HALF);

        /* 2^(ga - 16): n = trunc(ga) (ga > 0), its float exact as (2^23 + n) - 2^23; 2^(n - 16) in the exponent. */
        union fx_vca160_bits kn, p2;
        const int32_t n = (int32_t)ga;
        kn.i = n | 0x4b000000;
        const float f = ga - (kn.f - 8388608.0f);
        p2.i = (n + 111) << 23;
        float q = VC_E4;
        q = q * f + VC_E3;
        q = q * f + VC_E2;
        q = q * f + VC_E1;
        const float g = (q * f + 1.0f) * p2.f;

        const float gm = g * mx + dr;
        xl[i] = l * gm;
        xr[i] = r * gm;
    }

    /* Below 2^-60 (-180 dB) the state is 0: silence in ends in an exact zero state, and nothing goes subnormal. */
    s->s = sd > VC_TINY ? sd : 0.0f;
    s->tb = v.tb; s->kh = v.kh; s->oa = v.oa; s->mx = v.mx; s->dr = v.dr;
    s->soft = v.soft;
}
