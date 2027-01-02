/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef GRANELLO_DT2_SRC_H
#define GRANELLO_DT2_SRC_H

#include "granello.h"

/* In a SAMPLE stand-in's custom knob array, entries 1 and 2 are C and E. */
#define GRANELLO_DT2_SRC_KNOBS { \
    [1] = {"Grain Size", "SIZE", 0}, \
    [2] = {"Position", "POS", 0}, \
}

enum {
    GRANELLO_DT2_TRACKS = 16,
    GRANELLO_DT2_FRAME_STRIDE = 71,
    GRANELLO_DT2_SIZE_SLOT = 27,
    GRANELLO_DT2_POS_SLOT = 31,
    GRANELLO_DT2_SCAN_ENCODER = 2, /* B in the 1-based ev_enc ABI */
};

/* Integer steps so the ColdFire panel can use the same center detent. */
static inline int granello_dt2_scan_detents(int current, int detents)
{
    int next = detents < -64 - current ? -64 : detents > 64 - current ? 64 : current + detents;
    if ((current < 0 && next > 0) || (current > 0 && next < 0)) return 0;
    return next;
}

/* Pair ev_frame_params with POS from the outgoing DSP packet for the same track and frame. */
bool granello_dt2_frame_controls(struct granello_controls *controls, const int16_t *values,
                                int stride, unsigned track, uint16_t sent_position);
/* Handle a B turn only on Granello's main SRC page. The caller supplies normalized detents. */
bool granello_dt2_scan_turn(struct granello_controls *controls, bool granello_src,
                           unsigned encoder, int detents);

#endif
