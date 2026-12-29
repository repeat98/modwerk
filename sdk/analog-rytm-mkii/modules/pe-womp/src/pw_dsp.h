/* SPDX-License-Identifier: GPL-3.0-or-later */
/* PE WOMP's voice: a bendy tom (tools/proto.py is the model). The body is nine modes of a heavy skin whose pitch DEP
 * bends up and down over GLT's time, struck DLY after the attack; the attack is a band of noise and a pitched tick
 * (ATK, SNP) over a low thud. Every mode is a decaying sine made by a rotation, in Q31 fixed point (modwerk/dsp.h);
 * the same C builds on the host with -DMW_DSP_HOST for tools/host_test.c. */
#ifndef PW_DSP_H
#define PW_DSP_H

#include <stdint.h>

#define PW_FRAMES 32
#define PW_BODY_MODES 9
#define PW_MODES (PW_BODY_MODES + 1)    /* the body's and the tick */

/* The knobs and the hit, as the base gives them (0..127). */
struct pw_knobs {
    uint8_t tun, dep, atk, dec, dly, glt, snp;
    uint8_t velocity;           /* 1..127 */
    int32_t ratio;              /* the note against 60, Q28 */
};

struct pw_voice {
    int32_t x[PW_MODES], y[PW_MODES];       /* each mode's state, Q31: y is what sounds */
    int32_t rc[PW_MODES], rs[PW_MODES];     /* r cos w and r sin w, the rotation a sample */
    int32_t inc[PW_MODES];                  /* each mode's phase step before the bend, 0: the mode is off */
    int32_t r[PW_MODES];                    /* each mode's fall a sample, Q31 */
    int32_t pend[PW_BODY_MODES];            /* the body's start, waiting for DLY to pass */
    int32_t att0, batt;                     /* the hit's pitch bump (octaves Q24): its start, the body's now */
    int32_t tdrop;                          /* the tick's fall to its pitch, octaves Q24 */
    int32_t dep, bend, bstep, bdstep;       /* DEP (Q31), the body's bend now and a block's step up and down (Q24) */
    uint16_t bup, bdown, bwait, brise;      /* blocks of the bend's rise and fall to go; to the body; the rise */
    int32_t nenv, nthud, nsnap, nhp;        /* the strike noise: its level and its three lowpasses */
    int32_t nsa, nthg, nng;                 /* SNP's corner, the thud's and the attack noise's gains */
    uint32_t seed;
    uint16_t nleft;                         /* samples of noise still to play */
    uint8_t restart;                        /* the body was just struck: turn its rotations */
    uint8_t bodd;                           /* the bend turns the rotations every other block: this one's turn */
    uint8_t live;
};

/* A new hit on the voice, before its first block. What still rings of the last hit goes on ringing. */
void pw_hit(struct pw_voice *s, const struct pw_knobs *k);
/* One block: PW_FRAMES samples into out, Q31. */
void pw_render(struct pw_voice *s, int32_t *__restrict out);

/* Pieces, exported for the host tests. */
int32_t pw_exp2_neg(int32_t oct);                       /* 2^-oct for oct >= 0 in Q24, Q31 */
int32_t pw_pow2mul(int32_t v, int32_t oct);             /* v x 2^oct (oct Q24), -1 when it passes PW_INC_MAX */
int32_t pw_sin(uint32_t ph);                            /* the sine at a phase (a whole uint32 a period), Q31 */

#define PW_INC_MAX 1932735283                           /* 0.45 x fs: higher modes are left out */

#endif
