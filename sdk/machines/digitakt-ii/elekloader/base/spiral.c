/* SPDX-License-Identifier: GPL-3.0-or-later
 * The OS supplies a fresh bitmap on each intro tick, alternating two buffers.
 * Write an entire frame, even on holds. No heap, sleeps, state or calls into the UI. */
#include <stdint.h>
#include "spiral-data.h"

#ifdef INTRO_LED_AT
#define SPIRAL_SET ((void (*)(unsigned, unsigned))INTRO_LED_AT)
#include "spiral-lights.h"
#endif

enum { TICKS = sizeof frame_at / sizeof frame_at[0], SIZE = 128 * 64 / 8 };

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
        frame(index, screen->pixels);
#ifdef INTRO_LED_AT
        spiral_lights(index);
#endif
    }
}

/* The zero entry ends the list. The OS owns timing, panel flush and handoff. */
const struct scene {
    void (*render)(unsigned, unsigned, struct canvas *);
    uint32_t count;
} mw_intro[] = { { draw, TICKS }, { 0, 0 } };
