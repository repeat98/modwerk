/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The timing record for insert and send effects (OS 1.17), development bases only: what the ColdFire puts in the
 * insert mailbox's words 14 and 15 (insert-fx.c) for the sound chip's receiver to write into every effect's parameter
 * row (src/engine/elektron/dt2-sharc.ts; the readers are sdk/effects/include/fx_time.h). An effect that acts in time
 * follows it and never runs a clock of its own (docs/module-guides/sequencing.md).
 *
 * Word 14, NOTE: bit t, a note-on reached track t + 1 since the last frame. Every note the OS plays, from the
 * sequencer, the trig keys or MIDI, passes the frame interrupt's note loop as a record (modwerk/VOICES.md), where
 * voices.c's core_voice_event sees it first and may move it to a voice track. This file's core_voice_event runs that
 * one, then marks the track the note now plays on: a note-on (kind 0 or 1, +4 1) for a track 0-15 that is not muted
 * (stock drops a muted track's note, as voices.c reads the mutes).
 * Word 15, CLOCK: bits 0-15 the tempo, BPM x 120, as machine-frame.c reads it (the current pattern's word while the
 * sequencer plays patterns; otherwise, as in song mode, the last one stays; 120 BPM until one is read); bit 16 playing
 * (stock's playing word, 0 while stopped or RECORD armed); bits 17-23 the PLAY count, core_seq_transport_epoch (which
 * core_seq_phrase_start steps on every PLAY, a restart included) mod 128. Bits 24-31 are kept for a later step clock.
 *
 * How it joins the note loop, while it is a development part: a development base builds every C file with
 * -Dcore_voice_event=core_voice_event_linked (base.json), so voices.c's function has that name there, and the loop's
 * entry, assembly that keeps the name core_voice_event (voices-entry.s), reaches this file's function first, as
 * insert-fx.c joins the page lookup. The release base's sources and bytes stay as pinned. When this ships, the note
 * mark moves into voices.c and the flag goes.
 *
 * Both run in the frame interrupt: the note loop before or after the frame's ev_audio_frame handlers, so a note-on
 * goes in this frame's mailbox or the next one's. */
#include <stdint.h>

#undef core_voice_event
void core_voice_event_linked(uint8_t *record); /* voices.c's, under its development name */
void core_voice_event(uint8_t *record);

#ifndef MUTES_AT
#define MUTES_AT 0x8000467cu                    /* voices.c's MUTES and MUTES_OVERRIDE */
#define MUTES_OVERRIDE_AT 0x80004680u
#define CURRENT_PATTERN_AT 0x4316501cu          /* machine-frame.c's tempo source */
#define SEQ_SOURCE_AT 0x4316513cu
#define PATTERN_SOURCE 0x402a1bf8u
#define PLAYING_AT 0x43164f94u                  /* runtime.c: 0 stopped (also RECORD armed) */
#endif
#define WORD(address) (*(const volatile uint32_t *)(uintptr_t)(address))
#ifndef CURRENT_PATTERN
#define CURRENT_PATTERN() ((uintptr_t)WORD(CURRENT_PATTERN_AT))
#endif
#define PATTERN_TEMPO 0x1db70u                  /* BPM x 120 */
#define TEMPO_MIN (30u * 120u)
#define TEMPO_MAX (300u * 120u)
#define TRACKS 16u

extern uint32_t core_seq_transport_epoch;       /* seq-phrase.c, stepped by core_seq_phrase_start on every PLAY */

static volatile uint16_t notes;                 /* tracks with a note-on since the last frame's words */
static uint32_t tempo120 = 120u * 120u;

void core_voice_event(uint8_t *record)
{
    core_voice_event_linked(record);
    const volatile uint32_t *const r = (const volatile uint32_t *)record;
    if (r[0] > 1u || r[1] != 1u) {
        return;                                 /* not a note-on */
    }
    const uint32_t track = r[4];                /* +0x10, where voices.c sent it; 16 for none */
    if (track >= TRACKS) {
        return;
    }
    const uint32_t override = WORD(MUTES_OVERRIDE_AT);
    const uint32_t mutes = override ? ~override : WORD(MUTES_AT);
    if ((mutes >> track) & 1u) {
        return;                                 /* stock drops a muted track's note */
    }
    notes |= (uint16_t)(1u << track);
}

/* Words 14 and 15 of this frame's mailbox; the NOTE bits start afresh. */
void core_fx_time_words(uint32_t *note_word, uint32_t *clock_word)
{
    *note_word = notes;
    notes = 0;
    const uintptr_t pattern = CURRENT_PATTERN();
    if (pattern && WORD(SEQ_SOURCE_AT) == PATTERN_SOURCE) {
        const uint32_t tempo = WORD(pattern + PATTERN_TEMPO);
        if (tempo >= TEMPO_MIN && tempo <= TEMPO_MAX) {
            tempo120 = tempo;
        }
    }
    const uint32_t playing = WORD(PLAYING_AT) != 0u;
    *clock_word = tempo120 | playing << 16 | (core_seq_transport_epoch & 0x7fu) << 17;
}
