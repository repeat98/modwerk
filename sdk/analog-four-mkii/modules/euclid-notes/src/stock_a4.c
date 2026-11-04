/* SPDX-License-Identifier: GPL-3.0-or-later */
#include "stock_a4.h"
/* Independently identified in developer-supplied OS 1.56; see INTEGRATION.md.
 * Use stock getters and notifying setters, not cached heap pointers or direct
 * pattern writes. No stock implementation or table is reproduced here. */
#define APP_POINTER ((void *volatile *)0x418717c8u)
#define SELECTED_TRACK ((int (*)(void *))0x400adbd2u)
#define CURRENT_PATTERN ((void *(*)(void *))0x400a5f4au)
#define PATTERN_TRACK ((void *(*)(void *, int))0x400a1f3cu)
#define TRACK_LENGTH ((int (*)(void *))0x400b518eu)
#define SCALE_MODE ((int (*)(void *))0x400a1d38u)
#define SET_TRACK_LENGTH ((void (*)(void *, int))0x400b56e8u)
#define SET_LENGTH ((void (*)(void *, int, int))0x400b552eu)
#define SET_TRIG ((void (*)(void *, int, int, int))0x400b71aau)
#define SET_NOTE ((void (*)(void *, int, int))0x400b540eu)
#define SET_VELOCITY ((void (*)(void *, int, int))0x400b549eu)

int en_a4_selected(en_a4_selection *out)
{
    void *app = *APP_POINTER;
    if (!app || !out) return 0;
    int track = SELECTED_TRACK((uint8_t *)app + 0x30);
    if (track < 0 || track >= 4) return 0;
    void *pattern = CURRENT_PATTERN(app);
    if (!pattern) return 0;
    void *obj = PATTERN_TRACK(pattern, track);
    if (!obj || *(const uint32_t *)obj != 0x401a52c4u) return 0;
    out->pattern = pattern;
    out->track = obj;
    out->index = (unsigned)track;
    return 1;
}

static int editable(const en_a4_selection *s, unsigned step)
{
    en_a4_selection now;
    if (!s || step >= 64 || !en_a4_selected(&now)) return 0;
    if (s->pattern != now.pattern || s->track != now.track || s->index != now.index)
        return 0;
    int length = TRACK_LENGTH(now.track);
    return length > 0 && step < (unsigned)length;
}

int en_a4_set_note(const en_a4_selection *s, unsigned step, unsigned note)
{
    if (note > 127 || !editable(s, step)) return 0;
    SET_NOTE(s->track, (int)step, (int)note);
    return 1;
}

int en_a4_set_velocity(const en_a4_selection *s, unsigned step, unsigned velocity)
{
    if (!velocity || velocity > 127 || !editable(s, step)) return 0;
    SET_VELOCITY(s->track, (int)step, (int)velocity);
    return 1;
}

int en_a4_set_length_code(const en_a4_selection *s, unsigned step, unsigned code)
{
    if (code > 126 || !editable(s, step)) return 0;
    SET_LENGTH(s->track, (int)step, (int)code);
    return 1;
}

int en_a4_set_trig(const en_a4_selection *s, unsigned step, unsigned on)
{
    if (on > 1 || !editable(s, step)) return 0;
    /* Only change the note-trig bit. Stock owns lock cleanup and notifications. */
    SET_TRIG(s->track, (int)step, 1, (int)on);
    return 1;
}

int en_a4_set_steps(const en_a4_selection *s, unsigned steps)
{
    if (steps < 2 || steps > 64 || !editable(s, 0)) return 0;
    /* Changing global NORMAL length would change the other tracks too.
     * Mode conversion is deliberately refused until qualified separately. */
    if (SCALE_MODE((uint8_t *)s->pattern + 0x2c) != 1) return 0;
    SET_TRACK_LENGTH(s->track, (int)steps);
    return TRACK_LENGTH(s->track) == (int)steps;
}
