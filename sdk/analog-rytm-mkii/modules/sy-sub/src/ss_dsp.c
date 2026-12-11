/* SPDX-License-Identifier: GPL-3.0-or-later */
/* SY SUB's voice (ss_dsp.h). Everything is 32-bit fixed point: the core has no FPU and the
 * module links no libgcc, so no float and no pow at run time (qmul is the EMAC on the unit).
 *
 * Per block (32 samples, 0.67 ms): the knobs are smoothed (a one-pole of 1/8 a block, about
 * 5 ms, so a p-lock never clicks), PNCH's envelope decays one block's worth, the note glides,
 * and the step for the block's end comes from 2^x. Per sample the step ramps there.
 *
 *   subs      a triangle and a dark square, both two octaves below, from the same phase (it restarts, punches and glides
 *             with the note), added after GRIT and MOD, so it is never driven or modulated
 *   core      the phase gives a sine, a triangle, a saw and a square, each at half scale
 *             (edges with a two-sample polyBLEP); CORE crossfades between two neighbours,
 *             and a one-pole at about 3 kHz rounds them
 *   MOD < 64  phase modulation by a sine at twice the note, on the sine and the triangle:
 *             the note's own pitch never moves (through-zero, linear)
 *   MOD > 64  REESE: a saw a few cents above, high-passed at 120 Hz (four poles) before it
 *             joins, so the sub below stays one mono phase
 *   GRIT      a complementary split at 90 Hz (low = one-pole, high = input - low, so
 *             low + high is the input exactly); only the high band is driven into the
 *             tapped shaper (TUBE asymmetric, FUZZ symmetric, FOLD a triangle fold), the
 *             result high-passed at 60 Hz so the shaper adds nothing below, and blended in
 *   out       two one-pole high-passes at 20 Hz (about 12 dB an octave below 30 Hz), a soft
 *             knee that flattens at 0.8 of full scale, and a DC blocker at 10 Hz after it,
 *             so the analog filter gets neither clipping nor DC */
#include "ss_dsp.h"
#include "modwerk/dsp.h"

#define Q31(x) ((int32_t)((x) * 2147483648.0))
#define HALF (1 << 30)
#define ONE27 (1 << 27)

#define INC_C2 5852465               /* note 60 at TUN 64: C2, 65.41 Hz */
#define INC_MAX 0x20000000u          /* 6 kHz */
#define SMOOTH 3

#define K_TONE Q31(0.32492)          /* 1 - exp(-2 pi 3000 / 48000) */
#define K_SPLIT Q31(0.011712)        /* 90 Hz */
#define K_WET Q31(0.0078235)         /* 60 Hz */
#define K_REESE Q31(0.015585)        /* 120 Hz, four poles */
#define K_OUT Q31(0.0026146)         /* 20 Hz */
#define K_DC Q31(0.0013081)          /* 10 Hz: the DC blocker after the knee */
#define FM_MAX Q31(0.35)             /* MOD's deepest index: 0.35 of a period, 2.2 radians */
#define DET_MIN Q31(4.0 / 1200 * 0.69314718)    /* REESE: 4 to 34 cents, as ln 2 x octaves */
#define DET_SPAN Q31(30.0 / 1200 * 0.69314718)
#define REESE_LVL Q31(0.4)
#define CORE_LVL Q31(0.62)            /* the core and the octave below: together about the level */
#define SUB_LVL Q31(0.48)             /* one sine alone had, peaks under the knee */
#define FADE 32                       /* the hit's crossfade: 32 samples, 0.7 ms */
#define GLIDE 20                      /* ss_glide's entry: about 8 ms, a touch between notes */
#define ONE_OCT (1 << 24)             /* DRP's fall: one octave, Q24 */
#define SUB2_LVL Q31(0.40)            /* the square two octaves below */
#define K_SQ Q31(0.015585)            /* 120 Hz: the square sub's low-pass */
#define SQ_LVL Q31(0.7071)
#define TUBE_BIAS (ONE27 / 5)       /* 0.2 */

/* each type's level after the shaper, so a GTYP change keeps the level (tools/host_test.c) */
static const int32_t makeup[SS_TYPES] = { Q31(0.42), Q31(0.203), Q31(0.25) };

int32_t ss_exp2_q30(int32_t oct, int *shift)
{
    int32_t f = (int32_t)(((uint32_t)oct & 0xffffffu) << 7);
    int32_t p = Q31(0.34651605910829597) + qmul(f, Q31(0.12068988499443187) + qmul(f, Q31(0.026016183422094347)
                + qmul(f, Q31(0.006777872475177804))));
    *shift = oct >> 24;
    return HALF + qmul(f, p);
}

static uint32_t shift_inc(uint32_t x, int e)
{
    if (e >= 0) {
        if (e > 30 || x > (INC_MAX >> e))
            return INC_MAX;
        return x << e;
    }
    return e < -31 ? 0 : x >> -e;
}

uint32_t ss_osc_inc(int32_t ratio, int32_t oct)
{
    int e;
    int32_t m = ss_exp2_q30(oct, &e);
    int32_t x = sshl(qmul(INC_C2, ratio), 3);
    x = sshl(qmul(x, m), 1);
    uint32_t inc = shift_inc((uint32_t)x, e);
    return inc ? inc : 1;
}

/* 1.5 v - 0.5 v^3 of v (Q27) held to [-1, 1]: Q31 */
static inline int32_t cubic(int32_t v)
{
    if (v >= ONE27)
        return MW_QMAX;
    if (v <= -ONE27)
        return -MW_QMAX;
    int32_t x = (int32_t)((uint32_t)v << 4);
    return sadd(x, (x - qmul(qmul(x, x), x)) >> 1);
}

static inline int32_t tri(uint32_t ph)
{
    uint32_t v = ph & 0x80000000u ? ~ph : ph;
    return (int32_t)((v << 1) ^ 0x80000000u);
}

int32_t ss_sat(int type, int32_t u)
{
    switch (type) {
    case SS_TUBE: {
        int32_t v = u > MW_QMAX - TUBE_BIAS ? MW_QMAX : u + TUBE_BIAS;
        return (cubic(v) >> 1) - (cubic(TUBE_BIAS) >> 1);     /* half scale: the bias moves it off centre */
    }
    case SS_FUZZ:
        return cubic(sshl(u, 1));
    default:                                    /* FOLD: a triangle of period 4, slope 1 at 0 */
        return tri(((uint32_t)u << 3) + 0x40000000u);
    }
}

static inline int32_t sine(uint32_t ph)
{
    return mw_wave(ss_sine, 8, ph, 15);         /* half scale */
}

/* (1 - x)^2 for x = t / dt: one half-scale step's correction (as SY MONO's) */
static inline int32_t blep(uint32_t t, uint32_t r)
{
    int32_t u = (int32_t)(~(t * r) >> 1);
    return qmul(u, u) >> 1;
}

/* the saw, rising through 0 with the sine, falling at the half period */
static inline int32_t saw(uint32_t ph, uint32_t inc, uint32_t r)
{
    int32_t s = (int32_t)ph >> 1;
    uint32_t q = ph - 0x80000000u;
    if (q < inc)
        s += blep(q, r);
    else if ((0u - q) < inc)
        s -= blep(0u - q, r);
    return s;
}

/* the square, high for the sine's positive half, at 0.71 so its RMS is the sine's */
static inline int32_t square(uint32_t ph, uint32_t inc, uint32_t r)
{
    int32_t s = (int32_t)ph >= 0 ? HALF - 1 : -HALF;
    uint32_t q = ph - 0x80000000u;
    if (q < inc)
        s += blep(q, r);
    else if ((0u - q) < inc)
        s -= blep(0u - q, r);
    if (ph < inc)
        s -= blep(ph, r);
    else if ((0u - ph) < inc)
        s += blep(0u - ph, r);
    return qmul(s, SQ_LVL);
}

/* the output's soft knee (at quarter scale, before the 20 Hz high-pass, which takes out the
 * DC an asymmetric bend leaves): straight to 0.6 of full scale out, then a quadratic bend
 * that reaches full scale smoothly, so nothing hard-clips into the analog filter */
#define KNEE Q31(0.28)
static inline int32_t knee(int32_t x)
{
    int32_t a = x < 0 ? -x : x;
    if (a <= KNEE)
        return x;
    int32_t d = a - KNEE;
    if (d >= Q31(0.24))
        a = Q31(0.40);
    else {
        int32_t dd = qmul(d, d);
        a = KNEE + d - (dd << 1) - qmul(dd, Q31(1.0 / 12));     /* d - d^2 / (4 x 0.12) */
    }
    return x < 0 ? -a : a;
}

static int32_t t_tun(int k)
{
    int st = k - 64;
    st = st < -24 ? -24 : st > 24 ? 24 : st;
    return st * 1398101;                        /* semitones to octaves, Q24 */
}

static int32_t t_mod(int k)
{
    if (k < 1)
        k = 1;
    return (k - 64) * 34087042;                 /* -1..1 (63 steps each way), Q31 */
}

static void targets(const struct ss_knobs *k, int32_t *tun, int32_t *core, int32_t *grit, int32_t *mod)
{
    *tun = t_tun(k->tun);
    *core = k->core * 124823;                   /* 0..0.94, Q24: the whole knob is the sine-to-triangle
                                                 * stretch (0..40 of the old 0..3 span, the user's choice) */
    *grit = k->grit * 16909320;                 /* 0..1, Q31 */
    *mod = t_mod(k->mod);
}

static int32_t depth(int k)
{
    return k * k * 4161;                        /* PNCH: 0 to 4 octaves, squared, Q24 */
}

void ss_hit(struct ss_voice *s, const struct ss_knobs *k)
{
    if (!s->ready) {
        targets(k, &s->tun, &s->core, &s->grit, &s->mod);
        s->tone = s->split = s->wet = s->rz1 = s->rz2 = s->rz3 = s->rz4 = s->hp1 = s->hp2 = s->dcb = 0;
        s->ratio = k->ratio;
        s->ready = 1;
    }
    s->ph = s->ph2 = 0;                         /* phase lock: every trig starts at the zero crossing */
    s->wraps = 0;                               /* and so do the octaves below */
    s->env = MW_QMAX;
    s->drop = 0;                                /* DRP starts its octave from the note */
    s->tail = s->last;                          /* a 0.7 ms crossfade from where the old sound was: */
    s->fade = FADE;                             /* the restart's step would click */
    s->inc = ss_osc_inc(s->ratio, s->tun + qmul(s->env, depth(k->pnch)));
}

void ss_render(struct ss_voice *s, const struct ss_knobs *k, int32_t *out)
{
    int32_t tt, tc, tg, tm;
    targets(k, &tt, &tc, &tg, &tm);
    s->tun += (tt - s->tun) >> SMOOTH;
    int32_t c0 = s->core;
    s->core += (tc - s->core) >> SMOOTH;
    int32_t g0 = s->grit;
    s->grit += (tg - s->grit) >> SMOOTH;
    s->mod += (tm - s->mod) >> SMOOTH;

    /* the note and PNCH, for the block's end */
    s->env = qmul(s->env, ss_punch[k->swp]);
    s->ratio += qmul(k->ratio - s->ratio, ss_glide[GLIDE]);   /* a short fixed glide */
    /* DRP: after the hit every oscillator ramps down exactly one octave, and stays there */
    if (k->drp) {
        s->drop += ss_drop[k->drp];
        if (s->drop > ONE_OCT)
            s->drop = ONE_OCT;
    }
    uint32_t end = ss_osc_inc(s->ratio, s->tun + qmul(s->env, depth(k->pnch)) - s->drop);
    uint32_t inc = s->inc;
    int32_t dinc = (int32_t)(end - inc) / SS_FRAMES;
    uint32_t r = 0xffffffffu / (end > inc ? end : inc);
    s->inc = end;

    /* CORE: one pair of neighbouring shapes this block, the crossfade ramping between them */
    int seg = c0 >> 24;
    if (seg > 2)
        seg = 2;
    int32_t f0 = c0 >= 3 << 24 ? MW_QMAX : (int32_t)(((uint32_t)c0 & 0xffffffu) << 7);
    int seg1 = s->core >> 24;
    int32_t f1 = seg1 > seg ? MW_QMAX : seg1 < seg ? 0
               : s->core >= 3 << 24 ? MW_QMAX : (int32_t)(((uint32_t)s->core & 0xffffffu) << 7);
    int32_t df = (f1 - f0) / SS_FRAMES, f = f0;

    /* MOD */
    int32_t m = s->mod;
    int32_t fm = m < 0 ? qmul(qmul(m, m), FM_MAX) : 0;
    int32_t det = 0, lvl = 0;
    if (m > 0) {
        int32_t mm = qmul(m, m);
        det = DET_MIN + qmul(mm, DET_SPAN);
        lvl = qmul(m >= HALF ? MW_QMAX : m << 1, REESE_LVL);
    }

    /* GRIT */
    int grit = g0 | s->grit;
    int32_t g = g0, dg = (s->grit - g0) / SS_FRAMES;
    int32_t drive = Q31(1.0 / 16) + qmul(qmul(g0, g0), Q31(15.0 / 16));
    int32_t ddrive = (Q31(1.0 / 16) + qmul(qmul(s->grit, s->grit), Q31(15.0 / 16)) - drive) / SS_FRAMES;
    int type = k->type < SS_TYPES ? k->type : 0;
    int32_t mk = makeup[type];

    uint32_t ph = s->ph, ph2 = s->ph2, wraps = s->wraps;
    int32_t tone = s->tone, split = s->split, wet = s->wet;
    int32_t rz1 = s->rz1, rz2 = s->rz2, rz3 = s->rz3, rz4 = s->rz4, hp1 = s->hp1, hp2 = s->hp2, dcb = s->dcb;
    int32_t fade = s->fade, tail = s->tail;
    int32_t sq1 = s->sq1, sq2 = s->sq2;
    for (int i = 0; i < SS_FRAMES; i++) {
        inc += (uint32_t)dinc;
        uint32_t was = ph;
        ph += inc;
        if (ph < was)
            wraps++;                            /* the octaves below count the note's periods */
        uint32_t pm = fm ? ph + ((uint32_t)qmul((int32_t)((uint32_t)sine(ph << 1) << 1), fm) << 1) : ph;
        int32_t a, b;
        switch (seg) {
        case 0:
            a = sine(pm);
            b = tri(pm + 0x40000000u) >> 1;
            break;
        case 1:
            a = tri(pm + 0x40000000u) >> 1;
            b = saw(ph, inc, r);
            break;
        default:
            a = saw(ph, inc, r);
            b = square(ph, inc, r);
            break;
        }
        f += df;
        int32_t x = a + qmul(b - a, f);
        tone += qmul(x - tone, K_TONE);
        x = qmul(tone, CORE_LVL) >> 1;          /* quarter scale from here: headroom for REESE and GRIT */

        if (lvl) {
            uint32_t i2 = inc + (uint32_t)qmul((int32_t)inc, det);
            ph2 += i2;
            int32_t y = saw(ph2, i2, r) >> 1;
            rz1 += qmul(y - rz1, K_REESE);
            y -= rz1;
            rz2 += qmul(y - rz2, K_REESE);
            y -= rz2;
            rz3 += qmul(y - rz3, K_REESE);
            y -= rz3;
            rz4 += qmul(y - rz4, K_REESE);
            y -= rz4;
            x += qmul(qmul(y, lvl), CORE_LVL);  /* at the core's level */
        }

        split += qmul(x - split, K_SPLIT);     /* always, so GRIT starts from a settled split */
        if (grit) {
            int32_t hi = x - split;
            drive += ddrive;
            int32_t y = qmul(ss_sat(type, sshl(qmul(hi, drive), 1)), mk);
            wet += qmul(y - wet, K_WET);
            y -= wet;
            g += dg;
            x = split + hi + qmul(y - hi, g);
        }

        /* the octave below, a clean sine always under the core (the double low end), added
         * after GRIT so nothing drives or modulates it */
        x += qmul(tri((ph >> 2) + (wraps << 30) + 0x40000000u) >> 1, SUB_LVL) >> 1;   /* a triangle two octaves below, rising through 0 */
        /* and a band-limited square two octaves below: a quarter of the note's step, so four
         * times the BLEP's reciprocal */
        sq1 += qmul((square((ph >> 2) + (wraps << 30), inc >> 2, r << 2) >> 1) - sq1, K_SQ);
        sq2 += qmul(sq1 - sq2, K_SQ);           /* two poles at 120 Hz: dark, so it sits under */
        x += qmul(sq2, SUB2_LVL) >> 1;
        hp1 += qmul(x - hp1, K_OUT);
        x -= hp1;
        hp2 += qmul(x - hp2, K_OUT);
        x -= hp2;
        x = knee(x);
        dcb += qmul(x - dcb, K_DC);
        int32_t y = sshl(x - dcb, 1);           /* the clean sine at half scale: room for GRIT and REESE */
        if (fade) {
            fade--;
            int32_t g = (FADE - fade) * (MW_QMAX / FADE);      /* 0 to 1 over FADE samples */
            y = qmul(y, g) + qmul(tail, MW_QMAX - g);
        }
        out[i] = y;
    }
    s->ph = ph;
    s->wraps = wraps;
    s->ph2 = ph2;
    s->tone = tone;
    s->split = split;
    s->wet = wet;
    s->rz1 = rz1;
    s->rz2 = rz2;
    s->rz3 = rz3;
    s->rz4 = rz4;
    s->hp1 = hp1;
    s->sq1 = sq1;
    s->sq2 = sq2;
    s->hp2 = hp2;
    s->dcb = dcb;
    s->last = out[SS_FRAMES - 1];
    s->fade = fade;
}
