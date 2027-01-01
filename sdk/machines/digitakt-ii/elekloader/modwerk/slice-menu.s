/* SPDX-License-Identifier: GPL-2.0-or-later */
/* The SLICE machine's menu (EDIT SLICE POINTS to CREATE RANDOM LOCKS) opens on the row it was left on. Stock clears
 * the row, 88 into the view, each time it builds the view. Kept until the unit is switched off; a2 is the view. */
        .text
        .globl core_slice_menu_open
core_slice_menu_open:
        move.l  slice_menu_row,%d0      /* stock sets d0 next */
        move.l  %d0,88(%a2)
        clr.l   100(%a2)                /* displaced */
        jmp     0x400195a8

/* (a0): the row an arrow or knob moved to, already held to 0-3 by stock. */
        .globl core_slice_menu_move
core_slice_menu_move:
        move.l  (%a0),88(%a2)           /* displaced */
        move.l  (%a0),slice_menu_row
        move.l  %a2,-(%sp)              /* displaced */
        jmp     0x4001969a

        .bss
        .align 2
slice_menu_row:
        .space 4
