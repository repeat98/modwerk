// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#ifndef NB_ENGINE_H
#define NB_ENGINE_H 
#include <stdint.h>
#define NB_COROS 4
#define NB_VOICES 8
#define NB_CHORDS 16
#define NB_OCTS 8
typedef struct {
    uint16_t ptch;
    uint8_t chrd;
    uint8_t detn;
    uint8_t volt;
    uint8_t octv;
    uint8_t tone;
    uint8_t coro;
    uint8_t sub;
    uint8_t sprd;
    uint8_t drft;
    uint8_t move;
    uint8_t nois;
    uint8_t crsh;
    uint8_t oct;     /* 0..NB_OCT_TOP: PTCH's 64 plays C1..C5 */
} NbControls;
#define NB_OCT_TOP 4u
typedef struct {
    uint32_t rng;
    uint32_t ph[NB_VOICES], sph;
    uint32_t inc[NB_VOICES], sinc;
    int32_t dt[NB_VOICES], rcp[NB_VOICES], fm[NB_VOICES];
    int32_t sdt, srcp;
    int32_t gl[NB_VOICES];
    int32_t wd[NB_VOICES], wt[NB_VOICES];
    int32_t bd[NB_COROS], bt[NB_COROS];
    int32_t g[NB_COROS];
    int32_t ring[16];
    int32_t lp[2], width, fade, subg;
    uint32_t nr;
    int32_t nz1, ng;
    int32_t hold_l, hold_r;
    uint8_t hold_n, hpad[3];
    uint8_t ready, nv, pad[2];
    struct {
        int32_t tone, widtht, subt, gt[NB_COROS], crush_shift, hold_len, ngt;
    } fr;
} Nb;
void nb_reset(Nb *k);
void nb_render_part(Nb *k, const NbControls *c, int16_t *left, int16_t *right, unsigned n, int fresh);
void nb_render_out(Nb *k, const NbControls *c, volatile uint32_t *dst, unsigned n, int fresh);
extern const uint32_t nb_root[361];
extern const uint16_t nb_cents[1201], nb_tone[128], nb_volt[128], nb_detn[128];
extern const int32_t nb_chord[NB_CHORDS][NB_COROS], nb_oct[NB_OCTS][NB_COROS];
#endif
