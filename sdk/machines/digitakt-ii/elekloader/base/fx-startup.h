/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_DT2_FX_STARTUP_H
#define MODWERK_DT2_FX_STARTUP_H
#include "digitakt-mk2/core.h"

extern int core_kitdata_edit(uint8_t *record, int kit, const void *live, const core_kitdata_t *data);
extern const core_kitdata_t core_fx_kitdata;

/* OS 1.17 keeps a serialized working copy alongside the live sounds. A native
 * turn updates both. A choice bypasses that turn, and a send or setup edit
 * changes only FXI1. No project save or card operation belongs in this path.
 * A serialized sound is 1109 bytes, so every other track is unaligned. */
static int fx_record_version(const uint8_t *p, uint8_t version)
{
    return p[0] == 0xbe && p[1] == 0xef && p[2] == 0xba && p[3] == 0xce &&
           !p[4] && !p[5] && !p[6] && p[7] == version;
}

static void fx_startup_edit(int kit, unsigned track, const uint8_t *live, const uintptr_t layout[4],
                            const uint32_t *params, const uint32_t *stored_slots)
{
    uint8_t *file = (uint8_t *)layout[0];
    if (!file || kit < 0 || kit >= CORE_KITS || !fx_record_version(file, 5)) return;
    uint8_t *record = file + layout[2] + (unsigned)kit * layout[3];
    uint8_t *target[MAIN_VALUES];
    const uint8_t *source[MAIN_VALUES];
    if (track < TRACKS) {
        uint8_t *sound = record + 0x3c + 1109u * track;
        if (!fx_record_version(sound, 3)) return;
        for (unsigned i = 0; i < MAIN_VALUES; ++i) {
            unsigned slot = params[MAIN_CODE[i] * ROW_WORDS + ROW_SLOT];
            if (slot >= 69 || stored_slots[slot] >= 90) return;
            target[i] = sound + 0x1c + 2 * stored_slots[slot];
            source[i] = live + 0x34 + SOUND_STRIDE * track + 0x14 + 2 * slot;
        }
    }
    if (!core_kitdata_edit(record, kit, live, &core_fx_kitdata) || track >= TRACKS) return;
    for (unsigned i = 0; i < MAIN_VALUES; ++i) {
        target[i][0] = source[i][0];
        target[i][1] = source[i][1];
    }
}
#endif
