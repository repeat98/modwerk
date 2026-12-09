| SPDX-License-Identifier: GPL-3.0-or-later
| OS 1.54 selector adapters. No stock code/tables are copied.
| UI-only ids 164/165 map to spare MIDI destination slots 41/42. Only the
| existing destination word is saved; UI ids are never saved in a project.
        .text
        .align 2
        .globl mvl_midi_destination
mvl_midi_destination:
        move.l  4(%sp),%d0
        cmp.l   #41,%d0
        beq.s   1f
        cmp.l   #42,%d0
        beq.s   2f
        | Reestablish the guarded entry's inputs, then let stock do the lookup.
        moveq   #52,%d1
        jmp     0x40078fac
1:      move.l  #164,%d0
        rts
2:      move.l  #165,%d0
        rts

        .globl mvl_destination_slot
mvl_destination_slot:
        move.l  4(%sp),%d1
        cmp.l   #164,%d1
        beq.s   1f
        cmp.l   #165,%d1
        beq.s   2f
        | Stock's next instruction consumes this comparison's carry.
        cmp.l   #164,%d1
        jmp     0x40078d8a
1:      moveq   #41,%d0
        rts
2:      moveq   #42,%d0
        rts

        .globl mvl_destination_flags
mvl_destination_flags:
        move.l  4(%sp),%d1
        cmp.l   #164,%d1
        beq.s   1f
        cmp.l   #165,%d1
        beq.s   1f
        cmp.l   #164,%d1
        jmp     0x400790f4
1:      | Eligible for the existing LFO destination list, not a new parameter.
        move.l  #0x0e00,%d0
        rts

        | The project's MIDI LFO codec has a separate, closed mapping. RAM
        | slots are not file enums: extend both directions without copying its
        | stock conversion table. Unrecognized stock inputs still delegate.
        .globl mvl_encode_destination
mvl_encode_destination:
        move.w  6(%sp),%d0
        cmp.w   #41,%d0
        beq.s   1f
        cmp.w   #42,%d0
        beq.s   2f
        clr.w   %d0
        lea     -136(%sp),%sp
        jmp     0x400792ba
1:      moveq   #45,%d0
        rts
2:      moveq   #46,%d0
        rts

        .globl mvl_decode_destination
mvl_decode_destination:
        move.w  6(%sp),%d0
        cmp.w   #45,%d0
        beq.s   1f
        cmp.w   #46,%d0
        beq.s   2f
        clr.w   %d0
        lea     -132(%sp),%sp
        jmp     0x40079504
1:      moveq   #41,%d0
        rts
2:      moveq   #42,%d0
        rts

        .globl mvl_destination_row
mvl_destination_row:
        | This callback returns a stock std::string through hidden A0, not a
        | bitmap. Its explicit arguments are the functor and a list item.
        lea     -12(%sp),%sp
        movem.l %d2/%a2-%a3,(%sp)
        move.l  %a0,%a2
        move.l  20(%sp),-(%sp)
        jsr     0x400c41e0
        addq.l  #4,%sp
        cmp.l   #164,%d0
        beq.s   1f
        cmp.l   #165,%d0
        beq.s   1f
        move.l  %a2,%a0
        movem.l (%sp),%d2/%a2-%a3
        lea     12(%sp),%sp
        jmp     0x400a4448
1:      move.l  %d0,-(%sp)
        move.l  %a2,-(%sp)
        jsr     mvl_make_destination_row
        addq.l  #8,%sp
        movem.l (%sp),%d2/%a2-%a3
        lea     12(%sp),%sp
        rts

        .globl mvl_destination_label
mvl_destination_label:
        | Installed on the MIDI callback, never the separate audio callback.
        | Unexpected tracks and ordinary destinations delegate unchanged.
        move.l  0x4197c6b4,%d0
        subq.l  #8,%d0
        cmp.l   #7,%d0
        bhi.s   3f
        move.l  8(%sp),%d0
        asr.l   #8,%d0
        cmp.l   #41,%d0
        beq.s   1f
        cmp.l   #42,%d0
        bne.s   3f
1:      | The MIDI callback has two text rows and its own clear rectangle.
        | Tail-call authored C with the original five cdecl arguments.
        jmp     mvl_draw_destination_label
3:      jmp     0x40065d3e
