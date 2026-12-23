/* SPDX-License-Identifier: GPL-2.0-or-later */
/* Phrases on MIDI tracks, OS 1.17. Stock's event for a MIDI step names a payload with the notes; its MIDI task sends
 * them and, from each note's length, their note-offs. A phrase adds events of its own beside it, one note each, so
 * stock ends them too: on STOP, a mute or a retrigger, and with the module gone. The trig's own notes are silenced by
 * the payload's note flag, which keeps its CC locks. Everything is reserved before anything changes; without room the
 * step is stock's. */
#include "seq-midi.h"
#include "runtime-rows.h"
#include "mk2/core.h"

enum {
    MIDI_EVENT = 3, NOTE_ON = 1, FLAG_NOTE = 128, FLAG_TRIG = 1,
    PAYLOAD_SIZE = 96, LOCKS_SIZE = 292, LOCKS_MAX = 71, RESERVE = 16,
    ROW_SIZE = 6, ROWS = 16 * 128, ROW_NEXT = 26624, RELATIVE = 64,
    TRACK_BYTES = 0x6a5, STEP_ROWS = 0x6a50,
    TRACK_PITCH = 0x485, TRACK_VELOCITY = 0x480, TRACK_LENGTH = 0x481, TRACK_MICRO = 0x48e, PATTERN_MICRO = 0x1db7b,
    LENGTH_CODES = 127,
};
#ifndef DT2_SEQ_MIDI_HOST
#define WORD(p, offset) (*(volatile uint32_t *)((uint8_t *)(p) + (offset)))
#define PATTERN(slot) ((const uint8_t *)(uintptr_t)(0x41776cb8u + (slot) * 0x1db8cu))
#define FREE_EVENTS 0x44e6b494u
#define FREE_DEADLINES 0x44e6b490u
#define FREE_PAYLOADS 0x44e34e68u
#define FREE_LOCKS 0x44e3666cu
#define NEXT_FREE(head) (*(const volatile uint32_t *)(uintptr_t)(head))
#define POINTER(word) ((uint8_t *)(uintptr_t)(word))
#define ADDRESS(p) ((uint32_t)(uintptr_t)(p))
#define allocate_event ((uintptr_t (*)(void))(uintptr_t)0x4013a806u)
#define allocate_payload ((uintptr_t (*)(void))(uintptr_t)0x4012bff0u)
#define allocate_locks ((uintptr_t (*)(void))(uintptr_t)0x4012bf7cu)
#define submit ((void (*)(void *, uint32_t))(uintptr_t)0x4013a98cu)
/* Half a note length in the queue's time, by stock's length code; 127 has no end. */
#define LENGTHS ((const uint32_t *)0x401f07acu)
#else
#include "tests/seq-midi-host.h"
#endif

static dt2_seq_midi_handler midi_handler(unsigned int i)
{
    unsigned int n = 0;
    for (; n < DT2_SEQ_MIDI_HANDLERS && ev_seq_midi_phrase[n]; ++n)
        if (n == i) return ev_seq_midi_phrase[n];
    const uintptr_t volatile *const row = mw_runtime_row(MW_ROW_SEQ_MIDI_PHRASE);
    for (unsigned int k = 0; row[k]; ++k)
        if (n + k == i) return (dt2_seq_midi_handler)row[k];
    return 0;
}

static int room(uint32_t head, unsigned int next, unsigned int required)
{
    uint32_t entry = NEXT_FREE(head);
    for (; required && entry; --required) entry = WORD(POINTER(entry), next);
    return !required;
}

static uint8_t length_code(uint32_t duration)
{
    unsigned int code = 0;
    while (code + 1u < LENGTH_CODES && 2u * LENGTHS[code + 1u] <= duration) ++code;
    return (uint8_t)code;
}

/* The handlers' answer for a step: 0 nobody took it, 1 taken, with `count` notes that fit the window. */
static int ask(const struct dt2_seq_grid_window *window, const struct dt2_seq_midi_trig *trig,
               struct dt2_seq_phrase_note *notes, unsigned int *count)
{
    dt2_seq_midi_handler handler;
    for (unsigned int i = 0; (handler = midi_handler(i)); ++i) {
        for (unsigned int n = 0; n < DT2_SEQ_PHRASE_MAX_NOTES; ++n) notes[n].velocity = 0;
        const uint32_t result = handler(window, trig, notes);
        if (!result) continue;
        *count = result == DT2_SEQ_PHRASE_REST ? 0 : result & ~DT2_SEQ_PHRASE_CARRY;
        if (!*count || core_seq_phrase_fits(window, notes, *count)) return 1;
    }
    return 0;
}

/* Queue a phrase, and give a source whose payload is stock's PLAY template one of its own. Interrupts are masked by
 * the caller. 0: no room, nothing changed. */
int core_seq_midi_commit(const struct dt2_seq_grid_window *window, uint8_t *source,
                         const struct dt2_seq_phrase_note *notes, unsigned int count)
{
    uint8_t *const from = source ? POINTER(WORD(source, 24)) : 0;
    const unsigned int copy = from && WORD(from, 0) == 1;
    if (!room(FREE_EVENTS, 104, count + RESERVE) || !room(FREE_DEADLINES, 16, count + RESERVE) ||
        !room(FREE_PAYLOADS, 92, count + copy + RESERVE) || (copy && !room(FREE_LOCKS, 4, 1u + RESERVE))) return 0;

    if (copy) {
        uint8_t *const own = (uint8_t *)allocate_payload();
        const uint32_t locks = WORD(from, 4);
        fw_memcpy(own, from, PAYLOAD_SIZE);
        WORD(own, 0) = 0;
        WORD(own, 4) = 0;
        WORD(own, 92) = 0;
        if (locks && WORD(POINTER(locks), 0) && WORD(POINTER(locks), 0) <= LOCKS_MAX) {
            uint8_t *const block = (uint8_t *)allocate_locks();
            fw_memcpy(block, POINTER(locks), LOCKS_SIZE);
            WORD(block, 4) = 0;
            WORD(own, 4) = ADDRESS(block);
        }
        WORD(source, 24) = ADDRESS(own);
    }
    if (source) WORD(POINTER(WORD(source, 24)), 16) &= ~(uint32_t)FLAG_NOTE;

    const uint8_t *const pattern = PATTERN(window->pattern);
    const uint8_t *const track = pattern + window->track * TRACK_BYTES;
    const int own_micro = (int8_t)track[TRACK_MICRO], all_micro = (int8_t)pattern[PATTERN_MICRO];
    const uint32_t scale = (uint32_t)(((100 - (own_micro > all_micro ? own_micro : all_micro)) * 83887) >> 7);
    for (unsigned int i = 0; i < count; ++i) {
        uint8_t *const event = (uint8_t *)allocate_event();
        uint8_t *const note = (uint8_t *)allocate_payload(); /* its lock block and list links are clear */
        WORD(note, 8) = window->track;
        WORD(note, 12) = NOTE_ON;
        WORD(note, 16) = FLAG_NOTE | FLAG_TRIG;
        WORD(note, 20) = ADDRESS(pattern + STEP_ROWS);
        WORD(note, 24) = UINT32_MAX; /* the row in the payload */
        WORD(note, 28) = 0;
        WORD(note, 32) = 0;
        note[36] = note[37] = note[41] = 0;
        note[38] = notes[i].pitch;
        note[39] = notes[i].velocity;
        note[40] = length_code(notes[i].release - notes[i].onset);
        WORD(note, 44) = ADDRESS(track);
        WORD(note, 52) = 1; /* a sequencer note: the track's mute holds */
        WORD(note, 56) = notes[i].onset;
        WORD(note, 60) = window->pulses_per_step;
        WORD(note, 64) = scale;
        WORD(event, 0) = MIDI_EVENT;
        WORD(event, 8) = notes[i].onset;
        WORD(event, 12) = scale;
        WORD(event, 16) = window->track;
        WORD(event, 20) = 1;
        WORD(event, 24) = ADDRESS(note);
        submit(event, notes[i].onset);
    }
    return 1;
}

/* The trig's notes: a row in the payload, or a list of rows in the pattern, each pitch after the first relative. */
static int read_trig(const uint8_t *payload, const uint8_t *pattern, const uint8_t *track, struct dt2_seq_midi_trig *trig)
{
    int32_t index = (int32_t)WORD(payload, 24);
    int first = 0;
    trig->count = 0;
    trig->duration = 0;
    if (index >= ROWS || (index >= 0 && WORD(payload, 20) != ADDRESS(pattern + STEP_ROWS))) return 0;
    const uint8_t *row = index < 0 ? payload + 36 : pattern + STEP_ROWS + ROW_SIZE * index;
    for (unsigned int seen = 0; seen < ROWS; ++seen) {
        int pitch = (int8_t)row[2] < 0 ? track[TRACK_PITCH] : row[2];
        const uint8_t velocity = (int8_t)row[3] < 0 ? track[TRACK_VELOCITY] : row[3];
        const uint8_t code = (int8_t)row[4] < 0 ? track[TRACK_LENGTH] : row[4];
        const int skip = seen && pitch == RELATIVE; /* an empty place in the list, as stock reads it */
        if (!seen) first = pitch;
        else pitch += first - RELATIVE;
        if (!skip && pitch >= 0 && pitch <= 127 && velocity && velocity <= 127 && code <= 127 &&
            trig->count < sizeof trig->pitch) {
            const uint32_t duration = code == LENGTH_CODES ? DT2_SEQ_MIDI_ENDLESS : 2u * LENGTHS[code];
            trig->pitch[trig->count] = (uint8_t)pitch;
            trig->velocity[trig->count++] = velocity;
            if (duration > trig->duration) trig->duration = duration;
        }
        if (index < 0) break;
        const uint8_t *const next = pattern + STEP_ROWS + 2 * (ROW_NEXT + index);
        index = (int16_t)(next[0] << 8 | next[1]);
        if (index < 0) break;
        if (index >= ROWS) return 0;
        row = pattern + STEP_ROWS + ROW_SIZE * index;
    }
    return trig->count != 0;
}

static struct dt2_seq_grid_window take_window(unsigned int track)
{
    const struct dt2_seq_grid_window window = core_seq_phrase_windows[track];
    core_seq_phrase_windows[track].length = 0;
    return window;
}

void core_seq_midi_empty(unsigned int track)
{
    if (track >= 16) return;
    struct dt2_seq_grid_window window = take_window(track);
    if (!window.length) return;
    window.flags |= DT2_SEQ_GRID_EMPTY;
    core_seq_phrase_bound(&window, PATTERN(window.pattern));
    if ((int32_t)(window.next - window.onset) <= 0) return;
    struct dt2_seq_phrase_note notes[DT2_SEQ_PHRASE_MAX_NOTES];
    unsigned int count;
    if (ask(&window, 0, notes, &count) && count) core_seq_midi_atomic(&window, 0, notes, count);
}

void core_seq_midi_source(uint8_t *source, uint32_t deadline)
{
    const uint32_t track = WORD(source, 16);
    if (WORD(source, 0) != MIDI_EVENT || track >= 16) return;
    struct dt2_seq_grid_window window = take_window(track);
    uint8_t *const payload = POINTER(WORD(source, 24));
    if (!window.length || !payload || WORD(source, 20) != 1 || WORD(payload, 0) > 1 || WORD(payload, 8) != track ||
        WORD(payload, 12) != NOTE_ON || WORD(payload, 52) != 1 || window.onset != WORD(source, 8)) return;
    const uint8_t *const pattern = PATTERN(window.pattern);
    const uint8_t *const stock_track = pattern + track * TRACK_BYTES;
    if (WORD(payload, 44) != ADDRESS(stock_track)) return;

    struct dt2_seq_midi_trig trig;
    const int noted = !!(WORD(payload, 16) & FLAG_NOTE);
    if (noted) {
        if (!read_trig(payload, pattern, stock_track, &trig)) return;
        window.onset = deadline; /* with the trig's micro timing */
    } else {
        window.flags |= DT2_SEQ_GRID_EMPTY; /* locks only */
    }
    core_seq_phrase_bound(&window, pattern);
    if ((int32_t)(window.next - window.onset) <= 0) return;
    struct dt2_seq_phrase_note notes[DT2_SEQ_PHRASE_MAX_NOTES];
    unsigned int count;
    if (ask(&window, noted ? &trig : 0, notes, &count) && (count || noted))
        core_seq_midi_atomic(&window, noted ? source : 0, notes, count);
}
