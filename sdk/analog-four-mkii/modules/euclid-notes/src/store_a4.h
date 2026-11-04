/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_STORE_A4_H
#define EN_STORE_A4_H
#include "engine.h"
/* raw_pattern is stock's live pattern data, not its C++ Pattern object.
 * Native trigs own notes/velocities/rhythm/duration. These fields store only
 * the generator preferences not representable by ordinary stock trigs. */
int en_a4_preferences_read(void *raw_pattern,unsigned track,en_settings *settings);
void en_a4_preferences_write(void *raw_pattern,unsigned track,const en_settings *settings);
#endif
