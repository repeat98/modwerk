/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_ENGINE_H
#define EN_ENGINE_H
#include <stdint.h>
#define EN_STEPS 64
#define EN_SCALES 10
#define EN_SNAPSHOT_BYTES 164
/* Pitch is MIDI numbering, independent of the instrument's octave labels.
 * Octave zero spans C4..B4 (60..71); root selects the scale, not the bounds. */
typedef struct {
    uint8_t enabled, steps, pulses, rotation, length;
    uint8_t root, scale;
    int8_t octave_low, octave_high;
    uint8_t velocity, pitch_auto, pitch_amount, velocity_random;
    uint8_t velocity_auto, velocity_amount, velocity_min, velocity_max;
} en_settings;
typedef struct {
    en_settings settings;
    uint8_t notes[EN_STEPS], velocities[EN_STEPS];
    uint32_t pitch_rng, velocity_rng;
} en_pattern;
/* Clock fields are supplied by the stock sequencer adapter, never advanced
 * by an audio interrupt count, UI tick, or a private timer. */
typedef struct {
    uint32_t loop;
    uint8_t step, playing, restart;
} en_position;
typedef struct {
    uint32_t loop;
    uint8_t step, valid;
} en_cursor;
typedef struct { uint8_t on, note, velocity, length; } en_note;
en_settings en_defaults(void);
void en_normalize(en_settings *s);
/* LEN is in sixteenths of one track step. Only exact stock durations. */
unsigned en_length_value(unsigned index);
unsigned en_length_index(unsigned value);
unsigned en_length_code(unsigned value);
void en_init(en_pattern *p, uint32_t seed);
void en_configure(en_pattern *p, en_settings s);
int en_hit(const en_settings *s, unsigned step);
int en_note_allowed(const en_settings *s, unsigned note);
void en_reroll(en_pattern *p, int pitch, int velocity);
void en_reset_cursor(en_cursor *cursor);
/* One observed stock step; duplicates are ignored. Does not emit note-offs:
 * the adapter must submit notes to the stock scheduler, which owns lifetimes. */
int en_observe(en_pattern *p, en_cursor *cursor, en_position pos, en_note *out);
const char *en_scale_name(unsigned scale);
void en_save(const en_pattern *p, uint8_t out[EN_SNAPSHOT_BYTES]);
/* Validate into temporary state; a bad/version-mismatched record changes nothing. */
int en_load(en_pattern *p, const uint8_t *data, unsigned size);
#endif
