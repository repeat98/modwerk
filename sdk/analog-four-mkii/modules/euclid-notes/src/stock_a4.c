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
#define NOTE_TRIG 1u
#define LOCK_TRIG 2u
#define LOCK_BANK_BYTES 0x3970
#define LOCK_STEP_BYTES 0xe4
#define LOCK_STEP_COUNT 0xe0
#define NOTE_ARRAY 0x80

void *en_a4_current_pattern(void)
{
    void *app = *APP_POINTER;
    return app ? CURRENT_PATTERN(app) : 0;
}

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

int en_a4_playing(void)
{
    return *(volatile const uint32_t *)0x80006a88u != 0;
}

int en_a4_recording(void)
{
    return *(volatile const uint32_t *)0x4188a49cu != 0;
}

int en_a4_track_length(const en_a4_selection *selection)
{
    return TRACK_LENGTH(selection->track);
}

static const uint8_t *raw_track(const en_a4_selection *selection)
{
    return *(const uint8_t **)((uint8_t *)selection->track + 0x10);
}

/* The per-track lock banks follow the six live track records. The stock
 * pattern serializer treats a step with a positive lock count as occupied. */
static int track_has_parameter_locks(const en_a4_selection *selection)
{
    const uint8_t *pattern = *(const uint8_t **)((uint8_t *)selection->pattern + 0x10);
    if (!pattern) return 1;
    const uint8_t *count = pattern + 6 * EN_A4_TRACK_BYTES +
        selection->index * LOCK_BANK_BYTES + LOCK_STEP_COUNT;
    for (unsigned step = 0; step < 64; ++step, count += LOCK_STEP_BYTES) {
        if (!(count[0] & 0x80u) && (count[0] | count[1] | count[2] | count[3])) return 1;
    }
    return 0;
}

enum en_a4_content en_a4_track_content(const en_a4_selection *selection)
{
    const uint8_t *raw = raw_track(selection);
    if (!raw) return EN_A4_UNKNOWN;
    unsigned flags = 0;
    for (unsigned step = 0; step < 64; ++step) flags |= raw[step * 2 + 1];
    if (flags & NOTE_TRIG) return EN_A4_NOTES;
    if ((flags & LOCK_TRIG) || track_has_parameter_locks(selection)) return EN_A4_LOCKS;
    return EN_A4_EMPTY;
}

void en_a4_capture_undo(en_a4_undo *undo, const en_a4_selection *selection, unsigned steps)
{
    undo->steps = 0;
    const uint8_t *raw = raw_track(selection);
    if (!raw || track_has_parameter_locks(selection)) return;
    for (unsigned i = 0; i < EN_A4_TRACK_BYTES; ++i) undo->track[i] = raw[i];
    undo->target = *selection;
    undo->steps = steps;
}

int en_a4_undo_intact(const en_a4_undo *undo)
{
    if (!undo->steps || en_a4_current_pattern() != undo->target.pattern ||
        TRACK_LENGTH(undo->target.track) != (int)undo->steps) return 0;
    const uint8_t *raw = raw_track(&undo->target);
    if (!raw) return 0;
    for (unsigned i = 0; i < EN_A4_TRACK_BYTES; ++i)
        if (raw[i] != undo->track[i]) return 0;
    return !track_has_parameter_locks(&undo->target);
}

static int undo_target_selected(const en_a4_undo *undo, en_a4_selection *selected)
{
    return !en_a4_playing() && !en_a4_recording() && en_a4_selected(selected) &&
        selected->pattern == undo->target.pattern && selected->track == undo->target.track &&
        selected->index == undo->target.index && en_a4_undo_intact(undo);
}

int en_a4_remove_generated(const en_a4_undo *undo)
{
    en_a4_selection selected;
    if (!undo_target_selected(undo, &selected)) return 0;
    for (unsigned step = 0; step < undo->steps; ++step) {
        if ((undo->track[step * 2 + 1] & NOTE_TRIG) && !en_a4_set_trig(&selected, step, 0)) return 0;
    }
    return 1;
}

unsigned en_a4_undo_pitches(const en_a4_undo *undo, uint8_t pitches[64])
{
    unsigned count = 0;
    for (unsigned step = 0; step < undo->steps; ++step) {
        if (undo->track[step * 2 + 1] & NOTE_TRIG)
            pitches[count++] = undo->track[NOTE_ARRAY + step];
    }
    return count;
}

int en_a4_replace_generated_pitches(en_a4_undo *undo, const uint8_t pitches[64], unsigned count)
{
    en_a4_selection selected;
    if (!count || !undo_target_selected(undo, &selected)) return 0;
    unsigned index = 0;
    for (unsigned step = 0; step < undo->steps; ++step) {
        if (undo->track[step * 2 + 1] & NOTE_TRIG) {
            if (index >= count || pitches[index] > 127) return 0;
            ++index;
        }
    }
    if (index != count) return 0;
    index = 0;
    for (unsigned step = 0; step < undo->steps; ++step) {
        if (!(undo->track[step * 2 + 1] & NOTE_TRIG)) continue;
        unsigned note = pitches[index++];
        if (note != undo->track[NOTE_ARRAY + step] && !en_a4_set_note(&selected, step, note)) {
            undo->steps = 0;
            return 0;
        }
    }
    en_a4_capture_undo(undo, &selected, undo->steps);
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
