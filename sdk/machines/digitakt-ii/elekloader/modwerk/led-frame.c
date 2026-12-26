/* SPDX-License-Identifier: GPL-2.0-or-later */
#include "mk2/led-frame.h"
#include "runtime-rows.h"

enum { ROOM = 4 };
extern dt2_led_handler const ev_led_frame[];

/* OS 1.17 panel state. The normal, temporary and selector banks are
 * indexed by physical LED. Only logical numbers cross the module ABI. */
struct panel {
    const int32_t *physical;
    volatile uint8_t *normal, *override, *active, *dirty;
    void *mutex;
    void (*take)(void *);
    void (*give)(void *);
    void (*flush)(void);
};

/* Restrict both input and output to ordinary layer-2 values seen on
 * OS 1.17. Do not infer intensity or blink behaviour from the low bits. */
static int allowed(unsigned c)
{
    return c == 1 || c == 2 || c == 4 || c == 7;
}

static void offer(dt2_led_handler handler, const struct dt2_led_frame *frame, struct dt2_led_colours *chosen)
{
    struct dt2_led_colours proposal;
    for (unsigned i = 0; i < DT2_LED_SLOTS; ++i) proposal.colour[i] = 0;
    handler(frame, &proposal);
    for (unsigned i = 1; i < DT2_LED_SLOTS; ++i) {
        unsigned c = proposal.colour[i];
        unsigned v = frame->value[i];
        if (!chosen->colour[i] && allowed(c) && !frame->temporary[i] && (v & 15) == 1 && allowed(v >> 4))
            chosen->colour[i] = c;
    }
}

/* runtime_events.s keeps the return address in the loader's dispatch
 * range. A row switch waits even between reading a handler and calling it. */
extern void mw_led_dispatch(const struct dt2_led_frame *, struct dt2_led_colours *);
void mw_led_runtime(const struct dt2_led_frame *frame, struct dt2_led_colours *chosen)
{
    const volatile uintptr_t *row = mw_runtime_row(MW_ROW_LED_FRAME);
    for (unsigned i = 0; i < ROOM; ++i) {
        dt2_led_handler handler = (dt2_led_handler)row[i];
        if (!handler) break;
        offer(handler, frame, chosen);
    }
}

struct led_history {
    uint8_t state[DT2_LED_SLOTS];
    uint8_t dormant[DT2_LED_SLOTS];
};

static void render(const struct panel *p, dt2_led_handler const *linked, const volatile uintptr_t *row,
                   struct led_history *history)
{
    uint8_t *previous = history->state;
    struct dt2_led_frame frame;
    struct dt2_led_colours chosen;
    if (!linked[0] && !row[0]) {
        unsigned i = 1;
        while (i < DT2_LED_SLOTS && !previous[i]) ++i;
        if (i == DT2_LED_SLOTS) {
            p->flush();
            return;
        }
    }

    frame.value[0] = frame.temporary[0] = chosen.colour[0] = 0;
    p->take(p->mutex);
    for (unsigned i = 1; i < DT2_LED_SLOTS; ++i) {
        unsigned k = p->physical[i];
        frame.temporary[i] = p->active[k];
        frame.value[i] = frame.temporary[i] ? p->override[k] : p->normal[k];
        chosen.colour[i] = 0;
    }
    p->give(p->mutex);

    for (unsigned i = 0; linked[i]; ++i) offer(linked[i], &frame, &chosen);
    if (row[0]) mw_led_dispatch(&frame, &chosen);

    /* As in the native timeout path, hold the panel mutex over the flush.
     * Never replace a newer state. Re-send the native colour once when a
     * proposal disappears, even when stock has no dirty bit for this key. */
    p->take(p->mutex);
    for (unsigned i = 1; i < DT2_LED_SLOTS; ++i) {
        unsigned k = p->physical[i];
        uint8_t c = chosen.colour[i];
        unsigned active = p->active[k];
        if (active || p->normal[k] != frame.value[i] || c == (frame.value[i] >> 4))
            c = 0;
        /* Remember both nibbles so a new underlying colour also refreshes
         * the overlay if another native flush consumed its dirty bit. */
        uint8_t state = c ? (frame.value[i] & 0xf0) | c : 0;
        /* OS 1.17 writes a nonzero temporary byte before selecting it.
         * Expiry clears only the selector and sends the normal colour.
         * While overlaying, save and clear the dormant byte under lock:
         * even an identical pulse between frames then leaves evidence.
         * Never touch a selected byte or restore over a later stock write. */
        unsigned refresh = state != previous[i];
        if (state) {
            uint8_t last = p->override[k];
            if (!previous[i] || last) {
                history->dormant[i] = last;
                if (last) p->override[k] = 0;
                refresh = 1;
            }
        } else if (previous[i] && !active && !p->override[k]) {
            p->override[k] = history->dormant[i];
        }
        if (refresh) p->dirty[k >> 3] |= 1u << (k & 7);
        if (c && (p->dirty[k >> 3] & (1u << (k & 7))))
            p->normal[k] = (c << 4) | (frame.value[i] & 15);
        previous[i] = state;
    }
    p->flush();
    for (unsigned i = 1; i < DT2_LED_SLOTS; ++i)
        if (previous[i]) p->normal[p->physical[i]] = frame.value[i];
    p->give(p->mutex);
}

/* Keep these as function symbols until link time. GCC 16.2 at -O2
 * treats numeric targets folded through the panel as non-functions
 * and makes both the empty and subscribed paths unreachable. */
extern void fw_led_take(void *);
extern void fw_led_give(void *);
extern void fw_led_flush(void);

/* Tail jump from the UI finisher only. Timeout and temporary flushes stay native. */
void mw_led_frame(void)
{
    static struct led_history history;
    static const struct panel panel = {
        (const int32_t *)0x4020adb8, (volatile uint8_t *)0x47e283cc,
        (volatile uint8_t *)0x47e283fe, (volatile uint8_t *)0x47e28430,
        (volatile uint8_t *)0x44e4ae80, (void *)0x44e4ae88,
        fw_led_take, fw_led_give, fw_led_flush
    };
    const volatile uintptr_t *row = mw_runtime_row(MW_ROW_LED_FRAME);
    render(&panel, ev_led_frame, row, &history);
}
