/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef DT2_MACHINE_PACKAGES_H
#define DT2_MACHINE_PACKAGES_H
#include "loader.h"
#include <mk2/machines.h>

#define DT2_MACHINE_FEATURE 0x4000u
#define DT2_USB_PLAYERS 2u
/* Private USB machine ABI 2. Table indices are internal. Kit types are permanent. */
unsigned dt2_player_slot(uint32_t id);
uint32_t dt2_player_start(unsigned index);
int dt2_player_admit(const struct runtime_dsp *to);
const uint8_t *dt2_player_switch(unsigned index, const struct runtime_dsp *to, uint32_t *bytes);
int dt2_player_enabled(uint32_t id);
unsigned dt2_player_wire_type(unsigned type);
int dt2_player_tick(const struct runtime_module *m, void *ctrl);
void dt2_player_views(void);
void dt2_player_frame(int16_t *values, int stride);
const struct dt2_machine *dt2_player_record(uint32_t type);
void core_machine_forget_knobs(uint32_t type);
#endif
