/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "dt2-src.h"

#include <math.h>

static double knob_fraction(int value, int maximum)
{
    if (value <= 0) return 0;
    if (value >= maximum) return 1;
    return (double)value / maximum;
}

bool granello_dt2_frame_controls(struct granello_controls *controls, const int16_t *values,
                                int stride, unsigned track, uint16_t sent_position)
{
    if (!values || stride != GRANELLO_DT2_FRAME_STRIDE || track >= GRANELLO_DT2_TRACKS) return false;
    const int16_t *row = values + track * GRANELLO_DT2_FRAME_STRIDE;
    controls->size_ms = GRANELLO_MIN_SIZE_MS + (GRANELLO_MAX_SIZE_MS - GRANELLO_MIN_SIZE_MS) *
                        knob_fraction(row[GRANELLO_DT2_SIZE_SLOT], 0x7f00);
    controls->position = knob_fraction(row[GRANELLO_DT2_POS_SLOT], 0x7800);
    /* The packet holds the stock modulated position. Use its delta, keeping
       the fixed or step-locked anchor independent of the modulation. */
    controls->position_mod = knob_fraction(sent_position, 0x7800) - controls->position;
    return true;
}

bool granello_dt2_scan_turn(struct granello_controls *controls, bool granello_src,
                           unsigned encoder, int detents)
{
    if (!granello_src || encoder != GRANELLO_DT2_SCAN_ENCODER) return false;
    const double current = isfinite(controls->scan) ? fmin(1.0, fmax(-1.0, controls->scan)) : 0.0;
    const int old = (int)lround(current * 64);
    controls->scan = granello_dt2_scan_detents(old, detents) / 64.0;
    return true;
}
