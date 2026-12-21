/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef DT2_FX_PACKAGES_H
#define DT2_FX_PACKAGES_H
#include <stdint.h>
#define DT2_FX_SLOTS 14u
#define DT2_FX_MVRB 13u
extern const uint32_t dt2_fx_ids[DT2_FX_SLOTS];
extern volatile uint32_t dt2_fx_ready;
uint32_t dt2_fx_status(void);
uint32_t dt2_fx_progress(void);
int dt2_fx_packet(const volatile uint16_t *echo, uint32_t packet[16]);
#endif
