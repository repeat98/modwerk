// SPDX-License-Identifier: GPL-2.0-or-later
// The Digitakt II base's encoder lead (base/enc-lead.c) on the host: stock's accumulators, counter, divider, ring and
// queue_put stand in as arrays, and each 120 Hz tick runs as stock does it (the site, then the counter and the grid
// flush), so the messages the UI would get can be checked tick by tick.
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#define ENC_HOST
static int32_t acc_mem[20];             // 0x47ddeb80: counts, stamp, for ids 0-9
static uint32_t count_mem, div_mem = 4; // 0x44dc75a0, 0x402b4590
static uint32_t ring_mem[1024 / 4 + 4]; // 0x44dc719c (64 slots of 16 bytes), aligned as stock's
static uint32_t ring_idx_mem;           // 0x44dc759c
static int mailbox_mem;                 // 0x402b45a0
struct msg { int stock; uint8_t type; uint32_t id; int8_t v; uint32_t stamp; uint32_t slot; };
static struct msg posted[4096];
static int nposted, in_stock_flush, mask_depth, mask_errors;
static void record(void *mailbox, volatile void *slot)
{
    const volatile uint8_t *s = slot;
    struct msg *m = &posted[nposted++];
    if (mailbox != &mailbox_mem || mask_depth)
        mask_errors++;                  // stock posts to the mailbox's queue, with interrupts on
    m->stock = in_stock_flush;
    m->type = s[0];
    m->id = *(const volatile uint32_t *)(s + 4);
    m->v = (int8_t)s[8];
    m->stamp = *(const volatile uint32_t *)(s + 12);
    m->slot = (uint32_t)((const volatile uint8_t *)slot - (const volatile uint8_t *)ring_mem);
}
#define ENC_ACC      ((volatile int32_t *)acc_mem)
#define ENC_COUNT    count_mem
#define ENC_DIV      div_mem
#define ENC_RING     ((volatile uint8_t *)ring_mem)
#define ENC_RING_IDX ring_idx_mem
#define ENC_MAILBOX  ((void *)&mailbox_mem)
#define ENC_POST(m, s) record((m), (s))
static uint32_t enc_mask(void) { mask_depth++; return 0x2000; }
static void enc_unmask(uint32_t sr) { (void)sr; mask_depth--; }

#include "../machines/digitakt-ii/elekloader/base/enc-lead.c"

static int failed;
#define CHECK(c) do { if (!(c)) { printf("failed at line %d: %s\n", __LINE__, #c); failed = 1; } } while (0)

static uint32_t now = 1000;             // the DTIM0 stamp of the next report

// Stock's UART callback (0x4011e598) outside the press's dead time: a report against a non-zero accumulator's sign is
// dropped, any other is added and stamped.
static void report(int id, int n)
{
    int32_t *a = &acc_mem[2 * id];
    if (*a == 0 || (*a > 0) == (n > 0)) {
        *a += n;
        a[1] = (int32_t)now;
    }
    now += 7;
}

// One 120 Hz tick: the site, then stock from 0x4011e05c (counter, grid flush as 0x4011e074-0x4011e0f8).
static void tick(void)
{
    mw_enc_lead();
    if (++count_mem < div_mem)
        return;
    in_stock_flush = 1;
    for (uint32_t id = 0; id < 10; ++id) {
        int32_t v = acc_mem[2 * id];
        v = v < -29 ? -30 : v > 29 ? 30 : v;
        acc_mem[2 * id] = 0;
        if (v) {
            uint32_t i = ring_idx_mem, next = i + 16;
            uint8_t *slot = (uint8_t *)ring_mem + i;
            ring_idx_mem = next > 1008 ? 0 : next;
            slot[0] = 1;
            memcpy(slot + 4, &id, 4);    // host order: read back the same way in record()
            slot[8] = (uint8_t)v;
            memcpy(slot + 12, &acc_mem[2 * id + 1], 4);
            record(&mailbox_mem, slot);
        }
    }
    in_stock_flush = 0;
    count_mem = 0;
}

static void ticks(int n) { while (n-- > 0) tick(); }

// Ticks until the next is the first after a grid flush (count 0), so a window's four ticks are known.
static void to_window(void) { while (count_mem != 0) tick(); }

static int since;                       // the posts since mark()
static void mark(void) { since = nposted; }
static int fresh(void) { return nposted - since; }
static const struct msg *last(void) { return &posted[nposted - 1]; }

int main(void)
{
    // At boot every encoder has seen no quiet windows: a count waits for the grid as on stock.
    to_window();
    mark();
    report(1, 1);
    tick();
    CHECK(fresh() == 0);
    ticks(3);                           // the fourth tick is the grid: stock posts it
    CHECK(fresh() == 1 && last()->stock && last()->id == 1 && last()->v == 1);

    // No lead before three empty grid flushes: after two, still the grid's.
    ticks(8);
    mark();
    report(1, 1);
    tick();
    CHECK(fresh() == 0);
    ticks(3);
    CHECK(fresh() == 1 && last()->stock);

    // After three empty grid flushes the next tick that is not a grid tick posts the lead, as stock builds a slot.
    ticks(12);
    mark();
    report(1, 2);
    tick();
    CHECK(fresh() == 1 && !last()->stock && last()->type == 1 && last()->id == 1 && last()->v == 2);
    CHECK(last()->stamp == now - 7);
    CHECK(acc_mem[2] == 2);             // left in place
    // One lead a window: more counts in the window wait for the grid, which posts only what came after the lead.
    report(1, 1);
    tick();
    CHECK(fresh() == 1);
    report(1, 1);
    ticks(2);
    CHECK(fresh() == 2 && last()->stock && last()->id == 1 && last()->v == 2);
    CHECK(acc_mem[2] == 0 && lead[1] == 0);
    // The window held a remainder, so quiet starts again: the next count waits for the grid.
    CHECK(quiet[1] == 0);
    mark();
    report(1, 1);
    tick();
    CHECK(fresh() == 0);
    ticks(3);
    CHECK(fresh() == 1 && last()->stock);

    // A lead never comes on a grid tick: stock's flush is right behind it.
    ticks(12);
    to_window();
    ticks(3);                           // the next tick is the grid
    CHECK(count_mem == 3);
    mark();
    report(1, 1);
    tick();
    CHECK(fresh() == 1 && last()->stock);

    // A window that held only the lead keeps the encoder quiet: the next isolated count leads again.
    ticks(12);
    to_window();
    mark();
    report(1, 1);
    tick();
    CHECK(fresh() == 1 && !last()->stock);
    ticks(3);
    CHECK(fresh() == 1 && quiet[1] >= LEAD_QUIET);
    report(1, -1);
    tick();
    CHECK(fresh() == 2 && !last()->stock && last()->v == -1);
    ticks(3);
    CHECK(fresh() == 2);

    // A reverse count while the lead sits in the accumulator is dropped as stock drops it; the grid has nothing left
    // and posts nothing, never the lead's opposite.
    ticks(8);
    to_window();
    mark();
    report(2, 1);
    tick();
    CHECK(fresh() == 1 && last()->id == 2 && last()->v == 1);
    report(2, -1);                      // a bounce
    CHECK(acc_mem[4] == 1);
    report(2, 1);                       // the turn goes on: added after the lead
    ticks(3);
    CHECK(fresh() == 2 && last()->stock && last()->id == 2 && last()->v == 1);

    // The accumulator cleared after the lead (a press's dead time, which clears it on every report for 40 ticks, longer
    // than the window): the grid takes it as nothing left. Whatever else the accumulator holds then, the grid never
    // posts the lead's counts again or a count against it: a smaller count, or one the other way.
    ticks(12);
    to_window();
    mark();
    report(3, 2);
    tick();
    CHECK(fresh() == 1 && last()->v == 2);
    acc_mem[6] = 0;                     // stock's dead time clears it
    ticks(3);
    CHECK(fresh() == 1 && acc_mem[6] == 0 && lead[3] == 0);
    ticks(12);
    to_window();
    mark();
    report(3, 2);
    tick();
    acc_mem[6] = 0;
    report(3, 1);                       // smaller than the lead
    ticks(3);
    CHECK(fresh() == 1 && acc_mem[6] == 0);
    ticks(12);
    to_window();
    mark();
    report(3, 1);
    tick();
    acc_mem[6] = 0;
    report(3, -2);
    ticks(3);
    CHECK(fresh() == 1 && acc_mem[6] == 0);

    // A lead holds its message to +-30 as stock does, and takes the whole raw count off at the grid.
    ticks(12);
    to_window();
    mark();
    report(4, 45);
    tick();
    CHECK(fresh() == 1 && last()->v == 30 && lead[4] == 45);
    report(4, 3);
    ticks(3);
    CHECK(fresh() == 2 && last()->stock && last()->v == 3);
    ticks(12);
    to_window();
    mark();
    report(4, -40);
    tick();
    CHECK(fresh() == 1 && last()->v == -30);
    ticks(3);
    CHECK(fresh() == 1);

    // Another encoder's batch is never split: encoder 5 turning in every window (its own lead in the first, before the
    // count starts), encoder 6 leading beside it.
    ticks(12);
    to_window();
    for (int w = 0; w < 8; ++w) {
        if (w == 2)
            mark();
        report(5, 1);
        if (w == 4)
            report(6, 1);
        tick();
        report(5, 1);
        tick();
        report(5, 1);
        tick();
        tick();
    }
    {
        int five = 0, six = 0, lead6 = 0;
        for (int i = since; i < nposted; ++i) {
            if (posted[i].id == 5) {
                five++;
                CHECK(posted[i].stock && posted[i].v == 3);
            } else if (posted[i].id == 6) {
                six++;
                lead6 += !posted[i].stock;
            }
        }
        CHECK(five == 6 && six == 1 && lead6 == 1);
    }

    // The ring index steps by 16 and wraps from 1008 to 0 as stock's does: 100 leads, each its own slot in turn, none
    // lost.
    ticks(12);
    to_window();
    mark();
    for (int i = 0; i < 100; ++i) {
        uint32_t want = ring_idx_mem;
        report(7, 1);
        tick();
        CHECK(fresh() == i + 1 && posted[nposted - 1].slot == want && !posted[nposted - 1].stock);
        ticks(3);
    }
    CHECK(fresh() == 100);
    {
        int wrapped = 0;
        for (int i = since + 1; i < nposted; ++i)
            wrapped += posted[i].slot == 0 && posted[i - 1].slot == 1008;
        CHECK(wrapped >= 1);
    }

    // The divider is stock's word: with another value the grid follows it.
    div_mem = 6;
    ticks(24);
    to_window();
    mark();
    ticks(4);
    report(8, 1);
    tick();                             // the fifth of six ticks is not the grid: a lead
    CHECK(fresh() == 1 && !last()->stock);
    tick();
    CHECK(fresh() == 1);
    div_mem = 4;

    CHECK(mask_errors == 0 && mask_depth == 0);
    if (!failed)
        puts("ok");
    return failed;
}
