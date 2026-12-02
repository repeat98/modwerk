/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Bounded USB MIDI reply path for the Digitakt II (#2524). Host-tested only: not linked into the base, no stock site
 * calls it. Contract: one complete MWL SysEx reply per call, never a wait; busy means the reply was not sent and the
 * caller still owns its request. At most one descriptor loan and one immutable reply buffer exist at a time. */
#ifndef DT2_USB_TX_H
#define DT2_USB_TX_H

#include <stdint.h>

#define DT2_TX_MAX_SYSEX 384u     /* bytes of one reply, F0..F7 */
#define DT2_TX_STOCK_RESERVE 2u   /* free descriptors left to stock after our loan: a policy, not a proven budget */

enum dt2_tx_result {
    DT2_TX_SENT,
    DT2_TX_REJECTED,      /* empty, too long or not one complete SysEx message: a caller bug, nothing touched */
    DT2_TX_BUSY_LOAN,     /* our previous reply is still in flight */
    DT2_TX_BUSY_MUTEX,    /* stock holds the MIDI mutex */
    DT2_TX_BUSY_SYSEX,    /* stock's USB parser or transmitter is mid-SysEx */
    DT2_TX_BUSY_ENDPOINT, /* endpoint not idle, disabled or flushing */
    DT2_TX_BUSY_POOL,     /* free head empty, malformed, active, or stock's reserve would be taken */
    DT2_TX_QUARANTINED,   /* a reset, cancellation or unexpected submit left ownership unproven: sending stays off */
};

struct dt2_tx_counters {
    uint32_t sent, completed, rejected, busy[5], stale_callbacks, quarantines;
};

enum dt2_tx_result dt2_tx_try_send(const uint8_t *sysex, uint32_t len);

/* Native callbacks. dt2_tx_complete: the transfer finished normally. dt2_tx_error: cancellation or drain, whose
 * descriptor release may still follow. dt2_tx_reset: the guarded bus-reset site, after stock rebuilt its pools. */
void dt2_tx_complete(uint32_t count, const void *buf);
void dt2_tx_error(const void *buf);
void dt2_tx_reset(void);

uint32_t dt2_tx_epoch(void);
const struct dt2_tx_counters *dt2_tx_counters(void);

#endif
