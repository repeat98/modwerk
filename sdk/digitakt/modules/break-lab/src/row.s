| SPDX-License-Identifier: GPL-3.0-or-later
| BREAK_LAB: the SETTINGS > BREAK_LAB row. The page and everything else are in main.c.

        .equ    STR_CTOR,   0x4017af20          | std::string(this, const char*, alloc&)

        .text
        .balign 2
        .globl  blab_settings_row
blab_settings_row:                                    | ev_settings: void f(menu)
        pea     row_blab
        move.l  8(%sp), -(%sp)                  | the menu
        jsr     core_additem
        addq.l  #8, %sp
        rts

        .balign 2
row_label:                                      | builds the row's std::string in a0
        link    %a6, #-4
        move.l  %d2, -(%sp)
        pea     -1(%a6)
        pea     str_row
        move.l  %a0, %d2
        move.l  %a0, -(%sp)
        jsr     STR_CTOR
        lea     12(%sp), %sp
        move.l  %d2, %d0
        move.l  -8(%a6), %d2
        unlk    %a6
        rts

        .balign 4
row_blab:
        .long   row_label, blab_select, blab_rowdraw, blab_change
str_row:
        .asciz  "BREAK_LAB"
        .balign 2
