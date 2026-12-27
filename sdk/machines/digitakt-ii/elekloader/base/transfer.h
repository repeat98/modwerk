/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef DT2_TRANSFER_H
#define DT2_TRANSFER_H
#include "upload.h"
int dt2_transfer_batch(unsigned position, unsigned count);
void dt2_transfer_rx(const uint8_t *m, uint32_t len);
void dt2_transfer_tick(uint8_t *ctrl, const struct mu_context *upload, int prompt);
#endif
