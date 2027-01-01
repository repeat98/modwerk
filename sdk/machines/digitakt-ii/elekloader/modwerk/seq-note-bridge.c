/* SPDX-License-Identifier: GPL-2.0-or-later */
#include "seq-note.h"
#include "seq-grid.h"
#include "seq-phrase.h"
#include "seq-midi.h"
#include "mk2/core.h"
#include "runtime-rows.h"

/* Any handler, linked or a runtime package's (runtime-rows.h). */
#define PHRASES (ev_seq_audio_phrase[0] || *mw_runtime_row(MW_ROW_SEQ_AUDIO_PHRASE))
#define MIDI_PHRASES (ev_seq_midi_phrase[0] || *mw_runtime_row(MW_ROW_SEQ_MIDI_PHRASE))
#define WINDOWS (PHRASES || MIDI_PHRASES)
#define NOTES (ev_seq_note[0] || *mw_runtime_row(MW_ROW_SEQ_NOTE))

/* Digitakt II OS 1.17. Guards for the stock sites and scale rows are in README.md. */
#define PATTERN_BASE 0x41776cb8u
#define PATTERN_STRIDE 0x1db8cu
#define PATTERN_COUNT 128u
#define TRACK_STRIDE 0x6a5u
#define EVENT_BASE 0x44e67e88u
#define EVENT_STRIDE 0x6cu
#define EVENT_COUNT 128u
#define SCALE_ROWS ((const uint8_t *)0x402258c4u)
#define SCALE_COUNT 35u

#define SEQ_TICK (*(const volatile uint32_t *)0x43158f7cu)
#define CURRENT_PATTERN (*(const volatile uintptr_t *)0x4316501cu)
#define PENDING_PATTERN (*(const volatile uintptr_t *)0x43165024u)
#define SEQ_SOURCE (*(const volatile uintptr_t *)0x4316513cu)
#define PATTERN_SOURCE 0x402a1bf8u
#define SPEED_PULSES ((const uint32_t *)0x4020e28cu)

static unsigned int pattern_word(const uint8_t *address)
{
    return (unsigned int)address[0] << 8 | address[1];
}

static unsigned int swing_trig(const uint8_t *track, unsigned int step)
{
    return track[step * 2u + 1u] & 16u;
}

static void observe_grid(const uint8_t *pattern, uint32_t track, uint32_t step,
                         uint32_t lookahead, const uint8_t *play_event, int audio)
{
    const uintptr_t address = (uintptr_t)pattern;
    const uintptr_t offset = address - PATTERN_BASE;
    const uintptr_t slot = offset / PATTERN_STRIDE;
    const uintptr_t pending = PENDING_PATTERN;
    if (track < 16 && WINDOWS) {
        core_seq_phrase_windows[track].length = 0;
    }
    if (track >= 16 || step >= 128 || slot >= PATTERN_COUNT ||
        offset != slot * PATTERN_STRIDE || SEQ_SOURCE != PATTERN_SOURCE ||
        (address != CURRENT_PATTERN && address != pending)) {
        return;
    }

    /* The stock constructor can select the incoming pattern during lookahead.
     * The pending slot can still name the outgoing pattern after the switch. */
    const uint8_t *track_data = pattern + track * TRACK_STRIDE;
    const uint8_t track_mode = pattern[0x1db79];
    if (track_mode > 1 || track_data[0x498] > 1 || track_data[0x5a4]) {
        return;
    }

    const unsigned int length = pattern_word(track_mode ? track_data + 0x48c : pattern + 0x1db74);
    const unsigned int speed = track_mode ? track_data[0x48f] : pattern[0x1db7a];
    if (length > 128 || step >= length || speed > 6) {
        return;
    }

    const unsigned int next_step = step + 1u == length ? 0 : step + 1u;
    const unsigned int previous_step = step ? step - 1u : length - 1u;
    const unsigned int following_step = next_step + 1u == length ? 0 : next_step + 1u;
    const unsigned int flags = (swing_trig(track_data, step) ? DT2_SEQ_GRID_SWING_NOW : 0)
        | (swing_trig(track_data, next_step) ? DT2_SEQ_GRID_SWING_NEXT : 0)
        | (swing_trig(track_data, previous_step) ? DT2_SEQ_GRID_SWING_PREVIOUS : 0)
        | (swing_trig(track_data, following_step) ? DT2_SEQ_GRID_SWING_FOLLOWING : 0);
    struct dt2_seq_grid_window window = {
        .pattern = (uint16_t)slot,
        .track = (uint8_t)track,
        .step = (uint8_t)step,
        .length = (uint8_t)length,
        .pulses_per_step = (uint8_t)SPEED_PULSES[speed],
        .flags = play_event ? DT2_SEQ_GRID_PLAY_SOURCE : 0,
        .transport_epoch = core_seq_transport_epoch,
    };
    const unsigned int swing = pattern[0x1db78];
    uint32_t tick = SEQ_TICK;
    if (play_event) {
        tick = *(const uint32_t *)(play_event + 8);
        if (flags & DT2_SEQ_GRID_SWING_NOW) {
            tick -= window.pulses_per_step * swing * UINT32_C(18000);
        }
    }
    if (core_seq_grid_timing(&window, tick, lookahead, swing, flags)) {
        if (WINDOWS) {
            fw_memcpy(&core_seq_phrase_windows[track], &window, sizeof window);
        }
        for (unsigned int i = 0; audio && i < DT2_SEQ_GRID_HANDLERS && ev_seq_grid[i]; ++i) {
            ev_seq_grid[i](&window);
        }
    }
}

void core_seq_grid_observe(const uint8_t *pattern, uint32_t track, uint32_t step,
                           uint32_t lookahead)
{
    observe_grid(pattern, track, step, lookahead, 0, 1);
}

/* A MIDI track's step: the window for its phrase. ev_seq_grid stays audio only. */
void core_seq_midi_observe(const uint8_t *pattern, uint32_t track, uint32_t step,
                           uint32_t lookahead)
{
    observe_grid(pattern, track, step, lookahead, 0, 0);
}

static int stock_event_valid(const uint8_t *event)
{
    const uintptr_t offset = (uintptr_t)event - EVENT_BASE;
    return offset < EVENT_COUNT * EVENT_STRIDE && offset % EVENT_STRIDE == 0;
}

static uint16_t scale_mask(uint8_t scale)
{
    if (scale == 255) {
        return 0x0fff;
    }
    if (scale >= SCALE_COUNT) {
        return 0;
    }

    const uint8_t *row = SCALE_ROWS + 13 * scale;
    uint16_t mask = 0;
    for (unsigned int degree = 0; degree < 12; ++degree) {
        if (row[degree]) {
            mask |= (uint16_t)(1u << degree);
        }
    }
    return mask;
}

/* OS 1.17 FREEZE TRACK and trig deletion can leave one or four
 * inherited voices. Only accept the complete neutral list for this hit.
 * In particular an explicit pitch equal to the track default is a lock. */
static int inherited_hit(const uint8_t *event, const uint8_t *pattern,
                         unsigned int track, unsigned int step)
{
    const uint8_t *tr = pattern + TRACK_STRIDE * track;
    const unsigned int hit = pattern_word(tr + 0x4a4 + 2u * step);
    if (hit >= 128 || tr[0x5a4] || tr[0x485] > 127 || !tr[0x480] || tr[0x480] > 127 ||
        pattern_word(event + 0x20) || pattern_word(event + 0x10) ||
        pattern_word(event + 0x12) != track) {
        return 0;
    }
    const uintptr_t pool = (uintptr_t)pattern + 0x6a50;
    if (pattern_word(event + 0x1c) != pool >> 16 || pattern_word(event + 0x1e) != (pool & 65535u) ||
        pattern_word(event + 0x2c) != (uintptr_t)tr >> 16 ||
        pattern_word(event + 0x2e) != ((uintptr_t)tr & 65535u)) {
        return 0;
    }
    unsigned int index = pattern_word(event + 0x22);
    if (index != pattern_word(pattern + 0x12a50 + 2u * (128u * track + hit))) {
        return 0;
    }
    for (unsigned int voice = 0; voice < 4; ++voice) {
        if (index >= 8192 || (voice && tr[0x485 + voice] != 64)) {
            return 0;
        }
        const uint8_t *row = pattern + 0x6a50 + 6u * index;
        if (row[0] != track || row[1] != hit || row[2] != 255 ||
            row[3] != 255 || row[4] != 255 || row[5]) {
            return 0;
        }
        index = pattern_word(pattern + 0x13a50 + 2u * index);
        if (index == 65535u) {
            return voice == 0 || voice == 3;
        }
    }
    return 0;
}

void core_seq_note_bridge(uint8_t *event, const uint8_t *pattern, uint32_t track, uint32_t step)
{
    if (!NOTES || track >= 16 || step >= 128) {
        return;
    }

    if (!stock_event_valid(event)) {
        return;
    }

    const uintptr_t offset = (uintptr_t)pattern - PATTERN_BASE;
    const uintptr_t slot = offset / PATTERN_STRIDE;
    if (slot >= PATTERN_COUNT || offset != slot * PATTERN_STRIDE
        || pattern[0x498u + track * TRACK_STRIDE] != 1) {
        return;
    }

    /* Only the queued note record shape verified on the audio path. */
    if (event[0] || event[1] || event[2] || event[3] > 1
        || event[7] != 1 || event[13] != 1) {
        return;
    }

    const int indexed = !(event[0x20] & 0x80u);
    if (indexed ? !inherited_hit(event, pattern, track, step)
                : (!event[0x27] || event[0x26] > 127)) {
        return;
    }

    const uint8_t root = pattern[0x1db7f];
    const uint16_t mask = scale_mask(pattern[0x1db7d]);
    if (root >= 12 || !mask) {
        return;
    }

    const struct dt2_seq_note_context context = {
        (uint16_t)slot, mask, (uint8_t)track, (uint8_t)step, root, DT2_SEQ_NOTE_EUCLIDEAN
    };
    const uint8_t *tr = pattern + track * TRACK_STRIDE;
    const uint8_t pitch = indexed ? tr[0x485] : event[0x26];
    const uint8_t next = (uint8_t)core_seq_note_pitch(&context, pitch);
    if (next == pitch) {
        return;
    }
    if (indexed) {
        /* The indexed path never filled the inline note. Materialize only
         * this queued event, leaving the pattern and saved locks intact. */
        event[0x24] = (uint8_t)track;
        event[0x25] = (uint8_t)pattern_word(tr + 0x4a4 + 2u * step);
        event[0x27] = tr[0x480];
        event[0x28] = tr[0x481];
        event[0x29] = 0;
        event[0x20] = event[0x21] = event[0x22] = event[0x23] = 255;
    }
    event[0x26] = next;
}

int core_seq_note_start_bridge(uint8_t *event, const uint8_t *pattern, uint32_t track,
                              uint32_t deadline)
{
    core_seq_note_bridge(event, pattern, track, 0);
    if ((ev_seq_grid[0] || PHRASES) && stock_event_valid(event) &&
        event[0] == 0 && event[1] == 0 && event[2] == 0 && event[3] <= 1 &&
        event[7] == 1 && event[13] == 1 && *(const uint32_t *)(event + 16) == track) {
        observe_grid(pattern, track, 0, 1, event, 1);
        if (PHRASES && core_seq_phrase_replace(event, deadline)) {
            return 1;
        }
    }
    if (MIDI_PHRASES && stock_event_valid(event) && *(const uint32_t *)event == 3 &&
        *(const uint32_t *)(event + 16) == track) {
        observe_grid(pattern, track, 0, 1, event, 0);
        core_seq_midi_source(event, deadline);
    }
    return 0;
}

/* Stock's submission of a step's event: 1 when a phrase took an audio event over; a MIDI event stays stock's. */
int core_seq_submit_bridge(uint8_t *source, uint32_t deadline)
{
    if (stock_event_valid(source) && *(const uint32_t *)source == 3) {
        if (MIDI_PHRASES) {
            core_seq_midi_source(source, deadline);
        }
        return 0;
    }
    return PHRASES ? core_seq_phrase_replace(source, deadline) : 0;
}
