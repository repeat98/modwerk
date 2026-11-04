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
/* FX and CV deliberately return false. Selection is captured, not cached. */
int en_a4_selected(en_a4_selection *out);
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
