| Scat Johnson's ColdFire half: the transport for its DSP code, through the base's stream (ot_dsp_effects,
| runtime.json). Copyright (c) 2026 Jannik Assfalg, MIT (LICENSE).
|
| For each slot whose live effect is Scat Johnson, the base calls sj_fill every frame for the halfword the slot's
| DSP code reads a few frames on: 1 while the transport word (0x800065b8: 0 stopped, 1 playing, 2 paused) says
| stopped, else 0. engine.asm ends the event on STOP and starts its cycle at step 0 on the first hit after it, or
| as the transport runs again. A slot that gets no lane (STREAM FULL) reads as running: the cycle as in 0.1.2.
        .text
        .globl  sj_fill
| void sj_fill(unsigned slot, uint32_t frame, volatile uint16_t *in): the frame transfer's interrupt; d0/a0 only.
sj_fill:
        movea.l 12(%sp),%a0
        moveq   #0,%d0
        tst.l   (0x800065b8).l
        bne.s   1f
        moveq   #1,%d0
1:      move.w  %d0,(%a0)
        rts

| struct modwerk_dsp_effect (modwerk_events.h): no program areas, one halfword in, none out.
        .section .rodata
        .align  2
        .globl  sj_dsp_effect
sj_dsp_effect:
        .long   1               | MODWERK_DSP_EFFECT_ABI
        .long   0               | program_words
        .long   0               | program
        .long   0               | code
        .word   1               | stream_in
        .word   0               | stream_out
        .long   sj_fill         | fill
        .long   0               | take
        .long   0               | reserved
