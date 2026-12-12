/* SPDX-License-Identifier: GPL-3.0-or-later */
/* SY DRILL's voice (dr_dsp.h). Everything is 32-bit fixed point: the core has no FPU and the
 * module links no libgcc, so no 64-bit products, no float and no pow at run time.
 *
 * At the hit: the impact train starts at once, at the velocity's size and full level; BEND
 * sets a pitch offset that falls away (the bit braking as it meets the wall).
 *
 * Per block: TUN is smoothed; the resonator's step and its period (a divide) come from TUN,
 * the note, BEND and LOAD's brake; the train's rate from RATE, LOAD and half of BEND. WALL
 * sets the comb's feedback and the damping in its loop, from hollow metal (0) to dense, dark
 * concrete (127). DEC lets the train fall, from 40 ms to held at 127. BEND falls back with
 * a 70 ms time constant.
 *
 * Per sample:
 *   - the train: a phase at 12 to 90 Hz. Each wrap is an impact: a 3 ms pulse less its slow
 *     mean, so a sharp push and a long shallow pull with no DC. JITT moves each period and
 *     each impact's size at random;
 *   - the grit: white noise through a band (two one-poles), gated by a 1.8 ms burst that each
 *     impact opens at GRIT's level;
 *   - the wall: a comb tuned to the note, its delay read with a linear fraction, a one-pole
 *     low-pass and the feedback in its loop. Its input is scaled by (1 - feedback) so WALL
 *     changes the colour more than the level;
 *   - the sub: a triangle at the resonator's pitch, raised by LOAD and following the train;
 *   - a DC blocker at 18 Hz, then LOAD's drive into a cubic soft clip, a second DC blocker
 *     for the clip's own, and two one-pole low-passes at 2.5 kHz: nothing shrill reaches the analog filter. */
#include "dr_dsp.h"
#include "dr_tables.h"
#include "modwerk/dsp.h"

#define Q31(x) ((int32_t)((x) * 2147483648.0))
#define HALF (1 << 30)
#define SMOOTH 3
#define MASK (DR_LINE - 1)

#define INC_C2 5852465               /* 65.406 Hz: TUN 64 at note 60 */
#define INC_12 1073742               /* the train at RATE 0: 12 Hz */
#define INC_MIN 2099203u             /* the comb's longest period: 2046 samples */
#define INC_MAX 178956970u           /* its shortest: 24 samples, 2 kHz */
#define RATE_STEP 384012             /* RATE: 12 to 90 Hz over 0..127, octaves Q24 a step */
#define LOAD_BRAKE 46236             /* LOAD slows the train by up to 0.35 octave */
#define LOAD_DETUNE 11009            /* and the wall by up to a semitone */
#define SEMI_Q24 1398101             /* a semitone, octaves Q24 */
#define BEND_STEP 264208             /* BEND: up to two octaves above at the hit */
#define K_IMP 2132622229             /* an impact's pulse: 3 ms */
#define K_GRIT 2122771797            /* a friction burst: 1.8 ms */
#define K_BEND 2127128506            /* BEND's fall a block: 70 ms */
#define A_MEAN Q31(0.004)            /* the pulse's slow mean */
#define A_LP 599353997               /* 2.5 kHz */
#define R_DC 2142429715              /* 18 Hz */
#define A_NOISE_LP Q31(0.45)
#define A_NOISE_BP Q31(0.7)

/* JITT by type, in tap order: MID, HI, OFF, LO. LOAD adds up to 0.08. */
static const int32_t jitt_depth[DR_JITTERS] = { Q31(0.15), Q31(0.35), 0, Q31(0.06) };

int32_t dr_exp2_q30(int32_t oct, int *shift)
{
    /* 2^f, f in [0, 1): 1 + f p(f), p a least-squares cubic, within 2e-5 */
    int32_t f = (int32_t)(((uint32_t)oct & 0xffffffu) << 7);
    int32_t t = Q31(0.01276896);
    t = Q31(0.0533688) + qmul(f, t);
    t = Q31(0.24071342) + qmul(f, t);
    t = Q31(0.6931225) + qmul(f, t);
    *shift = oct >> 24;
    return HALF + (qmul(f, t) >> 1);
}

uint32_t dr_scale(uint32_t x, int32_t oct)
{
    int e;
    int32_t m = dr_exp2_q30(oct, &e);
    uint32_t y = (uint32_t)sshl(qmul((int32_t)(x & 0x7fffffffu), m), 1);
    if (e >= 0) {
        if (e > 30 || y > (0x7fffffffu >> e))
            return 0x7fffffffu;
        return y << e;
    }
    return e < -31 ? 0 : y >> -e;
}

uint32_t dr_comb_inc(int32_t ratio, int32_t oct)
{
    uint32_t x = (uint32_t)sshl(qmul(INC_C2, ratio), 3);
    x = dr_scale(x, oct);
    if (x < INC_MIN)
        return INC_MIN;
    return x > INC_MAX ? INC_MAX : x;
}

uint32_t dr_period_q16(uint32_t inc)
{
    uint32_t q = 0xffffffffu / inc;
    uint32_t r = 0xffffffffu - q * inc;
    int s = 0;
    while ((inc >> s) >= 32768u)
        s++;
    uint32_t f = ((r >> s) << 16) / (inc >> s);
    if (f > 0xffffu)
        f = 0xffffu;
    return q << 16 | f;
}

uint32_t dr_rate_inc(int rate, int load, int32_t bend)
{
    int32_t oct = rate * RATE_STEP - load * LOAD_BRAKE + (bend >> 1);
    return dr_scale(INC_12, oct);
}

int32_t dr_tune(int knob)
{
    return (knob - 64) * SEMI_Q24;
}

int32_t dr_jitter(int jitt, int load)
{
    int32_t j = jitt_depth[jitt < DR_JITTERS ? jitt : 0];
    return j + load * (Q31(0.08) / 127);
}

int32_t dr_softclip(int32_t x, int32_t drive_q26)
{
    int32_t xd = sshl(qmul(x >> 2, drive_q26), 5);      /* Q29: up to 4 */
    if (xd >= (1 << 29))
        return MW_QMAX;
    if (xd <= -(1 << 29))
        return -MW_QMAX;
    int32_t v = (int32_t)((uint32_t)xd << 2);
    int32_t c = qmul(qmul(v, v), v);
    int32_t h = (v >> 1) + (v >> 2) - (c >> 2);         /* (1.5 v - 0.5 v^3) / 2 */
    return sadd(h, h);
}

static uint32_t rnd(uint32_t *seed)
{
    *seed = *seed * 1664525u + 1013904223u;
    return *seed;
}

void dr_hit(struct dr_voice *s, const struct dr_knobs *k)
{
    s->amp = k->velocity * (MW_QMAX / 127);
    s->train = MW_QMAX;
    s->ph = 0xffffffffu;            /* the first impact on the hit's first sample */
    s->bend = k->bend * BEND_STEP;
    if (!s->seed)
        s->seed = 0x5eed1234u;
}

void dr_render(struct dr_voice *s, const struct dr_knobs *k, int32_t *out)
{
    s->tune += (dr_tune(k->tun) - s->tune) >> SMOOTH;

    uint32_t inc_c = dr_comb_inc(k->ratio, s->tune + s->bend - k->load * LOAD_DETUNE);
    uint32_t per = dr_period_q16(inc_c);
    uint32_t dint = per >> 16;
    int32_t frac = (int32_t)((per & 0xffffu) >> 1);    /* Q15 */
    uint32_t inc_r = dr_rate_inc(k->rate, k->load, s->bend);
    if (!s->inc)
        s->inc = inc_r;
    int32_t jit = dr_jitter(k->jitt, k->load);

    int32_t g = Q31(0.985) - k->wall * (Q31(0.085) / 127);         /* feedback */
    int32_t ad = Q31(0.9) - k->wall * (Q31(0.75) / 127);           /* damping: the loop's low-pass */
    int32_t in_g = sshl(MW_QMAX - g, 2);                             /* (1 - g) x 4 */
    /* The gain into the clip, Q26: WALL's metal rings quieter than its concrete, so it is
     * lifted (8 at 0 to 2 at 127); LOAD drives it up to three times harder. */
    int32_t wg = (8 << 26) - k->wall * ((6 << 26) / 127);
    int32_t drive = sshl(qmul(wg, (1 << 29) + k->load * ((2 << 29) / 127)), 2);
    int32_t size = qmul(qmul(s->amp, s->train), Q31(0.6) + k->load * (Q31(0.4) / 127));
    int32_t gk = k->grit * (Q31(0.9) / 127);
    int32_t sub_to = qmul(s->train, k->load * (Q31(0.12) / 127));
    int32_t sub = s->sub_lvl, dsub = (sub_to - sub) >> 5;

    uint32_t ph = s->ph, inc = s->inc, w = s->w, sp = s->sub;
    int32_t imp = s->imp, mean = s->imp_lp, ge = s->grit, nlp = s->g_lp, nbp = s->g_bp;
    int32_t damp = s->damp, dcx = s->dc_x, dcy = s->dc_y, dcx2 = s->dc_x2, dcy2 = s->dc_y2, l1 = s->lp1, l2 = s->lp2;
    uint32_t seed = s->seed;
    int16_t *line = s->line;

    for (int i = 0; i < DR_FRAMES; i++) {
        uint32_t was = ph;
        ph += inc;
        if (ph < was) {                                 /* an impact */
            int32_t r1 = (int32_t)rnd(&seed), r2 = (int32_t)rnd(&seed);
            inc = inc_r + (uint32_t)qmul((int32_t)inc_r, qmul(jit, r1));
            int32_t a = MW_QMAX - qmul(jit, r2 < 0 ? -(r2 >> 1) : r2 >> 1) * 2;
            a = qmul(size, a);
            imp = sadd(imp, a);
            ge = sadd(ge, qmul(gk, a));
        }
        imp = qmul(imp, K_IMP);
        mean += qmul(A_MEAN, imp - mean);
        int32_t x = imp - mean;

        int32_t n = (int32_t)rnd(&seed) >> 1;
        nlp += qmul(A_NOISE_LP, n - nlp);
        nbp += qmul(A_NOISE_BP, (n - nlp) - nbp);
        x = sadd(x, qmul(nbp, ge));
        ge = qmul(ge, K_GRIT);

        uint32_t i0 = (w - dint) & MASK, i1 = (i0 - 1) & MASK;
        int32_t b0 = line[i0], b1 = line[i1];
        int32_t yd = (int32_t)((uint32_t)(b0 + (((b1 - b0) * frac) >> 15)) << 15);   /* Q30 */
        damp += qmul(ad, yd - damp);
        int32_t y = sadd(qmul(x, in_g), qmul(sadd(damp, damp), g));
        line[w & MASK] = (int16_t)(y >> 16);
        w++;

        sp += inc_c;
        int32_t tri = (int32_t)((sp & 0x80000000u ? ~sp : sp) << 1) ^ (int32_t)0x80000000;
        sub += dsub;
        y = sadd(y, qmul(tri, sub));

        int32_t h = (y >> 1) - (dcx >> 1) + qmul(dcy, R_DC);           /* Q30 */
        dcx = y;
        dcy = h;
        int32_t c = dr_softclip(sshl(h, 1), drive);
        int32_t h2 = (c >> 2) - (dcx2 >> 2) + qmul(dcy2, R_DC);        /* the clip's own DC, Q29 */
        dcx2 = c;
        dcy2 = h2;

        l1 += qmul(A_LP, h2 - l1);                     /* Q29: room for the blocker's overshoot */
        l2 += qmul(A_LP, l1 - l2);
        out[i] = sshl(qmul(l2, Q31(0.75)), 2);
    }

    s->ph = ph;
    s->inc = inc;
    s->w = w & MASK;
    s->sub = sp;
    s->sub_lvl = sub_to;
    s->imp = imp;
    s->imp_lp = mean;
    s->grit = ge;
    s->g_lp = nlp;
    s->g_bp = nbp;
    s->damp = damp;
    s->dc_x = dcx;
    s->dc_y = dcy;
    s->dc_x2 = dcx2;
    s->dc_y2 = dcy2;
    s->lp1 = l1;
    s->lp2 = l2;
    s->seed = seed;
    s->train = qmul(s->train, dr_dec_k[k->dec & 127]);
    s->bend = qmul(s->bend, K_BEND);
}
