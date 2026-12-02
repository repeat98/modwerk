/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Bounded USB MIDI reply path (#2524), following docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md and
 * the OS 1.17 bindings in USB-TX.md: try-lock, idle endpoint only, one descriptor loan through stock's try allocator,
 * one immutable reply buffer pushed out of the data cache, and quarantine wherever stock leaves our model.
 * Packetization (USB-MIDI 1.0 section 4) and the cache push happen before the mask. */
#include "usb-tx.h"
#include "usb-tx-stock.h"

#define CABLE 0u                         /* stock's own USB-MIDI IN packets carry cable 0 */
#define PACKETS ((DT2_TX_MAX_SYSEX + 2u) / 3u)

enum loan { IDLE, IN_FLIGHT, QUARANTINED };

/* 512 bytes aligned to 512 never cross a 4 KiB page (one dTD buffer page) and start on a cache line. */
static uint8_t tx_buf[PACKETS * 4u] __attribute__((aligned(512)));
static uint32_t tx_len;
static volatile enum loan state = IDLE;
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
    for (uint32_t at = 0; at < out; at += DT2_CACHE_LINE) dt2_cache_push_line(tx_buf + at);
    return out;
}

static int in_pool(uintptr_t d)
{
    return d >= DT2_USB_POOL_START && d < DT2_USB_POOL_END && (d - DT2_USB_POOL_START) % DT2_USB_DESC_STRIDE == 0;
}

/* Under the mask: the head and DT2_TX_STOCK_RESERVE more free descriptors are well-formed and inactive, so the try
 * allocator neither spins nor hands out the last of them. A bounded walk; a terminating zero only past the reserve. */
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

static int endpoint_idle(const struct dt2_usb_ep_state *ep)
{
    return ep->configured == 1u && (ep->ctrl & DT2_USB_CTRL_TXE) && !(ep->ctrl & DT2_USB_CTRL_TXS) && !ep->flushing
        && !ep->prime && !ep->stat && !(ep->overlay_token & 0x80u) && !ep->sw_head && !ep->sw_tail;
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

/* A bus reset rebuilds the pool and clears the queue heads without calling back, after flushing every endpoint and
 * waiting for the controller. Our loan is gone when our descriptor is no longer the queue head or no longer carries
 * our callback (the allocator clears +0x24 on reuse). Completion and drain run in the USB interrupt, so a task never
 * sees them half-done. */
static void retire_if_dropped(void)
{
    uint32_t level = dt2_stock_irq_mask();
    if (state == IN_FLIGHT) {
        struct dt2_usb_ep_state ep;
        dt2_stock_ep_read(&ep);
        if (ep.sw_head != loaned || dt2_stock_desc_callback(loaned) != (uintptr_t)dt2_tx_complete) {
            loaned = 0;
            state = IDLE;
            counters.lost++;
        }
    }
    dt2_stock_irq_restore(level);
}

enum dt2_tx_result dt2_tx_try_send(const uint8_t *sysex, uint32_t len)
{
    if (!complete_sysex(sysex, len)) {
        counters.rejected++;
        return DT2_TX_REJECTED;
    }
    if (state == QUARANTINED) return DT2_TX_QUARANTINED;
    if (state == IN_FLIGHT) {
        retire_if_dropped();
        return busy(DT2_TX_BUSY_LOAN);
    }
    if (!dt2_stock_midi_mutex_try()) return busy(DT2_TX_BUSY_MUTEX);
    enum dt2_tx_result result = DT2_TX_BUSY_SYSEX;
    if (dt2_stock_midi_tx_mid_sysex()) goto unlock;

    uint32_t bytes = packetize(sysex, len);
    uint32_t level = dt2_stock_irq_mask();
    struct dt2_usb_ep_state ep;
    dt2_stock_ep_read(&ep);
    result = DT2_TX_BUSY_ENDPOINT;
    if (!endpoint_idle(&ep)) goto restore;
    result = DT2_TX_BUSY_POOL;
    uintptr_t head = dt2_stock_pool_free_head();
    if (!pool_admits(head)) goto restore;
    uintptr_t d = dt2_stock_desc_try_alloc();
    if (!d) goto restore;
    result = DT2_TX_QUARANTINED;
    if (d != head) {                     /* stock handed out a descriptor we did not check: never use or free it */
        quarantine();
        goto restore;
    }
    dt2_stock_desc_init(d, tx_buf, bytes, dt2_tx_complete, dt2_tx_error);
    loaned = d;
    tx_len = bytes;
    state = IN_FLIGHT;
    if (dt2_stock_ep_submit(d)) {        /* flushing was checked under this mask: stock left our model */
        quarantine();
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

/* Stock releases the descriptor to the free head, then calls back. A callback for our buffer whose descriptor is not
 * on the free head was not released first (the cancellation helper's order): the buffer may still be read. */
static int ours_released(const void *buf)
{
    return state == IN_FLIGHT && buf == tx_buf && dt2_stock_pool_free_head() == loaned;
}

static void retire(void)
{
    loaned = 0;
    state = IDLE;
}

void dt2_tx_complete(uint32_t transferred, const void *buf)
{
    if (state != IN_FLIGHT || buf != tx_buf) {
        counters.stale_callbacks++;
    } else if (!ours_released(buf)) {
        quarantine();
    } else {
        if (transferred != tx_len) counters.short_transfers++;
        counters.completed++;
        retire();
    }
}

void dt2_tx_error(uint32_t len, const void *buf)
{
    if (state != IN_FLIGHT || buf != tx_buf || len != tx_len) {
        counters.stale_callbacks++;
    } else if (!ours_released(buf)) {
        quarantine();
    } else {
        counters.errors++;
        retire();
    }
}

const struct dt2_tx_counters *dt2_tx_counters(void) { return &counters; }
