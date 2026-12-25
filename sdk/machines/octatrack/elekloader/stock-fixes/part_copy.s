| From Sam Banks, sambanks/octabam modules/scene-rest/rest.s at v0.7.4 (MIT, see LICENSE.octabam).
| The first trig of a track after its Part changed copies the track's part of the new Part into the live
| records (0x4000c0b4..0x4000c28c), one byte a pass, with the scene rows' addresses worked out again for
| each of their 64 bytes. The same bytes here, from addresses worked out once.
|
|   sr_part   0x4000c0b4  jmp. In: d6 the bank, d7 the Part, sp+114 the track, sp+208 where the machine's
|                         setup byte goes. Kept: a4, d6, d7. Out: 0x4000c28e, d2 = Part * 6322,
|                         d3 = bank * 635712, as stock leaves them.
        .text
        .global sr_part
        .set    PARTS,  0x40170f70      | bank 0's Part 0 (0x18b2 a Part, 0x9b340 a bank)
        .set    LANE,   0x80000810      | 72 bytes a track: 30 values, 2 spare, 36 setup bytes
        .set    WORDS,  0x80000a50      | 64 bytes a track: the 30 values as the high byte of a word
        .set    SCENES, 0x80000ed4      | 32 (A, B) byte pairs per track, 30 used

| \n values from a2 to the words at a1
        .macro  WIDEN n
        moveq   #\n/6,%d1
5:      .rept   6
        move.b  (%a2)+,(%a1)+
        clr.b   (%a1)+
        .endr
        subq.l  #1,%d1
        bne.s   5b
        .endm

sr_part:
        | MODWERK: POLY8 hooks two of the instructions skipped here. While either is not stock's, stock's own copy runs.
        move.l  .Lown(%pc),%d0
        cmp.l   0x4000c0d6,%d0
        bne.s   .Lstock
        move.l  .Lown+4(%pc),%d0
        cmp.l   0x4000c140,%d0
        beq.s   .Lcopy
.Lstock:
        move.l  #6322,%d3               | displaced
        jmp     0x4000c0ba
.Lown:  mvs.b   (%a0,%d0.l),%d0         | what stock has at the two
        move.l  114(%sp),%d2
.Lcopy:
        move.l  #6322,%d2
        mulu.l  %d7,%d2
        move.l  #635712,%d3
        mulu.l  %d6,%d3
        move.l  %d2,%d5
        add.l   %d3,%d5
        add.l   #PARTS,%d5
        movea.l %d5,%a3                 | the Part
        move.l  114(%sp),%d4            | the track
        lea     (%a3,%d4.l),%a0
        mvs.b   0x12(%a0),%d5           | its machine
        lea     (%a0,%d4.l*4),%a1
        lea     0x2ba(%a1),%a1
        movea.l 208(%sp),%a5
        move.b  (%a1,%d5.l),(%a5)
        | the lane and the words
        move.l  %d4,%d0
        lsl.l   #3,%d0                  | 8 t
        lea     LANE,%a0
        adda.l  %d0,%a0
        lsl.l   #3,%d0                  | 64 t
        adda.l  %d0,%a0                 | + 72 t
        lea     WORDS,%a1
        adda.l  %d0,%a1
        move.l  %d4,%d1
        lsl.l   #5,%d1
        sub.l   %d4,%d1
        sub.l   %d4,%d1                 | 30 t
        lea     (%a3,%d1.l),%a5
        move.l  %d5,%d0
        add.l   %d5,%d0
        add.l   %d5,%d0
        lea     (%a5,%d0.l*2),%a2       | + 6 * the machine
        lea     0x1ca(%a2),%a6
        lea     0x1a(%a2),%a2           | the machine's six values
        .rept   3
        move.w  (%a6)+,32(%a0)
        move.w  (%a2),(%a0)+
        addq.l  #2,%a2
        .endr
        subq.l  #6,%a2
        WIDEN   6
        move.l  %d4,%d0
        add.l   %d4,%d0
        add.l   %d4,%d0
        lsl.l   #3,%d0
        lea     (%a3,%d0.l),%a2
        lea     0x10a(%a2),%a2          | the other 24, 24 t
        movea.l %a2,%a6
        .rept   12
        move.w  (%a6)+,(%a0)+
        .endr
        addq.l  #8,%a0
        lea     0x2e2(%a5),%a6          | the setup's other 30
        .rept   15
        move.w  (%a6)+,(%a0)+
        .endr
        WIDEN   24
        | the scene rows: scene * 0x100 + t * 0x20
        lea     SCENES,%a0
        move.l  %d4,%d0
        lsl.l   #6,%d0
        adda.l  %d0,%a0
        lsl.l   #5,%d4
        lea     0x652(%a3),%a5
        adda.l  %d4,%a5
        mvs.b   (%a3),%d0
        lsl.l   #8,%d0
        lea     (%a5,%d0.l),%a1
        mvs.b   1(%a3),%d0
        lsl.l   #8,%d0
        lea     (%a5,%d0.l),%a2
        moveq   #8,%d1
6:      .rept   4
        move.b  (%a1)+,(%a0)+
        move.b  (%a2)+,(%a0)+
        .endr
        subq.l  #1,%d1
        bne.s   6b
        jmp     0x4000c28e
