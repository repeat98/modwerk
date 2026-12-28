/* SPDX-License-Identifier: GPL-2.0-or-later */
/* setstore.c's +Drive: OS 1.17's own file calls, read from the stock code (addresses from base.json's cflags).
 * Each takes the filesystem's mutex itself and blocks, so they run from the UI task (also the init task for the boot choice after mount), never an interrupt, and
 * never under a lock of ours on that mutex (it does not count). Every one returns -1 for any failure.
 *   open(path, mode, handle[4])  mode "w" creates in an existing folder; an existing file opens at 0 and is NOT
 *                                truncated (stock deletes it first, and so does setstore.c's writable())
 *   read(buf, n, handle), write(buf, n, handle), close(handle), unlink(path), mkdir(path)
 *   opendir(path, d[4])          0 when path is a folder; holds nothing open
 *   free blocks()                32 KB blocks free: the allocator's own count, read from its bitmap
 * The mounted word is 0 while the +Drive is not mounted (at start, during FORMAT). Writes go straight to storage
 * (no cache to flush), but a storage error after allocation is dropped, so setstore.c reads every write back. */
#include <stdint.h>
#include "setstore.h"

int modwerk_machine_stopped(void);  /* runtime.c */

#define CALL(at, type) ((type)(uintptr_t)(at))
#define MOUNTED (*(volatile const uint32_t *)FS_MOUNTED_AT)

int mw_fs_ready(void) { return MOUNTED && modwerk_machine_stopped(); }

/* A folder at path. */
static int folder_at(const char *path)
{
    uint32_t d[4];
    return CALL(FS_OPENDIR_AT, int (*)(const char *, uint32_t *))(path, d) == 0;
}

/* A read that fails on a mounted +Drive is a missing file: stock's -1 says no more (a protected or broken entry, which
 * Modwerk never makes, reads the same). setstore.c then writes only where its guard allows. */
int mw_fs_open(struct mw_file *f, const char *path, int write)
{
    if (!MOUNTED || (!write && folder_at(path))) return -1;
    int r = CALL(FS_OPEN_AT, int (*)(const char *, const char *, uint32_t *))(path, write ? "w" : "r", f->word);
    return r == 0 ? 0 : !write && MOUNTED ? MW_FS_MISSING : -1;
}
int mw_fs_read(struct mw_file *f, void *to, uint32_t n) { return CALL(FS_READ_AT, int (*)(void *, uint32_t, uint32_t *))(to, n, f->word); }
int mw_fs_write(struct mw_file *f, const void *from, uint32_t n) { return CALL(FS_WRITE_AT, int (*)(const void *, uint32_t, uint32_t *))(from, n, f->word); }
int mw_fs_close(struct mw_file *f) { return CALL(FS_CLOSE_AT, int (*)(uint32_t *))(f->word) < 0 ? -1 : 0; }
int mw_fs_delete(const char *path) { return CALL(FS_UNLINK_AT, int (*)(const char *))(path) < 0 ? -1 : 0; }
int mw_fs_mkdir(const char *path)
{
    if (folder_at(path)) return 1;
    return CALL(FS_MKDIR_AT, int (*)(const char *))(path) == 0 ? 0 : -1;
}

int64_t mw_fs_free_bytes(void)
{
    if (!MOUNTED) return -1;
    const int32_t blocks = CALL(FS_FREE_BLOCKS_AT, int32_t (*)(void))();
    return blocks < 0 ? -1 : (int64_t)blocks << 15;
}

/* SETTINGS on the panel itself: stock's key bits (is_key_held's tables), not a key the link holds. FUNC at power-on is
 * stock's boot menu, so the skip cannot be FUNC (the Octatrack MKII's is PROJ for the same reason). */
int mw_skip_held(void)
{
    const int32_t bit = ((const int32_t *)KEY_INDEX_AT)[KEY_SETTINGS];
    return bit >= 0 && (((const volatile uint8_t *)KEY_BITS_AT)[bit >> 3] >> (bit & 7) & 1);
}
