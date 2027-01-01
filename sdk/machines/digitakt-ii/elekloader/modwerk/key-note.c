/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Notes played on the trig keys, at stock's one entry for a press (0x4005c5e8) and one for a release (0x4005c6b0). */
#include "key-note.h"
#include "runtime-rows.h"

#ifndef DT2_KEY_NOTE_HOST
/* The live mask of MIDI tracks, which stock's own test for one reads (0x4002f3b0). */
#define MIDI_TRACKS (*(const volatile uint16_t *)0x800047c0u)
/* 1 playing, 2 after one STOP (the position is kept), 0 stopped; stock schedules steps at 1 only. */
#define PLAYING (*(const volatile uint32_t *)0x43164f94u)
#else
extern uint16_t MIDI_TRACKS;
extern uint32_t PLAYING;
#endif

static uint32_t taken[16][4];

static int tell(uint32_t track, uint32_t pitch, uint32_t velocity)
{
    const struct dt2_key_note note = {(uint8_t)track, (uint8_t)pitch, (uint8_t)velocity, PLAYING == 1};
    int take = 0;
    for (unsigned int i = 0; i < DT2_KEY_NOTE_HANDLERS && ev_midi_key_note[i]; ++i) take |= ev_midi_key_note[i](&note);
    for (const uintptr_t volatile *row = mw_runtime_row(MW_ROW_MIDI_KEY_NOTE); *row; ++row)
        take |= ((dt2_key_note_handler)*row)(&note);
    return take;
}

/* 1: the note is a module's. */
int core_key_note_press(uint32_t track, uint32_t pitch, uint32_t velocity)
{
    if (track >= 16 || pitch > 127) return 0;
    const uint32_t bit = UINT32_C(1) << (pitch % 32);
    const int take = (MIDI_TRACKS >> track & 1u) && tell(track, pitch, velocity && velocity <= 127 ? velocity : 100);
    if (take) taken[track][pitch / 32] |= bit;
    else taken[track][pitch / 32] &= ~bit;
    return take;
}

/* The track may have become an audio track since the press: a release is always told. */
int core_key_note_release(uint32_t track, uint32_t pitch)
{
    if (track >= 16 || pitch > 127) return 0;
    const uint32_t bit = UINT32_C(1) << (pitch % 32);
    const int was = !!(taken[track][pitch / 32] & bit);
    taken[track][pitch / 32] &= ~bit;
    tell(track, pitch, 0);
    return was;
}
