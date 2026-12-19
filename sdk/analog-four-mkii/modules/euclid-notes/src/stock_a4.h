/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef EN_STOCK_A4_H
#define EN_STOCK_A4_H
#include <stdint.h>
/* OS 1.56 UI-task bridge. Never call from a render hook/interrupt.
 * These functions edit native trigs; they do not implement rhythm,
 * loop timing, a transport, or the module's full adapter contract. */
typedef struct {
    void *pattern;
    void *track;
    unsigned index;
} en_a4_selection;
enum en_a4_content { EN_A4_EMPTY, EN_A4_NOTES, EN_A4_LOCKS, EN_A4_UNKNOWN };
#define EN_A4_TRACK_BYTES 0x3b1
typedef struct {
    en_a4_selection target;
    unsigned steps;
    uint8_t track[EN_A4_TRACK_BYTES];
} en_a4_undo;
/* FX and CV deliberately return false. Selection is captured, not cached. */
void *en_a4_current_pattern(void);
int en_a4_selected(en_a4_selection *out);
int en_a4_playing(void);
int en_a4_recording(void);
int en_a4_track_length(const en_a4_selection *selection);
enum en_a4_content en_a4_track_content(const en_a4_selection *selection);
void en_a4_capture_undo(en_a4_undo *undo, const en_a4_selection *selection, unsigned steps);
int en_a4_undo_intact(const en_a4_undo *undo);
int en_a4_remove_generated(const en_a4_undo *undo);
unsigned en_a4_undo_pitches(const en_a4_undo *undo, uint8_t pitches[64]);
int en_a4_replace_generated_pitches(en_a4_undo *undo, const uint8_t pitches[64], unsigned count);
/* Refuse stale selection, invalid values and steps outside stock track length.
 * All changes use stock notifying setters. */
int en_a4_set_note(const en_a4_selection *selection, unsigned step, unsigned note);
int en_a4_set_velocity(const en_a4_selection *selection, unsigned step, unsigned velocity);
/* Native encoding: 0..126 finite, no INF note lifetime in this bridge. */
int en_a4_set_length_code(const en_a4_selection *selection, unsigned step, unsigned code);
int en_a4_set_trig(const en_a4_selection *selection, unsigned step, unsigned on);
/* Advanced scale only; NORMAL is refused to preserve the other tracks. */
int en_a4_set_steps(const en_a4_selection *selection, unsigned steps);
#endif
