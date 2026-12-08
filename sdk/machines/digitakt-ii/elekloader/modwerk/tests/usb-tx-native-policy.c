/* SPDX-License-Identifier: GPL-3.0-or-later
 * Additional host-only native-policy coverage. Real adapter, existing stock fake.
 * Build with -I pointing at the modwerk directory; never define MODEL_RECOVERY.
 * Resetting private state below represents a NEW SIMULATED BOOT, not a recovery API.
 */
#include "../usb-tx.c"
#define main previous_harness_main
#include "usb-tx-test.c"
#undef main

static unsigned traces, steps, terminal;
static void boot(void)
{
    reset_stock();
    state = IDLE; loaned = 0; tx_len = 0;
    memset(&counters, 0, sizeof counters);
    memset(tx_buf, 0, sizeof tx_buf);
    c = dt2_tx_counters(); complete_before_mask = 0;
}
static void trace(unsigned permutation, unsigned length)
{
    boot();
    char ev[6] = "DCBLE";
    for (unsigned i = 0, rest = permutation; i < 5; ++i) {
        unsigned f = 1; for (unsigned j = 2; j < 5 - i; ++j) f *= j;
        unsigned pick = i + rest / f; rest %= f;
        char t = ev[pick]; memmove(ev + i + 1, ev + i, pick - i); ev[i] = t;
    }
    uint8_t message[DT2_TX_MAX_SYSEX];
    memset(message, 0x31, sizeof message); message[0] = 0xf0; message[length - 1] = 0xf7;
    CHECK(dt2_tx_try_send(message, length) == DT2_TX_SENT);
    const void *old_buf = pool[slot(last_submit)].buf;
    uint32_t old_len = pool[slot(last_submit)].len;
    for (unsigned i = 0; i < 5; ++i) {
        int was_terminal = state == QUARANTINED;
        switch (ev[i]) {
        case 'D': if (ours_queued() && ep.sw_head == last_submit) stock_host_stops_reading(); break;
        case 'C': if (ours_queued() && ep.sw_head == last_submit) stock_cancel(); break;
        case 'B': stock_bus_reset(); break;
        case 'L': dt2_tx_complete(old_len, old_buf); break;
        case 'E': stock_enumerated(); break;
        }
        uint8_t saved[sizeof tx_buf]; memcpy(saved, tx_buf, sizeof saved);
        int held = state != IDLE;
        unsigned before = counters.sent;
        enum dt2_tx_result r = dt2_tx_try_send(ident, sizeof ident);
        if (held) { CHECK(r != DT2_TX_SENT); CHECK(!memcmp(saved, tx_buf, sizeof saved)); }
        if (was_terminal) { CHECK(state == QUARANTINED); CHECK(before == counters.sent); }
        CHECK(!irq_depth && !mutex_ours && loans() <= 1);
        ++steps;
    }
    /* Every trace contains a pending-loan reset/drain/cancel: native policy must
     * reach quarantine. Without this assertion a recovery mutant passes vacuously. */
    CHECK(state == QUARANTINED);
    /* A fresh enumeration, a callback and repeated requests cannot clear quarantine. */
    if (state == QUARANTINED) {
        uint8_t saved[sizeof tx_buf]; memcpy(saved, tx_buf, sizeof saved);
        unsigned sent = counters.sent, alloc = allocs;
        stock_enumerated(); dt2_tx_error(old_len, old_buf); dt2_tx_complete(old_len, old_buf);
        for (unsigned k = 0; k < 8; ++k) CHECK(send() == DT2_TX_QUARANTINED);
        CHECK(sent == counters.sent && alloc == allocs && !memcmp(saved, tx_buf, sizeof saved));
        ++terminal;
    }
    ++traces;
}
int main(void)
{
    /* Faulted stock free-list prefixes must not fabricate a two-descriptor reserve. */
    for (unsigned count = 1; count <= 3; ++count) {
        boot(); pool[count - 1].next = desc(0);
        CHECK(send() == DT2_TX_BUSY_POOL && !allocs && !inits && !submits);
    }
    /* A real reserve of two and an ordinary longer list still admit exactly one loan. */
    boot(); pool[2].next = 0; CHECK(send() == DT2_TX_SENT && loans() == 1); stock_complete();
    boot(); pool[3].next = 0; CHECK(send() == DT2_TX_SENT && loans() == 1); stock_complete();
    const unsigned lengths[] = {2, 3, 4, 63, 64, 65, 383, 384};
    for (unsigned l = 0; l < sizeof lengths / sizeof lengths[0]; ++l)
        for (unsigned p = 0; p < 120; ++p) trace(p, lengths[l]);
    /* Clean completions and errors release normally; full replies span USB-MIDI packets. */
    boot();
    for (unsigned k = 0; k < 200; ++k) {
        CHECK(send() == DT2_TX_SENT);
        if (k & 1u) {
            uintptr_t d = last_submit; const void *b = pool[slot(d)].buf;
            uint32_t n = pool[slot(d)].len;
            release(d); ep.sw_head = ep.sw_tail = ep.prime = ep.stat = 0;
            dt2_tx_error(n, b);
        } else stock_complete();
        CHECK(state == IDLE && !loans());
    }
    CHECK(counters.sent == 200 && counters.completed == 100 && counters.errors == 100);
    printf("native policy: %u traces, %u event boundaries, %u terminal quarantines, 200 clean recoveries PASS\n",
           traces, steps, terminal);
    return 0;
}
