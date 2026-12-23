| SPDX-License-Identifier: GPL-2.0-only
        | ------------------------------------------------------------------
        | Improved AMP: stock's sample previews (FUNC + YES in the sampler and
        | in a sample list) under this module's HLD and DEC.
        |
        | Both routines (0x40133002, 0x400a0dac) lock the previewed voice's AMP
        | HLD to 0, stock's AUTO, so the sample sounds while YES is held, and
        | DEC to 16, stock's fade of about 170 ms once it is let go. Here HLD 0
        | is no hold and DEC 16 a few ms: a preview was a 10 ms blip. So the two
        | locks go in as this module's values of the same meaning.
        |
        | At each site d0 is the parameter's index in the lock list at a2 (from
        | the call just before). d1, a0 and a1 are free: a call or a load
        | follows before stock reads them.
        | ------------------------------------------------------------------
        .equ    STOCK_AMP_DEC,  0x401ee61c        | stock's table, still in the OS
        .equ    HLD_AUTO,       127
        .equ    LAST_DEC,       126

        .text
        .globl  improved_amp_preview_hld
        .align  2
improved_amp_preview_hld:
        move.w  #HLD_AUTO*256,%d1
        move.w  %d1,(%a2,%d0.l*2)
        rts

        | The first value whose decay is no shorter than stock's DEC 16 (81 of
        | 127 today), at most 126: 127 is INF. The table rises.
        .globl  improved_amp_preview_dec
        .align  2
improved_amp_preview_dec:
        lea     improved_amp_amp_dec,%a0
        move.l  STOCK_AMP_DEC+16*4,%a1
        moveq   #-1,%d1
1:      addq.l  #1,%d1
        cmp.l   #LAST_DEC,%d1
        beq.s   2f
        cmp.l   (%a0)+,%a1
        bhi.s   1b
2:      lsl.l   #8,%d1
        move.w  %d1,(%a2,%d0.l*2)
        rts
