| SPDX-License-Identifier: MIT
| SPDX-FileCopyrightText: 2026 jonathanwardle1992-beep
|
| XFADER CUT -- MIN* and MAX* past MIN and MAX on the scenes' volumes: XLV, the
| track level (after the effects), and AMP XVOL (before them).
|
| Stock's XLV (hold SCENE A or B, turn LEVEL) and XVOL (the same, AMP encoder F)
| are MIN or MAX: a byte per scene and track (XLV Part + 5730 + scene * 10 + slot,
| XVOL Part + 1634 + (scene * 8 + track) * 32 + 17; 0, 127, or -1 for no lock),
| and the crossfader blends the two scenes' values. A star is the same value with
| no blend. MIN* is stored as 1. MAX* is 126 in XLV and 119 in XVOL, where stock
| itself leaves 126 and a little less (one click down from no lock). Stock writes
| no 1 or 119, and its Part check (0x40002d66, 0x40002db0) corrects only values
| under -1. The track's own XVOL must stay 127 and is never written here.
|
| With a star on either side, a track plays side A's value with the fader at
| the A end, side B's at the B end, and full in between, whatever the two are.
| So MAX* on A and MIN* on B is silent at the B end and full everywhere else, and
| MIN* on both (a scene and its copy) is silent at both ends and full between.
        .text
        .global xc_join, xc_in_use, xc_enc_a, xc_enc_b, xc_step, xc_box, xc_pre_a, xc_pre_b, xc_text
        .global xc_knob_a, xc_knob_b
        .global xc_last, xc_count, xc_dir

        .equ    MIN_STAR,  1
        .equ    MAX_STAR,  126
        .equ    PRE_MAX,   119          | MAX* in XVOL
        .equ    PAST,      4            | detents past MIN or MAX before the star

        .equ    PAIRS,     0x800010d4   | the playing Part's XLV: (A, B) bytes, T1-T8, AB, CD
        .equ    LEVELS,    0x80000c80   | what stock made of them this frame: a halfword a slot
        .equ    PRE_PAIRS, 0x80000ef6   | the same for XVOL: T1's (A, B) bytes, a track every 64
        .equ    PRE_WORDS, 0x8000011a   | XVOL in the tracks' records: 64 a track, 512 a half
        .equ    HALF,      0x800000e0   | the half stock is filling
        .equ    WEIGHTS,   0x80003c60   | a long a slot: A's weight high, B's low; 0 at the other end
        .equ    STEP,      258          | one fader position, in the weights' 0..32768
        .equ    B_IN,      2*STEP+1     | A's weight at 2: a real fader rests at 1 or 2, not 0
        .equ    B_HOLD,    3*STEP+1     | at the B end already: 3 does not leave it
        .equ    A_HOLD,    STEP+1       | at the A end already: 126 does not leave it
        .equ    MUTE_A,    0x80000006
        .equ    MUTE_B,    0x80000007
        .equ    BANK,      0x46c82456
        .equ    CUR_PART,  0x100b14cf
        .equ    CUR_TRACK, 0x100b14cc
        .equ    XVOL_PARAM, 17
        .equ    XVOL,      586739       | Part 1's XVOL locks: + (scene * 8 + track) * 32
        .equ    XLV,       590818       | Part 1's XLV rows in the bank

| ---- ev_in_use, from the UI tick: is there a star the playing Part, or a pattern
| change, could bring in? With none the base takes xc_join out of the audio frame.
| The playing Part's locks are read on every tick; the 64 scenes of the bank's four
| Parts four at a time, so a pass takes 16 ticks. A star keeps the module on until
| a whole pass finds none, and so does another bank until its first pass is done.
xc_in_use:
        lea     -16(%sp),%sp
        movem.l %d2-%d4/%a2,(%sp)
        move.l  BANK,%d0
        cmp.l   xc_bank,%d0
        beq.s   1f
        move.l  %d0,xc_bank
        clr.l   xc_row
        clr.l   xc_seen
        moveq   #1,%d1
        move.l  %d1,xc_keep
1:      moveq   #4,%d4
2:      move.l  xc_row,%d0
        move.l  %d0,%d1
        lsr.l   #4,%d1                  | the Part
        moveq   #15,%d2
        and.l   %d2,%d0                 | the scene
        move.l  #6322,%d2
        mulu.l  %d2,%d1
        add.l   xc_bank,%d1
        movea.l %d1,%a0
        movea.l %d1,%a1
        adda.l  #XLV,%a0
        adda.l  #XVOL,%a1
        move.l  %d0,%d2
        lsl.l   #3,%d2
        adda.l  %d2,%a0
        adda.l  %d0,%a0
        adda.l  %d0,%a0                 | + scene * 10
        lsl.l   #8,%d0
        adda.l  %d0,%a1                 | + scene * 8 * 32
        moveq   #8,%d3
3:      mvs.b   (%a0)+,%d0
        cmpi.l  #MIN_STAR,%d0
        beq.s   4f
        cmpi.l  #MAX_STAR,%d0
        beq.s   4f
        mvs.b   (%a1),%d0
        cmpi.l  #MIN_STAR,%d0
        beq.s   4f
        cmpi.l  #PRE_MAX,%d0
        beq.s   4f
        lea     32(%a1),%a1
        subq.l  #1,%d3
        bne.s   3b
        bra.s   5f
4:      moveq   #1,%d0
        move.l  %d0,xc_seen
        move.l  %d0,xc_keep
5:      move.l  xc_row,%d0
        addq.l  #1,%d0
        moveq   #63,%d1
        and.l   %d1,%d0
        move.l  %d0,xc_row
        bne.s   6f
        move.l  xc_seen,%d1             | a pass is done
        move.l  %d1,xc_keep
        clr.l   xc_seen
6:      subq.l  #1,%d4
        bne.w   2b
        move.l  xc_keep,%d0
        bne.s   7f
        bsr.s   xc_star_now
        tst.l   %d0
        bne.s   7f
        clr.l   xc_end                  | it starts afresh when it wakes
7:      movem.l (%sp),%d2-%d4/%a2
        lea     16(%sp),%sp
        rts

| -> d0 = 1 if the playing Part's locks hold a star, else 0. Uses d0, d1, a0.
| Stock's three values have bits 0 and 1 alike; XLV's stars do not.
xc_star_now:
        lea     PAIRS,%a0
        .rept   5
        move.l  (%a0)+,%d0
        move.l  %d0,%d1
        lsr.l   #1,%d1
        eor.l   %d1,%d0
        andi.l  #0x01010101,%d0
        bne.s   2f
        .endr
        lea     PRE_PAIRS,%a0
        moveq   #8,%d1
1:      mvs.b   (%a0),%d0
        cmpi.l  #MIN_STAR,%d0
        beq.s   2f
        cmpi.l  #PRE_MAX,%d0
        beq.s   2f
        mvs.b   1(%a0),%d0
        cmpi.l  #MIN_STAR,%d0
        beq.s   2f
        cmpi.l  #PRE_MAX,%d0
        beq.s   2f
        lea     64(%a0),%a0
        subq.l  #1,%d1
        bne.s   1b
        clr.l   %d0
        rts
2:      moveq   #1,%d0
        rts

| ---- 0x4000cf40, in the audio frame: where stock's ways through the blend join,
| before the levels are used. Then stock's two instructions there. Between the ends a
| star needs no value, only "full"; whether one plays at all matters only as the fader
| comes to an end or leaves it.
xc_join:
        lea     -44(%sp),%sp
        movem.l %d0-%d7/%a0-%a1/%a3,(%sp)
        move.l  WEIGHTS,%d0
        beq.w   .Lout                   | no crossfader message yet
        mvs.w   %d0,%d1
        neg.l   %d1                     | d1 = B's weight, d0 = A's
        swap    %d0
        mvs.w   %d0,%d0
        neg.l   %d0
        move.l  xc_end,%d4              | the end it was at: 1 A, -1 B, 0 neither
        move.l  %d4,%d5
        tst.l   %d1
        beq.s   .LatA
        cmpi.l  #B_IN,%d0
        ble.s   .LatB
        tst.l   %d4
        beq.s   .Lend
        blt.s   .LwasB
        cmpi.l  #A_HOLD,%d1
        ble.s   .Lend
        bra.s   .Lmid
.LwasB: cmpi.l  #B_HOLD,%d0
        ble.s   .Lend
.Lmid:  clr.l   %d4
        bra.s   .Lend
.LatA:  moveq   #1,%d4
        bra.s   .Lend
.LatB:  moveq   #-1,%d4
.Lend:  cmp.l   %d5,%d4
        beq.s   1f
        bsr.w   xc_star_now
        tst.l   %d0
        beq.w   .Lout                   | no star plays: as it was
        move.l  %d4,xc_end
1:      move.l  #0xffff,%d1             | both scenes count
        lea     PAIRS,%a0
        movea.l %a0,%a3                 | a3 = the bytes of the end it is at
        tst.b   MUTE_A
        beq.s   2f
        mvz.b   %d1,%d1                 | a muted scene is no lock, as in stock: only the
        tst.l   %d4                     | other one's stars count, and at the muted one's
        ble.s   2f                      | end the track is full
        clr.l   %d4
2:      tst.b   MUTE_B
        beq.s   3f
        andi.l  #0xff00,%d1
        beq.w   .Lout
        tst.l   %d4
        bge.s   3f
        clr.l   %d4
3:      tst.l   %d4
        bge.s   4f
        addq.l  #1,%a3
4:      lea     LEVELS,%a1
        moveq   #~MIN_STAR,%d2
        moveq   #~MAX_STAR,%d3
        movea.w #MAX_STAR-1,%a2
        moveq   #2,%d6
        moveq   #18,%d5
        move.l  (%a0),%d0               | no lock in any of the ten slots: skip them
        and.l   4(%a0),%d0
        and.l   8(%a0),%d0
        and.l   12(%a0),%d0
        and.l   16(%a0),%d0
        not.l   %d0
        beq.s   5f
        bsr.s   xc_slots
5:      lea     PRE_PAIRS-PAIRS(%a0),%a0
        lea     PRE_PAIRS-PAIRS(%a3),%a3
        move.l  HALF,%d0
        lsl.l   #8,%d0
        add.l   %d0,%d0
        addi.l  #PRE_WORDS,%d0
        movea.l %d0,%a1
        moveq   #~PRE_MAX,%d3
        movea.w #PRE_MAX-1,%a2
        moveq   #64,%d6
        move.l  #448,%d5
        bsr.s   xc_slots
.Lout:  movem.l (%sp),%d0-%d7/%a0-%a1/%a3
        lea     44(%sp),%sp
        movea.l 128(%sp),%a2
        adda.l  #-2147482016,%a2
        jmp     0x4000cf4a

| a0 = the (A, B) bytes, a1 = the halfwords stock made of them, a3 = the bytes of the end
| the fader is at if d4 is not 0, d1 = the scenes that count, d2 = MIN* and d3 = this
| lock's MAX*, inverted (so no lock is 0), a2 = that MAX* - 1, d6 = from one slot to
| the next, d5 = the last one. Stock loads a2 again after the hook.
xc_slots:
        move.l  #127<<8,%d7
        tst.l   %d4
        bne.s   .Latend
1:      mvz.w   (%a0,%d5.l),%d0         | between the ends: a star is full
        not.l   %d0
        and.l   %d1,%d0
        beq.s   3f                      | no lock
        cmp.b   %d0,%d2
        beq.s   2f
        cmp.b   %d0,%d3
        beq.s   2f
        lsr.l   #8,%d0
        cmp.b   %d0,%d2
        beq.s   2f
        cmp.b   %d0,%d3
        bne.s   3f
2:      move.w  %d7,(%a1,%d5.l)
3:      sub.l   %d6,%d5
        bpl.s   1b
        rts
.Latend:
1:      mvz.w   (%a0,%d5.l),%d0
        not.l   %d0
        and.l   %d1,%d0
        beq.s   5f
        cmp.b   %d0,%d2
        beq.s   2f
        cmp.b   %d0,%d3
        beq.s   2f
        lsr.l   #8,%d0
        cmp.b   %d0,%d2
        beq.s   2f
        cmp.b   %d0,%d3
        bne.s   5f
2:      mvs.b   (%a3,%d5.l),%d0         | a star at an end: that side's value
        bmi.s   4f                      | no lock: full
        subq.l  #1,%d0
        ble.s   3f                      | MIN and MIN*
        cmp.l   %a2,%d0
        beq.s   4f                      | MAX*
        addq.l  #1,%d0
        lsl.l   #8,%d0
        move.w  %d0,(%a1,%d5.l)
        bra.s   5f
3:      clr.w   (%a1,%d5.l)
        bra.s   5f
4:      move.w  %d7,(%a1,%d5.l)
5:      sub.l   %d6,%d5
        bpl.s   1b
        rts

| ---- LEVEL turned with SCENE A or B held, in place of stock's MIN / MAX pick
| d6 = the turn, d7 = the scene; d4 = the byte stock then stores everywhere
xc_enc_a:
        bsr.s   xc_step
        bsr.w   xc_wake
        jmp     0x4005313c
xc_enc_b:
        bsr.s   xc_step
        bsr.w   xc_wake
        jmp     0x400536e0

| a star may just have been set: on from the next tick, whatever the pass has seen
xc_wake:
        moveq   #1,%d0
        move.l  %d0,xc_seen
        move.l  %d0,xc_keep
        rts

xc_step:
        mvz.b   CUR_PART,%d0
        move.l  #6322,%d1
        muls.l  %d1,%d0
        add.l   BANK,%d0
        move.l  %d7,%d1
        lsl.l   #3,%d1
        add.l   %d1,%d0
        add.l   %d7,%d0
        add.l   %d7,%d0
        mvz.b   CUR_TRACK,%d1
        add.l   %d1,%d0
        movea.l %d0,%a0
        adda.l  #XLV,%a0
        mvs.b   (%a0),%d4
        bsr.w   xc_turn
        tst.l   %d1
        blt.s   .Ldown
        cmpi.l  #MAX_STAR,%d4
        beq.s   .Ldone
        cmpi.l  #MIN_STAR,%d4
        beq.s   .Lmin
        cmpi.l  #127,%d4
        bne.s   .Lmax
        add.l   xc_count,%d0
        move.l  %d0,xc_count
        cmpi.l  #PAST,%d0
        blt.s   .Ldone
        moveq   #MAX_STAR,%d4
.Ldone: rts
.Ldown: cmpi.l  #MIN_STAR,%d4
        beq.s   .Ldone
        cmpi.l  #MAX_STAR,%d4
        beq.s   .Lmax
        tst.l   %d4
        bne.s   .Lmin
        add.l   xc_count,%d0
        move.l  %d0,xc_count
        cmpi.l  #PAST,%d0
        blt.s   .Ldone
        moveq   #MIN_STAR,%d4
        rts
.Lmax:  moveq   #127,%d4
        clr.l   xc_count
        rts
.Lmin:  clr.l   %d4
        clr.l   xc_count
        rts

| a0 = the lock, d6 = the turn -> d1 = its direction, d0 = its size
xc_turn:
        moveq   #1,%d1
        move.l  %d6,%d0
        bge.s   1f
        moveq   #-1,%d1
        neg.l   %d0
1:      cmpa.l  xc_last,%a0
        bne.s   2f
        cmp.l   xc_dir,%d1
        beq.s   3f
2:      clr.l   xc_count                | another lock, or turned back
        move.l  %a0,xc_last
        move.l  %d1,xc_dir
3:      rts

| ---- an encoder turned with SCENE A or B held, just before stock stores the lock
| a3 = the parameter, d3 = stock's new value, d6 = the turn, d7 = the scene
xc_pre_a:
        bsr.s   xc_pre
        bsr.w   xc_wake
        mvz.b   CUR_TRACK,%d0
        jmp     0x40053356
xc_pre_b:
        bsr.s   xc_pre
        bsr.w   xc_wake
        mvz.b   CUR_TRACK,%d0
        jmp     0x40053926

xc_pre: move.l  %a3,%d0
        cmpi.l  #XVOL_PARAM,%d0
        bne.w   .Pret
        mvz.b   CUR_PART,%d0
        move.l  #6322,%d1
        muls.l  %d1,%d0
        add.l   BANK,%d0
        move.l  %d7,%d1
        lsl.l   #3,%d1
        mvz.b   CUR_TRACK,%d2
        add.l   %d2,%d1
        lsl.l   #5,%d1
        add.l   %d1,%d0
        movea.l %d0,%a0
        adda.l  #XVOL,%a0
        mvs.b   (%a0),%d4               | the lock before this turn
        bsr.w   xc_turn
        cmpi.l  #PRE_MAX,%d4
        beq.s   .Pmaxs
        cmpi.l  #MIN_STAR,%d4
        beq.s   .Pmins
        tst.l   %d4
        blt.s   .Pstock                 | no lock yet
        tst.l   %d1
        blt.s   .Pdown
        tst.l   %d4
        beq.s   .Pstock
        moveq   #127,%d3                | up, at MAX
        add.l   xc_count,%d0
        move.l  %d0,xc_count
        cmpi.l  #PAST,%d0
        blt.s   .Pret
        moveq   #PRE_MAX,%d3
        rts
.Pdown: tst.l   %d4
        bne.s   .Pstock
        clr.l   %d3                     | down, at MIN
        add.l   xc_count,%d0
        move.l  %d0,xc_count
        cmpi.l  #PAST,%d0
        blt.s   .Pret
        moveq   #MIN_STAR,%d3
.Pret:  rts
.Pmaxs: moveq   #PRE_MAX,%d3
        tst.l   %d1
        bgt.s   .Pret
        bra.s   .Pmax
.Pmins: moveq   #MIN_STAR,%d3
        tst.l   %d1
        blt.s   .Pret
        clr.l   %d3
        bra.s   .Pclr
.Pstock: tst.b  %d3                     | stock's pick, as a plain 0 or 127
        beq.s   .Pclr
.Pmax:  moveq   #127,%d3
.Pclr:  clr.l   xc_count
        rts

| ---- XVOL's text: f(buffer, value). MIN or MAX, or with a star
xc_text:
        move.l  4(%sp),%d1
        move.l  8(%sp),%d0
        cmpi.l  #MIN_STAR,%d0
        beq.s   1f
        cmpi.l  #PRE_MAX,%d0
        beq.s   2f
        tst.l   %d0
        jmp     0x4003b48c
1:      pea     xc_mins
        bra.s   3f
2:      pea     xc_maxs
3:      move.l  %d1,-(%sp)
        jsr     0x40013a08
        addq.l  #8,%sp
        rts

| ---- XVOL's knob, where stock picks one of its seven pictures of a switch: 2 (up
| to the left) for 0, 4 (up to the right) for anything else. The stars take the
| two that lie flat: 1 points left, 5 right. Two places draw it, for knobs of
| other parameters too: a4 = the parameter's text routine, d2 = 0 or 1
xc_knob_a:
        bsr.s   xc_knob
        jmp     0x4004770a
xc_knob_b:
        bsr.s   xc_knob
        jmp     0x4004777a
xc_knob:
        lea     0x400bde2a,%a0
        move.l  %d2,%d0
        addq.l  #1,%d0
        lsl.l   #3,%d0
        cmpa.l  #0x4003b484,%a4         | XVOL's
        bne.s   2f
        move.l  76(%sp),%d1             | the value it was called with
        cmpi.l  #MIN_STAR,%d1
        bne.s   1f
        moveq   #4,%d0
        rts
1:      cmpi.l  #PRE_MAX,%d1
        bne.s   2f
        moveq   #20,%d0
2:      rts

| ---- the XLV box: a star beside MIN or MAX. a0 = the lock, a2 = stock's text
| routine; stock goes on with d1 and its flags (< 0 no lock, 0 MIN, else MAX)
xc_box: mvs.b   (%a0),%d1
        lea     48(%sp),%sp
        cmpi.l  #MIN_STAR,%d1
        bne.s   1f
        clr.l   %d1
        bra.s   2f
1:      cmpi.l  #MAX_STAR,%d1
        bne.s   3f
        moveq   #127,%d1
2:      move.l  %d1,-(%sp)
        pea     xc_star
        pea     -1
        pea     0x2f
        pea     0x36
        pea     0x400bf10a
        pea     0x400ba876
        jsr     (%a2)
        lea     24(%sp),%sp
        move.l  (%sp)+,%d1
3:      tst.l   %d1
        jmp     0x4004da98

        .data
        .balign 4
xc_end:   .long 0
xc_bank:  .long 0
xc_row:   .long 0
xc_seen:  .long 0
xc_keep:  .long 0
xc_last:  .long 0
xc_count: .long 0
xc_dir:   .long 0
xc_star:  .asciz "*"
xc_mins:  .asciz "MIN*"
xc_maxs:  .asciz "MAX*"
        .balign 4
