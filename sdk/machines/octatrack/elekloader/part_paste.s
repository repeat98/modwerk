| SPDX-License-Identifier: MIT
| Paste entry points and stack contracts from sambanks/octabam #1380
| (modules/hooks, see stock-fixes/LICENSE.octabam). The stock store itself
| stays untouched on a refusal. An undo is never judged. Stock's keys read a
| refused one as "nothing to undo", save the current state over the undo
| buffer and paste or clear again, so the original would be lost.
        .text
        .set    CLIP, 0x460c8122
        .set    UNDO, 0x460bf218
mw_paste_message:
        pea     (48).w
        move.l  %d0,-(%sp)
        jsr     0x4005a2b8
        addq.l  #8,%sp
        moveq   #0,%d0
        rts

        .macro  store name, track, resume
        .globl  \name
\name:
        clr.l   -(%sp)                  | not a page
        .if \track
        move.l  8(%sp),-(%sp)           | track, pattern
        .else
        pea     (8).w                   | all tracks, Part number
        .endif
        move.l  8(%sp),-(%sp)
        pea     (CLIP).l
        jsr     mw_paste
        lea     16(%sp),%sp
        tst.l   %d0
        bne.s   1f
        pea     (CLIP).l
        .if \track
        jsr     0x4002b654
        .else
        jsr     0x40029a4c
        .endif
        jmp     \resume
1:      bsr.w   mw_paste_message
        addq.l  #4+4*\track,%sp
        rts
        .endm
        store   mw_track_paste,1,0x4002b9a8
        store   mw_part_paste,0,0x40029b94

        .globl  mw_src_paste
mw_src_paste:
        cmpa.l  #UNDO,%a2               | stock pastes and undoes a page here
        beq.s   2f
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        pea     (1).w
        move.l  %d5,-(%sp)
        move.l  %d4,-(%sp)
        move.l  %a2,-(%sp)
        jsr     mw_paste
        lea     16(%sp),%sp
        tst.l   %d0
        bne.s   1f
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
2:      move.b  19(%a2),%d3
        mvs.b   %d3,%d6
        move.b  18(%a2),%d7
        jmp     0x40027ea2
1:      lea     16(%sp),%sp
        bsr.w   mw_paste_message
        jmp     0x40028f2e
