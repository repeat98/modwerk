        | SPDX-License-Identifier: GPL-2.0-or-later
        | Modwerk's Analog Rytm MKII base: the delay and reverb sends' hook (the table ev_fx_sends).
        | modwerk/fx-sends.h is the modules' side.
        |
        | Stock OS 1.74's send mixer (0x4010e6bc, audio interrupt, once a block of 32 frames) fills the delay
        | send 0x80007a44 and the reverb send 0x80007b44 (32 stereo frames each, L R interleaved), then calls
        | the delay at 0x4010e7c4 (jsr 0x4010da24, then move.w 0x8000fbb6,d3: the delay's REV word), adds the
        | delay's REV output into the reverb send and calls the reverb. The base takes the delay's call site,
        | the 4-byte call and the 6-byte instruction after it, as a jsr here, nop-padded:
        |
        |   1. Each ev_fx_sends entry in turn, lowest order first, as a C call f(delay_send, reverb_send): it
        |      may add to either send, which the delay and the reverb then read. Around them the EMAC is put
        |      back as the send mixer leaves it: MACSR and MASK as they were, the four accumulators clear
        |      (stock's delay adds into ACC1..3 without clearing them first).
        |   2. Stock's delay, and the instruction after the call, replayed.
        |
        | Stock's delay is a C function with no arguments that keeps d2-d7 and a2-a6, and stock loads d0-d1
        | and a0-a1 again after the call before it uses them, so the entries' C calls may use those freely.
        | The lean engine's delay test (perf-effects.s, inside the delay) then sees what the entries added.
        | With no entry the site costs one table read and one test more than stock.

        .equ    STOCK_DELAY,    0x4010da24
        .equ    DELAY_REV,      0x8000fbb6        | the delay's REV word, loaded at 0x4010e7c8
        .equ    DELAY_SEND,     0x80007a44
        .equ    REVERB_SEND,    0x80007b44

        .extern ev_fx_sends

        .text
        .globl  mw_fx_sends_delay
        .align  2
mw_fx_sends_delay:
        tst.l   ev_fx_sends
        beq.s   9f
        move.l  %a2,-(%sp)
        move.l  %macsr,%d0
        move.l  %mask,%d1
        lea     -8(%sp),%sp
        movem.l %d0-%d1,(%sp)
        lea     ev_fx_sends,%a2
1:      movea.l (%a2)+,%a0
        pea     REVERB_SEND
        pea     DELAY_SEND
        jsr     (%a0)
        addq.l  #8,%sp
        tst.l   (%a2)
        bne.s   1b
        movem.l (%sp),%d0-%d1
        lea     8(%sp),%sp
        move.l  %d0,%macsr
        move.l  %d1,%mask
        movclr.l %acc0,%d0
        movclr.l %acc1,%d0
        movclr.l %acc2,%d0
        movclr.l %acc3,%d0
        movea.l (%sp)+,%a2
9:      jsr     STOCK_DELAY
        move.w  DELAY_REV,%d3
        rts
