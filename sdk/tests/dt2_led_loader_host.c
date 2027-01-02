/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Exercise the DT2 recipe's loader and generated rows with synthetic
 * function addresses. No instrument, package or stock code needed. */
#define MODWERK_RUNTIME_EVENTS
#include "loader.c"
#include <assert.h>

const unsigned char modwerk_raise_mw_additem[1] = {0};
const uint8_t modwerk_events_code[18] = {0}, modwerk_events_code_end[1] = {0};
static uint8_t saved[4];
unsigned modwerk_machine_paused(struct runtime_span *span, unsigned max, const struct runtime_context *ctx)
{
    (void)ctx;
    assert(max);
    span[0] = (struct runtime_span){saved, saved + sizeof saved};
    return 1;
}

static void swap_row(unsigned pos, struct runtime_module *next)
{
    assert(events_stage(pos, next));
    live[pos] = next;
    events_commit();
}

int main(void)
{
    enum { LED = MODWERK_EV_LED_FRAME };
    struct runtime_module a = {.id = 8}, b = {.id = 5};
    volatile uintptr_t *row = modwerk_runtime_event_row[LED - RUNTIME_EVENTS];
    a.hook[LED] = 0x1000;
    b.hook[LED] = 0x2000;
    a.order[LED] = b.order[LED] = 30;
    swap_row(0, &a);
    assert(row[0] == 0x1000 && !row[1]);
    swap_row(1, &b);
    assert(row[0] == 0x2000 && row[1] == 0x1000 && !row[2]);
    /* The assembly wrapper's saved return PC lies within the dispatch guard. */
    put32(saved, (uint32_t)(uintptr_t)(modwerk_events_code + 14));
    assert(in_flight(&b, 0, 0));
    put32(saved, (uint32_t)(uintptr_t)modwerk_events_code_end);
    assert(!in_flight(&b, 0, 0));
    swap_row(1, 0);
    assert(row[0] == 0x1000 && !row[1]);
    b.order[LED] = 40;
    swap_row(1, &b);
    assert(row[0] == 0x1000 && row[1] == 0x2000);
    swap_row(1, 0);
    swap_row(0, 0);
    assert(!row[0]);
    return 0;
}
