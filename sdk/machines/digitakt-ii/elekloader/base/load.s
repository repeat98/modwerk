| SPDX-License-Identifier: GPL-2.0-or-later
| Every base (base.json's add): the audio load probe. The frame interrupt (vector 191, OS 1.17 0x4002dd0c, 1,500 a
| second, 32 samples each) builds the sound chip's frame: voices, mix and effects. Two sites time it with DMA timer 0's
| free-running counter (0xfc07000c, which stock reads as its own time base): mw_load_enter where the handler has saved
| every register (0x4002dd14, in place of move.l 0xfc045640,%d0), mw_load_exit where it starts putting them back
| (0x4002f37e, in place of movem.l -96(%fp),%d0-%d6/%a0; every path to the rte passes it). Between the two the
| registers are the handler's own scratch, so the probe needs no saves. The frame interrupt does not nest, so one start
| time is enough.
|
| mw_load_enter also keeps the first word of the sound chip's last reply (0x8000488c, the reply buffer the handler
| passes to the transfer at 0x4002dd60: pea 0x8000488c, pea 0xabc, pea 0x80005348, pea 0x802, jsr 0x400cd420). The
| sound chip's block handler puts its own busy time there in cycles (load.c). It is read before this frame's transfer
| starts, so the reply is the previous transfer's, whole.

        .section .run, "ax"
        .globl  mw_load_enter, mw_load_exit
mw_load_enter:
        move.l  0xfc07000c, %d0
        move.l  %d0, mw_load_t0
        move.l  0x8000488c, %d0
        move.l  %d0, mw_load_dsp
        move.l  0xfc045640, %d0         | the instruction the site replaced
        rts

mw_load_exit:
        move.l  0xfc07000c, %d0
        sub.l   mw_load_t0, %d0
        move.l  %d0, -(%sp)
        jsr     mw_load_block
        addq.l  #4, %sp
        movem.l -96(%fp), %d0-%d6/%a0   | the instruction the site replaced
        rts
