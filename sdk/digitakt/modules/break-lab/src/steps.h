/* SPDX-License-Identifier: GPL-3.0-or-later */
/* BREAK_LAB: the FX steps, on which steps of a track the slices act, and the random numbers. Pure C, no OS
 * calls, so the host tests can run it. */
#ifndef BLAB_STEPS_H
#define BLAB_STEPS_H

typedef unsigned int blab_u32;

/* xorshift32; *state must not be 0 (blab_seed makes sure). */
blab_u32 blab_rand(blab_u32 *state);
void blab_seed(blab_u32 *state, blab_u32 seed);

/* ---- FX steps: on which steps of a track the effects act ---------------------------------------
 * A track's steps go in blocks of 16, shown as two rows of eight (or one of 16, linked). Each row has a
 * mode: MAN, the steps the musician switched on; PRB, each of those by a chance; EUC, so many hits spread
 * evenly, turned by ROT; RND, so many hits placed at random each time round. A filter narrows the steps a
 * row may use: those with a trig of their own, or every other step. */
enum { BLAB_ROW_MAN, BLAB_ROW_PRB, BLAB_ROW_EUC, BLAB_ROW_RND, BLAB_ROW_LINK, BLAB_ROW_MODES };
enum { BLAB_FILT_ALL, BLAB_FILT_TRIG, BLAB_FILT_ODD, BLAB_FILT_EVEN, BLAB_FILTERS };

typedef struct {
    unsigned char mode;         /* BLAB_ROW_*; LINK only on the second row: the first covers all 16 */
    unsigned char prb;          /* PRB: 0-100 % */
    unsigned char euc;          /* EUC: hits, 0 to the row's steps */
    unsigned char rot;          /* EUC: rotation, 0 to the row's steps - 1 */
    unsigned char rnd;          /* RND: hits, 0 to the row's steps */
    unsigned char filt;         /* BLAB_FILT_* */
} blab_row;

extern const char *const blab_row_name[BLAB_ROW_MODES];

void blab_row_init(blab_row *r);

/* The steps of one row of n (8 or 16) that the filter lets through: bit i is the row's step i. on: the
 * steps switched on; trigs: those with a trig of their own. */
unsigned int blab_row_allowed(const blab_row *r, unsigned int on, unsigned int trigs, int n);

/* The steps the effects act on this time round, a subset of blab_row_allowed. PRB and RND draw from
 * *rng; MAN and EUC do not. */
unsigned int blab_row_gate(const blab_row *r, unsigned int on, unsigned int trigs, int n, blab_u32 *rng);

/* A block of 16: both rows, or the first over all 16 when the second is LINK. */
unsigned int blab_block_gate(const blab_row *rows, unsigned int on, unsigned int trigs, blab_u32 *rng);
unsigned int blab_block_allowed(const blab_row *rows, unsigned int on, unsigned int trigs);

#endif
