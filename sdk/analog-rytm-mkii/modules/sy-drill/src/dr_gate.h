/* SPDX-License-Identifier: GPL-3.0-or-later */
/* When a voice's analog AMP has surely closed, read from the records stock sends it
 * (modwerk/amp.h), so SY DRILL can go quiet: the base then ends the hit after its quiet
 * blocks and the voice costs nothing until its next trig. Pure C, host-tested. */
#ifndef DR_GATE_H
#define DR_GATE_H

#include <stdint.h>

struct dr_gate {
    uint32_t rate, level;           /* the record that started the running fall */
    uint32_t left;                  /* blocks until that fall is surely over */
    uint8_t falling;                /* a fall to silence is running */
    uint8_t grace;                  /* blocks after a hit when the amp is not read yet */
};

void dr_gate_hit(struct dr_gate *g);
/* One block: the amp's state and the record sent this block. 1 while the voice may still be
 * heard, 0 once its AMP has surely reached silence. */
int dr_gate_block(struct dr_gate *g, int32_t state, uint32_t rate, uint32_t level);
/* Blocks a fall with this rate word takes over the whole range, with margin. */
uint32_t dr_gate_blocks(uint32_t rate);

#endif
