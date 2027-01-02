/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef GRANELLO_VOICE_ADAPTER_H
#define GRANELLO_VOICE_ADAPTER_H

#include "granello.h"

enum granello_lock {
    GRANELLO_LOCK_TUNE = 1u << 0,
    GRANELLO_LOCK_SIZE = 1u << 1,
    GRANELLO_LOCK_SCAN = 1u << 2,
    GRANELLO_LOCK_POS = 1u << 3,
    GRANELLO_LOCK_DENS = 1u << 4,
    GRANELLO_LOCK_SPRAY = 1u << 5,
    GRANELLO_LOCK_LEV = 1u << 6,
};

/* Packed PCM16 byte addresses in the renderer's memory. Zero right means mono. */
struct granello_sample {
    uint32_t left, right, frames, rate, generation;
};

struct granello_track {
    struct granello_voice voice;
    struct granello_controls base;
    struct granello_controls locked;
    struct granello_sample sample;
    double output_rate;
    double note_tune;
    uint32_t note, lock_mask, next_seed;
};

/* The caller keeps the source readable until this block has been consumed. */
struct granello_track_block {
    struct granello_sample sample;
    double level;
    size_t count;
    struct granello_span grains[GRANELLO_SPANS];
};

size_t granello_track_bytes(void);
bool granello_track_init(struct granello_track *track, const struct granello_controls *base,
                         double output_rate, uint32_t seed);
void granello_track_controls(struct granello_track *track, const struct granello_controls *base);
/* Changing or clearing the sample hard-stops the track. Repeating the same selection has no effect. */
bool granello_track_sample(struct granello_track *track, const struct granello_sample *sample);
/* A new nonzero note token replaces all previous locks. Pass NULL for an unlocked trig. */
bool granello_track_trig(struct granello_track *track, uint32_t note, double semitones,
                         uint32_t lock_mask, const struct granello_controls *locked);
void granello_track_release(struct granello_track *track, uint32_t note);
void granello_track_stop(struct granello_track *track);
/* Call with segments of at most 32 frames, splitting at external events. */
void granello_track_plan(struct granello_track *track, unsigned frames, struct granello_track_block *block);

#endif
