/* SPDX-License-Identifier: GPL-3.0-or-later
 * The OS supplies a fresh bitmap on each intro tick, alternating two buffers.
 * Write an entire frame, even on holds. No heap, sleeps or calls into the UI. */
#include <stdint.h>
#include "spiral-data.h"

#ifdef INTRO_LED_AT
#define SPIRAL_SET ((void (*)(unsigned, unsigned))INTRO_LED_AT)
#include "spiral-lights.h"
#endif

enum { TICKS = sizeof frame_at / sizeof frame_at[0], SIZE = 128 * 64 / 8 };

/* PIT3 sets the intro cadence (8,594 x 512 bus cycles at 132 MHz).
 * When other boot work delays rendering, the OS can deliver several pending
 * ticks together. Read the same free-running counter as the load meter.
 * A late call presents the current frame. The queued calls then hold it.
 * The OS still owns the callback count, both buffers and the handoff. */
enum { FRAME_CLOCKS = 8594u * 512u };

static unsigned cue_time(unsigned index, uint32_t now)
{
    static uint32_t start;
    if (!index) start = now;
    const uint32_t elapsed = now - start;  /* one wrap is fine */
    if (elapsed >= (TICKS - 1) * FRAME_CLOCKS) return TICKS - 1;
    const unsigned due = (elapsed + FRAME_CLOCKS / 2) / FRAME_CLOCKS;
    return due > index ? due : index;
}

static uint32_t intro_clock(unsigned index)
{
#ifdef __m68k__
    (void)index;
    return *(volatile const uint32_t *)0xfc07000cu;
#else
    /* Offline frame renderer, one period per callback. */
    return index * FRAME_CLOCKS;
#endif
}

static void frame(unsigned tick, uint8_t *pixels)
{
    if (!pixels || tick >= TICKS) return;
    unsigned src = frame_at[tick], dst = 0;
    while (dst < SIZE && src < sizeof frame_bytes) {
        unsigned token = frame_bytes[src++], n = token & 127u;
        if (!n || n > SIZE - dst) return;
        if (token & 128u) {
            if (n > sizeof frame_bytes - src) return;
            do pixels[dst++] = frame_bytes[src++]; while (--n);
        } else {
            do pixels[dst++] = 0; while (--n);
        }
    }
}

struct canvas {
    void *ops;
    uint32_t width, height, stride;
    uint8_t *pixels;
};

static void draw(unsigned index, unsigned count, struct canvas *screen)
{
    if (screen && screen->width == 128 && screen->height == 64 && screen->stride == 2 && count == TICKS &&
        screen->pixels && index < TICKS) {
        const unsigned tick = cue_time(index, intro_clock(index));
        frame(tick, screen->pixels);
#ifdef INTRO_LED_AT
        spiral_lights(tick);
#endif
    }
}

/* The zero entry ends the list. The OS owns timing, panel flush and handoff. */
const struct scene {
    void (*render)(unsigned, unsigned, struct canvas *);
    uint32_t count;
} mw_intro[] = { { draw, TICKS }, { 0, 0 } };
