/* SPDX-License-Identifier: GPL-3.0-or-later
 * OS 1.42 eMMC bindings from the Synfact storage research. The normal Syntakt
 * development build does not install a loader or call into this adapter yet. */
#include "plusdrive.h"

extern volatile uint32_t mw_stock_mmc_ready, mw_stock_mmc_sectors;
extern int mw_stock_mmc_read(uint32_t lba, uint32_t bytes, void *destination);
extern int mw_stock_mmc_write(uint32_t lba, uint32_t bytes, const void *source);

static uint32_t sectors(void *user)
{
    (void)user;
    return mw_stock_mmc_ready ? mw_stock_mmc_sectors : 0;
}

static int allowed(void *user, uint32_t lba, const void *sector)
{
    uint32_t count = sectors(user);
    return count >= MW_PLUSDRIVE_END_LBA && count != UINT32_MAX &&
        lba >= MW_PLUSDRIVE_FIRST_LBA && lba < MW_PLUSDRIVE_END_LBA &&
        sector && (uintptr_t)sector % 16u == 0;
}

static int read_sector(void *user, uint32_t lba, uint8_t *sector)
{
    if (!allowed(user, lba, sector)) return -1;
    return mw_stock_mmc_read(lba, MW_PLUSDRIVE_SECTOR, sector);
}

static int write_sector(void *user, uint32_t lba, const uint8_t *sector)
{
    if (!allowed(user, lba, sector)) return -1;
    return mw_stock_mmc_write(lba, MW_PLUSDRIVE_SECTOR, sector);
}

const struct mw_plusdrive_io mw_syntakt_plusdrive = {
    .sectors = sectors, .read = read_sector, .write = write_sector
};
