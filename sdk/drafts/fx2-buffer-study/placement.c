/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Native fixture only. Exercise the generated buffer planner and real extent policy. */
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include "buffers.h"
#include "controller_policy.h"
#include "stock_hook_resources.h"
#include "dsp_ledger.h"
#include "fixture.h"

enum { effect = 33 };
static unsigned held, moved, declared = RING;

const unsigned char *modwerk_controller_effect_package(unsigned id, unsigned *words)
{
    *words = declared;
    return id == effect ? digest : NULL;
}

int modwerk_dsp_buffer_permitted(unsigned core, unsigned kind, unsigned block, unsigned id)
{
    struct mw_hook_buffer_claim claim;
    if (!modwerk_stock_hook_buffer_policy(core, id, &claim))
        claim = mw_hook_default_claim(kind, 0);
    else if (kind && block == 2 && moved)
        /* Substitute the proposed X ranges for the fixed head check in this process only. */
        claim.head_safe = mw_hook_buffer_clear_of(core, kind, block, &claim, proposed, 2);
    return mw_hook_buffer_permitted_held(held, core, kind, block, &claim);
}

static void trial(unsigned core, unsigned map)
{
    struct dl_buffers b;
    uint8_t live[16] = {0}, ids[16] = {0}, reads[MODWERK_FX_IDS] = {0};
    unsigned first = core ? 8 : 12, limit = 3 + moved - map, used = 0;
    dl_buffers_init(&b, map);
    reads[effect] = 1;
    for (unsigned i = 0; i < limit; ++i) {
        ids[first + i] = effect;
        assert(dl_buffers_prepare(&b, live, ids, reads) == DL_BUF_OK);
        unsigned block = b.target[first + i];
        assert(block < 4 && !(used & (1u << block)));
        used |= 1u << block;
        uint32_t value;
        int next;
        while ((next = dl_buffers_next(&b, &value)) >= 0)
            dl_buffers_written(&b, (unsigned)next);
        dl_buffers_retire(&b);
        memcpy(live, ids, sizeof live);
    }
    assert(used == (15u ^ (map ? 2u : 0u) ^ (moved ? 0u : 4u)));
    if (limit < 4) {
        ids[first + limit] = effect;
        assert(dl_buffers_prepare(&b, live, ids, reads) == DL_BUF_MEMORY && !b.open);
    }
}

int main(void)
{
    const unsigned masks[] = {0, MW_DSP_KEYBUS, MW_DSP_SIDECHAIN};
    for (unsigned core = 0; core < 2; ++core) {
        struct mw_hook_buffer_claim claim;
        assert(modwerk_stock_hook_buffer_policy(core, effect, &claim));
        assert(claim.complete && claim.words == RING && !claim.head_safe);
        assert(!mw_hook_buffer_clear_of(core, 1, 2, &claim, original, 2));
        for (unsigned block = 0; block < 4; ++block)
            assert(mw_hook_buffer_clear_of(core, 1, block, &claim, proposed, 2));
        for (unsigned i = 0; i < sizeof masks / sizeof masks[0]; ++i) {
            held = masks[i];
            for (moved = 0; moved < 2; ++moved)
                for (unsigned map = 0; map < 2; ++map)
                    trial(core, map);
        }
        moved = 1;
        held = 0;
        digest[0] ^= 1;
        assert(!modwerk_dsp_buffer_permitted(core, 1, 2, effect));
        digest[0] ^= 1;
        declared++;
        assert(!modwerk_dsp_buffer_permitted(core, 1, 2, effect));
        declared--;
    }
    /* A single request for all eight FX2 slots with both halves reserved for Sidechain. */
    struct dl_buffers b;
    uint8_t live[16] = {0}, ids[16] = {0}, reads[MODWERK_FX_IDS] = {0};
    dl_buffers_init(&b, 0);
    held = MW_DSP_SIDECHAIN;
    memset(ids + 8, effect, 8);
    reads[effect] = 1;
    moved = 0;
    assert(dl_buffers_prepare(&b, live, ids, reads) == DL_BUF_MEMORY && !b.open);
    moved = 1;
    assert(dl_buffers_prepare(&b, live, ids, reads) == DL_BUF_OK);
    for (unsigned i = 8; i < 16; ++i)
        assert(b.target[i] == i % 4);
    puts("Buffer planner on both cores with no held feature, key bus and Sidechain passed");
    puts("Current -> proposed per core, normal map 3 -> 4, reserved block 1 map 2 -> 3");
}
