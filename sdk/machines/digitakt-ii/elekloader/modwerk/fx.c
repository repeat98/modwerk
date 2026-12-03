/* SPDX-License-Identifier: GPL-3.0-or-later */
/* The base's effect slot, ColdFire side (OS 1.17): docs/verification/2026-11-25-digitakt-ii-fx-slot.md.
 *
 * core_fx lists the installed effects; an effect's position there is its slot on the ColdFire and on the sound chip.
 * Each slot has sixteen settings words (0-14 the effect's, 15 its track mask). core_fx_set keeps a word and marks it;
 * before each transfer to the sound chip (core_audio_frame_entry, mixer-entry.s) core_fx_frame writes the transfer
 * tail's words 0-15 as one mailbox: a magic, a sequence number and seven {slot << 8 | index, value} pairs, the marked
 * words first, then every word of every installed slot in turn, so the sound chip catches up after a load or a restart.
 * The base's frame receiver on the sound chip writes each pair into that slot's settings block (dt2-sharc.ts,
 * planDt2Fx). No module writes a word of the transfer itself: ev_audio_frame is read-only.
 *
 * The FX page's settings (each effect's track mask and values 0-7) are saved with the project in one archive block,
 * FXS1, matched by each effect's tag on load. An effect with its own page (DT2_FX_OWN_PAGE) saves its own. */
#include <stdint.h>
#include <mk2/fx.h>
#include "project-archive.h"

#define STOCK_WORD(address) (*(const volatile uint32_t *)(address))
#define DSP_QUEUE 0x400cd48cu        /* the transfer's halfword queue */
#define FIRST_TAIL_HALF 0x402u
#define MAILBOX_MAGIC 0x46584d31u    /* "FXM1" */
#define MAILBOX_PAIRS 7u
#define EMPTY_KEY 0xffffffffu
#define WORDS 16u
#define ARCHIVE_TAG 0x46585331u      /* "FXS1" */

extern const struct dt2_fx *const core_fx[];

static uint32_t words[DT2_FX_COUNT][WORDS];
static volatile uint16_t marked[DT2_FX_COUNT];
static uint32_t sequence;
static unsigned int refresh;         /* the next slot * WORDS + index the refresh sends */

unsigned int core_fx_count(void)
{
    unsigned int n = 0;
    while (n < DT2_FX_COUNT && core_fx[n] && core_fx[n]->magic == DT2_FX_MAGIC) {
        ++n;
    }
    return n;
}

int core_fx_slot(const struct dt2_fx *fx)
{
    for (unsigned int slot = 0, n = core_fx_count(); slot < n; ++slot) {
        if (core_fx[slot] == fx) {
            return (int)slot;
        }
    }
    return -1;
}

void core_fx_set(unsigned int slot, unsigned int index, uint32_t value)
{
    if (slot >= core_fx_count() || index >= WORDS) {
        return;
    }
    if (words[slot][index] != value) {
        words[slot][index] = value;
        marked[slot] |= (uint16_t)(1u << index);
    }
}

uint32_t core_fx_get(unsigned int slot, unsigned int index)
{
    return slot < DT2_FX_COUNT && index < WORDS ? words[slot][index] : 0;
}

static __attribute__((noinline)) void put(volatile uint16_t *halves, unsigned int word, uint32_t value)
{
    /* The queue alternates command and data halfwords; a sound-chip word arrives low half first. The command
     * halfwords stay as stock wrote them. */
    halves[4 * word] = (uint16_t)value;
    halves[4 * word + 2] = (uint16_t)(value >> 16);
}

void core_fx_frame(unsigned int data_bytes, const void *data, unsigned int frame_bytes, const void *reply)
{
    (void)data;
    (void)reply;
    const unsigned int n = core_fx_count();
    if (data_bytes != 0x802 || frame_bytes != 0xabc || !n) {
        return;
    }
    volatile uint16_t *tail = (volatile uint16_t *)(STOCK_WORD(DSP_QUEUE) + 4 * FIRST_TAIL_HALF + 2);
    put(tail, 0, MAILBOX_MAGIC);
    put(tail, 1, ++sequence);
    unsigned int pair = 0;
    for (unsigned int slot = 0; slot < n && pair < MAILBOX_PAIRS; ++slot) {
        for (unsigned int index = 0; index < WORDS && marked[slot] && pair < MAILBOX_PAIRS; ++index) {
            if (!(marked[slot] & (1u << index))) {
                continue;
            }
            marked[slot] &= (uint16_t)~(1u << index);
            put(tail, 2 + 2 * pair, slot << 8 | index);
            put(tail, 3 + 2 * pair, words[slot][index]);
            ++pair;
        }
    }
    for (unsigned int tries = 0; pair < MAILBOX_PAIRS && tries < n * WORDS; ++tries) {
        const unsigned int at = refresh, slot = at / WORDS, index = at % WORDS;
        refresh = at + 1 < n * WORDS ? at + 1 : 0;
        put(tail, 2 + 2 * pair, slot << 8 | index);
        put(tail, 3 + 2 * pair, words[slot][index]);
        ++pair;
    }
    for (; pair < MAILBOX_PAIRS; ++pair) {
        put(tail, 2 + 2 * pair, EMPTY_KEY);
        put(tail, 3 + 2 * pair, 0);
    }
}

/* The FXS1 block: per effect on the FX page, its tag, track mask and values 0-7. */
struct fx_saved {
    char tag[4];
    uint16_t tracks;
    uint8_t values[DT2_FX_VALUES];
    uint8_t reserved[2];
};
struct fx_archive {
    uint32_t count;
    struct fx_saved entry[DT2_FX_COUNT];
};

static int same_tag(const char *a, const char *b)
{
    return a[0] == b[0] && a[1] == b[1] && a[2] == b[2] && a[3] == b[3];
}

static void fx_save(void *data)
{
    struct fx_archive *out = data;
    out->count = 0;
    for (unsigned int slot = 0, n = core_fx_count(); slot < n; ++slot) {
        const struct dt2_fx *fx = core_fx[slot];
        if (fx->flags & DT2_FX_OWN_PAGE) {
            continue;
        }
        struct fx_saved *entry = &out->entry[out->count++];
        for (unsigned int k = 0; k < 4; ++k) {
            entry->tag[k] = fx->tag[k];
        }
        entry->tracks = (uint16_t)words[slot][DT2_FX_TRACKS];
        for (unsigned int k = 0; k < DT2_FX_VALUES; ++k) {
            entry->values[k] = (uint8_t)words[slot][k];
        }
        entry->reserved[0] = entry->reserved[1] = 0;
    }
    for (unsigned int k = out->count; k < DT2_FX_COUNT; ++k) {
        struct fx_saved *entry = &out->entry[k];
        for (unsigned int b = 0; b < sizeof *entry; ++b) {
            ((uint8_t *)entry)[b] = 0;
        }
    }
}

/* A project without the block, a new one, or an effect missing from it: initial values, no track lit. */
static void fx_load(const void *data)
{
    const struct fx_archive *in = data;
    const unsigned int saved = in && in->count <= DT2_FX_COUNT ? in->count : 0;
    for (unsigned int slot = 0, n = core_fx_count(); slot < n; ++slot) {
        const struct dt2_fx *fx = core_fx[slot];
        if (fx->flags & DT2_FX_OWN_PAGE) {
            continue;
        }
        const struct fx_saved *found = 0;
        for (unsigned int k = 0; k < saved && !found; ++k) {
            if (same_tag(in->entry[k].tag, fx->tag)) {
                found = &in->entry[k];
            }
        }
        for (unsigned int k = 0; k < DT2_FX_VALUES; ++k) {
            const uint8_t max = k < fx->values ? fx->value[k].max : 0;
            const uint8_t value = found ? found->values[k] : (k < fx->values ? fx->value[k].initial : 0);
            core_fx_set(slot, k, value <= max ? value : max);
        }
        core_fx_set(slot, DT2_FX_TRACKS, found ? found->tracks : 0);
    }
}

const dt2_project_archive_t core_fx_archive = {
    ARCHIVE_TAG, sizeof(struct fx_archive), fx_save, fx_load,
};
