/* SPDX-License-Identifier: GPL-3.0-or-later */
/* HH ALLOY's voice: one original hit by chevyone, 500 ms at 32 kHz in 6 bits
 * (ha_rom_table.h, tools/gen_rom.py), read at 32 kHz x TUN with a straight-line
 * interpolation, the way a drum machine's ROM plays its hat through a VCA. Per sample:
 * one table step, two reads, one product for the interpolation (in integers), the colour
 * tilt and the envelope: about 2.3 % of an audio block on a MKII (HA21).
 *
 * TUN the playback rate (+-0.625 octave), DEC the envelope over the hit's own fall (a hold
 * of a 20th of the fall, at most 20 ms, then the fall; 127 leaves the VCA open, so the hit
 * sounds as recorded), STK the strike: the first 6 ms up to twice as loud (127) or down to
 * nothing (0), 64 as recorded, COL a tilt around a one-pole at about 2 kHz (64 flat). The
 * last 32 ms of the table fade out in full precision as they play, so the end does not
 * click at the table's 6 bits. */
#ifndef HA_SYNTH
#include "ha_rom.h"
#include "ha_rom_table.h"
#include "ha_tables.h"
#include "modwerk/dsp.h"

#define Q31(x) ((int32_t)((x) * 2147483648.0))
#define HALF (1 << 30)
#define SMOOTH 3
#define STEP_BASE 43691                 /* 32 kHz / 48 kHz, Q16 */
#define STRIKE_LEN 288                  /* 6 ms of the output */
#define TILT_LP Q31(0.23)               /* 1 - exp(-2 pi 2 kHz / 48 kHz) */
#define OUT_GAIN Q31(0.7)
#define QUIET 2147484                   /* -60 dB: a hit from here starts the table afresh */
#define FADE_SH 26                      /* the fade: the last 2^(26-16) = 1024 table samples, 32 ms */

/* 2^oct: mantissa Q30 in [1, 2) and its shift (a quartic, exact at both ends) */
static int32_t exp2_q30(int32_t oct, int *shift)
{
    int32_t f = (int32_t)(((uint32_t)oct & 0xffffffu) << 7);    /* the fraction, Q31 */
    int32_t p = Q31(0.34651605910829597) + qmul(f, Q31(0.12068988499443187) + qmul(f, Q31(0.026016183422094347)
                + qmul(f, Q31(0.006777872475177804))));
    *shift = oct >> 24;
    return HALF + qmul(f, p);
}

int32_t ha_rom_tune(int knob)
{
    return (int32_t)((uint32_t)(knob - 64) << 19);     /* 3/8 semitone a step, octaves Q24 */
}

int32_t ha_rom_gain(int velocity)
{
    int32_t g = (velocity + 27) * 13944699;             /* (v + 27) / 154: 1 at 127, 0.82 at 100 */
    return g < 0 ? MW_QMAX : g;
}

static int32_t level(int knob)
{
    return knob >= 127 ? MW_QMAX : knob * 16909320;     /* 0..127 to 0..1, Q31 */
}

/* TUN's share that moves the playback: 5/16 of it, +-0.625 octave */
uint32_t ha_rom_step(int32_t tune)
{
    int e;
    int32_t m = exp2_q30((tune >> 4) * 5, &e);
    uint32_t st = (uint32_t)qmul(STEP_BASE << 15, m) >> 14;     /* STEP_BASE x 2^fraction, Q16 */
    return e >= 0 ? st << e : st >> -e;
}

void ha_rom_hit(struct ha_rom_voice *s, const struct ha_rom_knobs *k)
{
    if (!s->ready) {
        s->tune = ha_rom_tune(k->tun);
        s->col = level(k->col);
        s->env = 0;
        s->ready = 1;
    }
    if (s->env < QUIET)
        s->lp = 0;
    s->pos = 0;
    s->dmul = k->dec >= 127 ? MW_QMAX : ha_dec_tab[k->dec & 127];   /* 127: the VCA stays open */
    s->hold = ha_hold_tab[k->dec & 127];
    s->amp = qmul(ha_rom_gain(k->velocity), OUT_GAIN);
    int stk = k->stk + (k->velocity - 100) / 2;
    stk = stk < 0 ? 0 : stk > 127 ? 127 : stk;
    s->sgain = (stk - 64) * (MW_QMAX / 64);             /* -1 .. +0.98: the strike's extra gain, Q31 */
    s->sleft = STRIKE_LEN;
    s->attack = 1;
}

void ha_rom_render(struct ha_rom_voice *s, const struct ha_rom_knobs *k, int32_t *out)
{
    s->tune += (ha_rom_tune(k->tun) - s->tune) >> SMOOTH;
    s->col += (level(k->col) - s->col) >> SMOOTH;
    uint32_t step = ha_rom_step(s->tune);

    int32_t e1;
    if (s->attack)
        e1 = MW_QMAX;
    else if (s->hold) {
        e1 = s->env;
        s->hold--;
    } else
        e1 = qmul(s->env, s->dmul);
    int32_t a = qmul(s->env, s->amp), a1 = qmul(e1, s->amp);
    int32_t da = (a1 - a) / HA_ROM_FRAMES;
    s->env = e1;
    s->attack = 0;

    const uint32_t end = (uint32_t)HA_ROM_LEN << 16, fade = 1u << FADE_SH;
    uint32_t pos = s->pos;
    int32_t lp = s->lp, tilt = s->col;                  /* COL 64: tilt 1/2, doubled below: flat */
    int32_t sg = s->sgain, sleft = s->sleft, dsg = sg / STRIKE_LEN;

    for (int i = 0; i < HA_ROM_FRAMES; i++) {
        int32_t v = 0;
        if (pos < end) {
            uint32_t j = pos >> 16;
            int32_t f = (int32_t)(pos & 0xffffu);
            int32_t x0 = ha_rom[j], x1 = ha_rom[j + 1];
            v = (int32_t)((uint32_t)(x0 * 65536 + (x1 - x0) * f) << 8);    /* within +-127 << 24 */
            uint32_t left = end - pos;
            if (left < fade)                            /* the last 32 ms: a straight fade to 0 */
                v = qmul(v, (int32_t)(left << (31 - FADE_SH)));
            pos += step;
        }
        if (sleft) {                                    /* the strike: the first 6 ms scaled */
            v = sadd(v, qmul(v, sg));
            sg -= dsg;
            sleft--;
        }
        lp += qmul(TILT_LP, (v >> 1) - (lp >> 1)) * 2;   /* at half the step, so it cannot wrap */
        int32_t hi = v - lp;
        int32_t t = sadd(lp, sshl(qmul(hi, tilt), 1));
        a += da;
        out[i] = qmul(t, a);
    }
    s->pos = pos;
    s->lp = lp;
    s->sgain = sg;
    s->sleft = (uint16_t)sleft;
}
#endif
