| SPDX-License-Identifier: GPL-3.0-or-later
| Every frame stock blends 30 parameters of each of the eight tracks between
| scene A and scene B. One that neither scene locks (both lock bytes 0xff)
| comes out as it went in, so skip a track whose 30 pairs are all unlocked.
| Entered at 0x4000ce5a, the head of the track loop: a2 the track's 64-byte
| lock record, a0 its crossfader weights, a4 and a3 its two parameter records,
| d5 twice the tracks left. Free here: d0, d6, a1.

        .text
        .globl  scene_rest
scene_rest:
        movea.l %a2,%a1
        move.l  (%a1)+,%d0
        .rept   14
        and.l   (%a1)+,%d0
        .endr
        not.l   %d0
        beq.s   1f
        move.l  (%a0)+,%d0              | displaced
        movea.l %a4,%a1                 | displaced
        moveq   #6,%d6                  | displaced
        jmp     0x4000ce60
1:      addq.l  #4,%a0
        lea     64(%a2),%a2
        lea     48(%a4),%a4
        lea     64(%a3),%a3
        subq.l  #2,%d5
        bne.s   scene_rest
        jmp     0x4000cefc
