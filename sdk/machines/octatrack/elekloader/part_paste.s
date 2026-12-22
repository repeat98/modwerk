| SPDX-License-Identifier: MIT
| Paste entry points and stack contracts from sambanks/octabam #1380
| (modules/hooks, see stock-fixes/LICENSE.octabam). The stock store itself
| and the undo buffer stay untouched on a refusal.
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

        .macro  store name, buffer, track, resume, refused
        .globl  \name
\name:
        clr.l   -(%sp)                  | not a page
        .if \track
        move.l  8(%sp),-(%sp)           | track, pattern
        .else
        pea     (8).w                   | all tracks, Part number
        .endif
        move.l  8(%sp),-(%sp)
        pea     (\buffer).l
        jsr     mw_paste
        lea     16(%sp),%sp
        tst.l   %d0
        bne.s   1f
        pea     (\buffer).l
        .if \track
        jsr     0x4002b654
        .else
        jsr     0x40029a4c
        .endif
        jmp     \resume
1:      bsr.w   mw_paste_message
        addq.l  #4+4*\track,%sp
        .if \refused
        jmp     \refused
        .else
        rts
        .endif
        .endm
        store   mw_track_paste,CLIP,1,0x4002b9a8,0
        store   mw_track_undo,UNDO,1,0x4002b96c,0x4002b980
        store   mw_part_paste,CLIP,0,0x40029b94,0
        store   mw_part_undo,UNDO,0,0x40029b5e,0x40029b70

        .globl  mw_src_paste
mw_src_paste:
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
        move.b  19(%a2),%d3
        mvs.b   %d3,%d6
        move.b  18(%a2),%d7
        jmp     0x40027ea2
1:      lea     16(%sp),%sp
        bsr.w   mw_paste_message
        jmp     0x40028f2e
