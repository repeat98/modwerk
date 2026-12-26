/* SPDX-License-Identifier: GPL-2.0-or-later */
        .text
        .globl core_seq_note_start
        .globl core_seq_note_step
        .globl core_seq_midi_step

/* The stock event and deadline are already on the stack on PLAY. */
core_seq_note_start:
        cmpi.l  #0x4013a98c,%d7
        bne.s   start_stock
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        /* PLAY walks track records in A5 and a four-byte index in D3. */
        move.l  %d3,%d0
        lsr.l   #2,%d0
        move.l  %d0,%d1
        mulu.w  #0x6a5,%d1
        movea.l %a5,%a0
        suba.l  %d1,%a0
        move.l  16(%sp),%d1
        move.l  20(%sp),-(%sp)
        move.l  %d0,-(%sp)
        move.l  %a0,-(%sp)
        move.l  %d1,-(%sp)
        jsr     core_seq_note_start_bridge
        lea     16(%sp),%sp
        tst.l   %d0
        bne.s   start_replaced
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
start_stock:
        movea.l %d7,%a0
        jsr     (%a0)
        addq.l  #8,%sp
        jmp     0x400d6638
start_replaced:
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     24(%sp),%sp
        jmp     0x400d6638

/* Like PHRASES in seq-note-bridge.c. Runtime slot 6 follows four core
 * events, so its row pointer is at (6 - 4) * 4. MOVEA preserves Z.
 * Read the live first word each time, including after a USB removal. */
        .macro  IF_NO_PHRASE target
        tst.l   ev_seq_audio_phrase
        bne.s   1f
        move.l  %a0,-(%sp)
        movea.l modwerk_runtime_event_row+8,%a0
        tst.l   (%a0)
        movea.l (%sp)+,%a0
        beq.s   \target
1:
        .endm

core_seq_note_step:
        tst.l   ev_seq_grid
        bne.s   step_grid
        IF_NO_PHRASE step_stock
step_grid:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  %d2,-(%sp)             /* lookahead */
        move.l  %d1,-(%sp)             /* step, including rests */
        move.l  %d7,-(%sp)             /* audio track */
        move.l  %d0,-(%sp)             /* scheduled pattern */
        jsr     core_seq_grid_observe
        lea     16(%sp),%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
step_stock:
        /* Keep the constructor's actual pattern argument across a switch. */
        move.l  %d0,-(%sp)
        move.l  %d7,-(%sp)
        jsr     0x400d6982
        tst.l   %d0
        beq.s   step_empty
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  28(%sp),-(%sp)          /* step */
        move.l  20(%sp),-(%sp)          /* track */
        move.l  28(%sp),-(%sp)          /* pattern */
        move.l  %d0,-(%sp)             /* event */
        jsr     core_seq_note_bridge
        lea     16(%sp),%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
        bra.s   step_done
step_empty:
        IF_NO_PHRASE step_done
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  %d7,-(%sp)
        jsr     core_seq_phrase_empty
        addq.l  #4,%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
step_done:
        jmp     0x400d8204

/* The MIDI constructor's last two arguments and its call, as core_seq_note_step has the audio one's. */
core_seq_midi_step:
        tst.l   ev_seq_midi_phrase
        bne.s   midi_grid
        move.l  %a0,-(%sp)
        movea.l modwerk_runtime_event_row+28,%a0 /* row 11: (11 - 4) * 4 */
        tst.l   (%a0)
        movea.l (%sp)+,%a0
        beq.s   midi_stock
midi_grid:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  %d2,-(%sp)             /* lookahead */
        move.l  %d1,-(%sp)             /* step, including rests */
        move.l  %d7,-(%sp)             /* MIDI track */
        move.l  %d0,-(%sp)             /* scheduled pattern */
        jsr     core_seq_midi_observe
        lea     16(%sp),%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
midi_stock:
        move.l  %d0,-(%sp)
        move.l  %d7,-(%sp)
        jsr     0x400d6e88
        tst.l   %d0
        bne.s   midi_done
        tst.l   ev_seq_midi_phrase
        bne.s   midi_empty
        movea.l modwerk_runtime_event_row+28,%a0
        tst.l   (%a0)
        beq.s   midi_done
midi_empty:
        move.l  %d7,-(%sp)
        jsr     core_seq_midi_empty
        addq.l  #4,%sp
        clr.l   %d0                    /* still no event */
midi_done:
        jmp     0x400d821e
