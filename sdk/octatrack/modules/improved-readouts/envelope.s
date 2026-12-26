
| ---------------------------------------------------------------------------
| The envelope times. SPDX-License-Identifier: MIT, Copyright (C) 2026 Nathaniel Pavel
|
| Stock builds the DSP's eight 64-byte track records afresh in every frame interrupt; the
| last writer is 0x40004bd4, called at 0x4000d0e4. ir_env takes that call, runs it, and
| then rewrites the envelope values in the record just built:
|   +0 ATK, +4 REL (AMP)   +20 ATK, +22 DEC (FX1)   +32 ATK, +34 DEC (FX2)   value << 8, 8 fraction bits
|   +43 AMP SYNC   +54, +56 the FX1 and FX2 ids (FILTER = 4)   +62 tempo * 24
| The DSP makes a ramp of 3.90625 ms * 2^(value * 120 / 1024) * 2880 / (+62) from a value, instant below half a
| knob step. With +62 at its largest that reaches 0.36 ms .. 10 s, so any curve is a table of values:
| ir_amp and ir_flt, one word for each knob position, interpolated between positions (scenes, LFOs). REL's gain is
| 60 dB down after 0.519 of its ramp: IR_REL more than ATK's value for the same time.
| A tempo is a sum there: the AMP adds ir_offset with SYNC on. SYNC is then set for the DSP, which reads
| +62 for the AMP only so; HOLD is stock's and has been counted before, from the real SYNC and tempo.
| 0 (instant) and REL INF stay as they are.
|
| +62 is also where a module's effect finds the tempo. A track with one on FX1 or FX2 (any id that is not stock's) so
| keeps its tempo and SYNC, and only the values change: IR_REAL less than the table's, which is for the largest +62,
| and for the FILTER, which follows +62 always, ir_offset less again. The DSP's shortest ramp is 4.07 ms at 120 BPM
| there: a shorter time, FILTER or AMP with SYNC on by the tempo, comes out as that.
|
| The setting ENVELOPE TIMES at STOCK (ir_stock) leaves every record alone. Then, and in a project that uses no
| envelope, the base puts stock's own call back (readouts.c, ir_in_use), and nothing here runs.
|
| Two kinds of track keep stock's record, tempo word and all, so that a track costs next to nothing until it needs this:
| - one stock holds stopped (its bit in 0x8000184a: from STOP to its next trig). It fades out in stock's 14 ms at most
|   and is silent. Track 8 as MASTER is no such track: the others still sound through its FILTERs, so those count.
| - one with nothing to convert: ATK 0, REL 0 or INF, no FILTER with a DPTH. At DPTH 0 the FILTER's envelope moves
|   nothing, but it runs: a DPTH that leaves 0 in the middle of a note (a scene, an LFO) finds it where stock's longer
|   time has it.
|
| What a track's values come from mostly stays the same from frame to frame, so its last result is kept (ir_seen).
|
| While no track needs this, the records are looked at in the frame of any note's start, which stock has just marked in
| the record (+60 bit 7), and in every 32nd (12 ms). A value locked on a trig is so converted from the note's first frame;
| what a knob, a scene, a slide, an LFO or a trigless lock brings up can come 12 ms late. One track that needs it brings back every
| frame.
|
| A ramp too long for that range halves +62 for its track, an octave for all its values. That would lengthen the
| shortest stages, so the first 256 frames of a note (93 ms) keep the full +62; what a long ramp gains in them is
| under 1 % of it, and the DSP takes the right rate up as soon as +62 changes.
|
| At its call site stock writes d0-d4 and a0-a3 before it reads them again (0x4000d0ea..0x4000d12c).
        .text
        .equ    IR_OCTAVE, 2185                 | one octave in values
        .equ    IR_LONGEST, 32480               | above 0x7ee6 a REL never ends
        .equ    IR_SHORTEST, 0x80               | below, the DSP takes a value as instant

| In reach of a1, stock's ping: 0x80000034 TRACK 8 is MASTER, 0x8000184a the tracks it holds stopped.
        .equ    IR_PING, 0x800000e0
        .equ    IR_MASTER, 0x80000034-0x800000e0
        .equ    IR_STOPPED, 0x8000184a-0x800000e0

| What runs in every frame is these 32 bytes, two lines of the cache: the frame's other work evicts them, and loading them
| again is what a module at rest costs. Stock comes back with a1 behind the frame's eight records, at +60 of a ninth, and
| with bit 23 of d0 clear.
        .balign 16
        .globl  ir_env
ir_env: jsr     0x40004bd4:l
ir_env_records:
        moveq   #8,%d1
1:      lea     -64(%a1),%a1
        or.l    (%a1),%d0
        subq.l  #1,%d1
        bne.s   1b
        subq.l  #1,ir_rest:l
        ble.s   .ir_look_at
        lsl.l   #8,%d0                          | +60 bit 7 of any track
        bmi.s   .ir_look_at
        rts

.ir_look_at:
        lea     -60(%a1),%a0                    | the first of the frame's eight records
        moveq   #32,%d0
        move.l  %d0,ir_rest:l
        tst.l   ir_stock:l
        bne.w   .ir_out
        lea     IR_PING:l,%a1
        move.b  IR_STOPPED(%a1),%d1
        not.l   %d1
        mvz.b   %d1,%d1                         | a bit for each track to look at
        suba.l  %a3,%a3
        tst.b   IR_MASTER(%a1)
        beq.s   1f
        bset    #7,%d1
        bne.s   1f
        lea     448(%a0),%a3                    | a MASTER held stopped: stock's fade REL does not count as a need
1:      moveq   #IR_SHORTEST-1,%d2
        moveq   #4,%d3                          | the FILTER's id
        moveq   #64,%d4
        lsl.l   #8,%d4                          | a DPTH of 0, its middle
.ir_track:
        lsr.l   #1,%d1
        bcc.s   .ir_next
        cmpa.l  %a3,%a0
        beq.s   2f
        mvs.w   (%a0),%d0                       | ATK
        cmp.l   %d2,%d0
        bgt.s   .ir_go
        mvs.w   4(%a0),%d0                      | REL
        cmp.l   %d2,%d0
        ble.s   2f
        cmpi.w  #0x7ee6,%d0
        ble.s   .ir_go
2:      mvz.w   54(%a0),%d0
        cmp.l   %d3,%d0
        bne.s   3f
        mvz.w   18(%a0),%d0
        cmp.l   %d4,%d0
        bne.s   .ir_go
3:      mvz.w   56(%a0),%d0
        cmp.l   %d3,%d0
        bne.s   .ir_next
        mvz.w   30(%a0),%d0
        cmp.l   %d4,%d0
        bne.s   .ir_go
.ir_next:
        lea     64(%a0),%a0
        tst.l   %d1
        bne.s   .ir_track
.ir_out:
        rts

| A track to convert. Its last result, while what it came from is the same: ir_seen, 64 bytes a track:
|   +0 ATK and HOLD  +4 FX1 ATK, DEC  +8 FX2 ATK, DEC  +12 REL  +14 tempo * 24, 0 with no result  +16, +18 the FX ids
|   +20 SYNC   and the results   +21 SYNC  +22 REL  +24 ATK and HOLD  +28 FX1 ATK, DEC  +32 FX2 ATK, DEC  +36 tempo * 24
.ir_go:
        clr.l   ir_rest:l                       | the next frame looks again
        move.l  %a0,%d0
        subi.l  #0x110,%d0
        andi.l  #0x1c0,%d0                      | 64 * track
        lea     ir_seen:l,%a2
        adda.l  %d0,%a2
        move.l  (%a0),%d0
        cmp.l   (%a2),%d0
        bne.s   .ir_new
        move.l  20(%a0),%d0
        cmp.l   4(%a2),%d0
        bne.s   .ir_new
        move.l  32(%a0),%d0
        cmp.l   8(%a2),%d0
        bne.s   .ir_new
        move.w  4(%a0),%d0
        cmp.w   12(%a2),%d0
        bne.s   .ir_new
        move.w  62(%a0),%d0
        cmp.w   14(%a2),%d0
        bne.s   .ir_new
        move.w  54(%a0),%d0
        cmp.w   16(%a2),%d0
        bne.s   .ir_new
        move.w  56(%a0),%d0
        cmp.w   18(%a2),%d0
        bne.s   .ir_new
        move.b  43(%a0),%d0
        cmp.b   20(%a2),%d0
        bne.s   .ir_new
        move.l  24(%a2),(%a0)
        move.l  28(%a2),20(%a0)
        move.l  32(%a2),32(%a0)
        move.w  22(%a2),4(%a0)
        move.b  21(%a2),43(%a0)
        move.w  36(%a2),62(%a0)
        bra.w   .ir_next

.ir_new:
        move.l  (%a0),(%a2)
        move.l  20(%a0),4(%a2)
        move.l  32(%a0),8(%a2)
        move.w  4(%a0),12(%a2)
        move.w  62(%a0),14(%a2)
        move.w  54(%a0),16(%a2)
        move.w  56(%a0),18(%a2)
        move.b  43(%a0),20(%a2)
        lea     -40(%sp),%sp
        movem.l %d1-%d7/%a4-%a5,(%sp)
        move.l  %a2,36(%sp)
        move.l  #IR_SHORTEST,%d5
        suba.l  %a4,%a4                         | ir_offset not read yet
        moveq   #0,%d6                          | IR_REAL on a track that keeps its tempo
        moveq   #0,%d7                          | what .ir_fit takes off a value: octaves, or for the real tempo
        mvz.w   54(%a0),%d0
        mvz.w   56(%a0),%d1
        move.l  %d0,%d2
        or.l    %d1,%d2
        lsr.l   #5,%d2
        bne.s   8f
        move.l  #IR_STOCK_FX,%d2
        btst    %d0,%d2
        beq.s   8f
        btst    %d1,%d2
        beq.s   8f
        move.w  #0x7fff,62(%a0)
        bra.s   9f
8:      bsr.w   .ir_tempo
        move.l  #IR_REAL,%d6
        move.l  %d6,%d7
        add.l   %a5,%d7
9:      mvs.w   (%a0),%d0                       | ATK
        moveq   #0,%d3                          | ATK's new value, 0 none
        cmp.l   %d5,%d0
        blt.s   1f
        lea     ir_amp:l,%a1
        bsr.w   .ir_look
        bsr.w   .ir_sync
        move.l  %d1,%d3
1:      moveq   #0,%d4                          | REL's
        mvs.w   4(%a0),%d0
        cmp.l   %d5,%d0
        blt.s   2f
        cmpi.l  #0x7ee6,%d0
        bgt.s   2f
        lea     ir_amp:l,%a1
        bsr.w   .ir_look
        addi.l  #IR_REL,%d1
        bsr.w   .ir_sync
        move.l  %d1,%d4
2:      move.l  %d3,%d1
        cmp.l   %d4,%d1
        bge.s   3f
        move.l  %d4,%d1
3:      cmpi.l  #IR_LONGEST,%d1
        bgt.w   .ir_long
.ir_put:
        tst.l   %d3
        beq.s   4f
        move.w  %d3,(%a0)
4:      tst.l   %d4
        beq.s   5f
        move.w  %d4,4(%a0)
5:      tst.l   %d6
        bne.s   8f
        move.b  #1,43(%a0)
8:      moveq   #4,%d3
        lea     12(%a0),%a2
        mvz.w   54(%a0),%d0
        cmp.l   %d3,%d0
        bne.s   6f
        bsr.s   .ir_filter
6:      lea     24(%a0),%a2
        mvz.w   56(%a0),%d0
        cmp.l   %d3,%d0
        bne.s   7f
        bsr.s   .ir_filter
7:      movea.l 36(%sp),%a2
        move.l  (%a0),24(%a2)
        move.l  20(%a0),28(%a2)
        move.l  32(%a0),32(%a2)
        move.w  4(%a0),22(%a2)
        move.b  43(%a0),21(%a2)
        move.w  62(%a0),36(%a2)
        movem.l (%sp),%d1-%d7/%a4-%a5
        lea     40(%sp),%sp
        bra.w   .ir_next

| a2 = a FILTER's six values: its ATK and DEC. Keeps d3.
.ir_filter:
        mvs.w   8(%a2),%d0
        cmp.l   %d5,%d0
        blt.s   1f
        lea     ir_flt:l,%a1
        bsr.s   .ir_look
        bsr.s   .ir_fit
        move.w  %d1,8(%a2)
1:      mvs.w   10(%a2),%d0
        cmp.l   %d5,%d0
        blt.s   2f
        lea     ir_flt:l,%a1
        bsr.s   .ir_look
        bsr.s   .ir_fit
        move.w  %d1,10(%a2)
2:      rts

| d1 less d7, inside the DSP's range.
.ir_fit:
        sub.l   %d7,%d1
        cmp.l   %d5,%d1
        blt.s   1f
        cmpi.l  #IR_LONGEST,%d1
        bgt.s   2f
        rts
1:      move.l  %d5,%d1
        rts
2:      move.l  #IR_LONGEST,%d1
        rts

| d0 = a knob value 0x0080..0x7fff, a1 = a table: d1 = the new value. Clobbers d0, d2.
.ir_look:
        move.l  %d0,%d2
        lsr.l   #8,%d2
        lea     (%a1,%d2.l*2),%a1
        mvz.w   (%a1)+,%d1
        mvz.b   %d0,%d0
        beq.s   1f
        mvz.w   (%a1),%d2
        sub.l   %d1,%d2
        mulu.w  %d0,%d2
        lsr.l   #8,%d2
        add.l   %d2,%d1
1:      rts

| d1 = an AMP value for this track: less IR_REAL where the tempo stays, else with SYNC on the tempo's offset is added
| (a4 not 0: a5 is that offset). Clobbers d0.
.ir_sync:
        sub.l   %d6,%d1
        tst.l   %d6
        bne.s   2f
        tst.b   43(%a0)
        beq.s   2f
        move.l  %a4,%d0
        bne.s   1f
        bsr.s   .ir_tempo
1:      add.l   %a5,%d1
2:      cmp.l   %d5,%d1
        bge.s   3f
        move.l  %d5,%d1
3:      rts

| a5 = ir_offset at the project's tempo, a4 = that tempo * 24. Clobbers d0.
.ir_tempo:
        movea.l ir_offset:l,%a5
        mvz.w   0x8000181e:l,%d0                | tempo * 24, as stock put it in the record
        movea.l %d0,%a4
        cmp.l   ir_tempo:l,%d0
        beq.s   1f
        move.l  %a1,-(%sp)
        move.l  %a0,-(%sp)
        move.l  %d1,-(%sp)
        move.l  %d0,-(%sp)
        bsr.l   ir_env_tempo
        movea.l %d0,%a5
        addq.l  #4,%sp
        move.l  (%sp)+,%d1
        movea.l (%sp)+,%a0
        movea.l (%sp)+,%a1
1:      rts

| d1 = the longer of the track's two AMP values, past the range: d7 = the octaves to take off, then both again.
| Its result also depends on the note's length so far, so none is kept. Never on a track that keeps its tempo.
.ir_long:
        movea.l 36(%sp),%a2
        clr.w   14(%a2)
        move.l  %a0,%d0
        subi.l  #0x110,%d0
        andi.l  #0x1c0,%d0
        lsr.l   #3,%d0                          | 8 * track
        addi.l  #0x8000485c,%d0
        movea.l %d0,%a1
        move.l  (%a1),%d2                       | the note's length so far, samples * tempo
        ble.s   1f
        move.l  #2880,%d0
        tst.b   43(%a0)
        beq.s   2f
        move.l  0x8000181c:l,%d0
2:      mulu.w  #4096,%d0
        cmp.l   %d2,%d0
        bcc.s   .ir_clip                        | its first 256 frames
1:      move.l  #32767,%d2
3:      addi.l  #IR_OCTAVE,%d7
        lsr.l   #1,%d2
        subi.l  #IR_OCTAVE,%d1
        cmpi.l  #IR_LONGEST,%d1
        bgt.s   3b
        move.w  %d2,62(%a0)
.ir_clip:
        move.l  %d3,%d1
        beq.s   4f
        bsr.w   .ir_fit
        move.l  %d1,%d3
4:      move.l  %d4,%d1
        beq.w   .ir_put
        bsr.w   .ir_fit
        move.l  %d1,%d4
        bra.w   .ir_put

        .ifdef  MODWERK_EVENTS
| PROJ > MODWERK > SETTINGS: ENVELOPE TIMES, one ot_settings record. The base keeps the choice and calls ir_apply.
        .section .rodata
ir_label:  .asciz "ENVELOPE TIMES"
ir_fine:   .asciz "FINE"
ir_stocks: .asciz "STOCK"
        .data
        .balign 4
ir_choices: .long ir_fine, ir_stocks            | the first is the one a new unit starts with
        .globl  ir_setting
ir_setting: .long 1, ir_label, 2, ir_choices, ir_apply, 0
        .endif

        .data
        .balign 4
        .globl  ir_tempo, ir_offset, ir_stock
ir_stock:  .long 0                              | 1: stock's envelope times
ir_tempo:  .long 2880                           | the tempo ir_offset belongs to
ir_offset: .long 0                              | ir_env_tempo(ir_tempo)
        .globl  ir_rest
        .comm   ir_rest, 4, 4
        .local  ir_seen
        .comm   ir_seen, 512, 16
        .text
