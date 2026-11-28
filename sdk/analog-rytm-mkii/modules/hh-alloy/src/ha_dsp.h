/* SPDX-License-Identifier: GPL-3.0-or-later */
/* HH ALLOY's voice: a body of twelve sine partials and white noise through three
 * band-passes whose balance moves through the hit, a DAC's reconstruction low-pass, the
 * envelope with its hold and a bright noise strike, all in Q31 fixed point
 * (modwerk/dsp.h). The same C builds on the host with -DMW_DSP_HOST for
 * tools/host_test.c. */
#ifndef HA_DSP_H
#define HA_DSP_H

#include <stdint.h>
#include "ha_tables.h"

#define HA_FRAMES 32
#define HA_RATE 48000
#define HA_Q24 (1 << 24)
#define HA_TYPES 3                  /* the movements on SRC: MOV1 MOV3 STAT */

/* The knobs and the hit, as the base gives them (0..127). */
struct ha_knobs {
    uint8_t tun, dec, stk, col, stn, dst, mtl;
    uint8_t type;                   /* 0..HA_TYPES - 1 */
    uint8_t velocity;               /* 1..127 */
    int32_t ratio;                  /* the note against 60, Q28 (not used: a hat's pitch is TUN) */
};

/* A zero-delay state-variable filter's state. */
struct ha_svf { int32_t ic1, ic2; };

struct ha_voice {
    struct ha_svf band[HA_BANDS], strike, strike2;
    uint32_t ph[HA_PARTIALS];       /* the metal's partials */
    uint32_t noise, jnoise;         /* the noise generators: restarted each hit from silence */
    int32_t jit[HA_BANDS];          /* each band's jitter, grid points Q16 */
    int32_t tune;                   /* TUN, smoothed, octaves Q24 */
    int32_t col, mtl, dst;          /* COL, MTL and DST, smoothed, Q31 */
    uint32_t rattle;                /* DST: the rattle's phase */
    int32_t col_vel;                /* the hit's velocity offset to COL, knob steps */
    int32_t env, dmul, amp;         /* the envelope, its multiplier a block (DEC, at the hit), the hit's gain */
    int32_t senv, smul, sidx;       /* the strike: its envelope, multiplier a sample and centre (taken at the hit) */
    int32_t senv2, smul2;           /* the second bite's envelope and multiplier */
    int32_t move, lowe;             /* the movement: the top's burst or dip, the lowest band's fade */
    int32_t rec;                    /* the DAC's reconstruction low-pass */
    int32_t hlast;                  /* the half-rate bands' last point */
    int32_t wide[2];                /* the wide band, held two samples to meet them */
    int32_t mlast;                  /* the metal's last point, a quarter rate */
    uint8_t type, attack, ready, hold, lwait, sramp, swait, sramp2;
} __attribute__((aligned(16)));

/* A new hit: DEC, STK, STN, the type and the velocity are taken here and hold for the hit. */
void ha_hit(struct ha_voice *s, const struct ha_knobs *k);
/* One block: HA_FRAMES samples into out, Q31. */
void ha_render(struct ha_voice *s, const struct ha_knobs *k, int32_t *out);

/* Pieces, exported for the host tests. */
int32_t ha_exp2_q30(int32_t oct, int *shift);       /* 2^oct: mantissa Q30 in [1, 2) and its shift */
int32_t ha_tune(int knob);                          /* TUN, octaves Q24 */
int32_t ha_gain(int velocity);                      /* the hit's gain, Q31 */

#endif
