/* SPDX-License-Identifier: MIT */
/* Timing for Digitakt II insert and send effects: readers for the timing record the base writes into every effect's
 * own parameter row (sdk/effects/README.md, "Timing"; the sound chip's insert receiver in
 * src/engine/elektron/dt2-sharc.ts writes it from the ColdFire's mailbox words 14 and 15 and the machine wire's step
 * words, base/insert-fx.c and base/insert-fx-time.c). Development bases only, from insert part version 2.
 *
 * Row slot 12, CLOCK:  bits 0-15  tempo120: BPM x 120 (14,400 = 120 BPM); 0 = no timing record (an older base)
 *                      bit  16    playing (0: stopped, or RECORD armed)
 *                      bits 17-23 PLAY count, mod 128: steps once for every PLAY (a restart included)
 *                      bits 24-31 STEP count (kept for a later base step clock; 0 for now)
 * Row slot 13, STEP:   bits 0-23  samples per 1/16 at the track's own speed; 0 = not known, use 86,400,000 / tempo120
 *                                 (the 1/16 at 1X); also while no machine is registered, as the step comes from the
 *                                 machine wire, which the base sends only then. A send gets the 1X step: sends follow
 *                                 the project tempo.
 *                      bits 24-31 NOTE count, mod 256: steps once for every block's mailbox that carried a note-on on
 *                                 the track (the sequencer's, the trig keys' or MIDI's, a muted track's not); always
 *                                 0 on sends
 * Counts, not flags: an effect keeps the last counts it saw (init starts from the row's), so a block that takes no new
 * mailbox, or two mailboxes between two blocks, cannot double or lose an edge. A bad or stale mailbox leaves the row as
 * it was. The tempo is the pattern's (song mode holds the last one and reports every track at 1X).
 *
 * An effect that acts in time follows this record and never runs a clock of its own (docs/module-guides/sequencing.md).
 * With no record (tempo120 0) it either runs at FX_TIME_FALLBACK_BPM, as the Flanger's SYNC and the Phaser's BEAT do
 * (the glue FX_INSERT_TEMPO in fx_insert.h), or passes the track dry, as an effect does whose whole point is the grid.
 *
 * Nothing here divides: selcc would call a library helper, and the base's insert range links none. */
#ifndef FX_TIME_H
#define FX_TIME_H

#include <stdint.h>

#define FX_TIME_CLOCK 12
#define FX_TIME_STEP 13
#define FX_TIME_STEP_DIVIDEND 86400000u /* 48,000 x 60 x 120 / 4: tempo120 -> samples per 1/16 at 1X */
#define FX_TIME_FALLBACK_BPM 120.0f

static inline uint32_t fx_clock_word(const int32_t *p) { return (uint32_t)p[FX_TIME_CLOCK]; }
static inline uint32_t fx_step_word(const int32_t *p) { return (uint32_t)p[FX_TIME_STEP]; }

/* BPM x 120; 0 means unknown (no timing record). */
static inline uint32_t fx_tempo120(const int32_t *p) { return fx_clock_word(p) & 0xffffu; }
static inline uint32_t fx_playing(const int32_t *p) { return (fx_clock_word(p) >> 16) & 1u; }
static inline uint32_t fx_play_count(const int32_t *p) { return (fx_clock_word(p) >> 17) & 0x7fu; }
static inline uint32_t fx_step_count(const int32_t *p) { return fx_clock_word(p) >> 24; }
/* Samples per 1/16 at the track's speed; 0 means use 86,400,000 / tempo120. */
static inline uint32_t fx_step_samples(const int32_t *p) { return fx_step_word(p) & 0xffffffu; }
static inline uint32_t fx_note_count(const int32_t *p) { return fx_step_word(p) >> 24; }

/* The track's speed as a factor of 1X: 2, 1.5, 1, 0.75, 0.5, 0.25 or 0.125 (2X, 3/2X, 1X, 3/4X, 1/2X, 1/4X, 1/8X); 1 on
 * a send, or when STEP or the tempo is unknown. The base makes STEP the 1X step (86,400,000 / tempo120, rounded down)
 * times the speed's pulses a step over 1X's six, so STEP x tempo120 is 14,400,000 pulses a step, less the rounding. */
static inline float fx_time_speed(const int32_t *p)
{
    const uint32_t tempo = fx_tempo120(p), step = fx_step_samples(p);
    if (!tempo || !step)
        return 1.0f;
    const float pulses = (float)(int32_t)step * (float)(int32_t)tempo * (1.0f / 14400000.0f);
    return pulses < 3.5f ? 2.0f : pulses < 5.0f ? 1.5f : pulses < 7.0f ? 1.0f : pulses < 10.0f ? 0.75f
         : pulses < 18.0f ? 0.5f : pulses < 36.0f ? 0.25f : 0.125f;
}

/* The tempo the track's steps run at: the project's tempo times the track's speed (3.75 to 600 BPM; a send's is the
 * project's). 0 with no timing record. */
static inline float fx_time_bpm(const int32_t *p)
{
    return (float)(int32_t)fx_tempo120(p) * (1.0f / 120.0f) * fx_time_speed(p);
}

/* Words as the receiver writes them (for harnesses and tests). */
static inline uint32_t fx_time_clock(uint32_t tempo120, uint32_t playing, uint32_t plays)
{
    return (tempo120 & 0xffffu) | ((playing & 1u) << 16) | ((plays & 0x7fu) << 17);
}
static inline uint32_t fx_time_step(uint32_t samples, uint32_t notes)
{
    return (samples & 0xffffffu) | ((notes & 0xffu) << 24);
}

#endif
