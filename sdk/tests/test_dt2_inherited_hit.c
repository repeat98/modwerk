/* SPDX-License-Identifier: GPL-2.0-or-later */
#include <assert.h>
#include <string.h>
#include <sys/mman.h>
#include "seq-note.h"

extern void core_seq_note_bridge(uint8_t *, const uint8_t *, uint32_t, uint32_t);

static unsigned calls;
static int result = 67;

static int32_t follow(const struct dt2_seq_note_context *ctx, uint32_t pitch)
{
    assert(ctx->track == 0 && ctx->step == 4 && pitch == 60);
    ++calls;
    return result;
}

dt2_seq_note_handler const ev_seq_note[DT2_SEQ_NOTE_HANDLERS] = {follow};

const uintptr_t volatile *mw_runtime_row(unsigned int row)
{
    static const uintptr_t empty[] = {0};
    (void)row;
    return empty;
}

static void reserve(void *address, size_t length)
{
    void *p = mmap(address, length, PROT_READ | PROT_WRITE,
                   MAP_ANONYMOUS | MAP_PRIVATE | MAP_FIXED_NOREPLACE, -1, 0);
    assert(p == address);
}

int main(void)
{
    /* The bridge accepts only aligned slots from these two pools. */
    reserve((void *)0x41776000, 0x20000);
    reserve((void *)0x44e67000, 0x2000);
    uint8_t *p = (void *)0x41776cb8, *event = (void *)0x44e67e88;
    uint8_t *voices = p + 0x6a50, *links = p + 0x13a50;
    p[0x1db7d] = 255;
    p[0x498] = 1;
    p[0x485] = 60;
    p[0x480] = 100;
    p[0x481] = 14;
    memset(p + 0x486, 64, 3);
    p[0x4a4 + 2 * 4 + 1] = 1; /* physical step 4 plays pulse 1 */
    memset(p + 0x12a50 + 2 * 4, 255, 2);
    event[7] = event[13] = 1;
    for (unsigned i = 0; i < 4; ++i) {
        event[0x1f - i] = (uintptr_t)voices >> (8 * i);
        event[0x2f - i] = (uintptr_t)p >> (8 * i);
        voices[6 * i + 1] = 1;
        memset(voices + 6 * i + 2, 255, 3);
        links[2 * i + 1] = i + 1;
    }
    memset(links + 6, 255, 2);
    uint8_t original[0x6c], saved[0x1db8c];
    memcpy(original, event, sizeof original);
    for (unsigned n = 4; n > 0; --n) {
        memset(links + 2 * (n - 1), 255, 2);
        memcpy(saved, p, sizeof saved);
        calls = 0;
        core_seq_note_bridge(event, p, 0, 4);
        assert(!memcmp(saved, p, sizeof saved));
        if (n == 1 || n == 4) {
            assert(calls == 1);
            const uint8_t note[] = {255,255,255,255,0,1,67,100,14,0};
            assert(!memcmp(event + 0x20, note, sizeof note));
            memcpy(event, original, sizeof original);
        } else {
            assert(!calls && !memcmp(event, original, sizeof original));
        }
    }

    result = -1;
    calls = 0;
    core_seq_note_bridge(event, p, 0, 4);
    assert(calls == 1 && !memcmp(event, original, sizeof original));
    result = 67;
    calls = 0;
    for (unsigned i = 0; i < 3; ++i) {
        links[2 * i] = 0;
        links[2 * i + 1] = i + 1;
    }
    /* A root lock, another pitch, later voice edits and a cycle all veto follow. */
    const struct { uint8_t *byte; uint8_t value; } edits[] = {
        {voices + 2, 60}, {voices + 2, 67}, {voices + 20, 0},
        {voices + 3, 100}, {voices + 4, 14}, {voices + 5, 1},
        {links + 6, 0x20}, {links + 1, 0}, {p + 0x498, 0},
        {p + 0x12a50 + 3, 1}, {p + 0x486, 65},
    };
    for (unsigned i = 0; i < sizeof edits / sizeof edits[0]; ++i) {
        uint8_t old = *edits[i].byte;
        *edits[i].byte = edits[i].value;
        core_seq_note_bridge(event, p, 0, 4);
        assert(!calls && !memcmp(event, original, sizeof original));
        *edits[i].byte = old;
    }
}
