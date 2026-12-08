/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Bounded USB MIDI reply path for the Digitakt II (#2524). Host-tested only: not linked into the base, no stock site
 * calls it. Contract: one complete MWL SysEx reply per call from one task, never a wait; busy means the reply was not
 * sent and the caller still owns its request. At most one descriptor loan and one immutable reply buffer at a time. */
#ifndef DT2_USB_TX_H
#define DT2_USB_TX_H

#include <stdint.h>

#define DT2_TX_MAX_SYSEX 384u     /* bytes of one reply, F0..F7 */
#define DT2_TX_STOCK_RESERVE 2u   /* free descriptors left to stock after our loan: a policy, not a proven budget */

enum dt2_tx_result {
    DT2_TX_SENT,
    DT2_TX_REJECTED,      /* empty, too long or not one complete SysEx message: a caller bug, nothing touched */
    DT2_TX_BUSY_LOAN,     /* our previous reply is in flight or awaiting release (or was just found dropped) */
    DT2_TX_BUSY_MUTEX,    /* stock holds the MIDI mutex */
    DT2_TX_BUSY_SYSEX,    /* stock's transmitter is mid-SysEx */
    DT2_TX_BUSY_ENDPOINT, /* host not reading, endpoint disabled, stalled, flushing or not idle */
    DT2_TX_BUSY_POOL,     /* free head empty, malformed, active, or stock's reserve would be taken */
    DT2_TX_QUARANTINED,   /* stock broke the model (unchecked descriptor, failed submit): off until reboot */
};

struct dt2_tx_counters {
    uint32_t sent, completed, short_transfers, errors, lost, rejected, busy[5], stale_callbacks, quarantines;
    uint32_t deferred, released; /* callbacks before release (RELEASING), and loans retired from it; not on the link */
};

enum dt2_tx_result dt2_tx_try_send(const uint8_t *sysex, uint32_t len);

/* Native callbacks installed at descriptor +0x24 and +0x28. Stock may call them from the USB IRQ or its periodic
 * task. Completion normally follows release; cancellation/drain can callback before release or head clearing.
 * The native policy masks/rechecks ownership and quarantines an ambiguous callback. */
void dt2_tx_complete(uint32_t transferred, const void *buf);
void dt2_tx_error(uint32_t len, const void *buf);

#ifdef __m68k__
uint32_t dt2_tx_timing_max(void);
uint32_t dt2_tx_timing_samples(void);
#endif
const struct dt2_tx_counters *dt2_tx_counters(void);

#endif
