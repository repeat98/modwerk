| SPDX-License-Identifier: GPL-3.0-or-later
| The envelopes' own tempo (README.md, "The envelopes' tempo"; dsp_loader.py ENVELOPE_READS). The DSP's AMP and FILTER
| envelopes take their rate from halfword 1 of the track record. That halfword is HOLD, which only the ColdFire uses:
| stock counts it while it builds the record, a machine may read or replace it until the frame's renders are over, and
| a module may show it later. So the tempo goes in only while the eight records are sent:
| - mw_envelope_send, from dl_state3 (dsp_core1.s), once a frame, right before stock's transfers of the records to
|   core 1 and core 0 (frame-transfer states 4 and 5): keeps each HOLD and puts the record's own tempo there, halfword
|   31, or the word a module gives in ot_envelope_tempo;
| - mw_envelope_sent, at the start of state 6, which stock enters once state 5's transfer is done: puts HOLD back.
| Both run in the eDMA interrupt, which has saved d0-d1 and a0-a1.
| A chain that stops in between never reaches state 6: dsp.c's recover() calls mw_envelope_restore before the next frame.
        .text
        .global mw_envelope_send, mw_envelope_sent, mw_envelope_restore
        .equ PING_SENT,0x800000e4       | the half of the records being sent; stock builds the other, 0x800000e0
        .equ HOLDS,0x80000112           | halfword 1 of track 1's record: 64 bytes a track, 512 a half

mw_envelope_send:
        moveq #1,%d0
        and.l PING_SENT,%d0
        moveq #9,%d1
        lsl.l %d1,%d0
        addi.l #HOLDS,%d0
        move.l %d0,sent
        movea.l %d0,%a0
        lea hold,%a1
        .irp track,0,1,2,3,4,5,6,7
        move.w 64*\track(%a0),(%a1)+
        move.w 64*\track+60(%a0),64*\track(%a0)
        .endr
        .ifdef MW_ENVELOPE_ROW          | --site-events: ot_envelope_tempo's records, a 0 after the last
        movea.l modwerk_runtime_event_row+MW_ENVELOPE_ROW,%a1
        tst.l (%a1)
        bne modules
        .endif
        rts

        .ifdef MW_ENVELOPE_ROW
modules:
        lea -12(%sp),%sp
        movem.l %d2/%a2-%a3,(%sp)
        movea.l %a1,%a2
        move.l %a0,%d1
        subi.l #HOLDS,%d1
        lsr.l #5,%d1                    | the same half, eight words each
1:      move.l (%a2)+,%d0
        beq 5f
        movea.l %d0,%a1
        move.l (%a1),%d0                | the record's words; none: the next record
        beq 1b
        movea.l %d0,%a1
        adda.l %d1,%a1
        movea.l %a0,%a3
        moveq #4,%d2
2:      move.l (%a1)+,%d0               | two tracks
        beq 4f
        clr.l -4(%a1)                   | sent once
        tst.w %d0
        beq 3f
        move.w %d0,64(%a3)
3:      swap %d0
        tst.w %d0
        beq 4f
        move.w %d0,(%a3)
4:      lea 128(%a3),%a3
        subq.l #1,%d2
        bne 2b
        bra 1b
5:      movem.l (%sp),%d2/%a2-%a3
        lea 12(%sp),%sp
        rts
        .endif

mw_envelope_sent:
        bsr mw_envelope_restore
        clr.b %d0                       | the instructions the hook replaced
        move.b %d0,0xfc0a400c
        jmp 0x40004b4c

mw_envelope_restore:
        move.l sent,%d0
        beq 1f
        movea.l %d0,%a0
        lea hold,%a1
        .irp track,0,1,2,3,4,5,6,7
        move.w (%a1)+,64*\track(%a0)
        .endr
        clr.l sent
1:      rts

        .data
        .balign 4
sent:   .long 0                         | the first HOLD of the half being sent, 0 while every record holds its own
hold:   .fill 8,2,0
