// SPDX-License-Identifier: GPL-3.0-or-later
#ifndef LOOP_TIMING_H
#define LOOP_TIMING_H
#include <stdint.h>

// Durations in 1/2048 of a 4/4 bar. Tempo in tenths of a BPM.
// 48 kHz * 240 * 10 / 2048 = 56250. Split the product to fit 32 bits.
enum { BAR = 2048, MIN_SPAN = BAR / 8, MAX_SPAN = 128 * BAR };
static inline unsigned span_at(unsigned frames, unsigned tempo)
{
    return frames / 56250 * tempo + (frames % 56250 * tempo + 28125) / 56250;
}

static inline unsigned tempo_of(unsigned frames, unsigned span)
{
    if (!frames) return 0;
    // Shift both operands together for long recordings.
    unsigned scale = 1;
    while (span > 65536) {
        span >>= 1;
        scale <<= 1;
    }
    frames = (frames + scale / 2) / scale;
    return frames ? (span * 56250 + frames / 2) / frames : 0;
}

static inline int digit(unsigned c) { return c >= '0' && c <= '9'; }

// Accept a complete 2-3 digit token. Prefer explicit BPM over take numbers.
static inline unsigned name_tempo(const volatile uint8_t *s)
{
    unsigned hint = 0;
    for (unsigned i = 0; i < 16 && s[i];) {
        if (!digit(s[i])) { ++i; continue; }
        unsigned start = i, v = 0;
        while (i < 16 && digit(s[i])) v = v * 10 + s[i++] - '0';
        if (i - start > 3 || v < 30 || v > 300) continue;
        if (i + 2 < 16 && (s[i] | 32) == 'b' && (s[i+1] | 32) == 'p' &&
            (s[i+2] | 32) == 'm') return v * 10;
        if ((i - start == 3 || !start || s[start-1] <= ' ' || s[start-1] == '-' || s[start-1] == '_') &&
            (i == 16 || s[i] <= ' ' || s[i] == '-' || s[i] == '_' || s[i] == '.'))
            hint = v * 10;
    }
    return hint;
}

static inline unsigned gap(unsigned a, unsigned b) { return a > b ? a - b : b - a; }

static inline unsigned detect(unsigned frames, unsigned hint, unsigned project)
{
    if (!frames) return BAR;
    // A plausible filename can also resolve odd lengths. Require a close
    // duration match so an unrelated number cannot silently retime a loop.
    if (hint) {
        unsigned n = span_at(frames, hint);
        unsigned quantum = n < BAR ? BAR / 4 : BAR;
        unsigned rounded = (n + quantum / 2) / quantum * quantum;
        if (rounded >= MIN_SPAN && rounded <= MAX_SPAN && gap(n, rounded) <= n / 100)
            return rounded;
    }
    unsigned span = MIN_SPAN;
    unsigned least = span_at(frames, 850);
    while (span < least && span < MAX_SPAN) span *= 2;
    // A near-exact project match resolves half/double time. Freeze this
    // decision for the sample, independently of subsequent tempo changes.
    if (project >= 300 && project <= 3000) {
        unsigned n = span_at(frames, project);
        if (span > MIN_SPAN && gap(n, span / 2) <= n / 50) return span / 2;
        if (span < MAX_SPAN && gap(n, span * 2) <= n / 50) return span * 2;
    }
    return span;
}

static inline unsigned choose_span(unsigned g, unsigned automatic)
{
    if (g < 4) return automatic;
    if (g < 8) return automatic > MIN_SPAN ? automatic / 2 : MIN_SPAN;
    if (g < 12) return automatic < MAX_SPAN ? automatic * 2 : MAX_SPAN;
    if (g < 18) return (g / 2 - 5) * (BAR / 4);
    if (g < 50) return (g / 2 - 8) * BAR;
    if (g < 98) return (g - 33) * BAR;
    if (g < 114) return (66 + 2 * (g - 98)) * BAR;
    if (g < 120) return (100 + 4 * (g - 114)) * BAR;
    return MAX_SPAN;
}

// Pack the duration into G's frame value (0..30720), keeping the kit,
// parameter locks and displayed G unchanged. Each octave gets 2048 steps.
// This is the exponent and leading mantissa of the player's float.
static inline unsigned pack_span(unsigned span)
{
    if (span < MIN_SPAN) span = MIN_SPAN;
    if (span > MAX_SPAN) span = MAX_SPAN;
    unsigned base = 8192;
    while (span < BAR) { span *= 2; base -= 2048; }
    while (span >= 2 * BAR) { span >>= 1; base += 2048; }
    return base + span - BAR;
}
#endif
