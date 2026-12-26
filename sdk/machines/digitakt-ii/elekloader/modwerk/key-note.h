/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef MODWERK_DT2_KEY_NOTE_H
#define MODWERK_DT2_KEY_NOTE_H

#include <stdint.h>

#define DT2_KEY_NOTE_HANDLERS 4

/* A note played by hand on a MIDI track's trig keys. */
struct dt2_key_note {
    uint8_t track;
    uint8_t pitch;
    uint8_t velocity; /* 0: let go */
    uint8_t playing;  /* the sequencer runs: 0 after one STOP too */
};

/* ev_midi_key_note, in the UI task. Every handler hears every note. Nonzero on a press takes the note: stock does
 * not sound it, and its release stays silent too, also when the module is gone by then. What LIVE RECORDING makes of a
 * taken note is not checked. */
typedef int (*dt2_key_note_handler)(const struct dt2_key_note *note);
extern dt2_key_note_handler const ev_midi_key_note[DT2_KEY_NOTE_HANDLERS];

#endif
