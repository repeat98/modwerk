/* SPDX-License-Identifier: MIT
 * Reader of the ot_lfo_pmtr_dest table (events.json): audio LFO SETUP labels past
 * stock 0-29, the page PMTR count poke, the PMTR beq nop so SETUP uses WAVE's
 * descriptor-count clamp, destination pick for the stub at 0x4000d046 and the
 * store stub in lfo_pmtr_dest.s. Owned sites: dest pick 0x4000d046 (cmpi.w +
 * seq, the instructions every path reaches after the destination lea,
 * the FM take's replay included), dest store 0x4000d07a (MOP-70/71; optional
 * contribute after_store), formatter 0x4003bf64, count 0x400d38a8, encoder beq
 * 0x4003923c (MOP-34 twin: 6734->4e71).
 * The dial reaches the highest contributed index. An index of 30 or more that no
 * installed module contributes shows a neutral label and its LFO writes land in
 * a base-owned sink word: stock addresses 2*index past the track's 64-byte
 * block, so 32 and up would write into the next track's parameters. */
#include <stdint.h>
#include "loader.h"
#include "modwerk_events.h"

#define LFO_PMTR (MODWERK_OT_LFO_PMTR_DEST - RUNTIME_EVENTS)
#define STOCK_COUNT 30u
#define COUNT_ADDR 0x400d38a8u
#define BEQ_ADDR 0x4003923cu
#define BEQ_NOP 0x4e71u /* stock was 6734 beq.s ÃƒÂ¢Ã¢â‚¬Â Ã¢â‚¬â„¢ 0x40039272; fall-through 0x4003923e */
#define ROOM 16u
#define RUN_MOST 4u /* records one contribution may chain with MODWERK_LFO_PMTR_MORE */
#define MAX_INDEX 63u /* the Part keeps PMTR in a signed byte; the dial stays well inside it */

typedef struct modwerk_lfo_pmtr_dest Dest;

extern void modwerk_machine_flush_data(uint32_t at, uint32_t n);
extern uint8_t *modwerk_machine_code(uint32_t at);
extern void modwerk_machine_invalidate_code(void);

static unsigned published;

/* Stashed by resolve for the matching contrib words; store calls it once. */
modwerk_lfo_pmtr_after_store *mw_lfo_pmtr_after;

/* Caller must already hold the machine mask (tables_changed) or take it (resolve/label). */
static unsigned collect(const Dest **out, unsigned max)
{
    unsigned n = 0;
    for (uintptr_t volatile *row = modwerk_runtime_event_row[LFO_PMTR]; *row && n < max; ++row) {
        /* One contribution: a record, and the ones after it while MORE is set (a package
         * contributes once to a table). */
        const Dest *d = (const Dest *)*row;
        for (unsigned run = 0; run < RUN_MOST && n < max; ++run, ++d) {
            if (d->label && d->words && d->index >= STOCK_COUNT && d->index <= MAX_INDEX) {
                unsigned k = 0;
                while (k < n && out[k]->index != d->index) ++k;
                if (k == n) out[n++] = d; /* first record for an index wins */
            }
            if (!(d->flags & MODWERK_LFO_PMTR_MORE)) break;
        }
    }
    return n;
}

static uint32_t get32(uint32_t at)
{
    const uint8_t *p = modwerk_machine_code(at);
    return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | p[3];
}

static void put32(uint32_t at, uint32_t v)
{
    modwerk_machine_flush_data(at, 4);
    uint8_t *p = modwerk_machine_code(at);
    p[0] = (uint8_t)(v >> 24);
    p[1] = (uint8_t)(v >> 16);
    p[2] = (uint8_t)(v >> 8);
    p[3] = (uint8_t)v;
}

static uint16_t get16(uint32_t at)
{
    const uint8_t *p = modwerk_machine_code(at);
    return (uint16_t)(((uint16_t)p[0] << 8) | p[1]);
}

static void put16(uint32_t at, uint16_t v)
{
    modwerk_machine_flush_data(at, 2);
    uint8_t *p = modwerk_machine_code(at);
    p[0] = (uint8_t)(v >> 8);
    p[1] = (uint8_t)v;
}

/* Masked, after the loader rewrote table rows (same moment as machine/sequencer). */
void modwerk_lfo_pmtr_tables_changed(void)
{
    const Dest *d[ROOM];
    unsigned n = collect(d, ROOM);
    uint32_t count = STOCK_COUNT;
    for (unsigned i = 0; i < n; ++i)
        if (d[i]->index + 1u > count) count = d[i]->index + 1u; /* the dial reaches the highest index */
    if (published == (count | 1u << 16) && get32(COUNT_ADDR) == count && get16(BEQ_ADDR) == BEQ_NOP) return;
    put32(COUNT_ADDR, count);
    put16(BEQ_ADDR, BEQ_NOP); /* PMTR falls into WAVE's clamp at 0x4003923e */
    modwerk_machine_invalidate_code();
    published = count | 1u << 16;
}

/* Where an index nobody contributes stores: one word a track, never read. */
uint16_t mw_lfo_pmtr_sink[8];
static const char neutral[] = "--";

/* Halfword the LFO engine should store into for this PMTR index and track: 0 for stock
 * (0-29), a contributor's word, or the sink for an index of 30 or more nobody contributes.
 * Also stashes the record's optional after_store for mw_lfo_pmtr_store (MOP-71). */
uint16_t *mw_lfo_pmtr_resolve(unsigned index, unsigned track)
{
    mw_lfo_pmtr_after = 0;
    if (index < STOCK_COUNT || track >= 8u) return 0;
    const Dest *d[ROOM];
    uint32_t mask = modwerk_machine_mask();
    unsigned n = collect(d, ROOM);
    uint16_t *word = mw_lfo_pmtr_sink + track;
    for (unsigned i = 0; i < n; ++i)
        if (d[i]->index == index) {
            word = d[i]->words + track;
            mw_lfo_pmtr_after = d[i]->after_store;
            break;
        }
    modwerk_machine_unmask(mask);
    return word;
}

/* SETUP label for an extended PMTR index (neutral when nobody contributes it), or 0 to
 * keep stock formatting for 0-29. Stock's own label table stops at 29. */
const char *mw_lfo_pmtr_label(unsigned index)
{
    if (index < STOCK_COUNT) return 0;
    const Dest *d[ROOM];
    uint32_t mask = modwerk_machine_mask();
    unsigned n = collect(d, ROOM);
    const char *label = neutral;
    for (unsigned i = 0; i < n; ++i)
        if (d[i]->index == index) { label = d[i]->label; break; }
    modwerk_machine_unmask(mask);
    return label;
}

/* Stock's PMTR formatter fills one buffer for both SETUP lines: the name (up to four
 * characters) at buf and the group above it at buf+5. Write both, so a short label
 * never shows the previous entry's group, and never pass a label to sprintf as a
 * format. Extended destinations show no group. */
void mw_lfo_pmtr_fill(char *buf, const char *label)
{
    unsigned i = 0;
    for (; i < 4 && label[i]; ++i) buf[i] = label[i];
    buf[i] = 0;
    buf[5] = 0;
}
