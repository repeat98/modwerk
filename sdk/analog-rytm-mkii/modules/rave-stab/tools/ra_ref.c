/* SPDX-License-Identifier: GPL-3.0-or-later */
/* 0.1.0's per-sample render, kept for the host tests only: 0.2.0's render (src/ra_dsp.c) must
 * play the same, within a few LSB. Not built into the module. */
#include "ra_dsp.h"
#include "modwerk/dsp.h"

#define HALF (1 << 30)
#define SMOOTH 3
#define PW_STEP 25906152u
#define SQ_LEVEL ((int32_t)(0.58 * 2147483648.0))
#define PCH_FALL ((int32_t)(0.96722 * 2147483648.0))

void ra_render_ref(struct ra_voice *s, const struct ra_knobs *k, int32_t *out);

static inline int32_t blep(uint32_t t, uint32_t r)
{
    int32_t u = (int32_t)(~(t * r) >> 1);
    return qmul(u, u) >> 1;
}
void ra_render_ref(struct ra_voice *s, const struct ra_knobs *k, int32_t *out)
{
    s->tune += (ra_tune(k->tun, k->octave) - s->tune) >> SMOOTH;
    s->det += ((k->det << 16) - s->det) >> SMOOTH;
    s->wav += ((k->wav << 16) - s->wav) >> SMOOTH;

    int det = (s->det + 0x8000) >> 16, wav = (s->wav + 0x8000) >> 16;
    uint32_t inc[RA_NOTES], r[RA_NOTES], ph[RA_NOTES];
    int32_t g0[RA_NOTES], dg[RA_NOTES];
    uint8_t on[RA_NOTES];
    for (int j = 0; j < RA_NOTES; j++) {
        int32_t to = s->wait[j] ? 0 : MW_QMAX;     /* a waiting note fades out, then in at its turn */
        if (s->wait[j])
            s->wait[j]--;
        g0[j] = s->gain[j];
        dg[j] = (to >> 5) - (g0[j] >> 5);
        on[j] = g0[j] || to;
        s->gain[j] = to;
        inc[j] = ra_inc(k->ratio, s->tune + s->pitch + s->note[j] + ra_detune(det, j));
        r[j] = 0xffffffffu / inc[j];
        ph[j] = s->ph[j];
    }

    /* WAV: the saw's and the pulse's weights, the pulse's width and mean */
    int32_t ga, gb;
    uint32_t pw = 0x80000000u;
    if (wav <= 64) {
        gb = wav >= 64 ? MW_QMAX : wav * 33554432;     /* wav / 64 */
        ga = MW_QMAX - gb;
        gb = qmul(gb, SQ_LEVEL);
    } else {
        ga = 0;
        gb = SQ_LEVEL;
        pw -= (uint32_t)(wav - 64) * PW_STEP;
    }
    int32_t dc = HALF - (int32_t)(pw >> 1);         /* the pulse's mean, taken off */

    int32_t e1 = MW_QMAX;
    int32_t a = qmul(s->env, s->amp), a1 = qmul(e1, s->amp);
    int32_t da = (a1 - a) / RA_FRAMES;
    s->env = e1;
    s->attack = 0;

    s->pitch = qmul(s->pitch, PCH_FALL);

    for (int i = 0; i < RA_FRAMES; i++) {
        int32_t sum = 0;
        for (int j = 0; j < RA_NOTES; j++) {
            if (!on[j])
                continue;
            uint32_t p = ph[j] + inc[j];
            ph[j] = p;
            int32_t saw = (int32_t)(p ^ 0x80000000u) >> 1;
            int32_t pls = p < pw ? -HALF : HALF - 1;    /* falls at the wrap with the saw, rises at PW */
            uint32_t back = 0u - p;
            if (p < inc[j]) {                   /* just after the wrap */
                int32_t b = blep(p, r[j]);
                saw += b;
                pls += b;
            } else if (back < inc[j]) {         /* just before it */
                int32_t b = blep(back, r[j]);
                saw -= b;
                pls -= b;
            }
            uint32_t q = p - pw;                /* the pulse's rise */
            if (q < inc[j])
                pls -= blep(q, r[j]);
            else if ((0u - q) < inc[j])
                pls += blep(0u - q, r[j]);
            int32_t v = qsum2(saw, ga, pls - dc, gb) >> 2;
            if (dg[j])
                v = qmul(v, g0[j] + dg[j] * (i + 1));
            sum += v;
        }
        a += da;
        int32_t y = qmul(sum, a);
        out[i] = sadd(y, y >> 1);
    }
    for (int j = 0; j < RA_NOTES; j++)
        s->ph[j] = ph[j];
}
