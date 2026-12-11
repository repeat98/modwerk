/* SPDX-License-Identifier: MIT */
/* LOFI2 for the Digitakt II sound chip: see fx_lofi2.h for the slots, the call and the memory.
 *
 * LOFI2 was designed and written by Bryan T (https://github.com/bryantysinger) and contributed to octabam,
 * Copyright (c) 2026 Sam Banks, MIT License (sdk/octatrack/modules/lofi2/LICENSE). C port, same terms.
 * tests/lofi2_model.py (flavour "dt2") is the specification; lofi2.asm is the Octatrack's.
 *
 * From the Octatrack's 44.1 kHz and 16-sample blocks, every time and frequency is kept in seconds or hertz:
 * the carrier's base frequencies (2, 60, 31.25 Hz) and SRR's hold rates in Hz; the shelf's break frequencies
 * recomputed at 48 kHz; the glides' 1/64 a sample (1.44 ms) as 1 - (63/64)^(44100/48000) a sample, spread
 * over a 32-sample block as the Octatrack spreads it over 16; the MODE duck's 5 ms as 1/240 a sample.
 *
 * The carrier and SRR's hold run on integer phases (a carrier cycle is 2^32, a hold 2^30), as the
 * Octatrack's run on 24-bit words: exact, with no drift and nothing to wrap by hand. Their steps glide in
 * integers too. Everything else is float.
 *
 * A block runs in two passes over the bus, in place: the modulator (ring or shift, chosen once a block) and
 * MIX, then SRR, BRR and the shelf. The shifter runs both channels in one loop, the sample's parity choosing
 * which half of each chain's two-deep history it updates; pass 2 takes BRR's step once a block when its
 * exponent is not gliding.
 * No divide, no library call and no inline asm in a sample loop. */
#include "fx_lofi2.h"
#include "fx_lofi2_tables.h"
#ifndef __SELACHE__
#include <math.h>
#endif

#define N FX_LOFI2_FRAMES
/* |x| and a clamp to [-1, 1]: one SHARC instruction each (COPYSIGN, CLIP) through selcc's builtins; the host's
 * equivalents give the same bits. A NaN stays a NaN through either clamp (tests/sim_test.c's bad-input cases
 * match bit for bit under selsim; the unit's CLIP of a NaN is not measured). */
#ifdef __SELACHE__
#define ABS(x) __builtin_copysignf((x), 1.0f)
#define CLAMP1(v) do { (v) = __builtin_clipf((v), 1.0f); } while (0)
#else
#define ABS(x) fabsf(x)
#define CLAMP1(v) do { (v) = (v) > 1.0f ? 1.0f : (v); (v) = (v) < -1.0f ? -1.0f : (v); } while (0)
#endif
#define MAGIC 12582912.0f                       /* 1.5 x 2^23: (r + MAGIC) - MAGIC rounds r to an integer */
#define RLIM 4194303.0f                         /* the largest |r| that rounding handles: 2^22 - 1 */
#define SNAP 6.103515625e-05f                   /* 2^-14: a float glide this close to its target lands on it (it'd stall
                                                 * near 43 ulp short of it otherwise, the step rounding away) */
#define KB 0.011581514f                         /* (1 - (1 - g)^32) / 32, g = 1 - (63/64)^(44100/48000) */
#define DUCK 0.00416666688f                     /* 1/240 a sample: 5 ms */
#define HOLD 0x40000000                         /* SRR: one hold, 1.0 */
#define TAIL_FLOATS ((int)(sizeof(struct fx_lofi2_tail) / sizeof(float)))

union fx_lofi2_bits { uint32_t u; float f; };

/* pass 2: the glides, then SRR: a fractional hold, latched when its phase wraps */
#define PASS2_HEAD(n) do { \
    c += dc; \
    kd += dkd; \
    inc += dinc; \
    sp += inc; \
    if (sp >= HOLD) { \
        sp -= HOLD; \
        hl = xl[n]; \
        hr = xr[n]; \
    } \
} while (0)

/* BRR: round(x / q) q, q = 2^(E - 23) of full scale; E floored at 2 bits (-126 dB) so that |x / q| fits */
#define QSTEP(be, iq, q) do { \
    int32_t eq_ = (be) < 16384 ? 16384 : (be); \
    int32_t nb_ = eq_ >> 13, j_ = (eq_ >> 6) & 127; \
    union fx_lofi2_bits u_; \
    u_.u = (uint32_t)(150 - nb_) << 23; \
    (iq) = u_.f * LOFI2_BRR_M[j_]; \
    u_.u = (uint32_t)(104 + nb_) << 23; \
    (q) = u_.f * LOFI2_BRR_P[j_]; \
} while (0)
#define QUANTISE(out, x, iq, q) do { \
    float r_ = (x) * (iq); \
    r_ = r_ > RLIM ? RLIM : r_; \
    r_ = r_ < -RLIM ? -RLIM : r_; \
    (out) = ((r_ + MAGIC) - MAGIC) * (q); \
} while (0)

/* the shelf: ap[n] = c (ap[n-1] - x[n]) + x[n-1]; y = x - kd (x - ap) / 2 (DC 1, Nyquist 1/4) */
#define PASS2_SHELF(n) do { \
    float ap_ = c * (apL - ql) + x1L; \
    x1L = ql; \
    apL = ap_; \
    xl[n] = ql - kd * (0.5f * (ql - ap_)); \
    ap_ = c * (apR - qr) + x1R; \
    x1R = qr; \
    apR = ap_; \
    xr[n] = qr - kd * (0.5f * (qr - ap_)); \
} while (0)


/* p in [-1, 1) from a phase word (a cycle is 2^32): its top 23 bits, sign flipped, as a float's mantissa */
#define PHASE(p, ph) do { union fx_lofi2_bits c_; c_.u = 0x3f800000u | (((ph) ^ 0x80000000u) >> 9); \
    (p) = c_.f * 2.0f - 3.0f; } while (0)
/* sin(pi p) for p in [-1, 1): the parabola 4p(1-|p|) refined by 0.775 + 0.225|y| (lofi2.asm's) */
#define SINE(out, p) do { float y_ = 4.0f * (p) * (1.0f - ABS(p)); (out) = y_ * (0.775f + 0.225f * ABS(y_)); } while (0)

/* Niemitalo's 90-degree allpass pairs, c = a^2: LOFI2_A0..A3 (chain A), LOFI2_B0..B3 (chain B), in the
 * tables header. A section is y[n] = c (x[n] + y[n-2]) - x[n-2]. A section's input is the previous one's output
 * and both chains take the same input, so a channel keeps nine values two samples back (one parity half):
 * h[0] the chains' input, h[1..4] chain A's four outputs, h[5..8] chain B's. SECTION runs one section: v is its
 * input on entry and its output on exit, xo its input two samples back on entry and its output two samples
 * back on exit (the next section's input two samples back), h[o] the output's slot. */
#define SECTION(v, xo, h, o, c) do { float t_ = (h)[o]; float y_ = (c) * ((v) + t_) - (xo); \
    (h)[o] = y_; (xo) = t_; (v) = y_; } while (0)

/* The flush once a block: a state under 2^-50 (biased exponent under 77) goes to exactly 0, and so does one at
 * 2^21 or over, an inf or a NaN (exponent 148 to 255), which only a non-finite or absurd input can leave: the
 * effect recovers on the next block. Integer tests on the bits, so it holds whatever a compare does with NaN. */
#define KEEP_LO 77u
#define KEEP_HI 147u

#pragma section("seg_l2_swco")
static int32_t word(const int32_t *params, int i)
{
    int32_t v = params[i];
    return v < 0 ? 0 : v > 0x7fff ? 0x7fff : v;
}

/* A float table at knob word w: entry w >> 8, interpolated by the fraction in bits 7-0. */
#pragma section("seg_l2_swco")
static float interp(const float *t, int32_t w)
{
    int32_t k = w >> 8;
    float fr = (float)(w & 255) * (1.0f / 256.0f);
    return t[k] + fr * (t[k + 1] - t[k]);
}

/* The same for an int table. */
#pragma section("seg_l2_swco")
static int32_t interp_i(const int32_t *t, int32_t w)
{
    int32_t k = w >> 8;
    return t[k] + ((t[k + 1] - t[k]) >> 8) * (w & 255);
}

/* One glide's per-sample step for this block, or a snap onto its target. */
#pragma section("seg_l2_swco")
static float glide(float *cur, float target)
{
    float d = target - *cur;
    if (ABS(d) < SNAP) {
        *cur = target;
        return 0.0f;
    }
    return d * KB;
}

#pragma section("seg_l2_swco")
static int32_t glide_i(int32_t *cur, int32_t target)
{
    int32_t st = (int32_t)((float)(target - *cur) * KB);
    if (st == 0)
        *cur = target;
    return st;
}

#pragma section("seg_l2_swco")
void fx_lofi2_init(struct fx_lofi2 *s, const int32_t *params)
{
    (void)params;
    /* everything zero, as lofi2.asm's init clears its block: the glides rise from 0 */
    float *z = &s->z.held[0];
    for (int i = 0; i < TAIL_FLOATS; ++i)
        z[i] = 0.0f;
    s->mix = s->gain = s->fdbk = s->c = s->kd = 0.0f;
    s->amph = s->step = 0;
    s->phase = 0;
    s->srr = 0;
    s->bexp = 0;
    s->running = 0;
    s->inc = HOLD;                      /* SRR starts latching every sample */
    s->e = 1.0f;                        /* fully ducked: the first block takes the knob's MODE and fades in */
}

/* the shifter: both channels in one loop, the sample's parity choosing which half of each chain's two-deep
 * history it updates. A function of its own so that its registers are its own. */
#pragma section("seg_l2_swco")
static __attribute__((noinline)) void shift_block(float *bus, struct fx_lofi2 *s, float dmix, float dfdbk,
                                                  int32_t dstep, float de)
{
    float *xl = bus, *xr = bus + N;
    float mix = s->mix, e = s->e;
    uint32_t ph = s->phase;
    int32_t step = s->step;
    float fdbk = s->fdbk;
    float apl = s->z.aprev[0], apr = s->z.aprev[1], lwl = s->z.lastwet[0], lwr = s->z.lastwet[1];
    for (int n = 0; n < N; ++n) {
        float *h = s->z.hil[n & 1];
        mix += dmix;
        fdbk += dfdbk;
        step += dstep;
        e += de;
        e = e < 0.0f ? 0.0f : e;
        e = e > 1.0f ? 1.0f : e;
        float mm = mix * (1.0f - e);
        ph += (uint32_t)step;
        float p, sn, cs;
        PHASE(p, ph);
        SINE(sn, p);
        PHASE(p, ph + 0x40000000u);
        SINE(cs, p);

        float d = xl[n];
        float x = 0.5f * d + fdbk * lwl;
        float a = x, b = x, xo = h[0], xb = xo;
        SECTION(a, xo, h, 1, LOFI2_A0);
        SECTION(a, xo, h, 2, LOFI2_A1);
        SECTION(a, xo, h, 3, LOFI2_A2);
        SECTION(a, xo, h, 4, LOFI2_A3);
        SECTION(b, xb, h, 5, LOFI2_B0);
        SECTION(b, xb, h, 6, LOFI2_B1);
        SECTION(b, xb, h, 7, LOFI2_B2);
        SECTION(b, xb, h, 8, LOFI2_B3);
        h[0] = x;
        float wet = 2.0f * (apl * cs + b * sn);
        apl = a;
        CLAMP1(wet);
        lwl = wet;
        xl[n] = d + mm * (wet - d);

        d = xr[n];
        x = 0.5f * d + fdbk * lwr;
        a = x;
        b = x;
        xo = h[9];
        xb = xo;
        SECTION(a, xo, h, 10, LOFI2_A0);
        SECTION(a, xo, h, 11, LOFI2_A1);
        SECTION(a, xo, h, 12, LOFI2_A2);
        SECTION(a, xo, h, 13, LOFI2_A3);
        SECTION(b, xb, h, 14, LOFI2_B0);
        SECTION(b, xb, h, 15, LOFI2_B1);
        SECTION(b, xb, h, 16, LOFI2_B2);
        SECTION(b, xb, h, 17, LOFI2_B3);
        h[9] = x;
        wet = 2.0f * (apr * cs + b * sn);
        apr = a;
        CLAMP1(wet);
        lwr = wet;
        xr[n] = d + mm * (wet - d);
    }
    s->fdbk = fdbk;
    s->z.aprev[0] = apl;
    s->z.aprev[1] = apr;
    s->z.lastwet[0] = lwl;
    s->z.lastwet[1] = lwr;
    s->mix = mix;
    s->e = e;
    s->phase = ph;
    s->step = step;
}

/* the carrier's base, a cycle per sample x 2^32: RING 2 Hz and 60 Hz, SHIFT 2 Hz and 31.25 Hz, at 48 kHz */
static const float BASE[2][2] = {
    { 178956.969f, 5368709.0f },
    { 178956.969f, 2796202.75f },
};
static const float OCTAVE[6] = { 1.0f, 2.0f, 4.0f, 8.0f, 16.0f, 32.0f };

#pragma section("seg_l2_swco")
void fx_lofi2(float *bus, struct fx_lofi2 *s, const int32_t *params)
{
    float *xl = bus, *xr = bus + N;

    /* ---- the block's targets ---------------------------------------------------------------------- */
    int32_t w = word(params, 1);
    float mix_t = (float)w * (1.0f / 256.0f) * (1.0f / 127.0f);
    mix_t = mix_t > 1.0f ? 1.0f : mix_t;

    w = word(params, 2);
    float kf = (float)w * (1.0f / 256.0f);
    float fdbk_t = kf * (1.0f / 128.0f) * 0.40f;
    float g = kf * (1.0f / 64.0f);
    float gain_t;
    if (g >= 1.0f) {
        g = g - 1.0f;
        gain_t = 2.0f * (1.0f + g * (0.66023f + 0.33977f * g));
    } else {
        gain_t = 1.0f + g * (0.66023f + 0.33977f * g);
    }

    /* AMPH: (k - 64)/256 of a cycle, the fraction kept */
    int32_t amph_t = (word(params, 10) - 16384) * 65536;

    int32_t range = (word(params, 6) >> 8) >= 64;
    int32_t mode = ((word(params, 8) >> 8) * 3) >> 7;

    w = word(params, 5);
    float kd_t = (w >> 8) == 127 ? 0.0f : 0.75f;
    float c_t = interp(LOFI2_LPF_C, w);
    int32_t inc_t = interp_i(LOFI2_SRR_INC, word(params, 3));
    int32_t bexp_t = interp_i(LOFI2_BRR_E, word(params, 4));

    /* the MODE duck: the running mode follows the knob only once the modulator is fully out */
    int32_t running = s->running;
    if (s->e >= 1.0f)
        running = mode;
    s->running = running;
    float de = mode == running ? -DUCK : DUCK;

    /* FREQ: six octaves, 2^f by lofi2.asm's quadratic (exact at every octave) */
    w = word(params, 0);
    float o = (float)w * (1.0f / 256.0f) * 0.046875f;
    int32_t on = (int32_t)o;
    float of = o - (float)on;
    int32_t step_t = (int32_t)(BASE[running != 0][range] * (1.0f + of * (0.65625f + of * 0.34375f)) * OCTAVE[on]);
    /* DOWN runs the carrier backwards; the step in use takes the sign too, so it never glides through 0 Hz */
    int32_t step = s->step < 0 ? -s->step : s->step;
    if (running == 1) {
        step_t = -step_t;
        step = -step;
    }
    s->step = step;

    const float dmix = glide(&s->mix, mix_t), dgain = glide(&s->gain, gain_t), dfdbk = glide(&s->fdbk, fdbk_t);
    const float dc = glide(&s->c, c_t), dkd = glide(&s->kd, kd_t);
    const int32_t damph = glide_i(&s->amph, amph_t), dstep = glide_i(&s->step, step_t);
    const int32_t dinc = glide_i(&s->inc, inc_t);

    /* ---- pass 1: the modulator and MIX ------------------------------------------------------------ */
    float mix = s->mix, e = s->e;
    uint32_t ph = s->phase;
    step = s->step;
    if (running == 0) {
        float gain = s->gain;
        int32_t amph = s->amph;
        for (int n = 0; n < N; ++n) {
            mix += dmix;
            gain += dgain;
            amph += damph;
            step += dstep;
            e += de;
            e = e < 0.0f ? 0.0f : e;
            e = e > 1.0f ? 1.0f : e;
            float mm = mix * (1.0f - e);
            ph += (uint32_t)step;
            float p;
            PHASE(p, ph);
            float car = 4.0f * p * (1.0f - ABS(p));
            float d = xl[n];
            float v = d * car * gain;
            CLAMP1(v);
            xl[n] = d + mm * (v - d);
            PHASE(p, ph + (uint32_t)amph);
            car = 4.0f * p * (1.0f - ABS(p));
            d = xr[n];
            v = d * car * gain;
            CLAMP1(v);
            xr[n] = d + mm * (v - d);
        }
        s->gain = gain;
        s->amph = amph;
        s->fdbk += dfdbk * (float)N;
    } else {
        shift_block(bus, s, dmix, dfdbk, dstep, de);
        mix = s->mix;
        e = s->e;
        ph = s->phase;
        step = s->step;
        s->gain += dgain * (float)N;
        s->amph += damph * N;
    }
    s->mix = mix;
    s->e = e;
    s->phase = ph;
    s->step = step;

    /* ---- pass 2: SRR, BRR, the shelf -------------------------------------------------------------- */
    {
        float c = s->c, kd = s->kd;
        int32_t inc = s->inc, sp = s->srr, bexp = s->bexp;
        float hl = s->z.held[0], hr = s->z.held[1];
        float apL = s->z.ap[0], apR = s->z.ap[1], x1L = s->z.x1[0], x1R = s->z.x1[1];
        if (bexp == bexp_t && bexp == 0) {
            /* BRR out of circuit for the whole block */
            for (int n = 0; n < N; ++n) {
                PASS2_HEAD(n);
                float ql = hl, qr = hr;
                PASS2_SHELF(n);
            }
        } else if (bexp == bexp_t) {
            /* BRR's exponent settled: one step for the whole block */
            float iq, q;
            QSTEP(bexp, iq, q);
            for (int n = 0; n < N; ++n) {
                PASS2_HEAD(n);
                float ql, qr;
                QUANTISE(ql, hl, iq, q);
                QUANTISE(qr, hr, iq, q);
                PASS2_SHELF(n);
            }
        } else {
            for (int n = 0; n < N; ++n) {
                /* BRR's exponent: 0.0144 of the way a sample (1/64 at 44.1 kHz), onto the target when that
                 * rounds to 0 */
                int32_t st = ((bexp_t - bexp) * 941) >> 16;
                bexp = st == 0 ? bexp_t : bexp + st;
                PASS2_HEAD(n);
                float ql = hl, qr = hr;
                if (bexp != 0) {
                    float iq, q;
                    QSTEP(bexp, iq, q);
                    QUANTISE(ql, hl, iq, q);
                    QUANTISE(qr, hr, iq, q);
                }
                PASS2_SHELF(n);
            }
        }
        s->c = c;
        s->kd = kd;
        s->inc = inc;
        s->srr = sp;
        s->bexp = bexp;
        s->z.held[0] = hl;
        s->z.held[1] = hr;
        s->z.ap[0] = apL;
        s->z.ap[1] = apR;
        s->z.x1[0] = x1L;
        s->z.x1[1] = x1R;
    }

    /* ---- the tail ends in exact silence: decaying states under 2^-50 go to 0, and a NaN, an inf or a state
     * at 2^21 or over too (the shifter's only when it ran: RING leaves them as they are) ------------------ */
    {
        float *z = &s->z.held[0];
        int last = running == 0 ? 6 : TAIL_FLOATS;
        for (int i = 0; i < last; ++i) {
            union fx_lofi2_bits v;
            v.f = z[i];
            z[i] = (v.u << 1) - (KEEP_LO << 24) < (KEEP_HI + 1u - KEEP_LO) << 24 ? v.f : 0.0f;
        }
    }
}
