/* SPDX-License-Identifier: GPL-3.0-or-later */
/* ra_gate.h. The amp's record (modwerk/amp.h, the base's README): a level word whose low byte
 * is the segment's target (signed, -128 silence) and a rate word: flags [23:20] (bit 20 a
 * one-pole segment, else linear) and a coefficient, exponent [19:16] and mantissa [15:0].
 * A rate and a level of 0 send nothing new: the running segment goes on. Stock repeats a
 * decay's record every block, so a fall starts when the record changes.
 *
 * Per tick of two samples a linear segment moves step / 2^23 levels and a one-pole one keeps
 * (2^31 - step) / 2^31 of its distance: a linear fall over the whole range takes 2^27 / step
 * blocks of 16 ticks, a one-pole one to within half a level about 0.78 x 2^30 / step. Both
 * are taken with margin, so the voice goes quiet only after the amp has closed, never
 * before. (The same reading as SY MONO's, written for this module: modules share no code.) */
#include "ra_gate.h"

#define SILENCE 0x80u               /* the target byte of a fall to silence */
#define GRACE 4                     /* blocks after a hit: its attack record may come late */
#define MARGIN 16                   /* blocks added to every estimate */
#define DECAYING 3                 /* amp states 3 and 4: decay and release (a2+0) */
#define RELEASING 4

static uint32_t step_of(uint32_t rate)
{
    uint32_t e = rate >> 16 & 15, m = rate & 0xffff;
    uint32_t s = (0x7fffffffu - (m << 14)) >> e;
    return s > 32768u ? s - 32768u : 1;
}

uint32_t ra_gate_blocks(uint32_t rate)
{
    uint32_t step = step_of(rate);
    uint32_t n = rate >> 20 & 1 ? 0x40000000u / step       /* one-pole: 2^30, 1.28 x ln 512 */
                                : 0x0a000000u / step;      /* linear: 1.25 x 2^27 */
    return n + MARGIN;
}

void ra_gate_hit(struct ra_gate *g)
{
    g->falling = 0;
    g->left = 0;
    g->rate = g->level = 0;
    g->grace = GRACE;
}

int ra_gate_block(struct ra_gate *g, int32_t state, uint32_t rate, uint32_t level)
{
    if (g->grace) {
        g->grace--;
        return 1;
    }
    if (state < 0)
        return 0;                                   /* the amp is idle: its envelope has ended */
    if (rate || level) {
        if ((level & 0xff) != SILENCE || (state != DECAYING && state != RELEASING)) {
            g->falling = 0;                         /* an attack, a hold, a level kept */
            return 1;
        }
        if (!g->falling || rate != g->rate || level != g->level) {
            g->falling = 1;                         /* a fall to silence starts */
            g->rate = rate;
            g->level = level;
            g->left = ra_gate_blocks(rate);
        }
    }
    if (!g->falling)
        return 1;                                   /* nothing falling: AMP DEC at INF, held */
    if (g->left) {
        g->left--;
        return 1;
    }
    return 0;
}

void ra_solo_hit(struct ra_solo *s, int v)
{
    if (s->owner >= 0 && s->owner != v)
        s->ending |= (uint8_t)(1u << s->owner);
    s->owner = (int8_t)v;
    s->ending &= (uint8_t)~(1u << v);
}

int ra_solo_block(struct ra_solo *s, int v)
{
    if (v == s->owner)
        return RA_PLAY;
    if (s->ending & (1u << v)) {
        s->ending &= (uint8_t)~(1u << v);
        return RA_FADE_OUT;
    }
    return RA_SILENT;
}
