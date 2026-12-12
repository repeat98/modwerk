/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Whole-record comparisons on synthetic kits, including unaligned track 16. */
#include <stdio.h>
#include <assert.h>
#include <string.h>
#define MODWERK_HOST
#define MODWERK_FX_PACKAGES
#include "../machines/digitakt-ii/elekloader/core-dt2/store.c"
#include "../machines/digitakt-ii/elekloader/base/fx-kit-edit.h"
enum { TRACKS = 16, SOUND_STRIDE = 0x450, ROW_WORDS = 15, ROW_SLOT = 1, MAIN_VALUES = 6 };
static const unsigned MAIN_CODE[] = { 1, 2, 3, 4, 5, 6 };
#include "../machines/digitakt-ii/elekloader/base/fx-startup.h"

enum { SIZE = 0x5574, PAD = 0x573e, RECORD = 0x5800, OFFSET = 512 };
static uint8_t kits[2][SIZE], file[OFFSET + 2 * RECORD], expect[sizeof file];
static uint8_t blocks[CORE_KITS][72], other[CORE_KITS][8];
static const core_kitdata_t neighbour = {{'T','E','S','T'}, 8, other, 0};
const core_kitdata_t core_fx_kitdata = {{'F','X','I','1'}, 72, blocks, 0};
const core_kitdata_t *const core_kitdata[] = { &neighbour, &core_fx_kitdata, 0 };
const core_projdata_t *const core_projdata[] = {0};
uintptr_t core_store_host[5] = {(uintptr_t)kits, SIZE, PAD, AREA, 0};
const uintptr_t volatile *mw_runtime_row(unsigned index)
{
    static const uintptr_t none[] = {0};
    (void)index;
    return none;
}

int main(void)
{
    uintptr_t startup[4] = {(uintptr_t)file, 0, OFFSET, RECORD};
    uint32_t params[7 * ROW_WORDS] = {0}, slots[69] = {0};
    uint8_t *record = file + OFFSET + RECORD;
    uint8_t *last = record + 60 + 15 * 1109;
    unsigned at = PAD + 3 + sizeof other[1];
    put32(file, 0xbeefbace);
    put32(file + 4, 5);
    put32(record, 0xbeefbace);
    put32(record + 4, 4);
    put32(record + PAD - 4, 0xbacef00c);
    put32(last, 0xbeefbace);
    put32(last + 4, 3);
    memset(record + PAD + AREA, 0x5a, 48);
    for (unsigned i = 0; i < MAIN_VALUES; ++i) {
        params[MAIN_CODE[i] * ROW_WORDS + ROW_SLOT] = i + 2;
        slots[i + 2] = 77 - i;
        kits[1][0x48 + 15 * SOUND_STRIDE + 2 * (i + 2)] = (uint8_t)(60 + i);
        kits[1][0x49 + 15 * SOUND_STRIDE + 2 * (i + 2)] = 128;
    }

    /* A send-only edit initializes a blank block without touching a sound. */
    memset(blocks[1], 23, 72);
    memcpy(expect, file, sizeof file);
    uint8_t *want = expect + OFFSET + RECORD;
    want[PAD] = MARK;
    want[PAD + 1] = (uint8_t)(layout() >> 8);
    want[PAD + 2] = (uint8_t)layout();
    memcpy(want + at, blocks[1], 72);
    fx_startup_edit(1, TRACKS, kits[1], startup, params, slots);
    assert(!memcmp(file, expect, sizeof file));

    /* A different linked block and a temporarily missing runtime record survive. */
    memset(record + PAD + 3, 0x90, 8);
    memcpy(record + at + 72, "TEST\003abc", 8);
    memcpy(expect, file, sizeof file);
    memset(blocks[1], 0, 72);
    fx_startup_edit(1, 15, kits[0], startup, params, slots);
    fx_startup_edit(-1, 15, kits[1], startup, params, slots);
    fx_startup_edit(1, 0, kits[1], startup, params, slots); /* invalid sound */
    assert(!memcmp(file, expect, sizeof file));
    fx_startup_edit(1, 15, kits[1], startup, params, slots);
    memset(want + at, 0, 72);
    for (unsigned i = 0; i < MAIN_VALUES; ++i) {
        uint8_t *p = want + 60 + 15 * 1109 + 28 + 2 * (77 - i);
        p[0] = (uint8_t)(60 + i);
        p[1] = 128;
    }
    assert(!memcmp(file, expect, sizeof file));
    core_kitdata_load(kits[1], record);
    assert(!blocks[1][0] && other[1][0] == 0x90);

    /* A conflicting layout must not receive half of an edit. */
    record[PAD + 2] ^= 1;
    memcpy(expect, file, sizeof file);
    memset(blocks[1], 11, 72);
    memset(kits[1], 0, SIZE);
    fx_startup_edit(1, 15, kits[1], startup, params, slots);
    assert(!memcmp(file, expect, sizeof file) && core_store_conflicts == 1);
    puts("ok");
    return 0;
}
