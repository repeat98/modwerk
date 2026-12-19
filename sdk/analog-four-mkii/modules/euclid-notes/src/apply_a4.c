/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "apply_a4.h"
int en_a4_apply(const en_a4_selection *selection, en_pattern *pattern, const en_settings *s)
{
    if(!selection || !pattern)return 0;
    /* Stock transport owns timing; refuse generation while running. */
    if (en_a4_playing() || en_a4_recording()) return 0;
    if(!s->enabled || s->steps<2 || s->steps>64 || s->pulses>s->steps ||
       s->rotation>=s->steps || s->length!=en_length_value(en_length_index(s->length)))return 0;
    if (pattern->pitch_fixed && pattern->fixed_note > 127) return 0;
    if (!pattern->pitch_hold || pattern->pitch_hold > EN_MAX_PITCH_HOLD ||
        pattern->accent_every == 1 || pattern->accent_every > 4) return 0;
    for(unsigned i=0;i<s->steps;++i) {
        if(en_hit(s,i) && ((!pattern->pitch_fixed && !en_note_allowed(s,pattern->notes[i])) ||
            !pattern->velocities[i] || pattern->velocities[i]>127))return 0;
    }
    if (en_a4_track_length(selection) != s->steps) return 0;
    unsigned length_code = en_length_code(s->length);
    unsigned hit_index = 0, group_pitch = 0;
    int close_loop = !pattern->pitch_fixed && pattern->pitch_jump;
    uint8_t pitches[EN_STEPS];
    for(unsigned i=0;i<s->steps;++i) {
        if (!en_hit(s, i)) continue;
        if (close_loop && !hit_index)
            en_loop_pitches(pattern, en_step_pitch(pattern, i),
                            (s->pulses + pattern->pitch_hold - 1) / pattern->pitch_hold, pitches);
        if (hit_index % pattern->pitch_hold == 0) {
            group_pitch = close_loop ? pitches[hit_index / pattern->pitch_hold] : en_step_pitch(pattern, i);
        }
        ++hit_index;
        unsigned velocity = s->velocity_random ? pattern->velocities[i] : s->velocity;
        if (pattern->accent_every && hit_index % pattern->accent_every == 0) {
            unsigned ceiling = s->velocity_random ? s->velocity_max : 127;
            velocity += pattern->accent_strength;
            if (velocity > ceiling) velocity = ceiling;
        }
        /* Creating the stock trig initializes its note fields. */
        if (!en_a4_set_trig(selection, i, 1) ||
            !en_a4_set_note(selection, i, group_pitch) ||
            !en_a4_set_velocity(selection, i, velocity) ||
            !en_a4_set_length_code(selection, i, length_code)) return 0;
    }
    return 1;
}
