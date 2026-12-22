/* SPDX-License-Identifier: GPL-3.0-or-later
 * Included after dsp.c. Unlike allocator prepare, this cannot evict voices,
 * move a slot or change the publication in progress. */
#include "part_voice.h"

const char *mw_part_dsp(const volatile uint8_t *ids, const struct mw_candidate_voice *v)
{
    uint8_t target[16];
    uint32_t least[16];
    if (source_frozen) return "DSP BUSY";
    for (unsigned i = 0; i < 16; ++i) {
        unsigned id = target[i] = ids[i];
        if (id >= MODWERK_FX_IDS || (fx_in(modwerk_fx_modules, id) && !owner[id])) return "MISSING FX";
        /* Match dl_allocator_prepare before attributing a price to the slot. */
        const struct dl_package *pkg = &dl_catalog[id];
        if (!pkg->qualified || !(pkg->slots & (i < 8 ? 1u : 2u)) ||
            (!pkg->resident && (!pkg->words || !pkg->alignment ||
                                (pkg->alignment & (pkg->alignment - 1u))))) return "INVALID FX";
    }
    floors(target, least);
    for (unsigned i = 0; i < 16; ++i) {
        uint32_t pending = dl_slot_cycles(i);
        if (pending > least[i]) least[i] = pending;
    }
    for (unsigned c = 0; c < 2; ++c) {
        uint32_t voices = 0, words = 0;
        fx_set seen = {{0}};
        for (unsigned i = 0; i < 16; ++i) if (source_core(i & 7u) == c) {
            unsigned id = target[i];
            if (!fx_in(seen, id)) {
                seen = fx_with(seen, id);
                if (!dl_catalog[id].resident) words += dl_catalog[id].words;
            }
        }
        if (words > modwerk_dsp_arena[c]) return "DSP MEMORY FULL";
        for (unsigned t = 0; t < 8; ++t) if (source_core(t) == c && v[t].module) {
            if (!v[t].kind || v[t].kind > RUNTIME_HARDWARE || v[t].voice > 65535 || v[t].engine > 65535)
                return "NO DSP PRICE";
            unsigned first = 1;
            for (unsigned k = 0; k < t; ++k)
                if (source_core(k) == c && v[k].module == v[t].module) first = 0;
            voices += charged(v[t].voice, v[t].kind) + (first ? charged(v[t].engine, v[t].kind) : 0u);
        }
        uint32_t total = would_book(target, least, c) + voices;
        /* as a pick: the allowance for the pasted set, or no more than the core books now; the bank's Parts the loaded room */
        if (total > loaded_room[c] || (set_booking(target, least, c) + voices > pick_room[c] && total > slot_booking(c) + modwerk_dsp_source_charge(c)))
            return c ? "DSP T1-4 FULL" : "DSP T5-8 FULL";
    }
    return 0;
}
