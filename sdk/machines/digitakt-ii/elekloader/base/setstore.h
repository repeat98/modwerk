/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The Digitakt II's stored module set (setstore.c) and the +Drive file calls it uses (setstore-fs.c on the unit, a
 * fake on the host). */
#ifndef MODWERK_DT2_SETSTORE_H
#define MODWERK_DT2_SETSTORE_H
#include <stdint.h>

/* What the last restore or save did, for the link's ident (mw_set_state). */
enum mw_set_result {
    MW_SET_WAITING,      /* the restore has not run yet */
    MW_SET_EMPTY,        /* no stored set */
    MW_SET_RESTORED,     /* every stored module installed */
    MW_SET_PARTIAL,      /* some did not (refused, or a file unreadable or not whole) */
    MW_SET_SKIPPED,      /* SETTINGS held from start to the restore */
    MW_SET_DAMAGED,      /* an index could not be read in full: nothing restored, the next save rewrites it */
    MW_SET_SAVED,        /* the live set is on the +Drive */
    MW_SET_UNSAVED,      /* a Keep waits for a safe moment (stopped, the +Drive ready) */
    MW_SET_FOREIGN,      /* /MODWERK holds something not ours: never written */
    MW_SET_FULL,         /* the write would leave the +Drive under its reserve, or the folder past its budget */
    MW_SET_LOST,         /* a live module's package is neither stored nor staged: not saved */
    MW_SET_IO,           /* a file call failed */
    MW_SET_PLAYING,      /* MODULES: stop playback first (or the +Drive is not mounted) */
    MW_SET_REFUSED,      /* MODULES: the loader refused it, or its package is gone */
    MW_SET_BUSY,         /* MODULES: an upload or a save is under way */
};

/* BOOT ANIMATION is a machine preference, independent of stored module sets. */
unsigned mw_boot_read(void);               /* init task after mount */
unsigned mw_boot_choice(void);             /* cached menu value, never touches storage */
int mw_boot_select(unsigned spiral);       /* MW_SET_SAVED or the refusal to display */
void mw_set_tick(void);                                   /* UI task, every tick: the restore once, a pending save */
void mw_set_kept(const uint8_t *staged, uint32_t bytes);  /* a trial was kept; `staged`: its package, if it added one */
int mw_set_restoring(void);
/* MODULES: the kept modules, on (live) or switched off (on the +Drive only), and the switch. */
/* A live or stored module: on (not switched off), live now, the first 16 bytes of its kept package's SHA-256 (zeros
 * for one on trial), its name. */
struct mw_set_module { uint32_t id; uint8_t on, live; uint8_t sha[16]; char name[16]; };
unsigned mw_set_modules(struct mw_set_module *out, unsigned room);
int mw_set_switch(uint32_t id, int on);                               /* the link refuses uploads while this is nonzero */
uint32_t mw_set_state(void);                              /* result | stored modules << 8 | generation << 16 */
#ifdef MODWERK_DEV
int mw_set_store_test(uint8_t *out, unsigned room);       /* write, read back and remove /MODWERK/TEST.MWT */
#endif

/* The +Drive, through stock's own file calls only. Paths are absolute, '/' separated. */
struct mw_file { uint32_t word[8]; };
#define MW_FS_MISSING (-1000) /* open: no such file */
int mw_fs_ready(void);                                    /* mounted, stopped, not a USB disk, nothing saving */
int mw_fs_open(struct mw_file *f, const char *path, int write); /* 0, MW_FS_MISSING or another negative error */
int mw_fs_read(struct mw_file *f, void *to, uint32_t n);  /* bytes read (short at the end) or negative */
int mw_fs_write(struct mw_file *f, const void *from, uint32_t n); /* bytes written or negative */
int mw_fs_close(struct mw_file *f);                       /* 0 or negative: the data is the +Drive's after it */
int mw_fs_delete(const char *path);                       /* 0 or negative */
int mw_fs_mkdir(const char *path);                        /* 0 made, 1 already there, negative error */
int64_t mw_fs_free_bytes(void);                           /* free space, negative when unknown */
int mw_skip_held(void);                                   /* SETTINGS is down on the panel */
int mw_link_idle(void);                                   /* link.c: no upload or trial open (staging is free) */
#endif
