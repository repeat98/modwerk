| SPDX-License-Identifier: GPL-3.0-or-later
| Exploratory OS 1.54 note-on preparation hook. The stock note append routine
| (including MIDI Expression's entry hook) still runs normally after this site.
| d2 identifies the MIDI track, a2 the current event. The original caller's
| byte at sp+75 is the outgoing velocity. JSR adds four bytes to that offset.
        .section .run, "ax"
        .balign 2
        .globl mvl_note_hook
mvl_note_hook:
        lea     -16(%sp), %sp
        movem.l %d0-%d1/%a0-%a1, (%sp)
        moveq   #0, %d0
        move.b  31(%a2), %d0
        move.l  %d0, -(%sp)
        move.l  %d2, -(%sp)
        jsr     mvl_note_velocity
        addq.l  #8, %sp
        move.b  %d0, 95(%sp)
        movem.l (%sp), %d0-%d1/%a0-%a1
        lea     16(%sp), %sp
        rts
