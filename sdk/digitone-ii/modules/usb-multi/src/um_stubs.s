| SPDX-License-Identifier: GPL-2.0-or-later
| usb-multi (Digitone II OS 1.12): the three pieces um.c cannot hold as plain C: the dQH word at 0x400040e6, the hook
| in the middle of the USB CFG menu's builder at 0x40105220, and the fourth item's name, which the menu asks for with
| the string's place in a0. The item's other three callbacks are C, in um.c.

        .text

| in place of 0x400040e6's move.l #0x40380000,d0 (FUN_400040a6, mode 5's endpoints): the dQH capabilities of EP 0x83
| IN, one transaction of 56 bytes (stereo) or of 882 (ours); d0 and the flags as that move leaves them
        .globl  um_dqh
um_dqh:
        tst.l   um_on
        bne.s   1f
        move.l  #0x40380000,%d0
        rts
1:      move.l  #0x43720000,%d0
        rts

| in place of 0x40105220's three instructions in 0x40104f42 (the USB CFG menu, after its third item):
| movea.l (a2),a0; clr.l -(sp); move.l d6,-(sp). The fourth item first (a2: the menu); d0, d1, a0 and a1 are not
| read after them before a call.
        .globl  um_menu_hook
um_menu_hook:
        move.l  %a2,-(%sp)
        jsr     um_menu_add
        addq.l  #4,%sp
        movea.l (%sp)+,%a1              | the return address
        clr.l   -(%sp)
        move.l  %d6,-(%sp)
        movea.l (%a2),%a0
        jmp     (%a1)

| the fourth item's name: the menu calls it through its std::function with the place for a std::string in a0, and
| builds the string there from um_name with the OS's own constructor (0x401ceab8: place, C string, allocator).
| The allocator is empty and never read; its argument is the address of the saved a0.
        .globl  um_inv_name
um_inv_name:
        move.l  %a0,-(%sp)
        pea     (%sp)
        pea     um_name
        move.l  %a0,-(%sp)
        jsr     0x401ceab8
        lea     12(%sp),%sp
        move.l  (%sp)+,%d0
        rts
