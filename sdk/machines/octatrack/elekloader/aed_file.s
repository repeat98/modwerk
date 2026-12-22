| SPDX-License-Identifier: MIT
| The audio editor's FILE page for a Flex slot (aed_file.c, events.json ot_aed_file_rows). At 0x40076e04 stock has
| pushed the row count (6) and the visible rows (6) for its list init 0x4007ec60(list 0x460e7086, visible, count);
| the base replaces the count with aed_file.c's, then pushes the list itself and goes on to the call.
        .text
        .balign 2
        .global mw_aed_file_at_40076e04
mw_aed_file_at_40076e04:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        jsr     mw_aed_file_count
        move.l  %d0,20(%sp)             | stock's count: the first of the two pushes
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
        pea     0x460e7086
        jmp     0x40076e0a
