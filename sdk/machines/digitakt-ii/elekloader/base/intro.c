/* SPDX-License-Identifier: GPL-3.0-or-later */
/* OS 1.17 starts the intro before mounting the +Drive. Keep the OS's skip
 * signal immediate. On a normal start launch its task from the same init
 * task after the mount branches rejoin, before the main UI task is created.
 * No filesystem calls or waiting in the high-priority drawing task. */
#include "setstore.h"

extern void MW_START_INTRO(uint32_t skip);
extern void MW_AFTER_MOUNT(void);

static int pending;
uint32_t mw_spiral_selected; /* read once by spiral-entry.s, before scene setup */

void mw_intro_request(uint32_t skip)
{
    if (skip)
        MW_START_INTRO(skip);
    else
        pending = 1;
}

void mw_intro_resume(void)
{
    if (pending) {
        pending = 0;
        mw_spiral_selected = mw_boot_read();
        MW_START_INTRO(0);
    }
    MW_AFTER_MOUNT();
}
