/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Shift Loop's engine: a looping shift register whose bits can flip as they
 * come round again. It knows nothing of the Digitakt, so the host tests in
 * tests/test_engine.c can run it. */
#ifndef SHIFT_LOOP_ENGINE_H
#define SHIFT_LOOP_ENGINE_H

#define SL_LEN_MIN    2
#define SL_LEN_MAX    16
#define SL_MUT_MAX    100   /* percent: the chance a bit flips as it comes round */
#define SL_RANGE_MAX  24    /* scale notes above the track's NOTE */
#define SL_GATE_MAX   127   /* 0 keeps the track's own trigs */
#define SL_VEL_MAX    127
#define SL_DIVS       3     /* shift every 1, 2 or 4 steps */
#define SL_SCALES     7

typedef struct {
    unsigned short reg;     /* the register; bit 0 is the newest */
    unsigned char len;      /* SL_LEN_MIN..SL_LEN_MAX bits */
    unsigned char mut;      /* 0..SL_MUT_MAX */
    unsigned char scale;    /* 0..SL_SCALES-1 */
    unsigned char range;    /* 0..SL_RANGE_MAX */
    unsigned char gate;     /* 0 = OFF, else 1..SL_GATE_MAX */
    unsigned char vel;      /* velocity spread 0..SL_VEL_MAX */
    unsigned char div;      /* 0..SL_DIVS-1 */
    unsigned char on;       /* 0 or 1 */
    unsigned char count;    /* steps since the last shift */
} sl_track;

typedef struct {
    signed char on;         /* 1 a trig, 0 none */
    signed char note;       /* 0..127 */
    signed char vel;        /* 1..127 */
} sl_step;

void sl_defaults(sl_track *t);
unsigned int sl_rand(unsigned int *state);
unsigned short sl_mask(unsigned int len);
/* One played step: shifts the register when the division says so.
 * Returns 1 when it shifted. */
int sl_advance(sl_track *t, unsigned int *rng);
/* Shift once, now: the newest bit is the oldest one, flipped at the chance MUT. */
void sl_shift(sl_track *t, unsigned int *rng);
/* Shift back once without flipping anything (the inverse of a shift at MUT 0). */
void sl_unshift(sl_track *t);
/* The register read as 0..255, whatever its length. */
unsigned int sl_value(const sl_track *t);
/* What the register says a step plays. note_base is the track's NOTE,
 * vel_base its VEL. */
void sl_step_of(const sl_track *t, int note_base, int vel_base, sl_step *out);
int sl_div_steps(unsigned int div);
const char *sl_scale_name(unsigned int scale);

#endif
