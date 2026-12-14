/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef DT2_TRANSFER_H
#define DT2_TRANSFER_H
#include "upload.h"
/* IDENT word 23: bit 0 batch display, bit 1 transport known, bit 2 sequencer running.
 * Older bases sent only bit 0. Read stock's transport once per request, never from the audio interrupt. */
static inline uint32_t dt2_link_features(int stopped)
{
    return 1u | 2u | (stopped ? 0u : 4u);
}
int dt2_transfer_batch(unsigned position, unsigned count);
void dt2_transfer_rx(const uint8_t *m, uint32_t len);
void dt2_transfer_tick(uint8_t *ctrl, const struct mu_context *upload, int prompt);
#endif
