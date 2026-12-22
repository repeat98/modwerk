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
        uint32_t fx = 0, voices = 0, words = 0;
        fx_set seen = {{0}};
        for (unsigned i = 0; i < 16; ++i) if (source_core(i & 7u) == c) {
            unsigned id = target[i];
            uint32_t price = dl_catalog[id].cycles;
            fx += price > least[i] ? price : least[i];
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
        uint32_t bank = bank_booking(least, c);
        if ((bank > fx ? bank : fx) + voices > (c ? MODWERK_DSP_ALLOWANCE1 : MODWERK_DSP_ALLOWANCE0))
            return c ? "DSP 1 FULL" : "DSP 0 FULL";
    }
    return 0;
}
