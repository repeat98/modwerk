/* SPDX-License-Identifier: GPL-2.0-or-later */
/* cc -std=gnu11 -DDT2_SEQ_MIDI_HOST -I../../include tests/seq-midi-test.c seq-midi.c (from modwerk/) */
#undef NDEBUG
#include <assert.h>
#include <stdlib.h>
#include "../seq-midi.h"
#include "../runtime-rows.h"
#include "seq-midi-host.h"

_Alignas(8) uint8_t host[1 << 20];
uint32_t LENGTHS[128];
struct dt2_seq_grid_window core_seq_phrase_windows[16];
enum { STEP = 5400000, SOURCE = 0x100, PAYLOAD = 0x200, LOCKS = 0x300, POOL = 0x1000, TRACK = 3 };
static uint32_t events, payloads, locks, sent[64], sent_at[64];
static unsigned int queued;

void *fw_memcpy(void *to, const void *from, uint32_t n) { return memcpy(to, from, n); }
static uintptr_t take(uint32_t head, unsigned int next, uint32_t *used)
{
    const uint32_t entry = WORD(host, head);
    assert(entry);
    WORD(host, head) = WORD(host + entry, next);
    ++*used;
    return (uintptr_t)(host + entry);
}
uintptr_t allocate_event(void) { uint8_t *e = (uint8_t *)take(FREE_EVENTS, 104, &events); WORD(e, 0) = 0; WORD(e, 104) = 0; return (uintptr_t)e; }
uintptr_t allocate_payload(void) { uint8_t *p = (uint8_t *)take(FREE_PAYLOADS, 92, &payloads); WORD(p, 0) = WORD(p, 4) = WORD(p, 92) = 0; return (uintptr_t)p; }
uintptr_t allocate_locks(void) { uint8_t *p = (uint8_t *)take(FREE_LOCKS, 4, &locks); WORD(p, 4) = 0; return (uintptr_t)p; }
void submit(void *event, uint32_t at) { sent[queued] = ADDRESS(event); sent_at[queued++] = at; }
int core_seq_midi_atomic(const struct dt2_seq_grid_window *w, uint8_t *s, const struct dt2_seq_phrase_note *n, unsigned int c)
{ return core_seq_midi_commit(w, s, n, c); }
void core_seq_phrase_bound(struct dt2_seq_grid_window *w, const uint8_t *pattern) { (void)pattern; w->next -= 120000; }
int core_seq_phrase_fits(const struct dt2_seq_grid_window *w, const struct dt2_seq_phrase_note *n, unsigned int c)
{ (void)w; (void)n; return c <= 8; }

static uint32_t reply, calls;
static struct dt2_seq_midi_trig seen;
static struct dt2_seq_grid_window at;
static int had_trig;
static uint32_t handler(const struct dt2_seq_grid_window *w, const struct dt2_seq_midi_trig *trig, struct dt2_seq_phrase_note *notes)
{
    ++calls; at = *w; had_trig = !!trig;
    if (trig) seen = *trig;
    for (unsigned int i = 0; i < 8; ++i)
        notes[i] = (struct dt2_seq_phrase_note){w->onset + i * 600000, w->onset + i * 600000 + 1400000, (uint8_t)(70 + i), 90};
    return reply;
}
static uintptr_t row[5];
const uintptr_t volatile *mw_runtime_row(unsigned index) { assert(index == MW_ROW_SEQ_MIDI_PHRASE); return row; }
dt2_seq_midi_handler const ev_seq_midi_phrase[4];

static uint32_t pool(uint32_t head, unsigned int next, unsigned int count, unsigned int size, uint32_t from)
{
    WORD(host, head) = from;
    for (unsigned int i = 0; i < count; ++i, from += size) WORD(host + from, next) = i + 1 < count ? from + size : 0;
    return from;
}
static uint8_t *source, *payload, *pattern, *track;
static void fresh(unsigned int free_events, unsigned int free_payloads)
{
    memset(host, 0, sizeof host);
    uint32_t to = pool(FREE_EVENTS, 104, free_events, 108, POOL);
    to = pool(FREE_DEADLINES, 16, 128, 20, to);
    to = pool(FREE_PAYLOADS, 92, free_payloads, 96, to);
    to = pool(FREE_LOCKS, 4, 63, 292, to);
    assert(to < HOST_PATTERN);
    for (unsigned int i = 0; i < 127; ++i) LENGTHS[i] = 337500 + 168750 * i;
    source = host + SOURCE; payload = host + PAYLOAD; pattern = host + HOST_PATTERN; track = pattern + TRACK * 0x6a5;
    track[0x485] = 48; track[0x480] = 100; track[0x481] = 14;
    WORD(source, 0) = 3; WORD(source, 8) = 1000; WORD(source, 16) = TRACK; WORD(source, 20) = 1; WORD(source, 24) = PAYLOAD;
    WORD(payload, 4) = LOCKS; WORD(payload, 8) = TRACK; WORD(payload, 12) = 1; WORD(payload, 16) = 0x481;
    WORD(payload, 20) = ADDRESS(pattern + 0x6a50); WORD(payload, 24) = UINT32_MAX; WORD(payload, 44) = ADDRESS(track);
    WORD(payload, 52) = 1; payload[38] = 60; payload[39] = 110; payload[40] = 126;
    WORD(host + LOCKS, 0) = 2; WORD(host + LOCKS, 8) = 0x1234;
    core_seq_phrase_windows[TRACK] = (struct dt2_seq_grid_window){.nominal = 1000, .onset = 1000, .next = 1000 + STEP, .track = TRACK, .length = 16, .pulses_per_step = 6};
    queued = 0; events = payloads = locks = calls = 0; reply = 0; row[0] = (uintptr_t)handler; had_trig = -1;
}
static void link_row(unsigned int index, int next, uint8_t pitch, uint8_t velocity, uint8_t length)
{
    uint8_t *const r = pattern + 0x6a50 + 6 * index, *const n = pattern + 0x6a50 + 2 * (26624 + index);
    r[2] = pitch; r[3] = velocity; r[4] = length; n[0] = (uint8_t)(next >> 8); n[1] = (uint8_t)next;
}

int main(void)
{
    /* nobody answers: the step is stock's, untouched */
    fresh(128, 64); core_seq_midi_source(source, 1000);
    assert(calls == 1 && !queued && WORD(payload, 16) == 0x481 && had_trig == 1);
    assert(seen.count == 1 && seen.pitch[0] == 60 && seen.velocity[0] == 110 && seen.duration == 2 * LENGTHS[126]);
    fresh(128, 64); row[0] = 0; core_seq_midi_source(source, 1000); assert(!calls && WORD(payload, 16) == 0x481);

    /* a phrase: the trig keeps its locks and loses its notes; each note is an event of its own */
    fresh(128, 64); reply = 3 | DT2_SEQ_PHRASE_CARRY; core_seq_midi_source(source, 1000);
    assert(queued == 3 && events == 3 && payloads == 3 && !locks && WORD(payload, 16) == 0x401 && WORD(source, 24) == PAYLOAD);
    for (unsigned int i = 0; i < 3; ++i) {
        const uint8_t *const e = host + sent[i], *const p = host + WORD(e, 24);
        assert(sent_at[i] == 1000 + i * 600000 && WORD(e, 0) == 3 && WORD(e, 8) == sent_at[i] && WORD(e, 16) == TRACK && WORD(e, 20) == 1);
        assert(p != payload && !WORD(p, 0) && !WORD(p, 4) && WORD(p, 8) == TRACK && WORD(p, 12) == 1 && WORD(p, 16) == 0x81);
        assert(WORD(p, 24) == UINT32_MAX && p[38] == 70 + i && p[39] == 90 && WORD(p, 44) == ADDRESS(track) && WORD(p, 52) == 1 && !WORD(p, 92));
        assert(2 * LENGTHS[p[40]] <= 1400000 && 2 * LENGTHS[p[40] + 1] > 1400000);
    }
    /* a rest silences the trig only */
    fresh(128, 64); reply = DT2_SEQ_PHRASE_REST; core_seq_midi_source(source, 1000); assert(!queued && WORD(payload, 16) == 0x401);
    /* micro timing moves the phrase */
    fresh(128, 64); reply = 1; core_seq_midi_source(source, 51000); assert(sent_at[0] == 51000 && at.onset == 51000);

    /* PLAY's template is copied with its locks, never written */
    fresh(128, 64); WORD(payload, 0) = 1; reply = 2;
    uint8_t before[96]; memcpy(before, payload, 96); core_seq_midi_source(source, 1000);
    const uint8_t *const own = host + WORD(source, 24);
    assert(!memcmp(before, payload, 96) && own != payload && !WORD(own, 0) && WORD(own, 16) == 0x401 && payloads == 3 && locks == 1);
    assert(WORD(own, 4) != LOCKS && WORD(host + WORD(own, 4), 0) == 2 && WORD(host + WORD(own, 4), 8) == 0x1234 && !WORD(host + WORD(own, 4), 4));

    /* a chord in the pattern: the first pitch is absolute, the others from it; a blank place is skipped */
    fresh(128, 64); WORD(payload, 24) = 5; link_row(5, 9, 0xff, 0xff, 0xff); link_row(9, 12, 68, 80, 20); link_row(12, 13, 64, 80, 20); link_row(13, -1, 71, 80, 10);
    core_seq_midi_source(source, 1000);
    assert(seen.count == 3 && seen.pitch[0] == 48 && seen.pitch[1] == 52 && seen.pitch[2] == 55 && seen.velocity[0] == 100 && seen.velocity[1] == 80);
    assert(seen.duration == 2 * LENGTHS[20]);
    fresh(128, 64); payload[40] = 127; core_seq_midi_source(source, 1000); assert(seen.duration == DT2_SEQ_MIDI_ENDLESS);
    /* a list that loops ends, and one that runs out of the pattern is stock's */
    fresh(128, 64); WORD(payload, 24) = 5; link_row(5, 5, 60, 100, 10); core_seq_midi_source(source, 1000); assert(calls == 1 && seen.count == 8);
    fresh(128, 64); WORD(payload, 24) = 5; link_row(5, 3000, 60, 100, 10); reply = 1; core_seq_midi_source(source, 1000); assert(!calls && !queued);

    /* locks without a note, and no event at all: the phrase plays on, the source is not touched */
    fresh(128, 64); WORD(payload, 16) = 0x401; reply = 2; core_seq_midi_source(source, 1000);
    assert(!had_trig && queued == 2 && (at.flags & DT2_SEQ_GRID_EMPTY) && WORD(payload, 16) == 0x401);
    fresh(128, 64); reply = 1; core_seq_midi_empty(TRACK); assert(!had_trig && queued == 1 && (at.flags & DT2_SEQ_GRID_EMPTY));
    core_seq_midi_empty(TRACK); assert(calls == 1);        /* a window is used once */
    core_seq_midi_empty(16);

    /* no room: the note plays as placed */
    fresh(16 + 2, 64); reply = 3; core_seq_midi_source(source, 1000); assert(!queued && !events && WORD(payload, 16) == 0x481);
    fresh(128, 16 + 2); reply = 3; core_seq_midi_source(source, 1000); assert(!queued && !payloads && WORD(payload, 16) == 0x481);
    fresh(128, 16 + 3); reply = 3; WORD(payload, 0) = 1; core_seq_midi_source(source, 1000); assert(!queued && WORD(source, 24) == PAYLOAD);
    fresh(128, 16 + 3); reply = 3; core_seq_midi_source(source, 1000); assert(queued == 3);

    /* anything unlike a placed note is stock's */
    fresh(128, 64); reply = 1; WORD(payload, 52) = 2; core_seq_midi_source(source, 1000); assert(!calls);
    fresh(128, 64); reply = 1; WORD(payload, 12) = 0; core_seq_midi_source(source, 1000); assert(!calls);
    fresh(128, 64); reply = 1; WORD(source, 8) = 999; core_seq_midi_source(source, 1000); assert(!calls);
    fresh(128, 64); reply = 1; WORD(payload, 44) = 4; core_seq_midi_source(source, 1000); assert(!calls);
    fresh(128, 64); reply = 1; core_seq_phrase_windows[TRACK].length = 0; core_seq_midi_source(source, 1000); assert(!calls);
    return 0;
}
