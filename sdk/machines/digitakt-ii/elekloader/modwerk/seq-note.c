/* SPDX-License-Identifier: GPL-2.0-or-later */
#include "seq-note.h"
#include "runtime-rows.h"

uint32_t core_seq_note_pitch(const struct dt2_seq_note_context *context, uint32_t pitch)
{
    if (pitch > 127) {
        return pitch;
    }

    for (unsigned int i = 0; i < DT2_SEQ_NOTE_HANDLERS && ev_seq_note[i]; ++i) {
        const int32_t result = ev_seq_note[i](context, pitch);
        if ((uint32_t)result <= 127) {
            pitch = (uint32_t)result;
        }
    }
    for (const uintptr_t volatile *row = mw_runtime_row(MW_ROW_SEQ_NOTE); *row; ++row) {
        const int32_t result = ((dt2_seq_note_handler)*row)(context, pitch);
        if ((uint32_t)result <= 127) {
            pitch = (uint32_t)result;
        }
    }

    return pitch;
}
