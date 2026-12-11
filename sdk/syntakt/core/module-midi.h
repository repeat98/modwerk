/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_SYNTAKT_MODULE_MIDI_H
#define MODWERK_SYNTAKT_MODULE_MIDI_H
#include "module-store.h"
#include "../../runtime/upload/wire.h"

#define MW_SYNTAKT_UP_PART 0x31u
#define MW_SYNTAKT_UP_RUN 0x32u
#define MW_SYNTAKT_PART_BYTES 96u
#define MW_SYNTAKT_UPLOAD_REPLY (MU_WIRE_RESPONSE + (MU_WIRE_RESPONSE + 6u) / 7u)
enum mw_syntakt_upload_status {
    MW_SYNTAKT_UPLOAD_OK = 0,
    MW_SYNTAKT_UPLOAD_BAD = 2,
    MW_SYNTAKT_UPLOAD_BUSY = 3,
    MW_SYNTAKT_UPLOAD_RANGE = 4
};
struct mw_syntakt_module_midi {
    uint8_t frame[MU_WIRE_MAX];
    uint32_t used;
};
/* Rytm/Model:Cycles UP_PART and UP_RUN payloads. The board owns the outer
 * MWL envelope, the one-request queue and reply submission. Call on the
 * same engine task as the loader, with the assembler zeroed at startup. */
enum mw_syntakt_upload_status mw_syntakt_module_command(struct mw_syntakt_module_store *,
    struct mw_syntakt_module_midi *, unsigned command, const uint8_t *payload, uint32_t length,
    uint8_t *reply, uint32_t capacity, uint32_t *reply_bytes);
#endif
