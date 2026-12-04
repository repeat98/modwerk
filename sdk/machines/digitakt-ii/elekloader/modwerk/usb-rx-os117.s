| SPDX-License-Identifier: GPL-3.0-or-later
| The Digitakt II's link receive site, OS 1.17 (#2524). Not linked: no base.json names it. A base that links it
| patches stock's SysEx router at 0x4011ffda (8 bytes, guard "SysEx router candidate" in usb-link-bindings.json)
| with a jmp here and sets dt2_rx_router_resume = 0x4011ffe2.
|
| The router is called as router(msg, len, source) in the task that routes MIDI. The site is its first two
| instructions, so on entry the arguments are at 4/8/12(sp). dt2_rx_admit (usb-rx.c) takes the link's own
| messages; everything else runs the two replaced instructions and goes on in stock. The same entry, with every
| link message taken, answered IDENT and ECHO on a unit (private LKD1 and QU41 builds, 3-4 December 2026).
| run-usb-rx-test.sh checks that the replayed instructions hash to the guard, without any stock bytes.

        .section .run, "ax"
        .globl  dt2_rx_router
dt2_rx_router:
        move.l  12(%sp), -(%sp)         | source
        move.l  12(%sp), -(%sp)         | len
        move.l  12(%sp), -(%sp)         | msg
        jsr     dt2_rx_admit
        lea     12(%sp), %sp
        tst.l   %d0
        bne.s   1f
        .globl  dt2_rx_replay
dt2_rx_replay:                          | the router's first two instructions, which the site replaced
        lea     -16(%sp), %sp
        movem.l %d2-%d3/%a2-%a3, (%sp)
        .globl  dt2_rx_replay_end
dt2_rx_replay_end:
        jmp     dt2_rx_router_resume    | 0x4011ffe2
1:      rts
