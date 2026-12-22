/* SPDX-License-Identifier: MIT
 * TUNED COMB for the Digitakt II sound chip: see fx_tuned_comb.h for the slots, the calls and the memory.
 * TUNED COMB is Bryan T's work (bryantysinger), contributed to octabam (pull request 1299) under octabam's MIT
 * licence, Copyright (c) 2026 Sam Banks. This C port follows the module's definition (comb.dsp, tuned_comb_ref.py)
 * carried to 48 kHz; tc48.py (the float model in tests/) is its specification. Same licence.
 *
 * A feedback comb with a one-pole lowpass in its loop, per sample and channel:
 *   v = herm(line, d)            a 4-point Hermite read d samples back
 *   y += b (v - y)               the loop's lowpass (b = 1 - a)
 *   hp = x - dc; dc += C_DC hp   the input's DC blocker (6.86 Hz), outside the loop so the pitch is untouched;
 *                                x is the bus word when normal and under 2^64, else 0 (a NaN or inf on the bus
 *                                never enters the line: that sample's output carries it, the next is clean)
 *   s = clip(hp + g y, 1)        written into the line (0 when under 2^-24)
 *   out = x + m (s - x)          MIX
 * The loop length L is solved when PTCH, FINE, LP or FB moves, so that the loop's pole sits at the sounding
 * fundamental (f0, or f0 / 2 below FB 64): L = P (1 - k psi), psi the phase of 1 - (a / r) e^{-jw} in cycles,
 * r the pole's radius, iterated from log2 r = 0 as the Octatrack module does; then the Hermite read's own phase
 * error at that note is taken out. FB is a decay time; g is the gain a pass that gives the law's T60 with LP open,
 * less the Hermite read's loss a pass, at most 0.998.
 *
 * From the Octatrack's 44.1 kHz and 16-sample blocks: every law is kept in hertz and seconds (the notes, LP's
 * corner, the T60s, the DC blocker's 6.86 Hz, MIX's glide of 1/8 a 16-sample block becomes MIX_Q a 32-sample
 * block). The read position walks to the block's L over the block (the Octatrack: a 16th of the way a sample).
 *
 * No divide, no library call and no inline asm: reciprocals, logarithms, powers of two, arc tangents and sines
 * are polynomials and Newton steps here (their errors are far under a hundredth of a cent), all of it in the
 * per-block solve; the sample loop is multiplies, adds and compares. */
#include "fx_tuned_comb.h"

#define FRAMES FX_TUNED_COMB_FRAMES
#define LINE FX_TUNED_COMB_LINE
#define GUARD FX_TUNED_COMB_GUARD

#define W64 (64 << 8)                    /* a BIPOLAR knob's centre as a word */
#define P0 1647.48975f                   /* 48000 / A#0 (29.135 Hz): A#0's period in samples */
#define INV_P0 0.000606984075f
#define LMIN 3.0f
#define LMAX 1746.0f                     /* A0's 1,745.45 samples, and the Hermite's correction */
#define RELAX 0.1f
#define INV_1_RELAX 0.909090936f         /* 1 / (1 + RELAX) */
#define CHANGE_STEPS 2
#define SETTLE 10
#define RHO_MAX 0.999511719f             /* 0x7ff000 / 2^23, as the Octatrack */
#define G_MIN 0.0078125f                 /* 1 / 128 */
#define G_MAX 0.998000026f               /* 0x7fbe77 / 2^23 */
#define LOG2_GMAX (-0.00288824202f)
#define LR0 0.0041524102f                /* 3 log2(10) / (48000 x 0.05 s): -log2 r a sample at the shortest T60 */
#define SPAN_W 0.000572223391f           /* log2(600) / (63 x 256): T60's octaves a FB word */
#define LPX 3.77696681f                  /* 2 pi 20 kHz / 48 kHz x log2(e) */
#define B124 0.899633706f                /* LP 124's b; from there a straight line to 1 at 128 */
#define B124_W 9.80139739e-05f           /* (1 - B124) / 1024: a word's share of it */
#define C_DC 0.000897252408f             /* 1 - (1 - 2^-10)^(44100 / 48000): 6.86 Hz */
#define MIX_QF 0.00679938309f            /* MIX_Q / 32, MIX_Q = 1 - (7/8)^((32/48000) / (16/44100)) */
#define MIX_SNAP 1.52587891e-05f         /* 128 / 2^23 */
#define FLUSH 5.96046448e-08f            /* 2^-24 */
#define SQRT2 1.41421354f
#define IN_EXP_SPAN 0xbe000000u            /* (exponent bits 1..190) << 24: 2^-126 <= |x| < 2^64 */
#define MAGIC 12582912.0f                /* 1.5 x 2^23: x + MAGIC - MAGIC rounds x to an integer */

#ifdef __SELACHE__
#define CLIP1(x) __builtin_clipf((x), 1.0f)
#else
#define CLIP1(x) ((x) > 1.0f ? 1.0f : (x) < -1.0f ? -1.0f : (x))
#endif
#define ABSF(x) ((x) < 0.0f ? -(x) : (x))

union fx_tuned_comb_bits { uint32_t u; float f; };

/* floor(x) as a float for |x| < 2^22 (an exact integer may come out one lower, the fraction then 1) */
#define FLOORF(x) (((x) - 0.5f + MAGIC) - MAGIC)

/* 2^x, -126 <= x < 127: the integer part into the exponent, a degree-6 polynomial on the fraction (1e-7) */
#pragma section("seg_l2_swco")
static float tc_exp2(float x)
{
    float fl = FLOORF(x);
    float f = x - fl;
    union fx_tuned_comb_bits e;
    e.u = (uint32_t)((int32_t)fl + 127) << 23;
    float p = ((((((0.000216906090f * f + 0.00124430819f) * f + 0.00967847276f) * f + 0.0554835238f) * f
                + 0.240229800f) * f + 0.693147004f) * f + 1.0f);
    return p * e.f;
}

/* log2(x), x > 0 and normal: the exponent, and a degree-8 polynomial on the mantissa in [0.71, 1.41) (1.1e-7) */
#pragma section("seg_l2_swco")
static float tc_log2(float x)
{
    union fx_tuned_comb_bits v;
    v.f = x;
    int32_t e = (int32_t)((v.u >> 23) & 255u) - 127;
    v.u = (v.u & 0x7fffffu) | 0x3f800000u;
    float m = v.f;
    if (m > SQRT2) {
        m = m * 0.5f;
        e = e + 1;
    }
    float t = m - 1.0f;
    float p = (((((((-0.143023819f * t + 0.235715538f) * t - 0.250497341f) * t + 0.286885113f) * t
                 - 0.360064656f) * t + 0.480932325f) * t - 0.721357584f) * t + 1.44269478f);
    return (float)e + t * p;
}

/* 1 / x, x > 0 and normal: a first guess from the bits, three Newton steps */
#pragma section("seg_l2_swco")
static float tc_recip(float x)
{
    union fx_tuned_comb_bits v;
    v.f = x;
    v.u = 0x7ef311c3u - v.u;
    float r = v.f;
    r = r * (2.0f - x * r);
    r = r * (2.0f - x * r);
    r = r * (2.0f - x * r);
    return r;
}

/* atan2(y, x) in cycles for x > 0: |y| / x or x / |y|, whichever is at most 1, a degree-13 odd polynomial (6e-8) */
#pragma section("seg_l2_swco")
static float tc_atan2c(float y, float x)
{
    float ay = ABSF(y);
    int swap = ay > x;
    float t = swap ? x * tc_recip(ay) : ay * tc_recip(x);
    float t2 = t * t;
    float r = t * ((((((0.00108903763f * t2 - 0.00536764972f) * t2 + 0.0127023477f) * t2 - 0.0210840870f) * t2
                     + 0.0315337069f) * t2 - 0.0530277267f) * t2 + 0.159154400f);
    if (swap)
        r = 0.25f - r;
    return y < 0.0f ? -r : r;
}

/* the sine and cosine of 2 pi x, 0 <= x <= 0.16 (the sounding phase a sample, A8 + 1 semitone is 0.155) */
#pragma section("seg_l2_swco")
static void tc_sincos(struct fx_tuned_comb *s, float x)
{
    float x2 = x * x;
    s->sn = x * (((-74.3583069f * x2 + 81.5615616f) * x2 - 41.3414078f) * x2 + 6.28318501f);
    s->cs = (((58.6106682f * x2 - 85.4215469f) * x2 + 64.9390869f) * x2 - 19.7392082f) * x2 + 1.0f;
}

#pragma section("seg_l2_swco")
static int32_t clampw(int32_t w)
{
    return w < 0 ? 0 : w > 0x7fff ? 0x7fff : w;
}

/* The Hermite read's phase-delay error at the sounding fundamental for a read at D, in samples (*err), and
 * log2 of its magnitude, the loss a pass (*lmag, when asked for). */
#pragma section("seg_l2_swco")
static void tc_herm(const struct fx_tuned_comb *s, float D, float *err, float *lmag)
{
    float f = D - FLOORF(D);
    float f2 = f * f, f3 = f2 * f;
    float wm = -0.5f * f + f2 - 0.5f * f3;
    float w0 = 1.0f - 2.5f * f2 + 1.5f * f3;
    float w1 = 0.5f * f + 2.0f * f2 - 1.5f * f3;
    float w2 = -0.5f * f2 + 0.5f * f3;
    float sn = s->sn, cs = s->cs;
    float c2 = 2.0f * cs * cs - 1.0f, s2 = 2.0f * sn * cs;
    float re = wm * cs + w0 + w1 * cs + w2 * c2;
    float im = wm * sn - w1 * sn - w2 * s2;
    float tau = -tc_atan2c(im, re) * s->kk * s->P;
    *err = tau - f;
    if (lmag)
        *lmag = 0.5f * tc_log2(re * re + im * im);
}

/* the phase of 1 - rho e^{-jw}, in cycles */
#pragma section("seg_l2_swco")
static float tc_psi(const struct fx_tuned_comb *s, float rho)
{
    return tc_atan2c(rho * s->sn, 1.0f - rho * s->cs);
}

/* rho = a / r = a 2^-lr, at most RHO_MAX (saturated once -lr reaches 3) */
#pragma section("seg_l2_swco")
static float tc_rho(const struct fx_tuned_comb *s, float lr)
{
    if (lr <= -3.0f)
        return RHO_MAX;
    float rho = s->a * tc_exp2(-lr);
    return rho > RHO_MAX ? RHO_MAX : rho;
}

#pragma section("seg_l2_swco")
static float tc_clampL(float L)
{
    return L < LMIN ? LMIN : L > LMAX ? LMAX : L;
}

/* the loop length for lr: P (1 - k psi), less the Hermite's error, clamped */
#pragma section("seg_l2_swco")
static float tc_length(const struct fx_tuned_comb *s, float lr)
{
    float L = s->P * (1.0f - s->kk * tc_psi(s, tc_rho(s, lr)));
    float err;
    tc_herm(s, L, &err, 0);
    return tc_clampL(L - err);
}

/* one damped step of the pole iteration from lr */
#pragma section("seg_l2_swco")
static float tc_step(const struct fx_tuned_comb *s, float lr)
{
    float rho = tc_rho(s, lr);
    float X = 1.0f - rho * s->cs, Y = rho * s->sn;
    float psi = tc_atan2c(Y, X);
    float invL = s->phi0 * tc_recip(1.0f - s->kk * psi);
    float lq = 0.5f * tc_log2(X * X + Y * Y);
    float F = (s->lg - lq) * invL;
    if (F > 0.0f)
        F = 0.0f;
    return (F + RELAX * lr) * INV_1_RELAX;
}

/* A change of the knob words: the pitch, the filter, the gain; L in closed form (LP open, or no feedback), or the
 * iteration's first steps. warm: the last solve iterated, the move is small, the polarity the same. */
#pragma section("seg_l2_swco")
static void tc_change(struct fx_tuned_comb *s, int32_t note, int32_t fine, int32_t lp, int32_t fb)
{
    float st = (float)note + (float)(fine - W64) * (1.0f / 16384.0f);
    float e = st * (1.0f / 12.0f);
    s->P = P0 * tc_exp2(-e);
    s->phi0 = INV_P0 * tc_exp2(e);
    float b;
    if (lp >= 127 << 8)
        b = 1.0f;
    else if (lp <= 124 << 8)
        b = 1.0f - tc_exp2(-LPX * tc_exp2((float)(lp - (127 << 8)) * (1.0f / 4096.0f)));
    else
        b = B124 + (float)(lp - (124 << 8)) * B124_W;
    s->b = b;
    s->a = 1.0f - b;
    int sign = fb == W64 ? 0 : fb < W64 ? -1 : 1;
    s->kk = sign < 0 ? 2.0f : 1.0f;
    tc_sincos(s, sign < 0 ? 0.5f * s->phi0 : s->phi0);
    s->g = 0.0f;
    s->iterates = 0;
    s->left = 0;
    s->lr = 0.0f;
    if (sign == 0) {
        s->L = tc_length(s, 0.0f);
        return;
    }
    /* the gain: the law's T60 over the loop on the lowpass's circle (rho = a), less the Hermite's loss */
    float L0 = s->P * (1.0f - s->kk * tc_psi(s, s->a));
    float err, err2, lmag;
    tc_herm(s, L0, &err, 0);
    tc_herm(s, L0 - err, &err2, &lmag);
    int32_t dw = fb - W64;
    dw = dw < 0 ? -dw : dw;
    dw = dw > 63 * 256 ? 63 * 256 : dw;
    float lr1 = -LR0 * tc_exp2(-SPAN_W * (float)dw);    /* log2 r a sample for FB's T60 */
    float lgg = L0 * lr1 - lmag;
    float gm = lgg > LOG2_GMAX ? G_MAX : lgg <= -11.0f ? 0.0f : tc_exp2(lgg);
    s->g = sign < 0 ? -gm : gm;
    if (s->a == 0.0f) {
        s->L = tc_clampL(L0 - err);
        return;
    }
    s->iterates = 1;
    s->lg = tc_log2((gm > G_MIN ? gm : G_MIN) * b);
}

/* the block's solve: a change, a settling step or nothing */
#pragma section("seg_l2_swco")
static void tc_solve(struct fx_tuned_comb *s, const int32_t *p)
{
    int32_t note = ((clampw(p[0]) >> 8) * 96) >> 7;
    int32_t fine = clampw(p[1]), lp = clampw(p[2]), fb = clampw(p[3]);
    if (note != s->w[0] || fine != s->w[1] || lp != s->w[2] || fb != s->w[3]) {
        int warm = 0;
        if (s->w[0] >= 0 && s->iterates && ((fb < W64) == (s->w[3] < W64))) {
            int32_t dn = note - s->w[0], df = fine - s->w[1], dl = lp - s->w[2], db = fb - s->w[3];
            int32_t mv = ((dn < 0 ? -dn : dn) << 8) + ((df < 0 ? -df : df) >> 3) + ((dl < 0 ? -dl : dl) >> 2)
                         + ((db < 0 ? -db : db) >> 2);
            warm = mv <= 256;
        }
        float lr = s->lr;
        s->w[0] = note;
        s->w[1] = fine;
        s->w[2] = lp;
        s->w[3] = fb;
        tc_change(s, note, fine, lp, fb);
        if (s->iterates) {
            s->lr = warm ? lr : 0.0f;
            for (int k = 0; k < CHANGE_STEPS; ++k)
                s->lr = tc_step(s, s->lr);
            s->L = tc_length(s, s->lr);
            s->left = SETTLE;
        }
    } else if (s->left) {
        s->lr = tc_step(s, s->lr);
        s->L = tc_length(s, s->lr);
        s->left = s->left - 1;
    }
}

/* a block's walk, the same for both channels: MIX, the read's fraction and oldest tap, the write and its guard
 * (640 bytes of stack) */
struct fx_tuned_comb_walk {
    float m[FRAMES], f[FRAMES];
    int32_t j[FRAMES], w[FRAMES], gw[FRAMES];
};

/* One channel's block in place: the Hermite read, the lowpass, the DC blocker, the write, MIX. The Hermite is
 * the Catmull-Rom cubic through the four taps (oldest t2, then t1, t0, newest tm, read between t0 and t1):
 * c = (t1 - tm) / 2, a = c + 2 (t0 - t1) + (t2 - t0) / 2, bn = c + (t0 - t1) + a,
 * v = ((a f - bn) f + c) f + t0. */
#pragma section("seg_l2_swco")
static void tc_channel(float *x, float *line, const struct fx_tuned_comb_walk *wk, float b, float g, float *ys,
                       float *dcs)
{
    float y = *ys, dc = *dcs;
    for (int n = 0; n < FRAMES; ++n) {
        const float *q = line + wk->j[n];
        float t2 = q[0], t1 = q[1], t0 = q[2], tm = q[3];
        float f = wk->f[n];
        float c = 0.5f * (t1 - tm);
        float v = t0 - t1;
        float w = c + v;
        float a = w + v + 0.5f * (t2 - t0);
        float bn = w + a;
        float r = ((a * f - bn) * f + c) * f + t0;
        y += b * (r - y);
        float in = x[n];
        /* the loop's input: a normal float under 2^64, else 0 (NaN, inf, huge and subnormal words, tested on the
         * exponent's bits so it holds whatever a compare with NaN does); the dry part below keeps the bus word */
        union fx_tuned_comb_bits ib;
        ib.f = in;
        uint32_t u2 = ib.u + ib.u;      /* the sign shifted out: exponent and mantissa */
        float xs = u2 - 0x01000000u < IN_EXP_SPAN ? in : 0.0f;
        float hp = xs - dc;
        dc += C_DC * hp;
        float o = hp + g * y;
        o = CLIP1(o);
        o = ABSF(o) < FLUSH ? 0.0f : o;
        line[wk->w[n]] = o;
        line[wk->gw[n]] = o;
        x[n] = in + wk->m[n] * (o - in);
    }
    *ys = ABSF(y) < FLUSH ? 0.0f : y;
    *dcs = ABSF(dc) < FLUSH ? 0.0f : dc;
}

#pragma section("seg_l2_swco")
void fx_tuned_comb_init(struct fx_tuned_comb *s, const int32_t *params)
{
    (void)params;
    float *f = &s->line[0][0];
    for (int i = 0; i < 2 * FX_TUNED_COMB_STRIDE; ++i)
        f[i] = 0.0f;
    for (int i = 0; i < 4; ++i)
        s->w[i] = -1;
    s->P = s->phi0 = s->a = s->b = s->kk = s->sn = s->cs = s->lg = s->g = s->lr = 0.0f;
    s->iterates = s->left = 0;
    s->L = s->d = s->m = 0.0f;
    s->y[0] = s->y[1] = s->dc[0] = s->dc[1] = 0.0f;
    s->wp = 0;
}

#pragma section("seg_l2_swco")
void fx_tuned_comb(float *bus, struct fx_tuned_comb *s, const int32_t *params)
{
    int32_t dflt[6];
    const int32_t *p = params;
    if (!p) {
        dflt[0] = 35 << 8;
        dflt[1] = 64 << 8;
        dflt[2] = 127 << 8;
        dflt[3] = 96 << 8;
        dflt[4] = 0;
        dflt[5] = 0;
        p = dflt;
    }
    int first = s->w[0] < 0;
    tc_solve(s, p);
    if (first)
        s->d = s->L;

    int32_t mw = clampw(p[5]);
    float mt = mw >= 127 << 8 ? 1.0f : (float)mw * (1.0f / 32768.0f);
    float m = s->m, mstep = 0.0f;
    float dm = mt - m;
    if (ABSF(dm) < MIX_SNAP)
        m = mt;
    else
        mstep = dm * MIX_QF;

    /* The block's read taps, fractions, write positions and MIX, once for both channels. The read position walks
     * from d0 to L: d0 + off, the offset summed apart so the walk's rounding stays at the offset's own scale (a
     * float near 1,745 holds 1.2e-4 samples; summed there 32 times it drifted 2e-3). */
    struct fx_tuned_comb_walk wk;
    const float d0 = s->d;
    const float slope = (s->L - d0) * (1.0f / FRAMES);
    float off = 0.0f;
    int32_t wp = s->wp;
    for (int n = 0; n < FRAMES; ++n) {
        m += mstep;
        wk.m[n] = m;
        off += slope;
        float d = d0 + off;
        float fl = FLOORF(d);
        wk.f[n] = d - fl;
        int32_t j = wp - (int32_t)fl - 1;
        wk.j[n] = j < 0 ? j + LINE : j;
        int32_t nw = wp + 1;
        nw = nw == LINE ? 0 : nw;
        wk.w[n] = nw;
        wk.gw[n] = nw < GUARD ? nw + LINE : nw;
        wp = nw;
    }
    s->wp = wp;
    s->d = s->L;
    s->m = m;
    tc_channel(bus, s->line[0], &wk, s->b, s->g, &s->y[0], &s->dc[0]);
    tc_channel(bus + FRAMES, s->line[1], &wk, s->b, s->g, &s->y[1], &s->dc[1]);
}
