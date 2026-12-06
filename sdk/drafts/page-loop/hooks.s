| PAGE LOOP's four detour stubs, in the sequencer tick's step pass (OS 1.40C).
| generate.py appends this to the compiled pageloop.c. Each stub keeps every
| register stock still needs; the C calls keep d2-d7/a2-a6 (m68k ABI).
| Track index in d3 in both passes: audio 0..7, MIDI 8..15.

        .text
        .global pl_audio_step, pl_midi_step, pl_audio_wrap, pl_midi_wrap

| 0x400a3d72, audio: a1 points at the track's step byte. Displaced (6):
| moveb %a1@,%d0 ; addql #1,%d0 ; moveb %d0,%d1. Stock then stores d0's low
| byte and compares d1's low byte with the length, so d0 = the byte to play,
| d1 = the true position.
pl_audio_step:
        move.l  %a1,-(%sp)
        move.l  %a0,-(%sp)
        mvz.b   (%a1),%d0
        move.l  %d0,-(%sp)
        move.l  %d3,-(%sp)
        jsr     pl_step
        addq.l  #8,%sp
        move.l  (%sp)+,%a0
        move.l  (%sp)+,%a1
        move.l  %d0,%d1
        lsr.l   #8,%d1
        jmp     0x400a3d78              | moveb %d0,%a1@

| 0x400a3e8c, MIDI: a2 points at the track's step byte. Displaced (6):
| moveb %a2@,%d0 ; addql #1,%d0 ; moveb %d0,%d1.
pl_midi_step:
        move.l  %a1,-(%sp)
        move.l  %a0,-(%sp)
        mvz.b   (%a2),%d0
        move.l  %d0,-(%sp)
        move.l  %d3,-(%sp)
        jsr     pl_step
        addq.l  #8,%sp
        move.l  (%sp)+,%a0
        move.l  (%sp)+,%a1
        move.l  %d0,%d1
        lsr.l   #8,%d1
        jmp     0x400a3e92              | moveb %d0,%a2@

| 0x400a3d90, audio: the track reached its length. Displaced (6):
| moveal %sp@(152),%a0 ; clrb %a0@. The byte becomes pl_wrap's answer
| (0, stock's, for a track that does not loop). d0/d1/a1 are dead here:
| stock's next call clobbers them.
pl_audio_wrap:
        movea.l 152(%sp),%a0
        move.l  %a0,-(%sp)
        move.l  %d3,-(%sp)
        jsr     pl_wrap
        addq.l  #4,%sp
        movea.l (%sp)+,%a0
        move.b  %d0,(%a0)
        jmp     0x400a3d96              | movel %d3,%sp@-

| 0x400a3eb0, MIDI: the same. Displaced (10, the manifest pads two nops):
| clrb %a2@ ; movel %d3,%sp@- ; jsr 0x400a536c.
pl_midi_wrap:
        move.l  %d3,-(%sp)
        jsr     pl_wrap
        addq.l  #4,%sp
        move.b  %d0,(%a2)
        move.l  %d3,-(%sp)
        jsr     0x400a536c
        jmp     0x400a3eba              | addql #4,%sp
