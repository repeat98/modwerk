/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Bounded USB MIDI reply path (#2524), following docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md:
 * try-lock, idle endpoint only, one descriptor loan through stock's try allocator, one immutable reply buffer, and
 * quarantine wherever ownership cannot be proven. Packetization (USB-MIDI 1.0 section 4) happens before the mask. */
#include "usb-tx.h"
#include "usb-tx-stock.h"

#define CABLE 0u                         /* USB-MIDI cable of the MIDI interface: to verify on each USB profile */
#define PACKETS ((DT2_TX_MAX_SYSEX + 2u) / 3u)

enum loan { IDLE, IN_FLIGHT, QUARANTINED };

/* 512 bytes aligned to 512 never cross a 4 KiB page. DMA coherence of this buffer is not established yet. */
static uint8_t tx_buf[PACKETS * 4u] __attribute__((aligned(512)));
static uint32_t tx_len;
static volatile enum loan state = IDLE;
static volatile uint32_t epoch;
static uintptr_t loaned;
static struct dt2_tx_counters counters;

static int complete_sysex(const uint8_t *m, uint32_t len)
{
    if (!m || len < 2u || len > DT2_TX_MAX_SYSEX || m[0] != 0xf0u || m[len - 1u] != 0xf7u) return 0;
    for (uint32_t i = 1; i + 1u < len; ++i) if (m[i] & 0x80u) return 0;
    return 1;
}

static uint32_t packetize(const uint8_t *m, uint32_t len)
{
    uint32_t out = 0;
    for (uint32_t i = 0; i < len; i += 3u) {
        uint32_t n = len - i < 3u ? len - i : 3u, last = i + n == len;
        tx_buf[out] = (uint8_t)(CABLE << 4 | (last ? 4u + n : 4u));
        for (uint32_t k = 0; k < 3u; ++k) tx_buf[out + 1u + k] = k < n ? m[i + k] : 0u;
        out += 4u;
    }
    return out;
}

static int in_pool(uintptr_t d)
{
    return d >= DT2_USB_POOL_START && d < DT2_USB_POOL_END && (d - DT2_USB_POOL_START) % DT2_USB_DESC_STRIDE == 0;
}

/* Under the mask: the head and DT2_TX_STOCK_RESERVE more free descriptors are well-formed and inactive. A bounded
 * walk; a terminating zero is allowed only past the reserve. */
static int pool_admits(uintptr_t head)
{
    uintptr_t d = head;
    for (uint32_t i = 0; i <= DT2_TX_STOCK_RESERVE; ++i) {
        if (!in_pool(d) || dt2_stock_desc_active(d)) return 0;
        d = dt2_stock_pool_next(d);
        if (d && !in_pool(d)) return 0;
    }
    return 1;
}

static void quarantine(void)
{
    state = QUARANTINED;
    counters.quarantines++;
}

static enum dt2_tx_result busy(enum dt2_tx_result why)
{
    counters.busy[why - DT2_TX_BUSY_LOAN]++;
    return why;
}

enum dt2_tx_result dt2_tx_try_send(const uint8_t *sysex, uint32_t len)
{
    if (!complete_sysex(sysex, len)) {
        counters.rejected++;
        return DT2_TX_REJECTED;
    }
    if (state == QUARANTINED) return DT2_TX_QUARANTINED;
    if (state == IN_FLIGHT) return busy(DT2_TX_BUSY_LOAN);
    if (!dt2_stock_midi_mutex_try()) return busy(DT2_TX_BUSY_MUTEX);
    enum dt2_tx_result result = DT2_TX_BUSY_SYSEX;
    if (dt2_stock_usb_parser_mid_sysex() || dt2_stock_midi_tx_mid_sysex()) goto unlock;

    uint32_t seen = epoch, bytes = packetize(sysex, len);
    uint32_t level = dt2_stock_irq_mask();
    struct dt2_usb_ep_state ep;
    dt2_stock_ep_read(&ep);
    result = DT2_TX_BUSY_ENDPOINT;
    if (seen != epoch || state != IDLE || ep.sw_head || ep.sw_tail || ep.prime || ep.stat || ep.overlay_active
        || !ep.enabled || ep.flushing) goto restore;
    result = DT2_TX_BUSY_POOL;
    uintptr_t head = dt2_stock_pool_free_head();
    if (!pool_admits(head)) goto restore;
    uintptr_t d = dt2_stock_desc_try_alloc();
    if (!d) goto restore;
    result = DT2_TX_QUARANTINED;
    loaned = d;
    if (d != head) {                     /* stock handed out a descriptor we did not check: never free it ourselves */
        quarantine();
        goto restore;
    }
    dt2_stock_desc_init_terminal(d);
    tx_len = bytes;
    state = IN_FLIGHT;
    if (dt2_stock_ep_submit(d, tx_buf, bytes)) {
        quarantine();                    /* possibly queued: ownership unknown */
        goto restore;
    }
    counters.sent++;
    result = DT2_TX_SENT;
restore:
    dt2_stock_irq_restore(level);
unlock:
    dt2_stock_midi_mutex_release();
    if (result != DT2_TX_SENT && result != DT2_TX_QUARANTINED) busy(result);
    return result;
}

void dt2_tx_complete(uint32_t count, const void *buf)
{
    if (state != IN_FLIGHT || buf != tx_buf) {
        counters.stale_callbacks++;
    } else if (count != tx_len) {
        quarantine();
    } else {
        loaned = 0;                      /* stock released the descriptor before calling us */
        state = IDLE;
        counters.completed++;
    }
}

void dt2_tx_error(const void *buf)
{
    if (state == IN_FLIGHT && buf == tx_buf) quarantine(); /* release may follow this callback: not retired yet */
    else counters.stale_callbacks++;
}

void dt2_tx_reset(void)
{
    epoch++;
    if (state == IN_FLIGHT) quarantine(); /* the rebuilt pool owns the old descriptor; a late callback may hold tx_buf */
}

uint32_t dt2_tx_epoch(void) { return epoch; }
const struct dt2_tx_counters *dt2_tx_counters(void) { return &counters; }
