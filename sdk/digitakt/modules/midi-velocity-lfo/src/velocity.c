// SPDX-License-Identifier: GPL-3.0-or-later
#include "velocity.h"

int32_t mvl_velocity(int32_t destination, int32_t velocity, int32_t offset)
{
    // Never turn a note-off into a note-on, or reinterpret malformed input.
    if (velocity < 1 || velocity > 127)
        return velocity;
    if (destination != MVL_RELATIVE && destination != MVL_ABSOLUTE)
        return velocity;

    // Bound arithmetic even if the caller's LFO state is invalid.
    if (offset < -16384)
        offset = -16384;
    if (offset > 16384)
        offset = 16384;

    int32_t result;
    if (destination == MVL_RELATIVE) {
        // Full negative/positive excursion: 0/200 percent of this trig's velocity.
        // Nonnegative numerator gives symmetric, nearest-integer rounding.
        result = (velocity * (16384 + offset) + 8192) / 16384;
    } else {
        // Independent of the trig: centre 64, one velocity unit per 8.8 step.
        result = (16384 + offset + 128) / 256;
    }
    if (result < 1)
        return 1;
    if (result > 127)
        return 127;
    return result;
}
