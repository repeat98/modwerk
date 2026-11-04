/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "apply_a4.h"
int en_a4_apply(const en_a4_selection *selection,const en_pattern *pattern)
{
    if(!selection || !pattern)return 0;
    /* Stock transport owns timing; refuse generation while running. */
    if(*(volatile const uint32_t *)0x80006a88u)return 0;
    const en_settings *s=&pattern->settings;
    if(!s->enabled || s->steps<2 || s->steps>64 || s->pulses>s->steps ||
       s->rotation>=s->steps || s->length!=en_length_value(en_length_index(s->length)))return 0;
    for(unsigned i=0;i<s->steps;++i) {
        if(en_hit(s,i) && (!en_note_allowed(s,pattern->notes[i]) ||
            !pattern->velocities[i] || pattern->velocities[i]>127))return 0;
    }
    if(((int (*)(void *))0x400b518eu)(selection->track)!=(int)s->steps)return 0;
    for(unsigned i=0;i<s->steps;++i) {
        unsigned hit=(unsigned)en_hit(s,i);
        if(!en_a4_set_trig(selection,i,hit))return 0;
        if(hit && (!en_a4_set_note(selection,i,pattern->notes[i]) ||
                   !en_a4_set_velocity(selection,i,s->velocity_random ? pattern->velocities[i] : s->velocity) ||
                   !en_a4_set_length_code(selection,i,en_length_code(s->length))))return 0;
    }
    return 1;
}
