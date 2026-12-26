/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef MODWERK_DT2_SEQ_MIDI_H
#define MODWERK_DT2_SEQ_MIDI_H

#include "seq-phrase.h"

#define DT2_SEQ_MIDI_HANDLERS 4
#define DT2_SEQ_MIDI_ENDLESS UINT32_MAX

/* The notes of a trig placed on a MIDI track, and how long the longest sounds, in the window's time domain. */
struct dt2_seq_midi_trig {
    uint32_t duration;
    uint8_t count;
    uint8_t pitch[8];
    uint8_t velocity[8];
};

/* ev_seq_midi_phrase: every step of a playing MIDI track, in stock's scheduling interrupt. `trig` is 0 on a step
 * without a note. 0 leaves the step to stock. A count (CARRY changes nothing here) replaces the trig's own notes, REST
 * or CARRY alone with none; the step's CC locks and LFO trig still go out. Stock ends every note: a release becomes the
 * longest stock note length that fits, at least the shortest. The first handler that answers has the step. */
typedef uint32_t (*dt2_seq_midi_handler)(const struct dt2_seq_grid_window *window,
    const struct dt2_seq_midi_trig *trig, struct dt2_seq_phrase_note *notes);
extern dt2_seq_midi_handler const ev_seq_midi_phrase[DT2_SEQ_MIDI_HANDLERS];

/* 0: no room, nothing changed. The atomic entry masks interrupts around the commit. */
int core_seq_midi_commit(const struct dt2_seq_grid_window *window, uint8_t *source,
                         const struct dt2_seq_phrase_note *notes, unsigned int count);
int core_seq_midi_atomic(const struct dt2_seq_grid_window *window, uint8_t *source,
                         const struct dt2_seq_phrase_note *notes, unsigned int count);
/* The step built no event. */
void core_seq_midi_empty(unsigned int track);
/* Before stock submits a MIDI track's event, which it then does in every case. */
void core_seq_midi_source(uint8_t *source, uint32_t deadline);

#endif
