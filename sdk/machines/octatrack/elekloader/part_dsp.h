/* SPDX-License-Identifier: GPL-3.0-or-later
 * Included after dsp.c. Unlike allocator prepare, this cannot evict voices,
 * move a slot or change the publication in progress. */
#include "part_voice.h"

/* Match dl_allocator_prepare before attributing a price to the slot. */
static const char *part_fx_fault(unsigned id, unsigned slot)
{
    if (id >= MODWERK_FX_IDS || (fx_in(modwerk_fx_modules, id) && !owner[id])) return "MISSING FX";
    const struct dl_package *pkg = &dl_catalog[id];
    return !pkg->qualified || !(pkg->slots & (slot < 8 ? 1u : 2u)) ||
           (!pkg->resident && (!pkg->words || !pkg->alignment ||
                               (pkg->alignment & (pkg->alignment - 1u)))) ? "INVALID FX" : 0;
}

/* What a Part's effects and voices take on each core. A missing effect takes
 * nothing: its id is past the tables, or its catalog row is the null stub. */
static void part_dsp_bill(const uint8_t target[16], const struct mw_candidate_voice *v, uint32_t cycles[2], uint32_t words[2])
{
    uint32_t least[16];
    floors(target, least);
    for (unsigned i = 0; i < 16; ++i) {
        uint32_t pending = dl_slot_cycles(i);
        if (pending > least[i]) least[i] = pending;
    }
    for (unsigned c = 0; c < 2; ++c) {
        uint32_t fx = 0, voices = 0;
        fx_set seen = {{0}};
        words[c] = 0;
        for (unsigned i = 0; i < 16; ++i) if (source_core(i & 7u) == c) {
            unsigned id = target[i];
            uint32_t price = id < MODWERK_FX_IDS ? dl_catalog[id].cycles : 0u;
            fx += price > least[i] ? price : least[i];
            if (id < MODWERK_FX_IDS && !fx_in(seen, id)) {
                seen = fx_with(seen, id);
                if (!dl_catalog[id].resident) words[c] += dl_catalog[id].words;
            }
        }
        for (unsigned t = 0; t < 8; ++t) if (source_core(t) == c && v[t].module) {
            unsigned first = 1;
            for (unsigned k = 0; k < t; ++k)
                if (source_core(k) == c && v[k].module == v[t].module) first = 0;
            voices += charged(v[t].voice, v[t].kind) + (first ? charged(v[t].engine, v[t].kind) : 0u);
        }
        uint32_t bank = bank_booking(least, c);
        cycles[c] = (bank > fx ? bank : fx) + voices;
    }
}

/* `was` and `held`: the Part as it is. Refuse only what the paste makes worse. */
const char *mw_part_dsp(const volatile uint8_t *was, const struct mw_candidate_voice *held,
                        const volatile uint8_t *ids, const struct mw_candidate_voice *v)
{
    uint8_t now[16], target[16];
    uint32_t had[2], had_words[2], cycles[2], words[2];
    if (source_frozen) return "DSP BUSY";
    for (unsigned i = 0; i < 16; ++i) {
        now[i] = was[i], target[i] = ids[i];
        const char *fault = part_fx_fault(target[i], i);
        if (fault && target[i] != now[i]) return fault;
    }
    for (unsigned t = 0; t < 8; ++t)
        if (v[t].module && (!v[t].kind || v[t].kind > RUNTIME_HARDWARE || v[t].voice > 65535 || v[t].engine > 65535))
            return "NO DSP PRICE";
    part_dsp_bill(now, held, had, had_words);
    part_dsp_bill(target, v, cycles, words);
    for (unsigned c = 0; c < 2; ++c) {
        if (words[c] > modwerk_dsp_arena[c] && words[c] > had_words[c]) return "DSP MEMORY FULL";
        if (cycles[c] > (c ? MODWERK_DSP_ALLOWANCE1 : MODWERK_DSP_ALLOWANCE0) && cycles[c] > had[c])
            return c ? "DSP 1 FULL" : "DSP 0 FULL";
    }
    return 0;
}
