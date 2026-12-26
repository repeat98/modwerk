/* SPDX-License-Identifier: GPL-2.0-or-later */
#include <assert.h>
#include <string.h>
#include "../machines/digitakt-ii/elekloader/modwerk/led-frame.c"

dt2_led_handler const ev_led_frame[ROOM] = {0};
static dt2_led_handler linked[ROOM + 2];
static volatile uintptr_t usb[ROOM];
static int32_t map[50];
static uint8_t normal[50], temp[50], active[50], dirty[7], seen[50];
static struct led_history history;
static int locked, locks, flushes, packets, calls, race;
const volatile uintptr_t *mw_runtime_row(unsigned index)
{
    assert(index == 11);
    return usb;
}
void mw_led_dispatch(const struct dt2_led_frame *f, struct dt2_led_colours *c) { mw_led_runtime(f, c); }
static void take(void *m) { assert(!locked && m == map); locked = 1; ++locks; }
static void give(void *m) { assert(locked && m == map); locked = 0; }
static void flush(void)
{
    ++flushes;
    for (int k = 0; k < 50; ++k) {
        if (!(dirty[k >> 3] & (1 << (k & 7)))) continue;
        seen[k] = active[k] ? temp[k] : normal[k];
        ++packets;
    }
    memset(dirty, 0, sizeof dirty);
}
/* The host passes a test panel to render. Device bindings must stay unused. */
void fw_led_take(void *m) { (void)m; assert(0); }
void fw_led_give(void *m) { (void)m; assert(0); }
void fw_led_flush(void) { assert(0); }
static void first(const struct dt2_led_frame *f, struct dt2_led_colours *p)
{
    assert(!locked && !p->colour[1] && f->value[1] == 0x11);
    ++calls;
    p->colour[1] = 4;
    p->colour[2] = 15;
}
static void last(const struct dt2_led_frame *f, struct dt2_led_colours *p)
{
    assert(!locked && !p->colour[1] && f->value[1] == 0x11);
    ++calls;
    for (int i = 0; i < 50; ++i) p->colour[i] = 7;
    if (race) {
        active[map[1]] = 1;
        temp[map[1]] = 0x21;
        normal[map[2]] = 0x41;
        memset(dirty, 255, sizeof dirty);
    }
}
static void tick(void)
{
    const struct panel panel = {map, normal, temp, active, dirty, map, take, give, flush};
    int before = flushes;
    render(&panel, linked, usb, &history);
    assert(!locked && flushes == before + 1 && normal[map[1]] == 0x11);
}
int main(void)
{
    for (int i = 1; i < 50; ++i) map[i] = 49 - i;
    normal[map[1]] = 0x11;
    normal[map[2]] = 0x21;
    normal[map[3]] = 0x01;
    normal[map[4]] = 0x10;
    normal[map[5]] = 0x1a;
    normal[map[6]] = 0x41;
    active[map[6]] = 1;
    temp[map[6]] = 0x11;
    normal[map[49]] = 0x41;
    memset(dirty, 255, sizeof dirty);
    tick();
    assert(!locks && !calls && seen[map[1]] == 0x11);
    usb[0] = (uintptr_t)last;
    tick();
    assert(calls == 1 && seen[map[1]] == 0x71 && seen[map[49]] == 0x71);
    assert(seen[map[3]] == 1 && seen[map[4]] == 0x10 && seen[map[5]] == 0x1a && seen[map[6]] == 0x11);
    int sent = packets;
    tick();
    assert(packets == sent);
    dirty[map[1] >> 3] |= 1u << (map[1] & 7);
    tick();
    assert(packets == sent + 1 && seen[map[1]] == 0x71);
    assert(calls == 3);
    /* An entire stock pulse, including its dirty flush, between frames.
     * Identical successive pulses must both re-arm the same key. */
    int key = map[1];
    for (int n = 0; n < 2; ++n) {
        temp[key] = 0x81;
        active[key] = 1;
        dirty[key >> 3] |= 1u << (key & 7);
        flush();
        assert(seen[key] == 0x81);
        active[key] = 0;
        dirty[key >> 3] |= 1u << (key & 7);
        flush();
        assert(seen[key] == 0x11);
        sent = packets;
        tick();
        assert(seen[key] == 0x71 && packets == sent + 1);
        tick();
        assert(packets == sent + 1 && temp[map[6]] == 0x11);
    }
    assert(calls == 7);
    linked[0] = first;
    tick();
    assert(calls == 9 && seen[map[1]] == 0x41 && seen[map[2]] == 0x71);
    usb[0] = 0;
    tick();
    assert(calls == 10 && seen[map[1]] == 0x41 && seen[map[2]] == 0x21);
    linked[0] = 0;
    usb[0] = (uintptr_t)first;
    usb[1] = (uintptr_t)last;
    tick();
    assert(calls == 12 && seen[map[1]] == 0x41 && seen[map[2]] == 0x71);
    usb[0] = usb[1] = 0;
    tick();
    assert(calls == 12 && temp[key] == 0x81 && seen[map[1]] == 0x11 && seen[map[2]] == 0x21 && seen[map[49]] == 0x41);
    sent = packets;
    tick();
    assert(calls == 12 && packets == sent);
    usb[0] = (uintptr_t)last;
    race = 1;
    tick();
    assert(temp[key] == 0x21 && seen[map[1]] == 0x21 && seen[map[2]] == 0x41 && normal[map[2]] == 0x41);
    race = 0;
    active[map[1]] = 0;
    for (int i = 0; i < ROOM; ++i) {
        usb[i] = (uintptr_t)last;
        linked[i] = first;
    }
    linked[ROOM] = first; /* four bytes per linked entry, no four-entry cap */
    int before = calls;
    tick();
    assert(calls == before + 2 * ROOM + 1 && seen[map[1]] == 0x41 && seen[map[2]] == 0x71);
    return 0;
}
