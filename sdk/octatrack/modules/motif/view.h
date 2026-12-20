/* SPDX-License-Identifier: MIT
 * A 16-step view between the original six values. The shared display hook
 * supplies a fresh frame, 8 bytes per column, top pixel in bit 0 of byte 7.
 * Only transform a complete panel. A partially covered panel belongs to
 * the popup, even when the underlying MIDI page is still selected. */
#pragma once
#include <stdint.h>

static int motif_panel(const uint8_t *frame)
{
    for (unsigned x = 79; x <= 99; x += 20) {
        const uint8_t *p = frame + 8 * x;
        if ((p[7] & 0xfcu) != 0x54u || p[6] != 0x55u || p[5] != 0x55u ||
            p[4] != 0x55u || p[3] != 0x55u || p[2] != 0x55u || p[1] != 0x55u) return 0;
    }
    return 1;
}

static void motif_point(uint8_t *frame, unsigned x, unsigned y)
{
    frame[8 * x + 7 - y / 8] |= (uint8_t)(1u << (y % 8));
}

static unsigned motif_column(unsigned step)
{
    return 61 + 3 * (step % 16) + 3 * ((step % 16) / 4);
}

/* Read the actual trigs, including hand edits and notes on a pattern that
 * has not been generated. No phrase calculation or text rendering here.
 * Use the view's pitch window of one octave either side of the track C. */
static void motif_roll(uint8_t *frame, const volatile uint8_t *track, const volatile uint8_t *defaults,
                       unsigned length, unsigned play, unsigned first)
{
    if (!length || length > 64 || !motif_panel(frame)) return;
    if (play < length) first = play & ~15u;
    if (first >= length || first % 16) first = 0;
    for (unsigned x = 60; x < 119; ++x) {
        uint8_t *p = frame + x * 8;
        /* Move the rendered text in each column, preserving the instrument's
         * own font, formatting, and the footer. The two separators stay put. */
        unsigned divider = x == 79 || x == 99;
        unsigned top = p[5] & 31u;                         /* y 16–20 */
        unsigned name = (p[4] >> 7) | ((p[3] & 15u) << 1); /* y 31–35 */
        unsigned value = (p[2] >> 4) | ((p[1] & 1u) << 4); /* y 44–48 */
        unsigned rule = x & 1u;
        p[6] = (uint8_t)((divider ? 0x55u : top << 1) | (rule << 7));
        p[5] = p[4] = p[3] = 0;
        p[2] = (uint8_t)((rule << 2) | (divider ? 0x50u : name << 4));
        p[1] = (uint8_t)(divider ? 0x55u : (name >> 4) | (value << 2));
    }
    if (length > 16) {
        unsigned page = first / 16;
        for (unsigned x = 0; x < 11; ++x) motif_point(frame, 61 + 15 * page + x, 15);
    }
    int middle = 12 * (defaults[0] / 12);
    for (unsigned i = first; i < first + 16 && i < length; ++i) {
        unsigned x = motif_column(i);
        motif_point(frame, x, 35);
        if (!(i % 4)) motif_point(frame, x + 1, 35);
        if (play == i) {
            for (unsigned k = 0; k < 4; ++k) motif_point(frame, x + k - 1, 40);
            motif_point(frame, x, 41);
            motif_point(frame, x + 1, 41);
        }
        if (!(track[7 - i / 8] & (1u << (i % 8)))) continue;
        const volatile uint8_t *lock = track + MIDI_LOCKS + 32 * i;
        unsigned velocity = lock[1] == MOTIF_NO_LOCK ? defaults[1] : lock[1];
        if (!velocity || velocity > 127) continue;
        int note = lock[0] == MOTIF_NO_LOCK ? defaults[0] : lock[0];
        int delta = note - middle;
        if (delta < -12) delta = -12;
        if (delta > 12) delta = 12;
        unsigned y = 17 + (unsigned)(12 - delta) * 2 / 3;
        for (unsigned dx = 0; dx < 2; ++dx) {
            motif_point(frame, x + dx, y);
            motif_point(frame, x + dx, y + 1);
            for (unsigned j = 0; j <= (velocity >> 5); ++j) motif_point(frame, x + dx, 39 - j);
        }
    }
}
