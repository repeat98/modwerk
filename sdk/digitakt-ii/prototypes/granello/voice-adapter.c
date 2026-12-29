/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "voice-adapter.h"

#include <math.h>
#include <string.h>

static struct granello_controls current_controls(const struct granello_track *track)
{
    const unsigned mask = track->lock_mask;
    const struct granello_controls base = track->base;
    const struct granello_controls locked = track->locked;
    return (struct granello_controls){
        .tune = track->note_tune + (mask & GRANELLO_LOCK_TUNE ? locked.tune : base.tune),
        .size_ms = mask & GRANELLO_LOCK_SIZE ? locked.size_ms : base.size_ms,
        .scan = mask & GRANELLO_LOCK_SCAN ? locked.scan : base.scan,
        .position = mask & GRANELLO_LOCK_POS ? locked.position : base.position,
        .position_mod = base.position_mod,
        .density = mask & GRANELLO_LOCK_DENS ? locked.density : base.density,
        .spray = mask & GRANELLO_LOCK_SPRAY ? locked.spray : base.spray,
        .level = mask & GRANELLO_LOCK_LEV ? locked.level : base.level,
    };
}

size_t granello_track_bytes(void)
{
    return sizeof(struct granello_track);
}

bool granello_track_init(struct granello_track *track, const struct granello_controls *base,
                         double output_rate, uint32_t seed)
{
    if (!isfinite(output_rate) || output_rate < 1000 || output_rate > 384000) return false;
    *track = (struct granello_track){.base = *base, .output_rate = output_rate, .next_seed = seed};
    return true;
}

void granello_track_controls(struct granello_track *track, const struct granello_controls *base)
{
    track->base = *base;
}

void granello_track_stop(struct granello_track *track)
{
    granello_note_off(&track->voice);
    memset(track->voice.grains, 0, sizeof(track->voice.grains));
    track->note = 0;
    track->lock_mask = 0;
}

static bool fits_pcm(uint32_t address, uint32_t bytes)
{
    return address && !(address & 3u) && address <= UINT32_MAX - (bytes - 1);
}

bool granello_track_sample(struct granello_track *track, const struct granello_sample *sample)
{
    if (sample && sample->frames && sample->frames <= (uint32_t)INT32_MAX / 4 + 1) {
        const uint32_t bytes = ((sample->frames + 1) / 2) * 4;
        const uint32_t right = sample->right ? sample->right : sample->left;
        if (fits_pcm(sample->left, bytes) && fits_pcm(right, bytes)) {
            if (sample->left == track->sample.left && right == track->sample.right &&
                sample->frames == track->sample.frames && sample->rate == track->sample.rate &&
                sample->generation == track->sample.generation) return true;
            if (granello_init_plan(&track->voice, sample->frames, sample->rate, track->output_rate)) {
                granello_track_stop(track);
                track->sample = *sample;
                track->sample.right = right;
                return true;
            }
        }
    }
    granello_track_stop(track);
    track->sample = (struct granello_sample){0};
    return false;
}

bool granello_track_trig(struct granello_track *track, uint32_t note, double semitones,
                         uint32_t lock_mask, const struct granello_controls *locked)
{
    if (!track->sample.frames || !note || (lock_mask && !locked) || !isfinite(semitones)) return false;
    if (locked) track->locked = *locked;
    track->lock_mask = lock_mask;
    track->note = note;
    track->note_tune = semitones;
    track->next_seed += UINT32_C(0x9e3779b9);
    granello_note_on(&track->voice, current_controls(track).position, track->next_seed);
    return true;
}

void granello_track_release(struct granello_track *track, uint32_t note)
{
    if (note && note == track->note) {
        granello_note_off(&track->voice);
        track->note = 0;
    }
}

void granello_track_plan(struct granello_track *track, unsigned frames, struct granello_track_block *block)
{
    block->count = 0;
    block->sample = track->sample;
    block->level = 0;
    if (!track->sample.frames || !frames || frames > GRANELLO_BLOCK) return;
    const struct granello_controls controls = current_controls(track);
    block->count = granello_plan_block(&track->voice, &controls, block->grains, frames);
    if (isfinite(controls.level)) block->level = fmin(1.0, fmax(0.0, controls.level));
}
