/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Synthetic fault harness for the bounded USB reply path (#2524 GO conditions 1 and 2). A fake stock stands behind
 * usb-tx-stock.h and reproduces the OS 1.17 orders recorded in USB-TX.md: completion and drain release the descriptor
 * before calling back, cancellation calls back first, a bus reset drops queued descriptors without a callback, and
 * the non-reading-host poller flushes the endpoint. Every refusal must return without a wait, and every order must
 * leave at most one loan, an immutable pushed buffer in flight and no double release. Host-only: never DT2 timing. */
#include "../usb-tx.h"
#include "../usb-tx-stock.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(cond) do { if (!(cond)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #cond); exit(1); } } while (0)

/* ---- the fake stock ---- */
#define DESCS 32u
static struct {
    uintptr_t next, cb;
    int active, loaned;
    const void *buf;
    uint32_t len;
    dt2_usb_complete_fn *done;
    dt2_usb_error_fn *error;
} pool[DESCS];
static uintptr_t free_head;
static int mutex_held, mutex_ours, tx_sysex, irq_depth, submit_result, alloc_returns_other, alloc_null;
static struct dt2_usb_ep_state ep;
static uint32_t calls_in_mask, max_calls_in_mask, allocs, inits, submits;
static uintptr_t last_submit;
static const void *pushed_from;
static uint32_t pushed_lines;
static char order[64];
static void stock_complete(void);
static int complete_before_mask;

static unsigned slot(uintptr_t d) { return (unsigned)((d - DT2_USB_POOL_START) / DT2_USB_DESC_STRIDE); }
static uintptr_t desc(unsigned i) { return DT2_USB_POOL_START + i * DT2_USB_DESC_STRIDE; }
static void note(char c) { size_t n = strlen(order); if (n + 1 < sizeof order) { order[n] = c; order[n + 1] = 0; } }
static void inside(void) { if (irq_depth) { calls_in_mask++; if (calls_in_mask > max_calls_in_mask) max_calls_in_mask = calls_in_mask; } }
static void stock_cb(uint32_t n, const void *b) { (void)n; (void)b; }

int dt2_stock_midi_mutex_try(void) { CHECK(!mutex_ours && !irq_depth); if (mutex_held) return 0; mutex_ours = 1; pushed_lines = 0; note('L'); return 1; }
void dt2_stock_midi_mutex_release(void) { CHECK(mutex_ours); CHECK(!irq_depth); mutex_ours = 0; note('U'); }
int dt2_stock_midi_tx_mid_sysex(void) { CHECK(mutex_ours); return tx_sysex; }
uint32_t dt2_stock_irq_mask(void) { if (complete_before_mask) { complete_before_mask = 0; stock_complete(); } CHECK(irq_depth == 0); irq_depth = 1; calls_in_mask = 0; note('M'); return 0x2000u; }
void dt2_stock_irq_restore(uint32_t sr) { CHECK(sr == 0x2000u && irq_depth == 1); irq_depth = 0; note('R'); }
void dt2_stock_ep_read(struct dt2_usb_ep_state *out) { CHECK(irq_depth); inside(); *out = ep; }
uintptr_t dt2_stock_pool_free_head(void) { inside(); return free_head; }
uintptr_t dt2_stock_pool_next(uintptr_t d) { CHECK(irq_depth); inside(); return pool[slot(d)].next; }
int dt2_stock_desc_active(uintptr_t d) { CHECK(irq_depth); inside(); return pool[slot(d)].active; }
uintptr_t dt2_stock_desc_callback(uintptr_t d) { CHECK(irq_depth); inside(); CHECK(d >= desc(0) && slot(d) < DESCS); return pool[slot(d)].cb; }
uintptr_t dt2_stock_desc_try_alloc(void)
{
    CHECK(irq_depth); inside();
    allocs++;
    if (!free_head || alloc_null) return 0;
    CHECK(!pool[slot(free_head)].active); /* stock would spin on the active bit here: the adapter must never get here */
    uintptr_t d = free_head;
    if (alloc_returns_other) d = desc(DESCS - 1u);
    free_head = pool[slot(free_head)].next;
    pool[slot(d)].loaned = 1;
    pool[slot(d)].cb = 0; pool[slot(d)].done = 0; pool[slot(d)].error = 0; pool[slot(d)].next = 0;
    return d;
}
void dt2_stock_desc_init(uintptr_t d, const void *buf, uint32_t len, dt2_usb_complete_fn *done, dt2_usb_error_fn *error)
{
    CHECK(irq_depth); inside();
    CHECK(pool[slot(d)].loaned && done && error && len && len <= 0x1000u - ((uintptr_t)buf & 0xfffu));
    pool[slot(d)].buf = buf; pool[slot(d)].len = len; pool[slot(d)].done = done; pool[slot(d)].error = error;
    pool[slot(d)].cb = (uintptr_t)done;
    inits++;
}
int dt2_stock_ep_submit(uintptr_t d)
{
    CHECK(irq_depth); inside();
    CHECK(pool[slot(d)].loaned && pool[slot(d)].done);
    /* DMA reads memory, not the data cache: every line of the transfer was pushed since the lock, outside the mask */
    CHECK(pushed_from == pool[slot(d)].buf && pushed_lines * DT2_CACHE_LINE >= pool[slot(d)].len);
    submits++; last_submit = d; note('S');
    if (ep.flushing) return -1;
    if (!submit_result) { pool[slot(d)].active = 1; ep.sw_head = ep.sw_tail = d; ep.prime = 1u << 17; }
    return submit_result;
}
void dt2_cache_push_line(const void *line)
{
    CHECK(!irq_depth && mutex_ours);
    if (!pushed_lines) pushed_from = line;
    CHECK((const uint8_t *)line == (const uint8_t *)pushed_from + pushed_lines * DT2_CACHE_LINE);
    pushed_lines++;
}

static void release(uintptr_t d)
{
    unsigned i = slot(d);
    CHECK(pool[i].loaned);
    pool[i].loaned = pool[i].active = 0;
    pool[i].next = free_head; free_head = d;
}
/* ISR completion (0x40007032): release and advance under the mask, then cb(len - remaining, buf). */
static void stock_complete_n(uint32_t transferred)
{
    uintptr_t d = last_submit; unsigned i = slot(d);
    release(d);
    ep.sw_head = ep.sw_tail = 0; ep.prime = ep.stat = 0;
    pool[i].done(transferred, pool[i].buf);
}
static void stock_complete(void) { stock_complete_n(pool[slot(last_submit)].len); }
/* Non-reading host (0x400042ba): configured cleared, flush flag set; the ISR's drain (0x400059aa) then releases each
 * descriptor, calls error(len, buf) for the unfinished one, and clears the heads last. */
static void stock_host_stops_reading(void)
{
    ep.configured = 0; ep.flushing = 1;
    uintptr_t d = last_submit; unsigned i = slot(d);
    int was_active = pool[i].active;
    release(d);
    if (was_active) pool[i].error(pool[i].len, pool[i].buf); else pool[i].done(pool[i].len, pool[i].buf);
    ep.sw_head = ep.sw_tail = 0; ep.prime = ep.stat = 0; ep.flushing = 0;
}
/* Cancellation (0x40005878): error callback before the status clears and the release. */
static void stock_cancel(void)
{
    uintptr_t d = last_submit; unsigned i = slot(d);
    pool[i].error(pool[i].len, pool[i].buf);
    release(d);
    ep.sw_head = ep.sw_tail = 0; ep.prime = 0;
}
static void fresh_pool(void)
{
    memset(pool, 0, sizeof pool);
    for (unsigned i = 0; i < DESCS; ++i) pool[i].next = i + 1u < DESCS ? desc(i + 1u) : 0;
    free_head = desc(0);
}
/* Bus reset (0x40006dba): flush, ENDPTCTRL cleared, pools rebuilt, queue heads cleared. No callback. */
static void stock_bus_reset(void)
{
    fresh_pool();
    memset(&ep, 0, sizeof ep);
}
static void stock_enumerated(void) { ep.configured = 1; ep.ctrl = DT2_USB_CTRL_TXE | 0x00c800c8u; }
/* After a reset stock reuses the descriptor we held for its own transfer on our endpoint (ABA). */
static void stock_sends_own(void)
{
    uintptr_t d = free_head;
    free_head = pool[slot(d)].next;
    pool[slot(d)].loaned = 1; pool[slot(d)].active = 1; pool[slot(d)].cb = (uintptr_t)stock_cb;
    ep.sw_head = ep.sw_tail = d; ep.prime = 1u << 17;
}

static void reset_stock(void)
{
    fresh_pool();
    mutex_held = mutex_ours = tx_sysex = irq_depth = submit_result = alloc_returns_other = alloc_null = 0;
    memset(&ep, 0, sizeof ep);
    stock_enumerated();
    allocs = inits = submits = 0; last_submit = 0; pushed_from = 0; pushed_lines = 0; order[0] = 0;
}

/* ---- the adapter has no reset of its own: each scenario runs in a fresh process ---- */
static const uint8_t ident[] = { 0xf0, 0x00, 0x20, 0x3c, 0x4d, 0x57, 0x01, 0x05, 0x7f, 0xf7 };
static const struct dt2_tx_counters *c;

static void untouched(enum dt2_tx_result r, enum dt2_tx_result want, int took_mutex)
{
    CHECK(r == want);
    CHECK(!allocs && !inits && !submits && !irq_depth && !mutex_ours);
    CHECK(strcmp(order, took_mutex ? "LU" : "") == 0);
}
static enum dt2_tx_result send(void) { order[0] = 0; return dt2_tx_try_send(ident, sizeof ident); }
static unsigned loans(void) { unsigned n = 0; for (unsigned i = 0; i < DESCS; ++i) n += pool[i].loaned && pool[i].done == dt2_tx_complete; return n; }

/* A USB mode change (MIDI -> Audio/MIDI -> Overbridge -> replug) while our reply is in flight, as every order of five
 * stock events: D the deconfigure drain, C the cancellation helper, B a bus reset, L the old reply's callback arriving
 * late, E the host enumerating and polling IN again. The link keeps calling try_send after each event, as ev_tick
 * does. Afterwards the host reads again. Required: never more than one loan; our descriptor never stays at the queue
 * head once the host reads; within three ticks the adapter sends again or is quarantined, never stuck on its loan;
 * and stock's own transfer then queues and completes on the endpoint. */
#define MODE_EVENTS 5
static void tick(void) { if (send() == DT2_TX_SENT) CHECK(loans() == 1); CHECK(!irq_depth && !mutex_ours && loans() <= 1); }
static int ours_queued(void) { return last_submit && pool[slot(last_submit)].loaned && pool[slot(last_submit)].done == dt2_tx_complete; }
static void host_reads(void)  /* the host polls IN: whatever is at the head completes */
{
    if (!ep.sw_head) return;
    if (ours_queued() && ep.sw_head == last_submit) stock_complete();
    else { release(ep.sw_head); ep.sw_head = ep.sw_tail = 0; ep.prime = 0; }
}
static int mode_switch(unsigned k)
{
    if (k >= 120u) return 2;
    char ev[MODE_EVENTS + 1] = "DCBLE";              /* the k-th permutation, in factorial base */
    for (unsigned i = 0, rest = k; i < MODE_EVENTS; ++i) {
        unsigned f = 1; for (unsigned j = 2; j < MODE_EVENTS - i; ++j) f *= j;
        unsigned pick = i + rest / f; rest %= f;
        char t = ev[pick]; memmove(ev + i + 1, ev + i, pick - i); ev[i] = t;
    }
    CHECK(send() == DT2_TX_SENT);
    const void *old_buf = pool[slot(last_submit)].buf; uint32_t old_len = pool[slot(last_submit)].len;
    for (unsigned i = 0; i < MODE_EVENTS; ++i) {
        switch (ev[i]) {
        case 'D': if (ours_queued() && ep.sw_head == last_submit) stock_host_stops_reading(); break;
        case 'C': if (ours_queued() && ep.sw_head == last_submit) stock_cancel(); break;
        case 'B': stock_bus_reset(); break;
        case 'L': dt2_tx_complete(old_len, old_buf); break;
        case 'E': stock_enumerated(); break;
        }
        tick();
    }
    stock_enumerated();
    host_reads();
    CHECK(!ours_queued() || ep.sw_head != last_submit || !pool[slot(last_submit)].active);
    enum dt2_tx_result r = DT2_TX_BUSY_LOAN;
    for (int t = 0; t < 3 && r != DT2_TX_SENT && r != DT2_TX_QUARANTINED; ++t) { r = send(); host_reads(); }
    CHECK(r == DT2_TX_SENT && !c->quarantines);            /* every order recovers, without a reboot */
    host_reads();
    CHECK(!ep.sw_head && free_head);                 /* stock's own reply can queue now */
    stock_sends_own();
    host_reads();
    CHECK(!ep.sw_head && loans() <= 1);
    printf("mode-switch %3u %s: %s, lost %u, stale %u, drained %u, released %u\n", k, ev,
        r == DT2_TX_SENT ? "sends again" : "stuck", c->lost, c->stale_callbacks, c->errors, c->released);
    return 0;
}

static int scenario(const char *name)
{
    reset_stock();
    c = dt2_tx_counters();
    if (!strncmp(name, "mode-switch-", 12)) return mode_switch((unsigned)atoi(name + 12));
    if (!strcmp(name, "irq-before-mask")) {
        CHECK(send() == DT2_TX_SENT);
        complete_before_mask = 1;
        CHECK(send() == DT2_TX_BUSY_LOAN);
        CHECK(c->completed == 1 && send() == DT2_TX_SENT);
        return 0;
    }
    if (!strcmp(name, "reset-late-quarantine") || !strcmp(name, "drain-quarantine")) {
        CHECK(send() == DT2_TX_SENT);
        uint32_t len = pool[0].len;
        const void *buf = pool[0].buf;
        if (!strcmp(name, "reset-late-quarantine")) {
            stock_bus_reset();
            dt2_tx_complete(len, buf);
        } else {
            stock_host_stops_reading();
        }
        stock_enumerated();
        CHECK(send() == DT2_TX_QUARANTINED && c->quarantines == 1 && submits == 1);
        return 0;
    }
    if (!strcmp(name, "reset-quarantine") || !strcmp(name, "cancel-quarantine")) {
        CHECK(send() == DT2_TX_SENT);
        const void *buf = pool[0].buf;
        uint32_t len = pool[0].len;
        if (!strcmp(name, "reset-quarantine")) stock_bus_reset();
        else stock_cancel();
        stock_enumerated();
        (void)send();
        dt2_tx_complete(len, buf);
        CHECK(send() == DT2_TX_QUARANTINED && c->quarantines == 1 && submits == 1);
        return 0;
    }
    if (!strcmp(name, "mutex")) { mutex_held = 1; untouched(send(), DT2_TX_BUSY_MUTEX, 0); }
    else if (!strcmp(name, "tx-sysex")) { tx_sysex = 1; untouched(send(), DT2_TX_BUSY_SYSEX, 1); }
    else if (!strncmp(name, "endpoint-", 9)) {
        const char *f = name + 9;
        if (!strcmp(f, "head")) ep.sw_head = desc(5); else if (!strcmp(f, "tail")) ep.sw_tail = desc(5);
        else if (!strcmp(f, "prime")) ep.prime = 1u << 17; else if (!strcmp(f, "stat")) ep.stat = 1u << 17;
        else if (!strcmp(f, "overlay")) ep.overlay_token = 0x80u;
        else if (!strcmp(f, "not-configured")) ep.configured = 0;      /* host never polled IN, or stopped reading */
        else if (!strcmp(f, "configured-other")) ep.configured = 2;
        else if (!strcmp(f, "txe-clear")) ep.ctrl &= ~DT2_USB_CTRL_TXE; /* teardown or bus reset */
        else if (!strcmp(f, "stalled")) ep.ctrl |= DT2_USB_CTRL_TXS;    /* host SET_FEATURE(ENDPOINT_HALT) */
        else if (!strcmp(f, "flushing")) ep.flushing = 1;
        else return 2;
        CHECK(send() == DT2_TX_BUSY_ENDPOINT);
        CHECK(!allocs && !submits && !irq_depth && !mutex_ours && !strcmp(order, "LMRU"));
    } else if (!strncmp(name, "pool-", 5)) {
        const char *f = name + 5;
        if (!strcmp(f, "empty")) free_head = 0;
        else if (!strcmp(f, "misaligned")) free_head = desc(0) + 4u;
        else if (!strcmp(f, "outside")) free_head = DT2_USB_POOL_END;
        else if (!strcmp(f, "head-active")) pool[0].active = 1;   /* the try allocator would spin outside its mask */
        else if (!strcmp(f, "next-malformed")) pool[0].next = 0x12345678u;
        else if (!strcmp(f, "reserve-active")) pool[2].active = 1;
        else if (!strcmp(f, "reserve-short")) pool[1].next = 0;
        else if (!strcmp(f, "reserve-tail-malformed")) pool[DT2_TX_STOCK_RESERVE].next = desc(3) + 8u;
        else if (!strcmp(f, "last")) free_head = desc(31);
        else return 2;
        CHECK(send() == DT2_TX_BUSY_POOL);
        CHECK(!allocs && !submits && !irq_depth && !mutex_ours && !strcmp(order, "LMRU"));
    } else if (!strcmp(name, "lengths")) {
        uint8_t m[DT2_TX_MAX_SYSEX + 1];
        CHECK(dt2_tx_try_send(NULL, 0) == DT2_TX_REJECTED);
        CHECK(dt2_tx_try_send(ident, 0) == DT2_TX_REJECTED);
        uint8_t bad[] = { 0xf0, 0x01, 0x90, 0xf7 }, open_[] = { 0xf0, 0x01, 0x02 };
        CHECK(dt2_tx_try_send(bad, sizeof bad) == DT2_TX_REJECTED);
        CHECK(dt2_tx_try_send(open_, sizeof open_) == DT2_TX_REJECTED);
        CHECK(!strcmp(order, "") && !allocs);
        for (uint32_t len = 2; len <= DT2_TX_MAX_SYSEX + 1u; ++len) {
            m[0] = 0xf0;
            for (uint32_t i = 1; i + 1 < len; ++i) m[i] = (uint8_t)(i & 0x7f);
            m[len - 1] = 0xf7;
            enum dt2_tx_result r = dt2_tx_try_send(m, len);
            if (len > DT2_TX_MAX_SYSEX) { CHECK(r == DT2_TX_REJECTED); continue; }
            CHECK(r == DT2_TX_SENT);
            const uint8_t *p = pool[slot(last_submit)].buf;
            uint32_t bytes = pool[slot(last_submit)].len;
            CHECK(bytes == (len + 2u) / 3u * 4u && ((uintptr_t)p & 0xfffu) + bytes <= 0x1000u);
            for (uint32_t i = 0, out = 0; i < len; i += 3, out += 4) {
                uint32_t n = len - i < 3 ? len - i : 3, cin = i + n == len ? 4u + n : 4u;
                CHECK(p[out] == cin && !memcmp(p + out + 1, m + i, n));
                for (uint32_t k = n; k < 3; ++k) CHECK(p[out + 1 + k] == 0);
            }
            stock_complete();
        }
        CHECK(c->completed == DT2_TX_MAX_SYSEX - 1u && !c->short_transfers);
    } else if (!strcmp(name, "accepted")) {
        CHECK(send() == DT2_TX_SENT);
        CHECK(allocs == 1 && inits == 1 && submits == 1 && last_submit == desc(0));
        CHECK(!strcmp(order, "LMSRU") && !irq_depth && !mutex_ours);
        CHECK(max_calls_in_mask <= 5u + 2u * (DT2_TX_STOCK_RESERVE + 1u)); /* no loop over stock data beyond the reserve */
        CHECK(free_head == desc(1) && pool[0].error == dt2_tx_error && pool[0].len == 16u && ep.sw_head == desc(0));
    } else if (!strcmp(name, "cache-push")) {
        static uint8_t m[DT2_TX_MAX_SYSEX];
        m[0] = 0xf0; for (uint32_t i = 1; i + 1 < sizeof m; ++i) m[i] = 0x11; m[sizeof m - 1] = 0xf7;
        CHECK(dt2_tx_try_send(m, sizeof m) == DT2_TX_SENT);     /* the fake submit checks every line was pushed */
        CHECK(pushed_lines == 32u && ((uintptr_t)pushed_from & (DT2_CACHE_LINE - 1u)) == 0);
    } else if (!strcmp(name, "fifo")) {
        static const uint8_t a[] = { 0xf0, 0x01, 0xf7 }, b[] = { 0xf0, 0x02, 0x03, 0xf7 }, d[] = { 0xf0, 0x04, 0xf7 };
        const uint8_t *msgs[] = { a, b, d }; uint32_t lens[] = { 3, 4, 3 };
        for (int i = 0; i < 3; ++i) {
            CHECK(dt2_tx_try_send(msgs[i], lens[i]) == DT2_TX_SENT);
            CHECK(dt2_tx_try_send(d, 3) == DT2_TX_BUSY_LOAN);   /* one loan: the next reply waits for completion */
            const uint8_t *p = pool[slot(last_submit)].buf;
            CHECK(p[1] == 0xf0 && p[2] == msgs[i][1]);
            stock_complete();
        }
        CHECK(c->sent == 3 && c->completed == 3 && !c->lost);
    } else if (!strcmp(name, "immutable-in-flight")) {
        uint8_t snapshot[16];
        CHECK(send() == DT2_TX_SENT);
        const void *buf = pool[0].buf;
        memcpy(snapshot, buf, 16);
        static const uint8_t other[] = { 0xf0, 0x55, 0x66, 0x77, 0xf7 };
        order[0] = 0;
        CHECK(dt2_tx_try_send(other, sizeof other) == DT2_TX_BUSY_LOAN);
        CHECK(!memcmp(snapshot, buf, 16) && submits == 1 && !strcmp(order, "MR") && !c->lost); /* loan check only */
    } else if (!strcmp(name, "submit-fails")) {
        submit_result = -1;
        CHECK(send() == DT2_TX_QUARANTINED);
        CHECK(!irq_depth && !mutex_ours && pool[0].loaned);  /* never freed by us */
        submit_result = 0;
        CHECK(send() == DT2_TX_QUARANTINED && submits == 1);
    } else if (!strcmp(name, "alloc-other")) {
        alloc_returns_other = 1;
        CHECK(send() == DT2_TX_QUARANTINED && !submits && !inits && !irq_depth && !mutex_ours);
    } else if (!strcmp(name, "alloc-null")) {
        alloc_null = 1;
        CHECK(send() == DT2_TX_BUSY_POOL && allocs == 1 && !inits && !submits);
        CHECK(!irq_depth && !mutex_ours && !strcmp(order, "LMRU"));
        alloc_null = 0;
        CHECK(send() == DT2_TX_SENT);
    } else if (!strcmp(name, "short-transfer")) {
        /* The ISR passes len - remaining; an error status takes the same callback after the release. */
        CHECK(send() == DT2_TX_SENT);
        stock_complete_n(4);
        CHECK(c->short_transfers == 1 && c->completed == 1 && !c->quarantines && send() == DT2_TX_SENT);
    } else if (!strcmp(name, "host-stops-reading")) {
        CHECK(send() == DT2_TX_SENT);
        stock_host_stops_reading();
        CHECK(c->errors == 1 && !c->quarantines && !loans());
        CHECK(send() == DT2_TX_BUSY_ENDPOINT);               /* configured stays 0 until the host polls IN again */
        ep.configured = 1;
        CHECK(send() == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "cancellation")) {
        CHECK(send() == DT2_TX_SENT);
        const uint8_t *p = pool[0].buf; uint8_t before[16]; memcpy(before, p, sizeof before);
        stock_cancel();                                      /* error callback before the release: buffer may be read */
        CHECK(c->deferred == 1 && !c->errors && !c->quarantines);
        CHECK(send() == DT2_TX_BUSY_LOAN && c->released == 1 && submits == 1 && !memcmp(before, p, sizeof before));
        CHECK(send() == DT2_TX_SENT && submits == 2 && loans() == 1);
    } else if (!strcmp(name, "callback-before-release")) {
        CHECK(send() == DT2_TX_SENT);
        dt2_tx_complete(pool[0].len, pool[0].buf);           /* outside the recorded order */
        CHECK(c->deferred == 1 && !c->completed && !c->quarantines);
        for (int t = 0; t < 5; ++t) CHECK(send() == DT2_TX_BUSY_LOAN);   /* still queued and active: held */
        CHECK(submits == 1 && !c->released);
        host_reads();                                        /* the real completion, release first */
        CHECK(c->completed == 1 && send() == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "releasing-waits-for-controller")) {
        /* Cancellation's order with the controller still busy: status cleared and released, but PRIME, STAT or an
         * active overlay remain. The loan (and so the buffer) is kept until the endpoint has let go. */
        CHECK(send() == DT2_TX_SENT);
        stock_cancel();
        const uint32_t *fields[] = { &ep.prime, &ep.stat, &ep.overlay_token };
        const uint32_t vals[] = { 1u << 17, 1u << 17, 0x80u };
        for (unsigned f = 0; f < 3; ++f) {
            *(uint32_t *)fields[f] = vals[f];
            CHECK(send() == DT2_TX_BUSY_LOAN && !c->released && submits == 1);
            *(uint32_t *)fields[f] = 0;
        }
        CHECK(send() == DT2_TX_BUSY_LOAN && c->released == 1);
        CHECK(send() == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "reset-lost-loan")) {
        CHECK(send() == DT2_TX_SENT);
        const void *buf = pool[0].buf;
        stock_bus_reset();
        CHECK(send() == DT2_TX_BUSY_LOAN && c->lost == 1 && !c->quarantines && !strcmp(order, "MR"));
        CHECK(send() == DT2_TX_BUSY_ENDPOINT);               /* ENDPTCTRL1 cleared until the host enumerates again */
        stock_enumerated();
        CHECK(send() == DT2_TX_SENT && last_submit == desc(0) && pool[0].buf == buf && loans() == 1);
        stock_complete();
        CHECK(c->completed == 1);
    } else if (!strcmp(name, "reset-aba")) {
        CHECK(send() == DT2_TX_SENT);
        stock_bus_reset(); stock_enumerated();
        stock_sends_own();                                   /* same descriptor, same queue head, stock's callback */
        CHECK(ep.sw_head == desc(0));
        CHECK(send() == DT2_TX_BUSY_LOAN && c->lost == 1);
        CHECK(send() == DT2_TX_BUSY_ENDPOINT && submits == 1);
    } else if (!strcmp(name, "late-callback-after-reset")) {
        /* Not seen in OS 1.17 (reset calls nothing back), but if an old callback arrived after the next loan began it
         * must not retire the new loan: its descriptor is not on the free head. */
        CHECK(send() == DT2_TX_SENT);
        const void *buf = pool[0].buf; uint32_t len = pool[0].len;
        stock_bus_reset(); stock_enumerated();
        CHECK(send() == DT2_TX_BUSY_LOAN && send() == DT2_TX_SENT);
        dt2_tx_complete(len, buf);                           /* same buffer: held until the new loan is released */
        CHECK(!c->completed && c->deferred == 1 && !c->quarantines && send() == DT2_TX_BUSY_LOAN);
        host_reads();
        CHECK(c->completed == 1 && send() == DT2_TX_SENT);
    } else if (!strcmp(name, "completion-before-loan-check")) {
        CHECK(send() == DT2_TX_SENT);
        stock_complete();
        CHECK(send() == DT2_TX_SENT && !c->lost && c->completed == 1);
    } else if (!strcmp(name, "double-completion")) {
        CHECK(send() == DT2_TX_SENT);
        const void *buf = pool[0].buf; uint32_t len = pool[0].len;
        stock_complete();
        dt2_tx_complete(len, buf);
        dt2_tx_error(len, buf);
        CHECK(c->completed == 1 && c->stale_callbacks == 2);
        CHECK(send() == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "mode-change-drain")) {
        /* Drain calls back, then clears the software heads: the endpoint is not idle in between. */
        CHECK(send() == DT2_TX_SENT);
        release(last_submit);
        ep.prime = 0;
        dt2_tx_complete(pool[0].len, pool[0].buf);
        CHECK(send() == DT2_TX_BUSY_ENDPOINT && submits == 1);
        ep.sw_head = ep.sw_tail = 0;
        CHECK(send() == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "stale-foreign")) {
        static const uint8_t foreign[4];
        CHECK(send() == DT2_TX_SENT);
        dt2_tx_complete(16, foreign);
        dt2_tx_error(16, foreign);
        dt2_tx_error(8, pool[0].buf);                        /* not our length */
        CHECK(c->stale_callbacks == 3 && send() == DT2_TX_BUSY_LOAN && !c->lost);
    } else if (!strcmp(name, "fuzz")) {
        /* Random stock states and event orders. Invariants: masks and mutex balance and cache pushes (checked in the
         * fakes), at most one loan, submit only from IDLE, the buffer never changes while a loan or quarantine holds
         * it, and only cancellation or a stale reused buffer quarantines. */
        uint32_t seed = 0x2524u, len = 0;
        uint8_t snapshot[DT2_TX_MAX_SYSEX * 2]; const void *buf = NULL;
        for (int step = 0; step < 200000; ++step) {
            seed = seed * 1103515245u + 12345u;
            uint32_t roll = seed >> 16;
            /* a loan is held from SENT until exactly one of completed, drained, lost or released ends it */
            int held = c->sent > c->completed + c->errors + c->lost + c->released;
            mutex_held = roll % 7 == 0; tx_sysex = roll % 13 == 0;
            if (!ep.sw_head) { ep.flushing = roll % 17 == 0; ep.stat = roll % 23 == 0 ? 1u << 17 : 0; }
            ep.ctrl = roll % 19 ? (DT2_USB_CTRL_TXE | 0x00c800c8u) : (roll % 2 ? 0 : DT2_USB_CTRL_TXE | DT2_USB_CTRL_TXS);
            ep.configured = roll % 29 != 0;
            uint32_t before = submits;
            switch (roll % 11) {
            case 0: case 1: case 2: case 3: {
                enum dt2_tx_result r = send();
                if (held) CHECK(submits == before && r != DT2_TX_SENT);
                if (r == DT2_TX_SENT) { CHECK(submits == before + 1); buf = pool[slot(last_submit)].buf; len = pool[slot(last_submit)].len; memcpy(snapshot, buf, len); }
                break; }
            case 4: case 5: if (ours_queued()) stock_complete_n(roll % 3 ? len : len - 4u); break;
            case 6: if (buf && (!held || roll % 3 == 0)) dt2_tx_complete(len, buf); break;  /* stale, or late on the live buffer */
            case 7: if (roll % 197 == 0) { stock_bus_reset(); stock_enumerated(); } break;
            case 8: if (ours_queued() && roll % 5 == 0) stock_host_stops_reading(); break;
            case 9: if (ours_queued() && roll % 97 == 0) stock_cancel(); break;
            case 10: if (roll % 389 == 0 && !ep.sw_head && free_head) stock_sends_own(); else if (ep.sw_head && pool[slot(ep.sw_head)].cb == (uintptr_t)stock_cb) { release(ep.sw_head); ep.sw_head = ep.sw_tail = 0; ep.prime = 0; } break;
            }
            held = c->sent > c->completed + c->errors + c->lost + c->released;
            CHECK(c->sent <= c->completed + c->errors + c->lost + c->released + 1u);
            if (held && buf) CHECK(!memcmp(snapshot, buf, len));
            CHECK(!irq_depth && !mutex_ours && loans() <= 1 && !c->quarantines);
        }
        CHECK(c->sent > 10000 && c->completed > 10000 && c->errors > 1000 && c->lost > 20 && c->deferred > 50 && c->released > 10);
        printf("fuzz: %u sent, %u completed (%u short), %u drained, %u lost to reset, %u stale, %u deferred, %u released\n",
            c->sent, c->completed, c->short_transfers, c->errors, c->lost, c->stale_callbacks, c->deferred, c->released);
    } else return 2;
    return 0;
}

int main(int argc, char **argv)
{
    if (argc != 2) { fprintf(stderr, "usage: usb-tx-test SCENARIO\n"); return 2; }
    int r = scenario(argv[1]);
    if (r == 2) fprintf(stderr, "unknown scenario %s\n", argv[1]);
    return r;
}
