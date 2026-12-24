/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "project_a4.h"
#include "analog-four-mk2/store.h"

STORE_FIELD(en_t1_shape); STORE_FIELD(en_t1_rhythm); STORE_FIELD(en_t1_ranges);
STORE_FIELD(en_t2_shape); STORE_FIELD(en_t2_rhythm); STORE_FIELD(en_t2_ranges);
STORE_FIELD(en_t3_shape); STORE_FIELD(en_t3_rhythm); STORE_FIELD(en_t3_ranges);
STORE_FIELD(en_t4_shape); STORE_FIELD(en_t4_rhythm); STORE_FIELD(en_t4_ranges);

static const unsigned fields[4][3] = {
    {STORE(en_t1_shape), STORE(en_t1_rhythm), STORE(en_t1_ranges)},
    {STORE(en_t2_shape), STORE(en_t2_rhythm), STORE(en_t2_ranges)},
    {STORE(en_t3_shape), STORE(en_t3_rhythm), STORE(en_t3_ranges)},
    {STORE(en_t4_shape), STORE(en_t4_rhythm), STORE(en_t4_ranges)},
};

/* Project-scoped records contain controls only. Stock owns track length and trigs. */
void en_project_write(unsigned track, const en_pattern *p)
{
    const en_settings *s = &p->settings;
    unsigned shape = 0x80000000u | ((unsigned)p->pitch_jump << 22) | ((unsigned)p->accent_strength << 15) |
        ((unsigned)p->pitch_hold << 11) | ((unsigned)p->accent_every << 8) | ((unsigned)p->pitch_fixed << 7) | p->fixed_note;
    unsigned rhythm = ((unsigned)s->velocity_random << 27) | ((unsigned)s->scale << 23) |
        ((unsigned)s->root << 19) | (en_length_index(s->length) << 13) | ((unsigned)s->rotation << 7) | s->pulses;
    unsigned ranges = ((unsigned)s->velocity_max << 22) | ((unsigned)s->velocity_min << 15) |
        ((unsigned)s->velocity << 8) | ((unsigned)(s->octave_high + 5) << 4) | (unsigned)(s->octave_low + 5);
    const unsigned *field = fields[track];
    core_store_set(field[0], 0, 0, 0);
    core_store_set(field[1], 0, 0, rhythm);
    core_store_set(field[2], 0, 0, ranges);
    core_store_set(field[0], 0, 0, shape);
}

void en_project_read(unsigned track, en_pattern *p)
{
    const unsigned *field = fields[track];
    unsigned shape = core_store_get(field[0], 0, 0);
    if (!(shape & 0x80000000u)) return;
    unsigned hold = (shape >> 11) & 15u;
    unsigned accent = (shape >> 8) & 7u;
    unsigned jump = (shape >> 22) & 31u;
    if (hold < 1 || hold > EN_MAX_PITCH_HOLD || accent == 1 || accent > 4 || jump > EN_MAX_PITCH_JUMP) return;
    unsigned rhythm = core_store_get(field[1], 0, 0);
    unsigned ranges = core_store_get(field[2], 0, 0);
    en_settings s = p->settings;
    s.steps = EN_STEPS;
    s.pulses = (uint8_t)(rhythm & 127u);
    s.rotation = (uint8_t)((rhythm >> 7) & 63u);
    s.length = (uint8_t)en_length_value((rhythm >> 13) & 63u);
    s.root = (uint8_t)((rhythm >> 19) & 15u);
    s.scale = (uint8_t)((rhythm >> 23) & 15u);
    s.velocity_random = (uint8_t)((rhythm >> 27) & 1u);
    s.octave_low = (int8_t)((int)(ranges & 15u) - 5);
    s.octave_high = (int8_t)((int)((ranges >> 4) & 15u) - 5);
    s.velocity = (uint8_t)((ranges >> 8) & 127u);
    s.velocity_min = (uint8_t)((ranges >> 15) & 127u);
    s.velocity_max = (uint8_t)((ranges >> 22) & 127u);
    en_configure(p, s);
    p->pitch_fixed = (uint8_t)((shape >> 7) & 1u);
    p->fixed_note = (uint8_t)(shape & 127u);
    p->accent_every = (uint8_t)accent;
    p->accent_strength = (uint8_t)((shape >> 15) & 127u);
    p->pitch_hold = (uint8_t)hold;
    p->pitch_jump = (uint8_t)jump;
}
