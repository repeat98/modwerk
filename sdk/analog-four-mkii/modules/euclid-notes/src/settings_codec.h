/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_SETTINGS_CODEC_H
#define EN_SETTINGS_CODEC_H
#include "engine.h"
/* Exact 46-bit native-store representation: 16 track bits and 30 pattern bits.
 * Rhythm, duration, fixed velocity and generated notes use native track data.
 * No percentage or range is quantized to fit storage. */
void en_settings_pack(const en_settings *settings, uint32_t words[2]);
/* Invalid/uninitialized words leave settings unchanged. Native rhythm fields
 * already in settings are preserved on success. */
int en_settings_unpack(en_settings *settings, const uint32_t words[2]);
#endif
