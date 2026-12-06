| SPDX-License-Identifier: GPL-3.0-or-later
| Shift Loop's SETTINGS row (OS 1.54): SETTINGS > SHIFT LOOP opens the
| page on the active track. The row is {label, select, draw, change}, as
| cc-recall's; it shows no value and a knob turn does nothing.

        .equ STR_CTOR,   0x4017af20     | std::string(this, const char*, alloc&)

        .text
        .globl  shift_loop_settings

shift_loop_settings:
        pea     sl_row
        move.l  8(%sp), -(%sp)          | the menu
        jsr     core_additem
        addq.l  #8, %sp
        rts

sl_label:
        link    %a6, #-4
        move.l  %d2, -(%sp)
        pea     -1(%a6)
        pea     sl_name
        move.l  %a0, %d2
        move.l  %a0, -(%sp)             | the string to build
        jsr     STR_CTOR
        lea     12(%sp), %sp
        move.l  %d2, %d0
        move.l  -8(%a6), %d2
        unlk    %a6
        rts

sl_select:
        jmp     shift_loop_open

sl_nothing:
        rts

        .balign 4
sl_row:     .long   sl_label, sl_select, sl_nothing, sl_nothing
sl_name:    .asciz  "SHIFT LOOP"
        .balign 2
