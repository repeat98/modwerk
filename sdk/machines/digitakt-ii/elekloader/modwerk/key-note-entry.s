/* SPDX-License-Identifier: GPL-2.0-or-later */
        .text
/* Stock's played note on: (view, track, pitch, velocity, ...). Replays the displaced LEA and MOVEQ. */
        .globl core_key_note_on
core_key_note_on:
        move.l 16(%sp),-(%sp)
        move.l 16(%sp),-(%sp)
        move.l 16(%sp),-(%sp)
        jsr core_key_note_press
        lea 12(%sp),%sp
        tst.l %d0
        bne.s 1f
        lea -36(%sp),%sp
        moveq #15,%d0
        jmp 0x4005c5ee
1:      rts

/* Off: (view, track, pitch). */
        .globl core_key_note_off
core_key_note_off:
        move.l 12(%sp),-(%sp)
        move.l 12(%sp),-(%sp)
        jsr core_key_note_release
        addq.l #8,%sp
        tst.l %d0
        bne.s 1f
        lea -16(%sp),%sp
        moveq #15,%d0
        jmp 0x4005c6b6
1:      rts
