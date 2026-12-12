// SPDX-License-Identifier: GPL-3.0-or-later
#ifndef MODWERK_MVL_VELOCITY_H
#define MODWERK_MVL_VELOCITY_H

#include <stdint.h>

// Candidate internal destinations, not yet exposed by a selector.
// These must be checked against stock persistence and all module claims before release.
enum { MVL_RELATIVE = 41, MVL_ABSOLUTE = 42 };

// offset is the stock LFO's depth-scaled, signed 8.8 result, not a phase/clock.
int32_t mvl_velocity(int32_t destination, int32_t velocity, int32_t offset);
int32_t mvl_note_velocity(int32_t track, int32_t velocity);

#endif
