/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Bounded USB MIDI reply path (#2524), following docs/verification/2026-11-26-digitakt-ii-bounded-transmit.md and
 * the OS 1.17 bindings in USB-TX.md: try-lock, idle endpoint only, one descriptor loan through stock's try allocator,
 * one immutable reply buffer pushed out of the data cache, and quarantine wherever stock leaves our model.
 * Packetization (USB-MIDI 1.0 section 4) and the cache push happen before the mask. */
#include "usb-tx.h"
#include "usb-tx-stock.h"

/* The earlier recovery model is retained for host fault-injection only. */
#if defined(DT2_TX_MODEL_RECOVERY) && defined(__m68k__)
#error Model recovery is not admitted on a Digitakt II
#endif
#ifdef DT2_TX_MODEL_RECOVERY
#define MODEL_RECOVERY 1
#else
#define MODEL_RECOVERY 0
#endif

#define CABLE 0u                         /* stock's own USB-MIDI IN packets carry cable 0 */
#define PACKETS ((DT2_TX_MAX_SYSEX + 2u) / 3u)

/* RELEASING: stock called back for our buffer before it released the descriptor (the cancellation helper's order,
 * or an old loan's callback arriving late). The buffer may still be read, so it stays ours until the descriptor is
 * provably out of the controller; then the loan retires. QUARANTINED is left only for stock breaking the model. */
enum loan { IDLE, IN_FLIGHT, RELEASING, QUARANTINED };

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
    uintptr_t d = head, seen[DT2_TX_STOCK_RESERVE + 1u];
    for (uint32_t i = 0; i <= DT2_TX_STOCK_RESERVE; ++i) {
        if (!in_pool(d) || dt2_stock_desc_active(d)) return 0;
        seen[i] = d;
        d = dt2_stock_pool_next(d);
        if (d && !in_pool(d)) return 0;
        /* A repeated free entry is not another reserve, and may still name the loan we are about to take.
         * Check only this bounded prefix; do not extend the masked walk over stock's entire pool. */
        for (uint32_t j = 0; j <= i; ++j) if (d == seen[j]) return 0;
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
 * our callback (the allocator clears +0x24 on reuse). The stock periodic task can also drain callbacks before clearing heads. The native policy masks
 * and rechecks every observation below, and quarantines an ambiguous loan; only the host model may recover. */
static void retire_if_dropped(void)
{
    uint32_t level = dt2_stock_irq_mask();
    struct dt2_usb_ep_state ep;
    dt2_stock_ep_read(&ep);
    /* A completion may have interrupted try_send immediately before the mask. */
    if (state != IN_FLIGHT && state != RELEASING) {
        dt2_stock_irq_restore(level);
        return;
    }
    int reused = dt2_stock_desc_callback(loaned) != (uintptr_t)dt2_tx_complete;
    if (state == IN_FLIGHT && (ep.sw_head != loaned || reused)) {
        counters.lost++;
        if (MODEL_RECOVERY) {
            loaned = 0;
            state = IDLE;
        } else {
            quarantine();
        }
    } else if (state == RELEASING && !ep.prime && !ep.stat && !(ep.overlay_token & 0x80u)
            && (reused || (!dt2_stock_desc_active(loaned) && ep.sw_head != loaned && ep.sw_tail != loaned))) {
        /* The controller holds nothing on the endpoint (no PRIME or STAT bit, inactive overlay), and our descriptor
         * was handed out again or is inactive and off the software list: nothing can still read our buffer, which
         * the next try_send rewrites before its own endpoint check. Cancellation clears the status before it
         * releases, so the hardware checks keep the loan until the controller has really let go. */
        loaned = 0;
        state = IDLE;
        counters.released++;
    }
    dt2_stock_irq_restore(level);
}

#ifdef __m68k__
/* Single sender task. The envelope includes interrupts taken at either edge. */
static uint32_t mask_max_ticks, mask_samples;
#define TIMER_COUNT (*(volatile const uint32_t *)0xfc07000cu)
uint32_t dt2_tx_timing_max(void) { return mask_max_ticks; }
uint32_t dt2_tx_timing_samples(void) { return mask_samples; }
#endif

enum dt2_tx_result dt2_tx_try_send(const uint8_t *sysex, uint32_t len)
{
    if (!complete_sysex(sysex, len)) {
        counters.rejected++;
        return DT2_TX_REJECTED;
    }
    /* One observation: an IRQ can move a live loan to terminal quarantine. */
    enum loan observed = state;
    if (observed == QUARANTINED) return DT2_TX_QUARANTINED;
    if (observed == IN_FLIGHT || observed == RELEASING) {
        retire_if_dropped();
        return busy(DT2_TX_BUSY_LOAN);
    }
    if (!dt2_stock_midi_mutex_try()) return busy(DT2_TX_BUSY_MUTEX);
    enum dt2_tx_result result = DT2_TX_BUSY_SYSEX;
    if (dt2_stock_midi_tx_mid_sysex()) goto unlock;

    uint32_t bytes = packetize(sysex, len);
#ifdef __m68k__
    uint32_t begin = TIMER_COUNT;
#endif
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
#ifdef __m68k__
    uint32_t elapsed = TIMER_COUNT - begin;
    if (elapsed > mask_max_ticks) mask_max_ticks = elapsed;
    mask_samples++;
#endif
unlock:
    dt2_stock_midi_mutex_release();
    if (result != DT2_TX_SENT && result != DT2_TX_QUARANTINED) busy(result);
    return result;
}

/* Stock releases the descriptor to the free head, then calls back. A callback for our buffer whose descriptor is not
 * on the free head was not released first (the cancellation helper's order, or a late callback of an old loan on the
 * same buffer): the buffer may still be read, so the loan waits in RELEASING for retire_if_dropped. */
static int ours_released(const void *buf)
{
    if (!MODEL_RECOVERY) {
        struct dt2_usb_ep_state ep;
        dt2_stock_ep_read(&ep);
        int safe = loaned && state == IN_FLIGHT && buf == tx_buf
            && dt2_stock_pool_free_head() == loaned
            && dt2_stock_desc_callback(loaned) == (uintptr_t)dt2_tx_complete
            && !dt2_stock_desc_active(loaned) && !ep.prime && !ep.stat
            && !(ep.overlay_token & 0x80u) && !ep.flushing
            && !ep.sw_head && !ep.sw_tail;
        return safe;
    }
    return (state == IN_FLIGHT || state == RELEASING) && buf == tx_buf && dt2_stock_pool_free_head() == loaned;
}

static void retire(void)
{
    loaned = 0;
    state = IDLE;
}

static void defer(void)
{
    if (MODEL_RECOVERY) {
        state = RELEASING;
        counters.deferred++;
    } else {
        quarantine();
    }
}

void dt2_tx_complete(uint32_t transferred, const void *buf)
{
    uint32_t level = 0;
    if (!MODEL_RECOVERY) level = dt2_stock_irq_mask();
    if ((state != IN_FLIGHT && state != RELEASING) || buf != tx_buf) {
        counters.stale_callbacks++;
    } else if (!ours_released(buf)) {
        defer();
    } else {
        if (transferred != tx_len) counters.short_transfers++;
        counters.completed++;
        retire();
    }
    if (!MODEL_RECOVERY) dt2_stock_irq_restore(level);
}

void dt2_tx_error(uint32_t len, const void *buf)
{
    uint32_t level = 0;
    if (!MODEL_RECOVERY) level = dt2_stock_irq_mask();
    if ((state != IN_FLIGHT && state != RELEASING) || buf != tx_buf || len != tx_len) {
        counters.stale_callbacks++;
    } else if (!ours_released(buf)) {
        defer();
    } else {
        counters.errors++;
        retire();
    }
    if (!MODEL_RECOVERY) dt2_stock_irq_restore(level);
}

const struct dt2_tx_counters *dt2_tx_counters(void) { return &counters; }
