/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Synthetic fault harness for the bounded USB reply path (#2524 GO condition 1 and 2). A fake stock stands behind
 * usb-tx-stock.h: every refusal must return without a wait, and every callback order must leave at most one loan, an
 * immutable buffer in flight and no double release. Host-only: it proves the adapter's logic, never DT2 timing. */
#include "../usb-tx.h"
#include "../usb-tx-stock.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define CHECK(cond) do { if (!(cond)) { fprintf(stderr, "%s:%d: %s\n", __FILE__, __LINE__, #cond); exit(1); } } while (0)

/* ---- the fake stock ---- */
#define DESCS 32u
static struct { uintptr_t next; int active, loaned; } pool[DESCS];
static uintptr_t free_head;
static int mutex_held, mutex_ours, parser_sysex, tx_sysex, irq_depth, submit_result, alloc_returns_other, alloc_null;
static struct dt2_usb_ep_state ep;
static uint32_t calls_in_mask, max_calls_in_mask, allocs, inits, submits;
static uintptr_t last_init, last_submit;
static const void *submitted_buf;
static uint32_t submitted_len;
static char order[64];

static unsigned slot(uintptr_t d) { return (unsigned)((d - DT2_USB_POOL_START) / DT2_USB_DESC_STRIDE); }
static uintptr_t desc(unsigned i) { return DT2_USB_POOL_START + i * DT2_USB_DESC_STRIDE; }
static void note(char c) { size_t n = strlen(order); if (n + 1 < sizeof order) { order[n] = c; order[n + 1] = 0; } }
static void inside(void) { if (irq_depth) { calls_in_mask++; if (calls_in_mask > max_calls_in_mask) max_calls_in_mask = calls_in_mask; } }

int dt2_stock_midi_mutex_try(void) { CHECK(!mutex_ours); if (mutex_held) return 0; mutex_ours = 1; note('L'); return 1; }
void dt2_stock_midi_mutex_release(void) { CHECK(mutex_ours); CHECK(!irq_depth); mutex_ours = 0; note('U'); }
int dt2_stock_usb_parser_mid_sysex(void) { return parser_sysex; }
int dt2_stock_midi_tx_mid_sysex(void) { return tx_sysex; }
uint32_t dt2_stock_irq_mask(void) { CHECK(irq_depth == 0); irq_depth = 1; calls_in_mask = 0; note('M'); return 7; }
void dt2_stock_irq_restore(uint32_t level) { CHECK(level == 7 && irq_depth == 1); irq_depth = 0; note('R'); }
void dt2_stock_ep_read(struct dt2_usb_ep_state *out) { CHECK(irq_depth); inside(); *out = ep; }
uintptr_t dt2_stock_pool_free_head(void) { CHECK(irq_depth); inside(); return free_head; }
uintptr_t dt2_stock_pool_next(uintptr_t d) { CHECK(irq_depth); inside(); return pool[slot(d)].next; }
int dt2_stock_desc_active(uintptr_t d) { CHECK(irq_depth); inside(); return pool[slot(d)].active; }
uintptr_t dt2_stock_desc_try_alloc(void)
{
    CHECK(irq_depth); inside();
    allocs++;
    if (!free_head || alloc_null) return 0;
    CHECK(!pool[slot(free_head)].active); /* stock would poll the active bit here: the adapter must never get here */
    uintptr_t d = free_head;
    if (alloc_returns_other) d = desc(DESCS - 1u);
    free_head = pool[slot(free_head)].next;
    pool[slot(d)].loaned = 1;
    return d;
}
void dt2_stock_desc_init_terminal(uintptr_t d) { CHECK(irq_depth); inside(); CHECK(pool[slot(d)].loaned); inits++; last_init = d; }
int dt2_stock_ep_submit(uintptr_t d, const void *buf, uint32_t len)
{
    CHECK(irq_depth); inside();
    CHECK(d == last_init && pool[slot(d)].loaned);
    submits++; last_submit = d; submitted_buf = buf; submitted_len = len; note('S');
    if (!submit_result) { pool[slot(d)].active = 1; ep.sw_head = ep.sw_tail = (uint32_t)d; ep.prime = 1; }
    return submit_result;
}
/* Stock's completion order: release the descriptor, clear the queue, then call back. */
static void stock_complete(void)
{
    unsigned i = slot(last_submit);
    CHECK(pool[i].loaned);
    pool[i].loaned = pool[i].active = 0;
    pool[i].next = free_head; free_head = last_submit;
    ep.sw_head = ep.sw_tail = 0; ep.prime = ep.stat = 0;
    dt2_tx_complete(submitted_len, submitted_buf);
}

static void reset_stock(void)
{
    memset(pool, 0, sizeof pool);
    for (unsigned i = 0; i < DESCS; ++i) pool[i].next = i + 1u < DESCS ? desc(i + 1u) : 0;
    free_head = desc(0);
    mutex_held = mutex_ours = parser_sysex = tx_sysex = irq_depth = submit_result = alloc_returns_other = alloc_null = 0;
    memset(&ep, 0, sizeof ep); ep.enabled = 1;
    allocs = inits = submits = 0; last_init = last_submit = 0; submitted_buf = 0; submitted_len = 0; order[0] = 0;
}

/* ---- the adapter has no reset of its own: each scenario runs in a fresh process ---- */
static const uint8_t ident[] = { 0xf0, 0x00, 0x20, 0x3c, 0x4d, 0x57, 0x01, 0x05, 0x7f, 0xf7 };

static void untouched(enum dt2_tx_result r, enum dt2_tx_result want, int took_mutex)
{
    CHECK(r == want);
    CHECK(!allocs && !inits && !submits && !irq_depth && !mutex_ours);
    CHECK(strcmp(order, took_mutex ? "LU" : "") == 0);
}

static int scenario(const char *name)
{
    reset_stock();
    if (!strcmp(name, "mutex")) { mutex_held = 1; untouched(dt2_tx_try_send(ident, sizeof ident), DT2_TX_BUSY_MUTEX, 0); }
    else if (!strcmp(name, "parser-sysex")) { parser_sysex = 1; untouched(dt2_tx_try_send(ident, sizeof ident), DT2_TX_BUSY_SYSEX, 1); }
    else if (!strcmp(name, "tx-sysex")) { tx_sysex = 1; untouched(dt2_tx_try_send(ident, sizeof ident), DT2_TX_BUSY_SYSEX, 1); }
    else if (!strncmp(name, "endpoint-", 9)) {
        const char *f = name + 9;
        if (!strcmp(f, "head")) ep.sw_head = 1; else if (!strcmp(f, "tail")) ep.sw_tail = 1;
        else if (!strcmp(f, "prime")) ep.prime = 1; else if (!strcmp(f, "stat")) ep.stat = 1;
        else if (!strcmp(f, "overlay")) ep.overlay_active = 1; else if (!strcmp(f, "disabled")) ep.enabled = 0;
        else if (!strcmp(f, "flushing")) ep.flushing = 1; else return 2;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_BUSY_ENDPOINT);
        CHECK(!allocs && !submits && !irq_depth && !mutex_ours && !strcmp(order, "LMRU"));
    } else if (!strncmp(name, "pool-", 5)) {
        const char *f = name + 5;
        if (!strcmp(f, "empty")) free_head = 0;
        else if (!strcmp(f, "misaligned")) free_head = desc(0) + 4u;
        else if (!strcmp(f, "outside")) free_head = DT2_USB_POOL_END;
        else if (!strcmp(f, "head-active")) pool[0].active = 1;
        else if (!strcmp(f, "next-malformed")) pool[0].next = 0x12345678u;
        else if (!strcmp(f, "reserve-active")) pool[2].active = 1;
        else if (!strcmp(f, "reserve-short")) pool[1].next = 0;
        else if (!strcmp(f, "reserve-tail-malformed")) pool[DT2_TX_STOCK_RESERVE].next = desc(3) + 8u;
        else if (!strcmp(f, "last")) { free_head = desc(31); }
        else return 2;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_BUSY_POOL);
        CHECK(!allocs && !submits && !irq_depth && !mutex_ours && !strcmp(order, "LMRU"));
    } else if (!strcmp(name, "lengths")) {
        uint8_t m[DT2_TX_MAX_SYSEX + 1];
        CHECK(dt2_tx_try_send(NULL, 0) == DT2_TX_REJECTED);
        CHECK(dt2_tx_try_send(ident, 0) == DT2_TX_REJECTED);
        m[0] = 0xf0; m[1] = 0xf7;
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
            const uint8_t *p = submitted_buf;
            CHECK(submitted_len == (len + 2u) / 3u * 4u && ((uintptr_t)p & 0xfffu) + submitted_len <= 0x1000u);
            for (uint32_t i = 0, out = 0; i < len; i += 3, out += 4) {
                uint32_t n = len - i < 3 ? len - i : 3, cin = i + n == len ? 4u + n : 4u;
                CHECK(p[out] == cin && !memcmp(p + out + 1, m + i, n));
                for (uint32_t k = n; k < 3; ++k) CHECK(p[out + 1 + k] == 0);
            }
            stock_complete();
        }
    } else if (!strcmp(name, "accepted")) {
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        CHECK(allocs == 1 && inits == 1 && submits == 1 && last_init == desc(0) && last_submit == desc(0));
        CHECK(!strcmp(order, "LMSRU") && !irq_depth && !mutex_ours);
        CHECK(max_calls_in_mask <= 4u + 3u * (DT2_TX_STOCK_RESERVE + 1u)); /* no loop over stock data beyond the reserve */
        CHECK(free_head == desc(1));
    } else if (!strcmp(name, "fifo")) {
        static const uint8_t a[] = { 0xf0, 0x01, 0xf7 }, b[] = { 0xf0, 0x02, 0x03, 0xf7 }, c[] = { 0xf0, 0x04, 0xf7 };
        const uint8_t *msgs[] = { a, b, c }; uint32_t lens[] = { 3, 4, 3 };
        for (int i = 0; i < 3; ++i) {
            CHECK(dt2_tx_try_send(msgs[i], lens[i]) == DT2_TX_SENT);
            CHECK(dt2_tx_try_send(c, 3) == DT2_TX_BUSY_LOAN);   /* one loan: the next reply waits for completion */
            const uint8_t *p = submitted_buf;
            CHECK(p[1] == 0xf0 && p[2] == msgs[i][1]);
            stock_complete();
        }
        CHECK(dt2_tx_counters()->sent == 3 && dt2_tx_counters()->completed == 3);
    } else if (!strcmp(name, "immutable-in-flight")) {
        uint8_t snapshot[16];
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        memcpy(snapshot, submitted_buf, submitted_len);
        static const uint8_t other[] = { 0xf0, 0x55, 0x66, 0x77, 0xf7 };
        CHECK(dt2_tx_try_send(other, sizeof other) == DT2_TX_BUSY_LOAN);
        CHECK(!memcmp(snapshot, submitted_buf, submitted_len) && submits == 1 && !strcmp(order, "LMSRU"));
    } else if (!strcmp(name, "submit-fails")) {
        submit_result = -1;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED);
        CHECK(!irq_depth && !mutex_ours && pool[0].loaned);  /* never freed by us */
        submit_result = 0;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED && submits == 1);
    } else if (!strcmp(name, "alloc-other")) {
        alloc_returns_other = 1;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED && !submits && !inits && !irq_depth && !mutex_ours);
    } else if (!strcmp(name, "alloc-null")) {
        /* checks pass but the allocator still finds nothing (stock raced us outside our model): nothing is loaned */
        alloc_null = 1;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_BUSY_POOL && allocs == 1 && !inits && !submits);
        CHECK(!irq_depth && !mutex_ours && !strcmp(order, "LMRU"));
        alloc_null = 0;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
    } else if (!strcmp(name, "reset-without-completion")) {
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        const void *buf = submitted_buf; uint32_t len = submitted_len, e = dt2_tx_epoch();
        uint8_t snapshot[16]; memcpy(snapshot, buf, len);
        reset_stock();                                       /* stock rebuilt its pool without callbacks */
        dt2_tx_reset();
        CHECK(dt2_tx_epoch() == e + 1);
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED && !allocs && !strcmp(order, ""));
        dt2_tx_complete(len, buf);                           /* a late callback from before the reset */
        CHECK(dt2_tx_counters()->stale_callbacks == 1 && dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED);
        CHECK(!memcmp(snapshot, buf, len));
    } else if (!strcmp(name, "reset-when-idle")) {
        dt2_tx_reset();
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
    } else if (!strcmp(name, "double-completion")) {
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        const void *buf = submitted_buf; uint32_t len = submitted_len;
        stock_complete();
        dt2_tx_complete(len, buf);
        CHECK(dt2_tx_counters()->completed == 1 && dt2_tx_counters()->stale_callbacks == 1);
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "wrong-count")) {
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        dt2_tx_complete(submitted_len - 4, submitted_buf);
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED);
    } else if (!strcmp(name, "cancellation")) {
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        dt2_tx_error(submitted_buf);                         /* called before stock clears active and releases */
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_QUARANTINED && submits == 1);
    } else if (!strcmp(name, "mode-change-drain")) {
        /* Drain calls back, then clears the software heads: the endpoint is not idle in between. */
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        unsigned i = slot(last_submit);
        pool[i].loaned = pool[i].active = 0; pool[i].next = free_head; free_head = last_submit;
        ep.prime = 0;
        dt2_tx_complete(submitted_len, submitted_buf);
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_BUSY_ENDPOINT && submits == 1);
        ep.sw_head = ep.sw_tail = 0;
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT && submits == 2);
    } else if (!strcmp(name, "stale-foreign-buffer")) {
        static const uint8_t foreign[4];
        CHECK(dt2_tx_try_send(ident, sizeof ident) == DT2_TX_SENT);
        dt2_tx_complete(submitted_len, foreign);
        dt2_tx_error(foreign);
        CHECK(dt2_tx_counters()->stale_callbacks == 2 && dt2_tx_try_send(ident, sizeof ident) == DT2_TX_BUSY_LOAN);
    } else if (!strcmp(name, "fuzz")) {
        /* Random stock states and callback orders. Invariants: masks and mutex balance (checked in the fakes), at most
         * one loan, submit only from IDLE, the buffer never changes while a loan or quarantine holds it. */
        uint32_t seed = 0x2524u, in_flight = 0, quarantined = 0, len = 0;
        uint8_t snapshot[DT2_TX_MAX_SYSEX * 2]; const void *buf = NULL;
        for (int step = 0; step < 200000; ++step) {
            seed = seed * 1103515245u + 12345u;
            uint32_t roll = seed >> 16;
            mutex_held = roll % 7 == 0; parser_sysex = roll % 11 == 0; tx_sysex = roll % 13 == 0;
            ep.flushing = roll % 17 == 0; ep.enabled = roll % 19 != 0; ep.stat = roll % 23 == 0;
            uint32_t before = submits;
            switch (roll % 9) {
            case 0: case 1: case 2: case 3: {
                enum dt2_tx_result r = dt2_tx_try_send(ident, sizeof ident);
                if (in_flight || quarantined) CHECK(submits == before && r != DT2_TX_SENT);
                if (r == DT2_TX_SENT) { CHECK(submits == before + 1); in_flight = 1; buf = submitted_buf; len = submitted_len; memcpy(snapshot, buf, len); }
                if (r == DT2_TX_QUARANTINED) quarantined = 1;
                break; }
            case 4: case 5: if (in_flight && !quarantined) { stock_complete(); in_flight = 0; } break;
            case 6: if (!in_flight || quarantined) dt2_tx_complete(len, buf); break; /* a stale callback: never a real completion */
            case 7: if (roll % 997 == 0) { if (in_flight) quarantined = 1; dt2_tx_reset(); } break;
            case 8: if (in_flight && roll % 991 == 0) { dt2_tx_error(buf); quarantined = 1; } break;
            }
            if ((in_flight || quarantined) && buf) CHECK(!memcmp(snapshot, buf, len));
            CHECK(!irq_depth && !mutex_ours);
            unsigned loans = 0; for (unsigned i = 0; i < DESCS; ++i) loans += pool[i].loaned ? 1u : 0u;
            CHECK(loans <= 1);
        }
        CHECK(dt2_tx_counters()->sent > 100 && dt2_tx_counters()->completed > 100); /* quarantine ends sending for good */
        printf("fuzz: %u sent, %u completed, %u stale callbacks, %u quarantines\n", dt2_tx_counters()->sent,
            dt2_tx_counters()->completed, dt2_tx_counters()->stale_callbacks, dt2_tx_counters()->quarantines);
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
