/* SPDX-License-Identifier: GPL-3.0-or-later */
/* sk_gate.h. Copied from SY MONO ms_gate.c: the amp's record as the base's
 * README and modwerk/amp.h describe it. Read-only; no AMP command writes. */
#include "sk_gate.h"

#define SILENCE 0x80u
#define GRACE 4
#define MARGIN 16

static uint32_t step_of(uint32_t rate)
{
    uint32_t e = rate >> 16 & 15, m = rate & 0xffff;
    uint32_t s = (0x7fffffffu - (m << 14)) >> e;
    return s > 32768u ? s - 32768u : 1;
}

uint32_t sk_gate_blocks(uint32_t rate)
{
    uint32_t step = step_of(rate);
    uint32_t n = rate >> 20 & 1 ? 0x40000000u / step
                                : 0x0a000000u / step;
    return n + MARGIN;
}

void sk_gate_hit(struct sk_gate *g)
{
    g->falling = 0;
    g->left = 0;
    g->rate = g->level = 0;
    g->grace = GRACE;
}

int sk_gate_block(struct sk_gate *g, int32_t state, uint32_t rate, uint32_t level)
{
    if (g->grace) {
        g->grace--;
        return 1;
    }
    if (state < 0)
        return 0;                       /* the amp is idle: its envelope has ended */
    if (rate || level) {
        if ((level & 0xff) != SILENCE || (state != 3 && state != 4)) {
            g->falling = 0;
            return 1;
        }
        if (!g->falling || rate != g->rate || level != g->level) {
            g->falling = 1;
            g->rate = rate;
            g->level = level;
            g->left = sk_gate_blocks(rate);
        }
    }
    if (!g->falling)
        return 1;
    if (g->left) {
        g->left--;
        return 1;
    }
    return 0;
}
