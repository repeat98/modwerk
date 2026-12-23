// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#ifndef PP_ENGINE_H
#define PP_ENGINE_H 
#include <stdint.h>
typedef struct {
    uint16_t ptch;
    uint8_t rate;
    uint8_t amt;
    uint8_t divd;
    uint8_t sh;
    uint8_t tone;
    uint8_t mode;
    uint8_t rng;
    uint8_t sprd;
    uint8_t nois;
    uint8_t detn;
    uint8_t oct;     /* 0..PP_OCT_TOP: PTCH's 64 plays C1..C5 */
} PpControls;
#define PP_OCT_TOP 4u
typedef struct {
    uint32_t rng;
    uint32_t cph[2], mph;
    uint32_t inc[2];
    int32_t rcp[2];
    int32_t dt[2];
    int32_t modv;
    int32_t shv;
    int32_t pw;
    int32_t amg;
    int32_t lp[2], dc[2];
    int32_t width;
    int32_t fade;
    int32_t wd[2], wt[2];
    uint8_t step, ready, wph, pad;
    struct {
        uint32_t base[2], minc;
        int32_t amt16, sh16, amq, pwq;
        int32_t noise, tone, widtht;
        uint8_t mode, n;
    } fr;
} Pp;
void pp_reset(Pp *k);
void pp_render_part(Pp *k, const PpControls *c, int16_t *left, int16_t *right, unsigned n, int fresh);
void pp_render_out(Pp *k, const PpControls *c, volatile uint32_t *dst, unsigned n, int fresh);
extern const uint32_t pp_root[361], pp_rate[2][128], pp_detn[128];
extern const uint16_t pp_exp2[192], pp_tone[128], pp_amt[128], pp_sh[128];
#endif
