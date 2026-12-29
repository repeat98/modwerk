/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef GRANELLO_H
#define GRANELLO_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

enum {
    GRANELLO_GRAINS = 4,
    GRANELLO_BLOCK = 32,
    GRANELLO_MIN_SIZE_MS = 12,
    GRANELLO_MAX_SIZE_MS = 240,
    /* At the lowest supported rate and size, launches are at least 3 frames apart. */
    GRANELLO_SPANS = GRANELLO_GRAINS + (GRANELLO_BLOCK + 2) / 3,
};

struct granello_controls {
    double tune;          /* Semitones, including any note transposition. */
    double size_ms;
    double scan;          /* Source seconds per output second. */
    double position;      /* Base or step-locked position, 0 to 1. */
    double position_mod;  /* Signed LFO offset as a fraction of the sample. */
    double density;
    double spray;
    double level;
};

struct granello_grain {
    double cursor;
    unsigned age;
    unsigned length;
};

/* One grain's contribution to a block, using the SHARC kernel's units. */
struct granello_span {
    double cursor;
    double stride;
    double window;
    double advance;
    unsigned offset;
    unsigned frames;
};

struct granello_voice {
    const float *source;
    size_t source_frames;
    double source_rate;
    double output_rate;
    double scan_head;
    double position;
    double launch_phase;
    uint32_t random_state;
    bool held;
    struct granello_grain grains[GRANELLO_GRAINS];
};

/* The caller owns the interleaved stereo source for the lifetime of the voice. */
bool granello_init(struct granello_voice *voice, const float *source, size_t frames,
                   double source_rate, double output_rate);
/* A scheduling-only voice for a renderer that reads samples itself. */
bool granello_init_plan(struct granello_voice *voice, size_t frames, double source_rate, double output_rate);
size_t granello_voice_bytes(void);
void granello_note_on(struct granello_voice *voice, double position, uint32_t seed);
void granello_note_off(struct granello_voice *voice);
void granello_render(struct granello_voice *voice, const struct granello_controls *controls,
                     float *output, size_t frames);
/* Advance the same voice state as granello_render and return its grain spans.
 * Use a separate voice state when comparing a block plan with a render. */
size_t granello_plan_block(struct granello_voice *voice, const struct granello_controls *controls,
                           struct granello_span spans[GRANELLO_SPANS], unsigned frames);

#endif
