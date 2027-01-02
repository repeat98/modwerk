| SPDX-License-Identifier: MIT
        .set    UI_TRACK,  0x100b14cc
        .set    PART_NO,   0x100b14cf
        .set    BANK_PTR,  0x46c82456
        .set    MIDI_MODE, 0x80000012
        .set    OCT_WORD,  0x460d16fc
        .set    FUNC_HELD, 0x46c7dd26
        .set    HELD,      0x460d171d
        .set    FMT_D,     0x400b465d
        .set    STRT_LIVE, 0x46c7dfdb
        .set    FLEX_SLOTS,   0x100b14f0
        .set    STATIC_SLOTS, 0x100d5b30

        .text

ms_active:
        tst.l   MIDI_MODE
        jbne    9f
        moveq   #7,%d1
        cmp.l   %d1,%d0
        jbhi    9f
        lea     -8(%sp),%sp
        movem.l %d2-%d3,(%sp)
        move.l  %d0,%d2
        mvz.b   PART_NO,%d1
        move.l  #6322,%d3
        mulu.l  %d3,%d1
        movea.l BANK_PTR,%a0
        adda.l  %d1,%a0
        movea.l %a0,%a1
        adda.l  %d2,%a1
        adda.l  #0x8eda2,%a1
        mvz.b   (%a1),%d3
        tst.l   %d3
        jbne    8f
        move.l  %d2,%d0                         | y solo la maquina MULTI: firma "MS" 1 en 60 + 30*pista
        moveq   #30,%d1
        mulu.l  %d1,%d0
        movea.l %a0,%a1
        adda.l  %d0,%a1
        adda.l  #0x8edbc,%a1
        mvz.w   (%a1),%d0
        cmpi.l  #0x4d53,%d0
        jbne    8f
        mvz.b   2(%a1),%d0
        moveq   #1,%d1
        cmp.l   %d1,%d0
        jbne    8f
        move.l  %d2,%d0
        moveq   #30,%d1
        mulu.l  %d1,%d0
        move.l  %d3,%d1
        add.l   %d1,%d1
        add.l   %d3,%d1
        add.l   %d1,%d1
        add.l   %d1,%d0
        movea.l %a0,%a1
        adda.l  %d0,%a1
        adda.l  #0x8ef5b,%a1
        tst.b   (%a1)
        jbeq    8f
        move.l  %d2,%d0
        lsl.l   #2,%d0
        add.l   %d2,%d0
        add.l   %d3,%d0
        movea.l %a0,%a1
        adda.l  %d0,%a1
        adda.l  #0x8f04a,%a1
        mvz.b   (%a1),%d0
        tst.l   %d3
        jbne    1f
        cmpi.l  #128,%d0
        jbhi    8f
        movea.l #STATIC_SLOTS,%a1
        jbra    2f
1:      cmpi.l  #135,%d0
        jbhi    8f
        movea.l #FLEX_SLOTS,%a1
2:      move.l  #1096,%d1
        mulu.l  %d1,%d0
        adda.l  %d0,%a1
        lea     ms_ptr,%a0
        move.l  %a1,(%a0)
        move.l  1092(%a1),%d0
        moveq   #2,%d1
        cmp.l   %d1,%d0
        jblt    8f
        moveq   #64,%d1
        cmp.l   %d1,%d0
        jbgt    8f
        movem.l (%sp),%d2-%d3
        lea     8(%sp),%sp
        rts
8:      movem.l (%sp),%d2-%d3
        lea     8(%sp),%sp
9:      moveq   #0,%d0
        rts

ms_pitch_claims:
        move.l  %d2,%d0
        jbsr    ms_active
        tst.l   %d0
        jbeq    9f
        lea     -20(%sp),%sp
        movem.l %d2-%d6,(%sp)
        move.l  %d0,%d5
        move.l  40(%sp),-(%sp)                  | VOIC: the voice that plays this key
        move.l  %d2,-(%sp)
        jsr     multi_poly_pick
        addq.l  #8,%sp
        move.l  %d0,ms_voice
        move.l  %d0,%d2
        move.l  40(%sp),%d3
20:     lea     ms_oct,%a0
        mvs.b   (0,%a0,%d2.l),%d1
        moveq   #12,%d0
        muls.l  %d0,%d1
        add.l   %d1,%d3
        movea.l ms_ptr,%a0
        mvz.b   315(%a0),%d0
        cmpi.l  #128,%d0
        jblt    30f
        addi.l  #60,%d3
        move.l  %d3,%d4
        subi.l  #36,%d4
        jbpl    34f
        moveq   #0,%d4
34:     cmp.l   %d5,%d4
        jblt    35f
        move.l  %d5,%d4
        subq.l  #1,%d4
35:     jbsr    ms_legslice
        move.l  %d4,%d0
        moveq   #12,%d1
        mulu.l  %d1,%d0
        movea.l ms_ptr,%a0
        adda.l  %d0,%a0
        mvz.b   315(%a0),%d0
        andi.l  #127,%d0
        sub.l   %d0,%d3
        jbra    40f
30:     addi.l  #12,%d3
        moveq   #0,%d4
        tst.l   %d3
        jbmi    3f
        move.l  %d3,%d1
        addq.l  #3,%d1
        moveq   #0,%d4
        moveq   #6,%d0
2:      cmp.l   %d0,%d1
        jblt    3f
        sub.l   %d0,%d1
        addq.l  #1,%d4
        jbra    2b
3:      cmp.l   %d5,%d4
        jblt    4f
        move.l  %d5,%d4
        subq.l  #1,%d4
4:      jbsr    ms_legslice
        move.l  %d4,%d1
        moveq   #6,%d0
        muls.l  %d0,%d1
        sub.l   %d1,%d3
40:     moveq   #12,%d0
        add.l   %d0,%d3
        moveq   #-24,%d0
        cmp.l   %d0,%d3
        jbge    5f
        move.l  %d0,%d3
5:      moveq   #36,%d0
        cmp.l   %d0,%d3
        jble    6f
        move.l  %d0,%d3
6:      move.l  %d3,40(%sp)
        lea     ms_slice,%a0
        move.b  %d4,(0,%a0,%d2.l)
        movem.l (%sp),%d2-%d6
        lea     20(%sp),%sp
        moveq   #1,%d0
        rts
9:      moveq   #0,%d0
        rts
ms_pitch_do:
        move.l  ms_voice,%d2
        move.l  %a2,%d1
        subi.l  #12,%d1
        cmpi.l  #-12,%d1
        jblt    1f
        move.l  %d1,%d0
        lsl.l   #2,%d1
        add.l   %d0,%d1
        addi.l  #64,%d1
        jbra    4f
1:      cmpi.l  #-24,%d1
        jblt    2f
        neg.l   %d1
        subi.l  #12,%d1
        move.l  %d1,%d0
        lsl.l   #2,%d1
        add.l   %d0,%d1
        addi.l  #184,%d1
        jbra    4f
2:      neg.l   %d1
        cmpi.l  #34,%d1
        jbgt    3f
        addi.l  #220,%d1
        jbra    4f
3:      addi.l  #90,%d1
4:      movea.l %d1,%a2
        mvz.b   PART_NO,%d0
        rts

ms_legslice:
        lea     ms_leg,%a0
        clr.b   (0,%a0,%d2.l)
        tst.l   FUNC_HELD
        jbne    1f
        lea     HELD,%a0
        tst.b   (0,%a0,%d2.l)
        jbeq    9f
        mvz.b   PART_NO,%d0
        moveq   #3,%d1
        and.l   %d1,%d0
        mulu.w  #6322,%d0
        movea.l BANK_PTR,%a0
        adda.l  %d0,%a0
        move.l  %d2,%d0
        mulu.w  #30,%d0
        adda.l  %d0,%a0
        adda.l  #0x8f07d,%a0
        tst.b   (%a0)
        jbeq    9f
1:      lea     ms_slice,%a0
        mvz.b   (0,%a0,%d2.l),%d1
        cmp.l   %d5,%d1
        jbge    9f
        movea.l ms_ptr,%a0
        mvz.b   315(%a0),%d0
        cmpi.l  #128,%d0
        jblt    2f
        move.l  %d1,%d0
        mulu.w  #12,%d0
        adda.l  %d0,%a0
        mvz.b   315(%a0),%d0
        andi.l  #127,%d0
        jbra    3f
2:      move.l  %d1,%d0
        mulu.w  #6,%d0
3:      tst.l   FUNC_HELD
        jbne    5f
        neg.l   %d0
        add.l   %d3,%d0
        addi.l  #12,%d0
        moveq   #24,%d4
        cmp.l   %d4,%d0
        jbhi    4f
5:      move.l  %d1,%d4
        lea     ms_leg,%a0
        moveq   #1,%d0
        move.b  %d0,(0,%a0,%d2.l)
        rts
4:
        movea.l ms_ptr,%a0
        mvz.b   315(%a0),%d0
        cmpi.l  #128,%d0
        jblt    6f
        move.l  %d3,%d4
        subi.l  #36,%d4
        jbpl    8f
        moveq   #0,%d4
        rts
6:      move.l  %d3,%d0
        addq.l  #3,%d0
        moveq   #0,%d4
7:      cmpi.l  #6,%d0
        jblt    8f
        subq.l  #6,%d0
        addq.l  #1,%d4
        jbra    7b
8:      cmp.l   %d5,%d4
        jblt    9f
        move.l  %d5,%d4
        subq.l  #1,%d4
9:      rts

ms_trig_claims:
        tst.l   FUNC_HELD
        jbne    1f
        lea     ms_leg,%a0
        tst.b   (0,%a0,%d2.l)
        jbeq    1f
        moveq   #0,%d0
        rts
1:      move.l  %d2,%d0
        jbra    ms_active
ms_trig_do:
        tst.l   FUNC_HELD
        jbeq    1f
        jmp     0x4004fc9c
1:      lea     ms_slice,%a0
        mvz.b   (0,%a0,%d2.l),%d0
        add.l   %d0,%d0
        move.l  %d2,%d1
        lsl.l   #5,%d1
        movea.l #STRT_LIVE,%a0
        move.b  %d0,(0,%a0,%d1.l)
        jmp     0x4004fcb2

ms_index_claims:
        mvz.b   UI_TRACK,%d0
        jbra    ms_active
ms_index_do:
        clr.l   OCT_WORD
        moveq   #0,%d0
        moveq   #0,%d1
        jmp     0x4005025c

ms_track_claims:
        move.l  4(%sp),%d0
        jbra    ms_active
ms_octkey_do:
        mvz.b   UI_TRACK,%d1
        lea     ms_oct,%a0
        mvs.b   (0,%a0,%d1.l),%d0
        move.l  8(%sp),%d2
        cmpi.l  #0x34,%d2
        jbeq    2f
        addq.l  #1,%d0
        moveq   #2,%d2
        cmp.l   %d2,%d0
        jble    3f
        move.l  %d2,%d0
        jbra    3f
2:      subq.l  #1,%d0
        moveq   #-2,%d2
        cmp.l   %d2,%d0
        jbge    3f
        move.l  %d2,%d0
3:      move.b  %d0,(0,%a0,%d1.l)
        clr.l   OCT_WORD
        jmp     0x40045920
ms_octnum_do:
        mvz.b   UI_TRACK,%d1
        lea     ms_oct,%a0
        mvs.b   (0,%a0,%d1.l),%d0
        move.l  %d0,-(%sp)
        pea     FMT_D
        jmp     0x400449c6

| CHROMATIC key released: the voice that holds it answers. d2 is the track, a0 the table of held keys, a2 the key; the base
| keeps a2 at 16(sp) of what it saved, 20(sp) here.
ms_release_claims:
        move.l  20(%sp),-(%sp)
        move.l  %d2,-(%sp)
        jsr     multi_poly_held
        addq.l  #8,%sp
        move.l  %d0,ms_voice
        rts
ms_release_do:
        move.l  ms_voice,%d2
        mvz.b   (0,%a0,%d2.l),%d1
        move.l  %a2,%d0
        jmp     0x4004fbe4

| A key pressed while the master holds another: another voice takes it, so the master's note goes on. d3 is 0 on a release.
ms_held_claims:
        moveq   #0,%d0
        tst.l   %d3
        jbeq    9f
        mvz.b   0x8000004c,%d1
        btst    #0,%d1
        jbeq    9f
        move.l  %d2,%d0
        jbsr    ms_active
        tst.l   %d0
        jbeq    9f
        move.l  %d2,-(%sp)
        jsr     multi_poly_master
        addq.l  #4,%sp
9:      rts
ms_held_do:
        jmp     0x4004fc44

| A recorded key also locks its slice. Stock's five arguments (track, 0, pitch, step, time) are still on the stack.
ms_locked_claims:
        lea     ms_leg,%a0
        moveq   #0,%d0
        moveq   #7,%d1
        cmp.l   %d1,%d2
        jbhi    9f
        tst.b   (0,%a0,%d2.l)
        jbne    9f
        move.l  %d2,-(%sp)
        jsr     multi_track
        addq.l  #4,%sp
9:      rts
ms_locked_do:
        lea     ms_slice,%a0
        mvz.b   (0,%a0,%d2.l),%d0
        add.l   %d0,%d0
        move.l  16(%sp),-(%sp)
        move.l  16(%sp),-(%sp)
        move.l  %d0,-(%sp)
        pea     1
        move.l  %d2,-(%sp)
        jsr     0x40042158
        lea     40(%sp),%sp
        jmp     0x4004fd3e

        .data
        .balign 4
        .global ms_oct
        .global ms_pitch_take, ms_trig_take, ms_index_take, ms_octkey_take, ms_octnum_take
        .global ms_release_take, ms_held_take, ms_locked_take
ms_release_take:
        .long   ms_release_claims, ms_release_do
ms_held_take:
        .long   ms_held_claims, ms_held_do
ms_locked_take:
        .long   ms_locked_claims, ms_locked_do
ms_pitch_take:
        .long   ms_pitch_claims, ms_pitch_do
ms_trig_take:
        .long   ms_trig_claims, ms_trig_do
ms_index_take:
        .long   ms_index_claims, ms_index_do
ms_octkey_take:
        .long   ms_track_claims, ms_octkey_do
ms_octnum_take:
        .long   ms_track_claims, ms_octnum_do
ms_oct:
        .space  8, 0
ms_slice:
        .space  8, 0
ms_leg:
        .space  8, 0
        .balign 4
ms_ptr:
        .long   0
ms_voice:
        .long   0

