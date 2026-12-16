/* SPDX-License-Identifier: GPL-3.0-or-later */
#ifndef MODWERK_BOOT_CHOICE_H
#define MODWERK_BOOT_CHOICE_H
#include <stdint.h>
/* An independent aligned word in battery-ram.json. No module table or
 * project is needed at startup. Only an explicit opt-in selects docking. */
#ifndef MW_BOOT_WORD
#define MW_BOOT_WORD (*(volatile uint32_t *)0x100f91e8u)
#endif
#define MW_DOCKING 0x4d574231u /* MWB1 */
static inline unsigned boot_docking(void) { return MW_BOOT_WORD == MW_DOCKING; }
static inline void boot_choose(unsigned docking) { MW_BOOT_WORD = docking ? MW_DOCKING : 0u; }
#endif
