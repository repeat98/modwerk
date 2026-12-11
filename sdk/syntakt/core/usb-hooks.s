| SPDX-License-Identifier: GPL-3.0-or-later
        .section .run,"ax"

| The stock USB and DIN router uses the same arguments (bytes, length, port).
        .globl mw_syntakt_router
mw_syntakt_router:
        lea -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l 28(%sp),-(%sp)
        move.l 28(%sp),-(%sp)
        move.l 28(%sp),-(%sp)
        jsr mw_syntakt_usb_receive
        lea 12(%sp),%sp
        tst.l %d0
        bne.s .Lhandled
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea 16(%sp),%sp
        lea -16(%sp),%sp
        movem.l %d2-%d3/%a2-%a3,(%sp)
        jmp mw_syntakt_router_resume
.Lhandled:
        lea 16(%sp),%sp
        rts

| Run one bounded send attempt and preserve the original redraw check and result.
        .globl mw_syntakt_tick_hook
mw_syntakt_tick_hook:
        lea -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        jsr mw_syntakt_usb_tick
        .ifdef MW_MAIN_HOOKS
        move.l 20(%sp),-(%sp)
        jsr mw_syntakt_main_tick
        addq.l #4,%sp
        .endif
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea 16(%sp),%sp
        jmp mw_syntakt_stock_tick
