/* SPDX-License-Identifier: GPL-3.0-or-later
 * A memory canary for the Digitakt II's development base: it fills 256 KiB of its own bss (in the runtime pool) and
 * the free gap below staging (0x47e8b000-0x47e90000, OS 1.17) with a pattern, then checks 4 KiB a tick. The test
 * value (dt2_link.py ident) is bad words << 16 | finished passes: play the unit with it live and the high half must
 * stay 0, or stock writes where the base keeps modules. Undo or a removal ends it.
 *
 *   python3 -B sdk/runtime/loader/build.py sdk/machines/digitakt-ii/examples/canary.c -o canary.mwrm
 */
#include "modwerk_module.h"

#define POOL_WORDS (256 * 1024 / 4)
#define GAP ((volatile uint32_t *)0x4fe8b000u) /* 0x47e8b000 through the uncached alias */
#define GAP_WORDS ((0x47e90000u - 0x47e8b000u) / 4)
#define SLICE (4096 / 4)

static uint32_t pool[POOL_WORDS];
static uint32_t at, bad, passes, filled;

static uint32_t pattern(uint32_t i) { return 0x6d770000u ^ (i * 2654435761u); }

static volatile uint32_t *word(uint32_t i) { return i < POOL_WORDS ? (volatile uint32_t *)&pool[i] : &GAP[i - POOL_WORDS]; }

void module_tick(struct modwerk_runtime_api *api)
{
    for (uint32_t n = 0; n < SLICE; ++n, ++at) {
        if (at == POOL_WORDS + GAP_WORDS)
            at = 0, filled = 1, ++passes;
        if (!filled)
            *word(at) = pattern(at);
        else if (*word(at) != pattern(at) && bad < 0xffff)
            ++bad, *word(at) = pattern(at);
    }
    api->value = bad << 16 | (passes & 0xffff);
}
