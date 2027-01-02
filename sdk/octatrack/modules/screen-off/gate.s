| SPDX-License-Identifier: MIT
| Copyright (c) 2026 jonathanwardle1992-beep
| Stock's composer, after the page and every module's and the base's drawing (ev_draw at 0x40013cae returns here) and
| before the loop that sends the changed blocks. a5 is the frame just drawn. d0-d7, a0-a4 and a6 are free: stock loads
| each before it reads it, here and at 0x40013d5a. Held: straight to the buffer swap, so the front buffer is this page.
        .text
        .balign 4
        .global so_gate
so_gate:
        move.l  %a5,-(%sp)
        jsr     so_hold
        addq.l  #4,%sp
        tst.l   %d0
        bne     1f
        movea.l 0x400b970c,%a4
        jmp     0x40013cba
1:      jmp     0x40013d5a
