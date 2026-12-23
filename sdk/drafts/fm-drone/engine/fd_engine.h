// SPDX-License-Identifier: MIT
// Copyright (c) 2026 A Force Truly Evil
#ifndef FD_ENGINE_H
#define FD_ENGINE_H 
#include <stdint.h>
typedef struct {
    uint16_t ptch;
    uint8_t rtio;
    uint8_t rtio_frac;
    uint8_t dept;
    uint8_t beat;
    uint8_t fdbk;
    uint8_t dist;
    uint8_t voic;
    uint8_t brng;
    uint8_t move;
    uint8_t dtyp;
    uint8_t sprd;
    uint8_t oct;     /* 0..FD_OCT_TOP: PTCH's 64 plays C1..C5 */
} FdControls;
#define FD_OCT_TOP 4u
#define FD_PAIRS 4
#define FD_WALK 12
typedef struct {
    uint32_t rng;
    uint32_t cph[FD_PAIRS], mph[FD_PAIRS];
    int32_t fy[FD_PAIRS];
    int32_t wd[FD_WALK], wt[FD_WALK];
    int32_t r1q, r2q;
    int32_t dqs[FD_PAIRS];
    int32_t fbs_s[FD_PAIRS];
    int32_t drive_s, comp_s, mix_s;
    int32_t fade;
    int32_t width_s;
    int32_t pg[FD_PAIRS], mono;
    int32_t dcl, dcr;
    int32_t hold_l, hold_r;
    int32_t lim[FD_PAIRS];
    uint32_t dkey;
    int32_t ul, ur, vl, vr;
    uint8_t hold_n, ready, wph, half;
    struct {
        uint32_t cinc[FD_PAIRS], minc[FD_PAIRS];
        int32_t dqd[FD_PAIRS], fbsd[FD_PAIRS];
        int32_t dqt[FD_PAIRS], fbt[FD_PAIRS];
        int32_t drived, compd, mixd;
        int32_t width, bias, crush_shift;
        int32_t pgd[FD_PAIRS], pgt[FD_PAIRS], monod, monot;
        uint8_t np, hold_len, nr, fading, fbi;
    } fr;
} Fd;
void fd_reset(Fd *k);
void fd_render_part(Fd *k, const FdControls *c, int16_t *left, int16_t *right, unsigned n, int fresh);
void fd_render_out(Fd *k, const FdControls *c, volatile uint32_t *dst, unsigned n, int fresh);
extern const int16_t fd_sine[1025];
extern const int16_t fd_sine4k[4096];
extern const uint32_t fd_root_inc[361], fd_beat_fine[128], fd_beat_wide[128];
extern const int32_t fd_ratio1[17], fd_ratio2[17];
extern const uint16_t fd_dept[128], fd_drive[128], fd_fb[128];
extern const uint16_t fd_comp[3][128], fd_fbgain[128];
#endif
