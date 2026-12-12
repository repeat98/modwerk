/* SPDX-License-Identifier: GPL-3.0-or-later */
/* SY DRILL's voice: a train of jittered impacts (12 to 90 Hz) with a burst of friction noise
 * on each, into a tuned comb resonator with damping in its loop, a sub that follows the
 * resonator, a soft clip and a fixed low-pass, all in Q31 fixed point (modwerk/dsp.h). The
 * same C builds on the host with -DMW_DSP_HOST for tools/host_test.c. */
#ifndef DR_DSP_H
#define DR_DSP_H

#include <stdint.h>

#define DR_FRAMES 32
#define DR_RATE 48000
#define DR_LINE 2048                /* the comb's line, samples: its lowest pitch is about 23.5 Hz */
#define DR_JITTERS 4                /* the type: JITT, stepped by a tap of the RATE encoder */

struct dr_knobs {
    uint8_t tun, rate, load, dec, wall, grit, bend;
    uint8_t jitt;                   /* the type, 0..DR_JITTERS - 1 */
    uint8_t velocity;               /* 1..127 */
    int32_t ratio;                  /* the note against 60, Q28 */
};

struct dr_voice {
    int16_t line[DR_LINE];          /* the comb's delay line, Q15 */
    uint32_t w;                     /* the line's write position */
    uint32_t ph, inc;               /* the impact train: phase, this period's step */
    int32_t imp, imp_lp;            /* an impact's pulse and its slow mean (the pulse less it is asymmetric) */
    int32_t amp;                    /* the next impact's size: the velocity, LOAD */
    int32_t train;                  /* the train's level, falling by DEC */
    int32_t grit, g_lp, g_bp;       /* the friction burst's level, the noise's two filters */
    uint32_t seed;
    int32_t damp;                   /* the comb loop's low-pass state */
    uint32_t sub;                   /* the sub's phase, at the resonator's pitch */
    int32_t sub_lvl;                /* the sub's level, following the train */
    int32_t dc_x, dc_y;             /* the DC blocker before the clip */
    int32_t dc_x2, dc_y2;           /* and after it */
    int32_t lp1, lp2;               /* the fixed 2.5 kHz low-pass, Q29 */
    int32_t bend;                   /* BEND's pitch offset, octaves Q24, falling to 0 */
    int32_t tune;                   /* TUN, smoothed, octaves Q24 */
};

void dr_hit(struct dr_voice *s, const struct dr_knobs *k);
void dr_render(struct dr_voice *s, const struct dr_knobs *k, int32_t *out);

/* Pieces, exported for the host tests. */
int32_t dr_exp2_q30(int32_t oct, int *shift);                /* 2^oct: a mantissa (1.0 = 2^30) and a shift */
uint32_t dr_scale(uint32_t x, int32_t oct);                  /* x * 2^oct, held below 2^31 */
uint32_t dr_comb_inc(int32_t ratio, int32_t oct);            /* the resonator's step (2^32 a period) */
uint32_t dr_period_q16(uint32_t inc);                        /* 2^32 / inc, samples Q16 */
uint32_t dr_rate_inc(int rate, int load, int32_t bend);      /* the impact train's step */
int32_t dr_tune(int knob);                                   /* TUN, octaves Q24: semitones from 64 */
int32_t dr_jitter(int jitt, int load);                       /* the jitter's depth, Q31 */
int32_t dr_softclip(int32_t x, int32_t drive_q26);           /* Q31 in and out */

#endif
