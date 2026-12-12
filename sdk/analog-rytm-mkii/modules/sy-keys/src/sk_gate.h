/* SPDX-License-Identifier: GPL-3.0-or-later */
/* When a voice's analog AMP has closed, from the records stock sends it
 * (modwerk/amp.h), so the oscillators can go quiet and the base can end the
 * hit. Copied from SY MONO's gate (ms_gate.h), not linked. Pure C, host-tested. */
#ifndef SK_GATE_H
#define SK_GATE_H

#include <stdint.h>

struct sk_gate {
    uint32_t rate, level;
    uint32_t left;
    uint8_t falling;
    uint8_t grace;
};

void sk_gate_hit(struct sk_gate *g);
int sk_gate_block(struct sk_gate *g, int32_t state, uint32_t rate, uint32_t level);
uint32_t sk_gate_blocks(uint32_t rate);

#endif
