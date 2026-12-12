/* SPDX-License-Identifier: GPL-3.0-or-later */
/* SY SUB's voice: a sub-bass oscillator in Q31 fixed point (modwerk/dsp.h). The same C
 * builds on the host with -DMW_DSP_HOST for tools/host_test.c. */
#ifndef SS_DSP_H
#define SS_DSP_H

#include <stdint.h>

#define SS_FRAMES 32
#define SS_RATE 48000
#define SS_TYPES 3                  /* GRIT's type, tapped: TUBE, FUZZ, FOLD */
#define SS_Q24 (1 << 24)

enum { SS_TUBE, SS_FUZZ, SS_FOLD };

/* The knobs and the note, as the base gives them (0..127). */
struct ss_knobs {
    uint8_t tun, core, pnch, swp, grit, mod, drp;
    uint8_t type;                   /* GRIT's type */
    int32_t ratio;                  /* the note against 60, Q28 */
};

struct ss_voice {
    uint32_t ph, ph2;               /* the oscillator and REESE's layer, a whole uint32 a period */
    uint32_t wraps;                 /* the note's periods since the hit: the octaves below' top phase bits */
    uint32_t inc;                   /* the step at the end of the last block */
    int32_t ratio;                  /* the note, glided, Q28 */
    int32_t env;                    /* PNCH's envelope, Q31, 1 at a hit */
    int32_t drop;                   /* DRP's fall since the hit, octaves Q24: 0 to exactly 1 */
    int32_t tun;                    /* TUN, smoothed, octaves Q24 */
    int32_t core;                   /* CORE, smoothed, 0..3 Q24 */
    int32_t grit, mod;              /* GRIT 0..1 and MOD -1..1, smoothed, Q31 */
    int32_t tone;                   /* the core's one-pole low-pass state */
    int32_t split;                  /* GRIT's 90 Hz low-pass state (the clean low band) */
    int32_t wet;                    /* the wet band's 60 Hz high-pass state */
    int32_t rz1, rz2, rz3, rz4;     /* REESE's four 120 Hz high-pass states */
    int32_t hp1, hp2;               /* the output's two 20 Hz high-pass states */
    int32_t dcb;                    /* the DC blocker's state, after the knee */
    int32_t last, tail;             /* the last sample out; at a hit, where the old sound was */
    int32_t fade;                   /* samples left of the hit's crossfade from tail to the new sound */
    int32_t sq1, sq2;               /* the square sub's two 120 Hz low-pass states */
    uint8_t ready;
};

/* A new hit: the phase restarts at zero, PNCH's envelope at its top, and the note glides
 * from the last one when GLD is up. */
void ss_hit(struct ss_voice *s, const struct ss_knobs *k);
/* One block: SS_FRAMES samples into out, Q31. */
void ss_render(struct ss_voice *s, const struct ss_knobs *k, int32_t *out);

/* Pieces, exported for the host tests. */
int32_t ss_exp2_q30(int32_t oct, int *shift);       /* 2^oct: mantissa Q30 in [1, 2) and its shift */
uint32_t ss_osc_inc(int32_t ratio, int32_t oct);    /* the step for a note (Q28) and an offset in octaves */
int32_t ss_sat(int type, int32_t x);                /* GRIT's shaper on a Q27-scaled input, out Q31 */
extern const int16_t ss_sine[257];
extern const int32_t ss_punch[128];
extern const int32_t ss_glide[128];
extern const int32_t ss_drop[128];

#endif
