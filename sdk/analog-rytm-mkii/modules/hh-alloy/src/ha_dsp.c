/* SPDX-License-Identifier: GPL-3.0-or-later */
/* HH ALLOY's voice (ha_dsp.h). Everything is 32-bit fixed point: the core has no FPU and
 * the module links no libgcc, so no 64-bit products, no float and no pow at run time.
 *
 * The source has two parts. The metal: twelve sine partials (a parabola a phase, cheap
 * and close to a sine), clustered from 445 Hz to 2.4 kHz, the body under the sizzle,
 * worked out at a quarter of the rate. The sizzle: white noise through three band-passes,
 * two narrow ones at 4 and 5 kHz and a wide one at 8 kHz, their centres wandering a little
 * a block so they never settle into a fixed ring. TUN moves both; COL tilts the bands from
 * the lowest to the highest; MTL adds metal, up to twice.
 *
 * The movement (SRC): MOV1, the top band starts 6 dB up and settles in about 80 ms and the
 * lowest fades faster after 80 ms, so the sizzle dips and then climbs; MOV3, the top band
 * dips in the first 80 ms and lifts back over about 400 ms; STAT, none. Both were set
 * against a synthesised open hat the developer made for reference, and chosen by ear.
 *
 * Then a one-pole low-pass at 10 kHz, as a DAC's reconstruction filter, the envelope (DEC,
 * taken at the hit: it holds for a 20th of its fall, at most 20 ms, then falls; stepped a
 * block and ramped inside it) and the strike: noise band-passed at 10 to 16 kHz (STN),
 * in two bites, as a stick on a hi-hat makes: the stick on the top cymbal (about 13 ms),
 * then 3.5 ms later the top cymbal on the bottom one, lower and longer (about 20 ms). DST distresses the
 * cymbal: it detunes the partials apart (a crack), lets a 130 Hz rattle chop the sizzle
 * and drives the source into a soft limit. A soft limit on the output lets the strike go
 * loud without a hard clip. The filters are
 * zero-delay state-variable filters whose coefficients come from tables along a log
 * frequency grid, interpolated once a block. The noise restarts from the same seed on a hit
 * from silence, so every such hit plays the same, as a sample ROM does. */
#include "ha_dsp.h"
#include "modwerk/dsp.h"

#ifdef HA_PROBE
/* A development build only (build.json cflags -DHA_PROBE): each pass's DTIM0 ticks, into
 * the base's meter rows of slots 34..39, which no machine in that build uses. */
#include "modwerk/voice.h"
#define PROBE_T() (*(volatile uint32_t *)0xFC07000Cu)
#define PROBE(k) do { uint32_t t_ = PROBE_T(); mw_voice_meter.m[k].ticks += t_ - probe_t; mw_voice_meter.m[k].blocks++; probe_t = t_; } while (0)
#else
#define PROBE(k) do { } while (0)
#endif

#define Q31(x) ((int32_t)((x) * 2147483648.0))
#define HALF (1 << 30)
#define SMOOTH 3                    /* one-pole of 1/8 a block */
#define NOISE_SEED 0x2545f491u
#define JIT_SEED 0x9e3779b9u
#define SRC_MAKEUP 5                /* the source up to full scale: x32 */
#define STK_MAKEUP 8                /* the strike against the body, at half scale */
#define STK_RAMP 32                  /* the strike rises over its first 32 samples, 0.67 ms */
#define STK_RAMP_SH 5
#define STK_FLOOR 21475              /* -100 dB: the strike is over */
#define OUT_GAIN Q31(0.5)            /* the body, before the output's soft limit (x1.5 when small) */
#define QUIET 2147484                /* -60 dB: a hit from here starts the recording afresh */
#define METAL Q31(0.5)               /* the metal (a sum within +-1/4) against the bands, MTL 0 */
#define REC_LPF Q31(0.7304)          /* 1 - exp(-2 pi 10 kHz / 48 kHz) */
#define BURST_MUL Q31(0.975)         /* MOV1: the top band's extra 6 dB, 1/e in 27 ms */
#define LOW_MUL Q31(0.99617)         /* MOV1: the lowest band's extra fall, 60 dB in 1.2 s */
#define LOW_WAIT 120                 /* MOV1, MOV3: blocks before the second stage, 80 ms */
#define DIP_IN Q31(0.04)             /* MOV3: the top's dip deepens, 1/e in 17 ms */
#define DIP_OUT Q31(0.99834)         /* MOV3: and lifts after 80 ms, 1/e in 400 ms */
#define DIP_DEPTH Q31(0.8)           /* MOV3: the top at most 14 dB down */
#define STRIKE_LEN 11                /* the first bite's fall: ha_sln_tab[11], about 13 ms to -60 dB */
#define BITE2_LEN 58                 /* the second bite's fall: ha_sln_tab[58], about 20 ms */
#define BITE2_WAIT 168               /* the second bite comes 3.5 ms after the first: the top cymbal meets the bottom one */
#define BITE1_GAIN Q31(0.5)          /* the two bites share STK */
#define BITE2_GAIN Q31(0.6)
#define HALF_RATE (HA_PER_OCT_Q8 << 8)   /* an octave up the grid: a filter's coefficients at 24 kHz */
#define BITE2_DOWN ((int32_t)(0.2345 * HA_PER_OCT_Q8 * 256))   /* the second bite 0.23 octave lower: 10 to 8.5 kHz at STN 0 */
#define RATTLE_INC 11632044u         /* DST: the rattle at 130 Hz */
#define RATTLE_DEPTH Q31(0.8)        /* DST 127: the rattle takes the sizzle 14 dB down half the time */

/* DST: each partial's detune at DST 127, Q31 (+-3 to 9 %), so the metal cracks apart.
 * aligned(16) also lifts this file's .rodata to a cache line: m68k GCC otherwise
 * aligns the section to 2 bytes, and the generated tables sit on 16-byte offsets. */
static const int32_t det[HA_PARTIALS] __attribute__((aligned(16))) = {
    Q31(0.07), Q31(-0.05), Q31(0.09), Q31(-0.08), Q31(0.04), Q31(-0.06),
    Q31(0.08), Q31(-0.03), Q31(0.06), Q31(-0.09), Q31(0.05), Q31(-0.07),
};

int32_t ha_exp2_q30(int32_t oct, int *shift)
{
    int32_t f = (int32_t)(((uint32_t)oct & 0xffffffu) << 7);    /* the fraction, Q31 */
    /* a quartic fitted to 2^x on [0, 1), exact at both ends: half its coefficients, as
     * their sum is 1, past Q31 */
    int32_t p = Q31(0.34651605910829597) + qmul(f, Q31(0.12068988499443187) + qmul(f, Q31(0.026016183422094347)
                + qmul(f, Q31(0.006777872475177804))));
    *shift = oct >> 24;
    return HALF + qmul(f, p);
}

int32_t ha_tune(int knob)
{
    return (int32_t)((uint32_t)(knob - 64) << 19);     /* 3/8 semitone a step, -24 .. +23.6 */
}

/* TUN's share that moves the bands, the metal and the strike: 5/16 of it, +-0.625 octave */
static int32_t tune_oct(int32_t tune)
{
    return (tune >> 4) * 5;
}

int32_t ha_gain(int velocity)
{
    int32_t g = (velocity + 27) * 13944699;             /* (v + 27) / 154: 1 at 127, 0.82 at 100 */
    return g < 0 ? MW_QMAX : g;
}

static int clamp127(int x)
{
    return x < 0 ? 0 : x > 127 ? 127 : x;
}

static int32_t level(int knob)
{
    return knob >= 127 ? MW_QMAX : knob * 16909320;     /* 0..127 to 0..1, Q31 */
}

/* Coefficients at a place on one damping's grid (Q16). One clamp, then three products:
 * the old coef() cloned its whole body for each bound and multiplied the row index. */
static inline __attribute__((always_inline)) void coef_row(const struct ha_svf_c *row, int32_t idx,
                                                           struct ha_svf_c *c)
{
    if ((uint32_t)idx >= (uint32_t)HA_IDX_MAX)
        idx = idx < 0 ? 0 : HA_IDX_MAX - 1;
    int i = idx >> 16;
    int32_t f = (int32_t)(((uint32_t)idx & 0xffffu) << 15);
    const int32_t *a = (const int32_t *)(row + i);          /* a1,a2,a3 then the next point */
    c->a1 = a[0] + qmul(a[3] - a[0], f);
    c->a2 = a[1] + qmul(a[4] - a[1], f);
    c->a3 = a[2] + qmul(a[5] - a[2], f);
}

/* One sample of a zero-delay state-variable filter on states held in registers: returns
 * the band-pass. On the unit its four products run on two accumulators, so neither sum
 * waits on the other (README, Cost on the unit). */
static inline __attribute__((always_inline)) int32_t svf2(int32_t *ic1, int32_t *ic2, const struct ha_svf_c *c, int32_t x)
{
    int32_t v3 = x - *ic2, v1, v2;
#ifdef MW_DSP_HOST
    v1 = qsum2(c->a1, *ic1, c->a2, v3);
    v2 = qsum2(c->a2, *ic1, c->a3, v3);
#else
    __asm__ volatile ("mac.l %2,%3,%%acc0\n\tmac.l %4,%3,%%acc1\n\tmac.l %4,%5,%%acc0\n\tmac.l %6,%5,%%acc1\n\t"
                      "movclr.l %%acc0,%0\n\tmovclr.l %%acc1,%1"
                      : "=&d"(v1), "=&d"(v2) : "r"(c->a1), "r"(*ic1), "r"(c->a2), "r"(v3), "r"(c->a3));
#endif
    v2 += *ic2;
    *ic1 = 2 * v1 - *ic1;
    *ic2 = 2 * v2 - *ic2;
    return v1;
}

/* DST's reach: 127 is what 30 was on HA11 (past it the cymbal fell apart, by ear) */
static int32_t dst_level(int knob)
{
    return knob * 3994328;                              /* 30/127 of level(): 0..0.236, Q31 */
}

static uint32_t lcg(uint32_t n)
{
    return n * 1664525u + 1013904223u;
}

void ha_hit(struct ha_voice *s, const struct ha_knobs *k)
{
    if (!s->ready) {
        s->tune = ha_tune(k->tun);
        s->col = level(clamp127(k->col + (k->velocity - 100) / 3));
        s->mtl = level(k->mtl);
        s->dst = dst_level(k->dst);
        s->env = 0;
        s->senv = 0;
        s->ready = 1;
    }
    if (s->env < QUIET) {
        /* from silence: the same recording every time */
        for (int b = 0; b < HA_BANDS; b++) {
            s->band[b].ic1 = s->band[b].ic2 = 0;
        s->hlast = 0;
        s->wide[0] = s->wide[1] = 0;
            s->jit[b] = 0;
        }
        for (int j = 0; j < HA_PARTIALS; j++)
            s->ph[j] = (uint32_t)j * 0x9e3779b9u;      /* spread, the same each time */
        s->mlast = 0;
        s->rec = 0;
        s->noise = NOISE_SEED;
        s->jnoise = JIT_SEED;
    }
    int dv = k->velocity - 100;                        /* 100 plays the knobs as set */
    s->type = k->type < HA_TYPES ? k->type : 0;
    s->dmul = ha_dec_tab[k->dec & 127];
    s->hold = ha_hold_tab[k->dec & 127];
    s->amp = ha_gain(k->velocity);
    s->col_vel = dv / 3;
    int stk = clamp127(k->stk + dv / 2);
    s->senv = qmul(level(stk), BITE1_GAIN);
    s->senv2 = qmul(level(stk), BITE2_GAIN);
    s->swait = BITE2_WAIT;
    s->smul2 = ha_sln_tab[BITE2_LEN];
    s->strike2.ic1 = s->strike2.ic2 = 0;
    s->sramp2 = 0;
    s->smul = ha_sln_tab[STRIKE_LEN];
    s->sidx = HA_STRIKE_LO + (HA_STRIKE_HI - HA_STRIKE_LO) / 127 * (k->stn & 127);
    s->strike.ic1 = s->strike.ic2 = 0;
    s->sramp = 0;
    s->move = MW_QMAX;
    s->lowe = MW_QMAX;
    s->lwait = LOW_WAIT;
    s->attack = 1;                                      /* the first block ramps from where the envelope is */
}

/* The block's noise and its working samples. The render runs in the audio interrupt,
 * whose stack is small (sdk/machines/analog-rytm-mkii/audio-stack.json), one voice after
 * another, so one copy serves them all. */
static uint32_t nb[HA_FRAMES] __attribute__((aligned(16)));
static int32_t buf[HA_FRAMES] __attribute__((aligned(16)));

/* Quarter-rate metal, straight line. (m1-m0)>>2 times 1,2,3,4 across the four samples,
 * as a shift: the multiply was a mul.l on every sample and the product fits in 32 bits. */
static inline int32_t metal_at(const int32_t *mpt, int i)
{
    int32_t m0 = mpt[i >> 2];
    int32_t step = (mpt[(i >> 2) + 1] - m0) >> 2;
    int k = (i & 3) + 1;
    uint32_t u = (uint32_t)step;
    uint32_t p = u << (k >> 1);                         /* 1,2,2,4 */
    p += u & (uint32_t)-(int)(k == 3);                  /* the 3 */
    return m0 + (int32_t)p;
}

/* Twelve partials, eight points (a quarter of the block's rate), added into y. */
static void __attribute__((noinline)) metal_add(uint32_t *ph, const uint32_t *inc, const int32_t *gain, int32_t *y)
{
    for (int j = 0; j < HA_PARTIALS; j++) {
        uint32_t p = ph[j];
        int32_t g = gain[j];
        uint32_t step = inc[j];
        for (int q = 0; q < 8; q++) {
            p += step;
            int32_t v = (int32_t)p;
            y[q] += qmul(qmul(v, MW_QMAX - (v ^ (v >> 31))), g);
        }
        ph[j] = p;
    }
}

/* The three bands: the noise, each filter, the weighted sum into buf, the noise into nb. */
static void __attribute__((noinline)) mix_bands(const struct ha_svf_c *bc, int32_t w0, int32_t w1, int32_t w2,
                                                        struct ha_voice *s)
{
    /* The 4 and 5 kHz bands run at half the rate (their coefficients are for 24 kHz) on
     * every other noise sample, and are interpolated in a straight line, two samples late;
     * the wide 8 kHz band runs at the full rate and is held two samples too, so the three
     * still add as they did on the same noise (within 1 dB to 13 kHz, 1.7 dB less above). */
    int32_t p1 = s->band[0].ic1, p2 = s->band[0].ic2;
    int32_t q1 = s->band[1].ic1, q2 = s->band[1].ic2;
    int32_t r1 = s->band[2].ic1, r2 = s->band[2].ic2;
    int32_t hp = s->hlast, d0 = s->wide[0], d1 = s->wide[1];
    uint32_t n = s->noise;
    for (int i = 0; i < HA_FRAMES; i += 2) {
        n = lcg(n);
        nb[i] = n;
        int32_t nv = (int32_t)n >> 5;
        int32_t b0 = svf2(&p1, &p2, &bc[0], nv);
        int32_t b1 = svf2(&q1, &q2, &bc[1], nv);
        int32_t hc = qsum2(b0, w0, b1, w1);
        int32_t c2 = qmul(svf2(&r1, &r2, &bc[2], nv), w2);
        buf[i] = d0 + hp;
        d0 = d1;
        d1 = c2;
        n = lcg(n);
        nb[i + 1] = n;
        nv = (int32_t)n >> 5;
        c2 = qmul(svf2(&r1, &r2, &bc[2], nv), w2);
        buf[i + 1] = d0 + (hp >> 1) + (hc >> 1);
        d0 = d1;
        d1 = c2;
        hp = hc;
    }
    s->hlast = hp;
    s->wide[0] = d0;
    s->wide[1] = d1;
    s->noise = n;
    s->band[0].ic1 = p1; s->band[0].ic2 = p2;
    s->band[1].ic1 = q1; s->band[1].ic2 = q2;
    s->band[2].ic1 = r1; s->band[2].ic2 = r2;
}

/* The body, split so the DST shape and the plain shape are not one loop the compiler
 * copies. Only the shape that runs is fetched. The low-pass and the envelope stay with
 * the shape: one short pass, state in locals. */
static void __attribute__((noinline))
body_plain(int32_t *b, const int32_t *mpt, int32_t *recp, int32_t *ap, int32_t da)
{
    int32_t rec = *recp;
    int32_t a = *ap;
    for (int i = 0; i < HA_FRAMES; i++) {
        int32_t x = sshl(sadd(b[i], metal_at(mpt, i)), SRC_MAKEUP - 2);
        int32_t d = qmul(REC_LPF, (x >> 1) - (rec >> 1));
        rec += d;
        rec += d;
        a += da;
        b[i] = qmul(sshl(rec, 2), a) >> 1;
    }
    *recp = rec;
    *ap = a;
}

static uint32_t __attribute__((noinline))
body_drive(int32_t *b, const int32_t *mpt, int32_t *recp, int32_t *ap, int32_t da,
           uint32_t rp, uint32_t rinc, int32_t rdepth, int32_t drive)
{
    int32_t rec = *recp;
    int32_t a = *ap;
    for (int i = 0; i < HA_FRAMES; i++) {
        int32_t siz = b[i];
        rp += rinc;
        if ((int32_t)rp < -(1 << 29))
            siz -= qmul(siz, rdepth);
        int32_t f = sshl(qmul(sshl(sadd(siz, metal_at(mpt, i)), SRC_MAKEUP), drive), 2);
        if (f < -MW_QMAX)
            f = -MW_QMAX;
        f = sadd(f, qmul(f, HALF - qmul(qmul(f, f), HALF)));
        int32_t x = f >> 2;
        int32_t d = qmul(REC_LPF, (x >> 1) - (rec >> 1));
        rec += d;
        rec += d;
        a += da;
        b[i] = qmul(sshl(rec, 2), a) >> 1;
    }
    *recp = rec;
    *ap = a;
    return rp;
}

static void __attribute__((noinline))
strike_add(struct ha_voice *s, int32_t *b, const struct ha_svf_c *sc, const struct ha_svf_c *sc2,
           int strike, int bite2, int32_t sv, int32_t sv2, int32_t sa, int32_t kst,
           int sramp, int sramp2, int swait)
{
    int32_t smul = s->smul, smul2 = s->smul2;
    int32_t c1 = s->strike.ic1, c2 = s->strike.ic2;
    int32_t d1 = s->strike2.ic1, d2 = s->strike2.ic2;
    for (int i = 0; i < HA_FRAMES; i++) {
        if (strike) {
            uint32_t m = nb[i];
            int32_t sn = (int32_t)((m << 13) | (m >> 19)) >> 5;
            int32_t sb = svf2(&c1, &c2, sc, sn);
            int32_t g = qmul(sv, sa);
            if (sramp < STK_RAMP)
                g = (g >> STK_RAMP_SH) * ++sramp;
            b[i] = sadd(b[i], sshl(qmul(qmul(sb, kst), g), STK_MAKEUP));
            sv = qmul(sv, smul);
        }
        if (swait) {
            if (bite2)
                swait--;
        } else if (bite2) {
            uint32_t m = nb[i];
            int32_t sn = (int32_t)((m << 7) | (m >> 25)) >> 5;
            int32_t sb = svf2(&d1, &d2, sc2, sn);
            int32_t g = qmul(sv2, sa);
            if (sramp2 < STK_RAMP)
                g = (g >> STK_RAMP_SH) * ++sramp2;
            b[i] = sadd(b[i], sshl(qmul(qmul(sb, kst), g), STK_MAKEUP));
            sv2 = qmul(sv2, smul2);
        }
    }
    s->strike.ic1 = c1; s->strike.ic2 = c2;
    s->strike2.ic1 = d1; s->strike2.ic2 = d2;
    s->senv = sv > STK_FLOOR ? sv : 0;
    s->sramp = (uint8_t)sramp;
    s->senv2 = sv2 > STK_FLOOR ? sv2 : 0;
    s->swait = (uint8_t)swait;
    s->sramp2 = (uint8_t)sramp2;
}

static void __attribute__((noinline)) limit_out(const int32_t *b, int32_t *out)
{
    for (int i = 0; i < HA_FRAMES; i++) {
        int32_t y = b[i];
        if (y < -MW_QMAX)
            y = -MW_QMAX;
        out[i] = sadd(y, qmul(y, HALF - (qmul(y, y) >> 1)));
    }
}

void ha_render(struct ha_voice *s, const struct ha_knobs *k, int32_t *out)
{
#ifdef HA_PROBE
    uint32_t probe_t = PROBE_T();
#endif
    s->tune += (ha_tune(k->tun) - s->tune) >> SMOOTH;
    s->col += (level(clamp127(k->col + s->col_vel)) - s->col) >> SMOOTH;
    s->mtl += (level(k->mtl) - s->mtl) >> SMOOTH;
    s->dst += (dst_level(k->dst) - s->dst) >> SMOOTH;
    int32_t dst = s->dst;

    /* the bands: centres moved by TUN and each one's jitter, levels by COL */
    int32_t toct = tune_oct(s->tune);
    int32_t shift = ((toct >> 8) * HA_PER_OCT_Q8) >> 8;   /* grid points, Q16 */
    struct ha_svf_c bc[HA_BANDS], sc;
    uint32_t jn = s->jnoise;
    jn = lcg(jn);
    s->jit[0] += (((int32_t)jn >> 16) - s->jit[0]) >> 1;
    coef_row(ha_svf[Q_4], ha_band_idx[0] + shift + s->jit[0] + HALF_RATE, &bc[0]);
    jn = lcg(jn);
    s->jit[1] += (((int32_t)jn >> 16) - s->jit[1]) >> 1;
    coef_row(ha_svf[Q_35], ha_band_idx[1] + shift + s->jit[1] + HALF_RATE, &bc[1]);
    jn = lcg(jn);
    s->jit[2] += (((int32_t)jn >> 16) - s->jit[2]) >> 1;
    coef_row(ha_svf[Q_14], ha_band_idx[2] + shift + s->jit[2], &bc[2]);
    s->jnoise = jn;
    PROBE(0);

    int32_t col = s->col;
    int32_t w0 = sshl(qmul(qmul(ha_band_gain[0], ha_k[ha_band_q[0]]), MW_QMAX - col), 1);
    int32_t w1 = qmul(ha_band_gain[1], ha_k[ha_band_q[1]]);
    int32_t w2 = sshl(qmul(qmul(ha_band_gain[2], ha_k[ha_band_q[2]]), col), 1);

    /* the movement */
    if (s->type == 0) {
        w2 = sshl(qmul(w2, HALF + (s->move >> 1)), 1);     /* twice at the hit, once when settled */
        w0 = qmul(w0, s->lowe);
        s->move = qmul(s->move, BURST_MUL);
        if (s->lwait)
            s->lwait--;
        else
            s->lowe = qmul(s->lowe, LOW_MUL);
    } else if (s->type == 1) {
        int32_t dip = MW_QMAX - s->move;                    /* 0 at the hit */
        w2 = qmul(w2, MW_QMAX - qmul(DIP_DEPTH, dip));
        if (s->lwait) {
            s->lwait--;
            s->move = qmul(s->move, MW_QMAX - DIP_IN);
        } else {
            s->move += qmul(MW_QMAX - s->move, MW_QMAX - DIP_OUT);
        }
    }

    /* The metal is all below 2.5 kHz, so it is worked out at a quarter of the rate, nine
     * points a block (the first is the last block's last), and the samples between are
     * interpolated in a straight line. */
    int32_t mlev = METAL + qmul(METAL, s->mtl);
    int32_t mpt[HA_FRAMES / 4 + 1];
    uint32_t inc4[HA_PARTIALS];
    mpt[0] = s->mlast;
    for (int q = 1; q <= HA_FRAMES / 4; q++)
        mpt[q] = 0;
    {
        int e;
        int32_t m = ha_exp2_q30(toct, &e);
        for (int j = 0; j < HA_PARTIALS; j++) {
            uint32_t x = (uint32_t)qmul(ha_part_inc[j], m);
            uint32_t step = (e + 3 >= 0 ? x << (e + 3) : x >> -(e + 3));    /* four samples' step */
            if (dst)
                step += (uint32_t)qmul((int32_t)step, qmul(dst, det[j]));   /* DST cracks it; 0 adds nothing */
            inc4[j] = step;
        }
        metal_add(s->ph, inc4, ha_part_gain, mpt + 1);
        for (int q = 1; q <= HA_FRAMES / 4; q++)
            mpt[q] = qmul(mpt[q] >> 3, mlev);           /* the bands sit near 1/32: the metal 1/32 too */
    }
    s->mlast = mpt[HA_FRAMES / 4];
    PROBE(1);

    /* the envelope, with the hit's gain, ramped across the block; it holds first */
    int32_t e1;
    if (s->attack)
        e1 = MW_QMAX;
    else if (s->hold) {
        e1 = s->env;
        s->hold--;
    } else
        e1 = qmul(s->env, s->dmul);
    /* the ramp carries OUT_GAIN, so a sample takes one product for the envelope */
    int32_t a = qmul(qmul(s->env, s->amp), OUT_GAIN), a1 = qmul(qmul(e1, s->amp), OUT_GAIN);
    int32_t da = (a1 - a) / HA_FRAMES;
    s->env = e1;
    s->attack = 0;

    int32_t sv = s->senv, rec = s->rec, kst = ha_k[Q_STRIKE];
    int32_t sv2 = s->senv2;
    int swait = s->swait, sramp2 = s->sramp2;
    struct ha_svf_c sc2;
    int bite2 = sv2 > STK_FLOOR;
    if (bite2)
        coef_row(ha_svf[Q_STRIKE], s->sidx - BITE2_DOWN + shift, &sc2);
    int32_t sa = qmul(s->amp, OUT_GAIN);
    int sramp = s->sramp;
    int strike = sv > STK_FLOOR;
    if (strike)
        coef_row(ha_svf[Q_STRIKE], s->sidx + shift, &sc);
    /* DST: the rattle (its rate wanders a block, +-20 %), its depth, and the drive's gain / 4 */
    uint32_t rp = s->rattle;
    uint32_t rinc = RATTLE_INC + (uint32_t)(((int32_t)lcg(jn) >> 20) * 1110);
    int32_t rdepth = qmul(dst, RATTLE_DEPTH);
    int32_t drive = Q31(0.25) + qmul(dst, Q31(0.5));    /* x1 to x3 */

    mix_bands(bc, w0, w1, w2, s);
    PROBE(2);

    if (dst)
        rp = body_drive(buf, mpt, &rec, &a, da, rp, rinc, rdepth, drive);
    else
        body_plain(buf, mpt, &rec, &a, da);
    PROBE(3);

    /* Both bites in one pass. The second waits swait samples, as it did in its own loop.
     * When neither runs, the envelopes are already at the floor. */
    if (strike || bite2)
        strike_add(s, buf, &sc, &sc2, strike, bite2, sv, sv2, sa, kst, sramp, sramp2, swait);
    else {
        s->senv = 0;
        s->senv2 = 0;
        s->sramp = (uint8_t)sramp;
        s->swait = (uint8_t)swait;
        s->sramp2 = (uint8_t)sramp2;
    }

    PROBE(4);
    limit_out(buf, out);

    PROBE(5);
    s->rattle = rp;
    s->rec = rec;
}
