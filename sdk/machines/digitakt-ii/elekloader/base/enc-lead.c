// SPDX-License-Identifier: GPL-2.0-or-later
// Every base (base.json's add): the encoder lead, from the site in enc-lead.s. A knob turned after a pause reaches the
// UI up to a grid window sooner; stock's grid, batches, reversal rule and dead zone stay as they are.
//
// Stock, OS 1.17. The panel's encoder reports arrive on UART0 (callback 0x4011e648 -> 0x4011e598), which adds each
// into the encoder's accumulator at 0x47ddeb80 + 8 * id: an int32 of counts, then the DTIM0 stamp of the last count
// it took. Ids 0-9; the panel's 1-9 are A-H and LEVEL. A report against the accumulator's sign is dropped while the
// accumulator is not zero (0x4011e600-0x4011e62a), and for 40 ticks after the encoder's press stamp each report
// clears it instead. The 120 Hz input routine (0x4011df48) adds 1 to the counter at 0x44dc75a0 and flushes when it
// reaches the divider word at 0x402b4590 (unsigned compare; 4, never set by stock), then clears the counter: every
// fourth tick, 33.3 ms. The flush masks SR to 0x2700 for each encoder, takes its counts held to +-30 and its stamp,
// clears it, and posts a non-zero result as a type-1 message in a slot of the ring at 0x44dc719c: the index at
// 0x44dc759c steps by 16 and goes back to 0 when the next value would pass 1008 (64 slots); a slot holds the byte 1 at
// +0, the id as a long at +4, the counts as a byte at +8 and the stamp as a long at +12. Each slot goes to
// queue_put 0x40001896 with the mailbox word at 0x402b45a0, unmasked: queue_put masks for itself (0x4000189e). Only
// this routine touches the ring. So a turn waits for the next grid tick: 16.7 ms on average, up to 33.3 ms.
//
// The lead. An encoder whose last LEAD_QUIET grid flushes found nothing left gets its first counts posted on the next
// 120 Hz tick that is not a grid tick, as one message built as stock's flush builds it, in stock's ring. The
// accumulator is left in place, so stock's reversal rule holds for the whole window; what the lead posted is taken
// off just before the grid flush, which then posts only what came after it. One lead per encoder per window; the
// grid, the counter, the divider and the other encoders are never touched. The UI's classifier (0x40111cda) sees the
// same counts, the first message of a turn split from the rest: a slow turn on the 1/256-unit tables moves a little
// less, everything else within a few percent of stock (modelled, not yet measured on a unit).
#include <stdint.h>

#ifndef ENC_HOST                        // the host test (sdk/tests/dt2_enc_lead_host.c) defines these over arrays
#define ENC_ACC      ((volatile int32_t *)0x47ddeb80)
#define ENC_COUNT    (*(volatile uint32_t *)0x44dc75a0)
#define ENC_DIV      (*(volatile uint32_t *)0x402b4590)
#define ENC_RING     ((volatile uint8_t *)0x44dc719c)
#define ENC_RING_IDX (*(volatile uint32_t *)0x44dc759c)
#define ENC_MAILBOX  (*(void *volatile *)0x402b45a0)
#define ENC_POST(m, s) ((void (*)(void *, volatile void *))0x40001896)((m), (s))
static inline uint32_t enc_mask(void)
{
    uint32_t sr;
    __asm__ volatile("move.w %%sr,%0\n\tmove.w #0x2700,%%sr" : "=d"(sr) :: "memory");
    return sr;
}
static inline void enc_unmask(uint32_t sr) { __asm__ volatile("move.w %0,%%sr" :: "d"(sr) : "memory"); }
#endif

#define ENC_N 10                        // stock flushes ids 0-9
#define LEAD_QUIET 3                    // grid flushes in a row that left nothing for this encoder

static int32_t lead[ENC_N];             // the raw counts posted early in this grid window, 0 for none
static uint8_t quiet[ENC_N];            // 0 at boot: leads start after three windows

static void post(uint32_t id, int32_t v, uint32_t stamp)   // as stock's flush (0x4011e088-0x4011e0ea)
{
    uint32_t i = ENC_RING_IDX, next = i + 16;
    volatile uint8_t *slot = ENC_RING + i;

    ENC_RING_IDX = next > 1008 ? 0 : next;
    if (v < -29)
        v = -30;
    else if (v > 29)
        v = 30;
    slot[0] = 1;
    *(volatile uint32_t *)(slot + 4) = id;
    slot[8] = (uint8_t)v;
    *(volatile uint32_t *)(slot + 12) = stamp;
    ENC_POST(ENC_MAILBOX, slot);
}

void mw_enc_lead(void)
{
    int grid = ENC_COUNT + 1u >= ENC_DIV;   // stock flushes on this tick, right after the site

    for (uint32_t id = 0; id < ENC_N; ++id) {
        volatile int32_t *acc = ENC_ACC + 2 * id;
        if (grid) {
            int32_t left;
            if (lead[id]) {             // leave stock only what came after the lead
                int32_t l = lead[id];
                uint32_t sr = enc_mask();
                int32_t a = acc[0];
                left = (l > 0 ? a >= l : a <= l) ? a - l : 0;   // 0: the press's dead time cleared it
                acc[0] = left;
                enc_unmask(sr);
                lead[id] = 0;
            } else
                left = acc[0];
            quiet[id] = left ? 0 : quiet[id] < 255 ? quiet[id] + 1 : 255;
        } else if (!lead[id] && quiet[id] >= LEAD_QUIET && acc[0]) {
            uint32_t sr = enc_mask();
            int32_t a = acc[0];
            uint32_t stamp = (uint32_t)acc[1];
            enc_unmask(sr);
            if (a) {                    // the accumulator is not cleared: the reversal rule goes on working
                lead[id] = a;
                post(id, a, stamp);
            }
        }
    }
}
