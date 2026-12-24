/* SPDX-License-Identifier: GPL-3.0-or-later
 * A runtime module with a stock-code site, for the Analog Rytm MKII's base (sdk/runtime/loader, base/runtime.c): the
 * loader's site path on a unit (trial, Undo, Keep, the pool freed again), after hello.c. Its one site is the UI loop's
 * wait for its next message at 0x400a46f8 (OS 1.74: jsr 0x40001444, once a message, the ticks included): the module's
 * stub counts it and jumps on to the same callee, so stock runs as before and no module address is ever on the UI
 * task's stack. (A first try took the call at 0x400a2bfa: it sits behind a branch the screen's draw rarely takes.) Its draw puts a 2 x 8 block in the middle
 * of the screen at x = 32 + (count / 4 mod 64), so the site is seen running: the block moves while the unit idles.
 *
 *   python3 -B sdk/machines/model-cycles/tools/build_sites.py sdk/machines/analog-rytm-mkii/elekloader/examples/sited.c \
 *     --sites sdk/machines/analog-rytm-mkii/elekloader/examples/sited.sites.json -o sited.mwrm
 *   python3 sdk/machines/analog-rytm-mkii/tools/rytm_link.py test sited.mwrm --seconds 20 */
#include "modwerk_module.h"

#define FILLRECT ((void (*)(void *, int, int, int, int, int))0x40070726)

volatile uint32_t sited_ticks;

/* The site's target: jsr put the return address on the stack; count, then jump to stock's callee with the stack and
 * every register as the call left them, so it returns straight to stock. */
void sited_tick(void);
__asm__(".text\n.globl sited_tick\n.balign 2\nsited_tick:\n\taddq.l #1,sited_ticks\n\tjmp 0x40001444\n");

void module_draw(unsigned char *bmp)
{
    int x = 32 + (int)(sited_ticks >> 2 & 63u);
    FILLRECT(bmp, x, 28, x + 1, 35, 1);
}
