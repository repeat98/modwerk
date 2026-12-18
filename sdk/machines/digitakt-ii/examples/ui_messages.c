/* SPDX-License-Identifier: GPL-3.0-or-later
 * A runtime module with a stock-code site, for the Digitakt II's development base: the UI task's loop starts each
 * turn by waiting for its next message (OS 1.17, 0x40033d06: jsr 0x40001928, the queue's address pushed before it).
 * The call goes through a trampoline that counts it and jumps on, so the stock function sees the stack as stock left
 * it and returns straight to the loop. The tick reports the count as the test value (dt2_link.py ident): it grows by
 * about 30 a second, more while keys move. Undo or a removal puts the six stock bytes back.
 *
 *   python3 -B sdk/machines/model-cycles/tools/build_sites.py sdk/machines/digitakt-ii/examples/ui_messages.c \
 *       --sites sdk/machines/digitakt-ii/examples/ui_messages.sites.json -o ui_messages.mwrm
 */
#include "modwerk_module.h"

volatile uint32_t messages __attribute__((used));

__asm__(".globl ui_wait\n.even\nui_wait:\n\taddq.l #1,messages\n\tjmp 0x40001928\n");

void module_tick(struct modwerk_runtime_api *api)
{
    api->value = messages;
}
