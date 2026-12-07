/* SPDX-License-Identifier: MIT
 * Admission of packages that contribute a machine to the base's ot_machines table (events.json): independent
 * modules, no group. Board glue, called from modwerk_machine_metadata_admit with the stable machine lock held.
 *
 * A machine leaves when the outgoing package contributes it and the incoming one contributes no machine with its
 * signature. Before its image can retire: (1) no reviewed stock UI root names its image (machine_ui_lifetime), and
 * (2) no Part copy keeps a track of it, unless the base has a retirement for its signature, which converts those
 * tracks: PREPARE asks its check (CLEAR or PLANNED admits), SWITCH its retire (only CLEAR retires). A machine
 * without one is refused while any Part copy holds its signature. Anything unknown refuses. */
#include "machine_contributors.h"
#include "machine_lifetime.h"
#include "machine_parts.h"
#if RUNTIME_SITE_EVENTS
#include "modwerk_events.h"
#endif
#define RECORD 80u
#ifndef MW_IMAGE_ADDRESS /* test_machine_contributors.c maps its host images onto unit addresses */
#define MW_IMAGE_ADDRESS(p) ((uint32_t)(uintptr_t)(p))
#endif

/* Retirements the base carries, by signature. Analog BD's converts its tracks to FLEX in every known Part copy
 * (analog-bd-parts/analog_bd_part_board.c); a base without it keeps these defaults (-1: no retirement), so a leaving
 * Analog BD is refused while a Part holds it, as any machine. */
int mw_ab_board_check(void), mw_ab_board_retire(void);
#ifndef MW_NO_DEFAULTS
__attribute__((weak)) int mw_ab_board_check(void) { return -1; }
__attribute__((weak)) int mw_ab_board_retire(void) { return -1; }
#endif
static const struct machine_retirement retirements[] = {
    {{'A', 'B'}, 1, 1, mw_ab_board_check, mw_ab_board_retire},
};

const uint8_t *machine_contribution(const struct runtime_dsp *d)
{
#if RUNTIME_SITE_EVENTS
    if (!d || !d->present || !d->image) return 0;
    uint32_t at = d->hook_offset[MODWERK_OT_MACHINES];
    if (at == RUNTIME_NONE || at > d->image_bytes || d->image_bytes - at < RECORD) return 0;
    return d->image + at;
#else
    (void)d; return 0;
#endif
}
#if RUNTIME_SITE_EVENTS
static uint32_t machine_word(const uint8_t *p)
{ return (uint32_t)p[0] << 24 | (uint32_t)p[1] << 16 | (uint32_t)p[2] << 8 | p[3]; }
static int machine_extent(const struct runtime_dsp *d, uint32_t at, uint32_t bytes)
{ return d->image && !(at & 1u) && at <= d->image_bytes && bytes <= d->image_bytes - at; }
#endif
int machine_contributor_validate(const struct runtime_dsp *d, unsigned operation)
{
#if RUNTIME_SITE_EVENTS
    if (!d || !d->present) return RUNTIME_OK;
    uint32_t m = d->hook_offset[MODWERK_OT_MACHINES], s = d->hook_offset[MODWERK_OT_MACHINE_STARTS];
    if (m == RUNTIME_NONE) return s == RUNTIME_NONE ? RUNTIME_OK : RUNTIME_MALFORMED;
    if (!machine_extent(d, m, RECORD)) return RUNTIME_MALFORMED;
    const uint8_t *record = d->image + m;
    if (machine_word(record) != MODWERK_MACHINE_ABI || record[6] > record[7]) return RUNTIME_MALFORMED;
    uint32_t flags = machine_word(record + 12);
    uint32_t bytes = RECORD + ((flags & MODWERK_MACHINE_SETUP_PAGE) ? 8u : 0u);
    if (!machine_extent(d, m, bytes)) return RUNTIME_MALFORMED;
    int needs_start = !!(flags & MODWERK_MACHINE_START);
    if ((flags & MODWERK_MACHINE_NATIVE_FLEX) && !needs_start) return RUNTIME_MALFORMED;
    if (!needs_start) return s == RUNTIME_NONE ? RUNTIME_OK : RUNTIME_MALFORMED;
    if (s == RUNTIME_NONE || !machine_extent(d, s, 16u) || (m < s + 16u && s < m + bytes))
        return RUNTIME_MALFORMED;
    const uint8_t *start = d->image + s;
    if (machine_word(start) != MODWERK_MACHINE_START_ABI || machine_word(start + 4) != 16u)
        return RUNTIME_MALFORMED;
    /* Metadata PREPARE runs before allocation/relocation. Image validation and SWITCH check relocated words;
     * missing/wrong relocation refuses before publication, even if PREPARE admitted the encoded offsets. */
    uint32_t base = operation == RUNTIME_METADATA_PREPARE ? 0u : MW_IMAGE_ADDRESS(d->image);
    if (operation != RUNTIME_METADATA_PREPARE && operation != RUNTIME_METADATA_SWITCH) return RUNTIME_MALFORMED;
    if (flags & MODWERK_MACHINE_NATIVE_FLEX) {
        uint32_t render = machine_word(record + 64);
        /* Offset zero can be a function entry at PREPARE; at SWITCH only a
         * relocated same-image callback qualifies, never a null stock fallback. */
        if (render < base || (render & 1u) || render - base >= d->image_bytes) return RUNTIME_MALFORMED;
    }
    uint32_t owner = machine_word(start + 8), call = machine_word(start + 12);
    if (m > UINT32_MAX - base || owner != base + m || call < base || (call & 1u) || call - base >= d->image_bytes)
        return RUNTIME_MALFORMED;
#else
    (void)d; (void)operation;
#endif
    return RUNTIME_OK;
}
static int same_machine(const uint8_t *a, const uint8_t *b) { return a && b && a[4] == b[4] && a[5] == b[5]; }
const struct machine_retirement *machine_retirement(const uint8_t *record)
{
    for (unsigned i = 0; record && i < sizeof retirements / sizeof *retirements; ++i)
        if (record[4] == retirements[i].sig[0] && record[5] == retirements[i].sig[1] && record[6] >= retirements[i].lo &&
            record[7] <= retirements[i].hi && retirements[i].check() >= 0) return &retirements[i];
    return 0;
}
struct reader { machine_memory_read read; void *context; };
static int part_read(void *opaque, uint32_t at, uint8_t *out, unsigned n)
{ struct reader *r = opaque; return r->read(r->context, at, out, n); }
unsigned machine_contributor_held(const uint8_t *old, const struct runtime_dsp *from, machine_memory_read read_ui,
                                  machine_memory_read read_part, void *context, uint32_t bank, unsigned operation, uint8_t where[8])
{
    unsigned held = 0;
    if (from->image_bytes && machine_ui_lifetime(read_ui, context, MW_IMAGE_ADDRESS(from->image),
                                                 MW_IMAGE_ADDRESS(from->image) + from->image_bytes) != MACHINE_CLEAR) {
        held |= MACHINE_HELD_PAGE;
        if (!where) return held;
    }
    const struct machine_retirement *r = machine_retirement(old);
    if (r) {
        int result = operation == RUNTIME_METADATA_SWITCH ? r->retire() : r->check();
        if (result != MACHINE_RETIRE_CLEAR && !(operation != RUNTIME_METADATA_SWITCH && result == MACHINE_RETIRE_PLANNED))
            held |= MACHINE_HELD_UNPLACED;
    } else {
        struct reader reader = {read_part, context};
        int result = machine_part_signature_where(part_read, &reader, bank, old + 4, old[6], old[7], where);
        if (result == MACHINE_PART_RETAINED && where) held |= MACHINE_HELD_PARTS;
        else if (result != MACHINE_PART_CLEAR) held |= MACHINE_HELD_UNPLACED;
    }
    return held;
}
int machine_contributor_admission(const struct runtime_dsp *from, struct runtime_dsp *to,
                                  machine_memory_read read_ui, machine_memory_read read_part, void *context, uint32_t bank, unsigned operation)
{
    const uint8_t *old = machine_contribution(from), *next = machine_contribution(to);
    if (old && !same_machine(old, next) && machine_contributor_held(old, from, read_ui, read_part, context, bank, operation, 0))
        return RUNTIME_IN_USE;
    /* Stock UI roots may name a contributed machine's code or data (its pages, drawers, browser handlers). */
    if (to && to->present && next) to->foreign_roots = 1;
    return RUNTIME_OK;
}
