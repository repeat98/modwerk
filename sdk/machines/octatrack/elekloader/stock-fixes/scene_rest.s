| From Sam Banks, sambanks/octabam modules/scene-rest/rest.s at v0.7.4 (MIT, see LICENSE.octabam).
| SCENE REST: the crossfader's morph leaves out the parameters no scene locks.
|
| Every frame the frame builder mixes each track's 30 parameters between scene A and scene B
| (0x4000cc6c..0x4000cf3e): value = A * wA + B * wB, where an unlocked side (a scene byte with bit 7 set)
| or a muted scene stands for the track's own value. The weights are Q15 and add up to -1.0 (the product is
| subtracted), so a parameter neither scene locks gets its own value back. Those are left alone here, and
| a track with nothing to mix costs one pass over its scene bytes.
|
| Stock has three copies of the loop, each with its own mix of the level pairs after it:
|   sr_morph  0x4000ce42  jmp, no scene muted   -> 0x4000cefc
|   sr_bonly  0x4000cc96  jmp, scene A muted    -> 0x4000cd22
|   sr_aonly  0x4000cd7a  jmp, scene B muted    -> 0x4000cdfe
| In: sp+60 the playback record (6 longs a track, stride 48), sp+136 the DSP record (9 longs a track,
| stride 64), both halfword pairs; MACSR 0x60. Out: the level mix, which loads every register it uses but
| d7 (0x80000c80, put back).
|
| Until the first crossfader message the weights are 0. Stock then leaves an unlocked parameter alone with
| both scenes on (it multiplies by a literal -1.0) and zeroes it with one muted; so does this.
|
| A long of scene bytes holds two parameters: A1 B1 A2 B2.
        .text
        .globl  sr_morph, sr_aonly, sr_bonly
        .set    WEIGHTS,0x80003c60      | a long per track: the high word A's weight, the low word B's
        .set    SCENES, 0x80000ed4      | 32 (A, B) byte pairs per track, 30 used

sr_bonly:
        move.l  #0x80008000,%d7
        bra.s   sr_go
sr_aonly:
        move.l  #0x00800080,%d7
        bra.s   sr_go
sr_morph:
        moveq   #0,%d7                  | d7 = the muted scene's bytes, set as unlocked
sr_go:  movea.l 60(%sp),%a4
        movea.l 136(%sp),%a3
        lea     SCENES,%a2
        lea     WEIGHTS,%a0
        move.l  #0x80808080,%d3         | d3 = the bytes' top bits: set = no lock
sr_track:
        move.l  (%a0),%d0               | d0 = the weights
        bne.s   1f
        tst.l   %d7
        bne.w   sr_zero
1:      move.l  (%a2)+,%d1
        .rept   5
        and.l   (%a2)+,%d1
        .endr
        or.l    %d7,%d1
        and.l   %d3,%d1
        cmp.l   %d3,%d1
        bne.s   sr_play
sr_dsp: move.l  (%a2)+,%d1
        .rept   8
        and.l   (%a2)+,%d1
        .endr
        or.l    %d7,%d1
        and.l   %d3,%d1
        cmp.l   %d3,%d1
        bne.s   sr_fx
sr_next:
        addq.l  #4,%a2                  | the two spare pairs
        addq.l  #4,%a0
        lea     48(%a4),%a4
        lea     64(%a3),%a3
        cmpa.l  #WEIGHTS+32,%a0
        bne.s   sr_track
        move.l  %d7,%d0
        move.l  #0x80000c80,%d7
        tst.l   %d0
        beq.s   8f
        bmi.s   9f
        jmp     0x4000cdfe
8:      jmp     0x4000cefc
9:      jmp     0x4000cd22

| A record with a lock, two parameters a pass: a1 = the values, a5 = the end of its scene bytes, a6 the way back.
sr_play:
        movea.l %a2,%a5
        lea     -24(%a2),%a2
        movea.l %a4,%a1
        lea     sr_dsp,%a6
        bra.s   1f
sr_fx:  movea.l %a2,%a5
        lea     -36(%a2),%a2
        movea.l %a3,%a1
        lea     sr_next,%a6
1:      move.l  (%a0),%d0
        moveq   #-1,%d6                 | two parameters as stock clears them: no lock at all
        tst.l   %d7
        bne.w   sr_muted

| Both scenes on.
sr_pair:
        move.l  (%a2)+,%d1
        cmp.l   %d6,%d1
        beq.s   sr_none
        move.l  %d1,%d2
        and.l   %d3,%d2                 | d2 = which of the four bytes are no lock
        bne.s   sr_mix
        move.l  %d1,%d2                 | all four locked
        lsl.l   #8,%d1
        and.l   #0xff00ff00,%d2         | A's values, each the high byte of a word
        and.l   #0xff00ff00,%d1         | B's
        msac.w  %d2u,%d0u,%acc0
        msac.w  %d1u,%d0l,%acc0
        msac.w  %d2l,%d0u,%acc1
        msac.w  %d1l,%d0l,%acc1
        movclr.l %acc0,%d2
        move.w  %d2,(%a1)+
        movclr.l %acc1,%d2
        move.w  %d2,(%a1)+
        cmpa.l  %a5,%a2
        bne.s   sr_pair
        jmp     (%a6)
sr_none:
        addq.l  #4,%a1
        cmpa.l  %a5,%a2
        bne.s   sr_pair
        jmp     (%a6)

| One parameter of a pair, on to \next: \off its scene bytes' offset from a2. d1 = A's byte as the high byte
| of a word, d2 B's, d4 the track's value.
        .macro  PUT next
        movclr.l %acc0,%d2
        move.w  %d2,(%a1)+
        \next
        .endm
        .macro  MIX off,next
        move.w  \off(%a2),%d1
        bmi.s   2f
        move.b  %d1,%d2
        bmi.s   1f
        clr.b   %d1                     | locked in both
        lsl.l   #8,%d2
        msac.w  %d1l,%d0u,%acc0
        msac.w  %d2l,%d0l,%acc0
        PUT     \next
1:      clr.b   %d1                     | in A
        msac.w  %d1l,%d0u,(%a1),%d4,%acc0
        msac.w  %d4u,%d0l,%acc0
        PUT     \next
2:      move.b  %d1,%d2
        bmi.s   4f
        lsl.l   #8,%d2                  | in B
        msac.w  %d2l,%d0l,(%a1),%d4,%acc0
        msac.w  %d4u,%d0u,%acc0
        PUT     \next
4:      addq.l  #2,%a1
        .endm
        .macro  SECOND
        bra.s   sr_mix2
        .endm
        .macro  LOOP
        cmpa.l  %a5,%a2
        bne.w   sr_pair
        jmp     (%a6)
        .endm

sr_mix: cmp.l   %d3,%d2
        beq.s   sr_none
        MIX     -4,SECOND
sr_mix2:
        MIX     -2,LOOP
        LOOP

| One scene muted. d5 = the shift that takes the other's bytes to the high ones.
sr_muted:
        moveq   #8,%d5
        tst.l   %d7
        bmi.s   sr_one
        moveq   #0,%d5                  | B muted
        swap    %d0                     | d0's low word = the lock's weight, its high word the track's own
sr_one: move.l  (%a2)+,%d1
        cmp.l   %d6,%d1
        beq.s   4f
        lsl.l   %d5,%d1
        move.l  %d1,%d2
        and.l   #0x80008000,%d2
        bne.s   1f
        and.l   #0xff00ff00,%d1         | both locked
        msac.w  %d1u,%d0l,(%a1),%d4,%acc0
        msac.w  %d4u,%d0u,%acc0
        msac.w  %d1l,%d0l,%acc1
        msac.w  %d4l,%d0u,%acc1
        movclr.l %acc0,%d2
        move.w  %d2,(%a1)+
        movclr.l %acc1,%d2
        move.w  %d2,(%a1)+
        cmpa.l  %a5,%a2
        bne.s   sr_one
        jmp     (%a6)
1:      cmpi.l  #0x80008000,%d2
        beq.s   4f
        and.l   #0xff00ff00,%d1         | one of them
        move.l  (%a1),%d4
        tst.l   %d1
        bmi.s   2f
        msac.w  %d1u,%d0l,%acc0
        msac.w  %d4u,%d0u,%acc0
        movclr.l %acc0,%d2
        move.w  %d2,(%a1)
        bra.s   4f
2:      msac.w  %d1l,%d0l,%acc0
        msac.w  %d4l,%d0u,%acc0
        movclr.l %acc0,%d2
        move.w  %d2,2(%a1)
4:      addq.l  #4,%a1
        cmpa.l  %a5,%a2
        bne.s   sr_one
        jmp     (%a6)

| No crossfader message yet and a scene muted: stock multiplies by the weights, which are 0.
sr_zero:
        movea.l %a4,%a1
        .rept   6
        clr.l   (%a1)+
        .endr
        movea.l %a3,%a1
        .rept   9
        clr.l   (%a1)+
        .endr
        lea     60(%a2),%a2
        bra.w   sr_next
