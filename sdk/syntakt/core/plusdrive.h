/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_SYNTAKT_PLUSDRIVE_H
#define MODWERK_SYNTAKT_PLUSDRIVE_H
#include "../../runtime/upload/upload.h"

#define MW_PLUSDRIVE_SECTOR 512u
#define MW_PLUSDRIVE_FIRST_LBA (0x02400000u / MW_PLUSDRIVE_SECTOR)
#define MW_PLUSDRIVE_SLOT_SECTORS (0x00800000u / MW_PLUSDRIVE_SECTOR)
#define MW_PLUSDRIVE_END_LBA (MW_PLUSDRIVE_FIRST_LBA + 2u * MW_PLUSDRIVE_SLOT_SECTORS)
#define MW_PLUSDRIVE_SET_CAPACITY (MU_MAX_BYTES + 4096u)
#define MWST_HEADER 84u
#define MWST_MAGIC 0x4d575354u

/* The engine task serializes all access. Buffers passed to the device are
 * sector-sized and 16-byte aligned. I/O returns 0 on success. A write must
 * complete in order, and return only when it is safe to publish the next sector. */
struct mw_plusdrive_io {
    void *user;
    uint32_t (*sectors)(void *);
    int (*read)(void *, uint32_t lba, uint8_t *);
    int (*write)(void *, uint32_t lba, const uint8_t *);
};
/* OS 1.42 bindings. Call from the serialized loader task after eMMC
 * initialization, with interrupts enabled. The stock calls take their lock. */
extern const struct mw_plusdrive_io mw_syntakt_plusdrive;

enum mw_plusdrive_result {
    MW_PLUSDRIVE_OK,
    MW_PLUSDRIVE_EMPTY,
    MW_PLUSDRIVE_IO,
    MW_PLUSDRIVE_INVALID,
    MW_PLUSDRIVE_LIMIT,
    MW_PLUSDRIVE_STALE,
    MW_PLUSDRIVE_UNCERTAIN,
    MW_PLUSDRIVE_RECOVERY
};

/* Keep takes the exact used bytes of a device-built MWST v1 and the live
 * trial's MWS1 digest. The writer assigns the on-disk generation. Pass the
 * verified generation restored or kept by this base, or zero for no baseline.
 * UNCERTAIN means a commit sector may be durable. Retry the same trial. */
enum mw_plusdrive_result mw_plusdrive_keep(
    const struct mw_plusdrive_io *, const uint8_t base[MU_DIGEST_BYTES],
    uint32_t baseline, const uint8_t trial[MU_DIGEST_BYTES],
    const uint8_t *set, uint32_t length, uint32_t *generation);

/* The caller owns set[] and provides an atomic admission callback. A positive
 * result accepts, zero leaves the loader unchanged and tries the other slot,
 * and a negative result stops every further attempt pending loader recovery.
 * Only a successful operation writes the output generation. */
enum mw_plusdrive_result mw_plusdrive_restore(
    const struct mw_plusdrive_io *, const uint8_t base[MU_DIGEST_BYTES],
    uint8_t *set, uint32_t capacity,
    int (*admit)(void *, const uint8_t *, uint32_t), void *context, uint32_t *generation);
#endif
