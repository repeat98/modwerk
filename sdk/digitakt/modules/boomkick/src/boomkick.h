/* SPDX-License-Identifier: MIT
 *
 * BoomKick: an analogue-style kick drum, a model fitted to oscilloscope
 * measurements of a vintage drum machine's bass drum (kettricken): a sine
 * that falls in pitch to its note, an exponential decay, a light harmonic
 * shaping (H2 -26 dB, H3 -35 dB) and a filtered click. Integer only, 48 kHz,
 * no allocation: it runs in the ColdFire's render.
 */
#ifndef BOOMKICK_H
#define BOOMKICK_H

#include <stdint.h>

#define BK_BLOCK 32u /* bk_render renders whole blocks of this length */

struct bk_voice {
    uint32_t phase;         /* sine phase, 32-bit */
    int32_t inc;            /* phase step now */
    int32_t inc_base;       /* phase step of the note itself */
    int32_t amp;            /* body amplitude, Q30 */
    int32_t env_slow;       /* SWEP/SWTM pitch envelope, Q30 */
    int32_t env_fast;       /* PNCH pitch envelope, Q30 */
    int32_t depth_slow;     /* SWEP: depth, Q15 (0.12 = the measured 54 -> 50 Hz) */
    int32_t depth_fast;     /* PNCH: depth, Q15 (7.0 = three octaves) */
    uint32_t amp_coef;      /* DCAY: amplitude factor a block, Q31 */
    uint32_t slow_coef;     /* SWTM: pitch envelope factor a block, Q31 */
    uint32_t fast_coef;     /* PNCH: its envelope's factor a block, Q31 */
    int32_t colour;         /* TONE: harmonic colour, 64 = as measured, 252 at most */
    int32_t click_env;      /* the click's pulse, Q15 */
    int32_t click_lp;       /* its low-pass state */
    int32_t click_cut;      /* TONE: low-pass coefficient, Q15 */
    int32_t click_amt;      /* CLIK: click level, Q15 */
    int32_t tail;           /* the previous hit's tail on a retrigger */
    int32_t last_y;
    int32_t hp_f;           /* TGHT: high-pass coefficient, 0 = off */
    int32_t hp_lp, hp_bp;
    int32_t hp_mix;         /* how much of the high-pass is heard, Q12: it fades in and out */
    uint32_t quiet;         /* samples since the voice fell silent */
    int32_t k_note;         /* the controls bk_set last turned into the above */
    uint8_t k_punch, k_tone, k_decay, k_sweep, k_swtm, k_tight;
    uint8_t asleep;         /* 1: renders zeros without computing */
};

/* Controls as the SRC page stores them. */
struct bk_params {
    int32_t pitch_q7;   /* the drum's note, MIDI note in 1/128 semitone */
    uint8_t punch;      /* PNCH 0..127: fast pitch drop, up to 3 octaves, 8..30 ms */
    uint8_t tone;       /* TONE 0..127: click brightness and harmonic colour */
    uint8_t decay;      /* DCAY 0..127: T60 0.1 s .. a minute; 127 holds */
    uint8_t velocity;   /* 0..127: the hit's level */
    uint8_t sweep;      /* SWEP 0..24: measured pitch drop, in semitones */
    uint8_t sweep_ms;   /* SWTM 0..127: its time constant, ms (0 = none) */
    uint8_t click;      /* CLIK 0..127: click level */
    uint8_t tight;      /* TGHT 0..127: low-cut following the note, 0 = off */
};

void bk_init(struct bk_voice *v);
void bk_set(struct bk_voice *v, const struct bk_params *p);
void bk_trigger(struct bk_voice *v, uint8_t velocity);
/* Writes n samples (a multiple of BK_BLOCK): 32767 is the model's full
 * scale; the click and TGHT may overshoot it, never past +-65534. */
void bk_render(struct bk_voice *v, int32_t *out, uint32_t n);

#endif
