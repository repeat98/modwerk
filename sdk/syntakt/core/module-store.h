/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_SYNTAKT_MODULE_STORE_H
#define MODWERK_SYNTAKT_MODULE_STORE_H
#include "plusdrive.h"

/* Owned by the same serialized engine task as the shared loader. The board
 * supplies three disjoint workspaces from RAM it owns and a fresh boot nonce.
 * The two saved-set workspaces have the same size and exchange roles at Keep. */
struct mw_syntakt_module_memory {
    uint8_t *upload, *kept, *candidate;
    uint32_t upload_capacity, set_capacity;
};
struct mw_syntakt_module_store {
    struct mu_context upload;
    const struct mw_plusdrive_io *io;
    uint8_t *kept, *candidate;
    uint32_t set_capacity, kept_length, candidate_length, kept_generation, written_generation;
    uint8_t loaded, restore_pending, keep_pending;
};

int mw_syntakt_modules_init(struct mw_syntakt_module_store *, const struct mw_plusdrive_io *,
    const struct mw_syntakt_module_memory *, const uint8_t *base, const uint8_t *session);
/* Engine startup after eMMC initialization, before accepting any upload. Retry
 * if storage cannot be read or a failed admission has yet to roll back. */
enum mw_plusdrive_result mw_syntakt_modules_boot(struct mw_syntakt_module_store *);
/* One complete assembled MWUP request, in task context. No stock or board
 * SysEx handler is called here. The board also owns disconnect detection. */
uint32_t mw_syntakt_modules_request(struct mw_syntakt_module_store *,
    const uint8_t *, uint32_t length, uint8_t *response, uint32_t capacity);
#endif
