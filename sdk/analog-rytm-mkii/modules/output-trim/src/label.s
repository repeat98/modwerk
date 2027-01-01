        | SPDX-License-Identifier: GPL-3.0-or-later
        | The GLOBAL menu row's label: a0 is the std::string to fill, returned in d0 (as Light Taps' hooks.s has it).
        .text
        .align  2
        .globl  output_trim_label
output_trim_label:
        link    %a6,#-4
        move.l  %d2,-(%sp)
        move.l  %a0,%d2
        pea     -1(%a6)
        pea     output_trim_text
        move.l  %d2,-(%sp)
        jsr     STRING_CTOR
        lea     12(%sp),%sp
        move.l  %d2,%d0
        move.l  -8(%a6),%d2
        unlk    %a6
        rts

output_trim_text:
        .asciz  "OUTPUT TRIM"
        .balign 2
