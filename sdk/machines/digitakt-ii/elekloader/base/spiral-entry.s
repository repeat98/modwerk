| SPDX-License-Identifier: GPL-3.0-or-later
| OS 1.17 intro setup takes its scene list in d0 and a0. Preserve the zero
| in d1 used to count scenes. The normal task and completion signal stay intact.
        .section .run, "ax"
        .globl  mw_spiral
mw_spiral:
        tst.l   mw_spiral_selected
        bne.s   .Lspiral
        move.l  40(%sp), %d0           | OS-selected scene list, including this jsr's return address
        movea.l %d0, %a0
        rts
.Lspiral:
        lea     mw_intro, %a0
        move.l  %a0, %d0
        rts
