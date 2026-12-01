/* SPDX-License-Identifier: GPL-3.0-or-later */
/* When a voice's analog AMP has surely closed, read from the records stock sends it
 * (modwerk/amp.h), so SY RAVE can go quiet: the base then ends the hit after its quiet
 * blocks and the voice costs nothing until its next trig. Pure C, host-tested. */
#ifndef RA_GATE_H
#define RA_GATE_H

#include <stdint.h>

struct ra_gate {
    uint32_t rate, level;           /* the record that started the running fall */
    uint32_t left;                  /* blocks until that fall is surely over */
    uint8_t falling;                /* a fall to silence is running */
    uint8_t grace;                  /* blocks after a hit when the amp is not read yet */
};

void ra_gate_hit(struct ra_gate *g);
/* One block: the amp's state and the record sent this block. 1 while the voice may still be
 * heard, 0 once its AMP has surely reached silence. */
int ra_gate_block(struct ra_gate *g, int32_t state, uint32_t rate, uint32_t level);
/* Blocks a fall with this rate word takes over the whole range, with margin. */
uint32_t ra_gate_blocks(uint32_t rate);

/* One SY RAVE at a time: six notes cost about 7 % of the audio block, so however many
 * tracks hold the machine only the last one hit plays. A voice another hit took over plays
 * one more block fading out (no click), then silence: the base ends its hit. */
struct ra_solo {
    int8_t owner;                   /* the voice that plays, -1 none yet */
    uint8_t ending;                 /* voices to fade out this block, one bit each */
};
enum { RA_SILENT, RA_FADE_OUT, RA_PLAY };

void ra_solo_hit(struct ra_solo *s, int v);
/* What voice v renders this block: RA_PLAY, RA_FADE_OUT (its last block) or RA_SILENT. */
int ra_solo_block(struct ra_solo *s, int v);

#endif
