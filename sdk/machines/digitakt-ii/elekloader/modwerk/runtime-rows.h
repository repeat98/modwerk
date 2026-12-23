/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef MODWERK_DT2_RUNTIME_ROWS_H
#define MODWERK_DT2_RUNTIME_ROWS_H
#include <stdint.h>
/* The runtime loader's rows for the tables of sdk/machines/digitakt-ii/events.json: each live runtime package's handler
 * or record, in (order, module id) order, ended by 0. The base walks one after the list linked into the build (the
 * flashed modules'). base/runtime-rows.c checks these indices against the generated runtime_events.h. */
enum {
    MW_ROW_SETTINGS = 4,
    MW_ROW_SEQ_NOTE = 5,
    MW_ROW_SEQ_AUDIO_PHRASE = 6,
    MW_ROW_PROJECT_ARCHIVE = 7,
    MW_ROW_KITDATA = 8,
    MW_ROW_GENERATION_MIRROR = 10,
    /* Provisional: 11 is claimed on the board for a shared LED frame; these move up when it lands. */
    MW_ROW_SEQ_MIDI_PHRASE = 11,
    MW_ROW_MIDI_KEY_NOTE = 12,
};
const uintptr_t volatile *mw_runtime_row(unsigned index);
#endif
