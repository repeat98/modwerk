/* SPDX-License-Identifier: GPL-3.0-or-later
 * The two white waves and the red chase in the original Spiral panel study.
 * Intervals are [on, off) at the OLED's 30 Hz. The key view starts only after
 * the intro, so send just the changes through the OS panel setter here. */
#include <stdint.h>

/* The light study uses the normal key view's idle value. During boot the
 * panel renders that value red, so the OS profile supplies its own off code. */
#ifndef INTRO_LED_OFF
#define INTRO_LED_OFF 0x01
#endif
enum { DARK = INTRO_LED_OFF, WHITE = 0x71, RED = 0x11, PAGE_LIT = 0x0a, FIRST_PAGE_LED = 42 };

/* The artwork describes a full-width white wave. On the panel, limit the
 * tail and use the TRK highlight so the wave leaves the red channel to
 * the chase. Page indicators have their own fixed palette. */
#ifndef INTRO_WAVE_COLOR
#define INTRO_WAVE_COLOR WHITE
#endif
#ifndef INTRO_WAVE_TICKS
#define INTRO_WAVE_TICKS 0u
#endif
#ifndef INTRO_WAVE_KEYS
#define INTRO_WAVE_KEYS 49u
#endif

/* Logical keys 1-25, trigs 26-41, page indicators 42-49. Leave FUNC alone. */
static const struct wave { uint8_t open, fade, dock, end; } waves[] = {
    { 28, 32, 92, 98 }, { 25, 29, 91, 97 }, { 0, 0, 0, 0 }, { 30, 34, 93, 99 },
    { 32, 37, 94, 100 }, { 23, 27, 88, 95 }, { 24, 28, 87, 94 }, { 24, 28, 87, 94 },
    { 23, 28, 88, 95 }, { 26, 30, 90, 96 }, { 25, 30, 89, 96 }, { 24, 29, 90, 96 },
    { 24, 28, 90, 96 }, { 25, 30, 91, 97 }, { 28, 32, 92, 98 }, { 30, 34, 93, 99 },
    { 28, 32, 92, 98 }, { 32, 37, 94, 99 }, { 34, 38, 95, 101 }, { 23, 27, 89, 95 },
    { 24, 28, 90, 96 }, { 26, 31, 92, 98 }, { 29, 34, 93, 98 }, { 32, 36, 94, 99 },
    { 34, 38, 95, 100 }, { 29, 33, 92, 98 }, { 28, 32, 92, 98 }, { 26, 31, 92, 98 },
    { 27, 32, 93, 98 }, { 30, 34, 93, 99 }, { 33, 37, 94, 100 }, { 34, 38, 95, 101 },
    { 34, 38, 96, 101 }, { 31, 35, 94, 99 }, { 29, 33, 94, 99 }, { 29, 33, 94, 99 },
    { 31, 35, 94, 100 }, { 33, 37, 95, 100 }, { 34, 39, 95, 101 }, { 34, 39, 96, 101 },
    { 35, 39, 97, 102 }, { 33, 37, 94, 100 }, { 34, 38, 95, 100 }, { 34, 38, 95, 101 },
    { 34, 38, 95, 101 }, { 33, 38, 95, 100 }, { 34, 38, 95, 100 }, { 34, 38, 95, 101 },
    { 34, 38, 96, 101 },
};

/* The top row, back along the bottom row, then trig 1, record and preset. */
static const struct pulse { uint8_t on, off, key; } chase[] = {
    { 42, 45, 26 }, { 43, 47, 27 }, { 44, 48, 28 }, { 46, 50, 29 },
    { 47, 51, 30 }, { 49, 52, 31 }, { 50, 54, 32 }, { 52, 55, 33 },
    { 53, 57, 41 }, { 54, 58, 40 }, { 56, 59, 39 }, { 57, 61, 38 },
    { 59, 62, 37 }, { 60, 64, 36 }, { 62, 65, 35 }, { 63, 67, 34 },
    { 64, 68, 26 }, { 66, 70, 10 }, { 67, 71, 6 },
};

/* Compare the two visible states, including across skipped frames. Replaying
 * every intervening edge would light expired keys in a burst. Zero in these
 * arrays means no cue. Only the OS profile decides the byte sent for off. */
static void spiral_lights(unsigned tick)
{
    static uint8_t previous[49];
    uint8_t next[49] = {0};
    if (tick >= 42 && tick < 71) {
        for (unsigned i = 0; i < sizeof chase / sizeof chase[0]; ++i) {
            const struct pulse *p = &chase[i];
            if (tick >= p->on && tick < p->off)
                next[p->key - 1] = RED;
        }
    } else if ((tick >= 23 && tick < 39) || (tick >= 87 && tick < 102)) {
        const int opening = tick < 42;
        for (unsigned i = 0; i < INTRO_WAVE_KEYS && i < sizeof waves / sizeof waves[0]; ++i) {
            const struct wave *w = &waves[i];
            const unsigned on = opening ? w->open : w->dock;
            const unsigned off = INTRO_WAVE_TICKS ? on + INTRO_WAVE_TICKS : (opening ? w->fade : w->end);
            if (tick >= on && tick < off)
                next[i] = i + 1 >= FIRST_PAGE_LED ? PAGE_LIT : INTRO_WAVE_COLOR;
        }
    }
    for (unsigned i = 0; i < sizeof previous; ++i) {
        if (previous[i] != next[i]) {
            SPIRAL_SET(i + 1, next[i] ? next[i] : DARK);
            previous[i] = next[i];
        }
    }
}
