| SPDX-License-Identifier: MIT
| Based on Sam Banks' browse-path-guard (octabam 513012d, LICENSE.octabam).
| OS 1.40C builds folder/name in three 260-byte buffers. Reject a path that
| cannot fit in full. A prefix could name a different sample.
        .text
        .globl  bpg_cat, bpg_join
        .equ    PATHMAX, 259

| The browser appends "/" and then a single filename. An empty destination
| on the second call means the slash failed. Never turn that into a relative
| filename. An empty root folder still accepts its slash.
bpg_cat:
        movea.l 4(%sp),%a0
        movea.l 8(%sp),%a1
        move.l  %a0,%d0
        tst.b   (%a0)
        bne.s   1f
        moveq   #0,%d1
        move.b  (%a1),%d1
        cmpi.l  #47,%d1
        bne.s   5f
1:      move.l  #PATHMAX,%d1
2:      tst.b   (%a0)
        beq.s   3f
        subq.l  #1,%d1
        bcs.s   4f
        addq.l  #1,%a0
        bra.s   2b
3:      tst.b   (%a1)
        beq.s   6f
        subq.l  #1,%d1
        bcs.s   4f
        move.b  (%a1)+,(%a0)+
        bra.s   3b
4:      movea.l %d0,%a0
6:      clr.b   (%a0)
5:      rts

| Both format operands are "%s/%s". Return the length, or an empty path
| and zero if the separator or either part would overrun the destination.
bpg_join:
        movea.l 4(%sp),%a0
        movea.l 12(%sp),%a1
        moveq   #0,%d0
        bsr.s   9f
        cmpi.l  #PATHMAX,%d0
        bcc.s   8f
        move.b  #47,(%a0)+
        addq.l  #1,%d0
        movea.l 16(%sp),%a1
        bsr.s   9f
        tst.b   (%a1)
        beq.s   7f
8:      movea.l 4(%sp),%a0
        moveq   #0,%d0
7:      clr.b   (%a0)
        rts
9:      cmpi.l  #PATHMAX,%d0
        bcc.s   0f
        tst.b   (%a1)
        beq.s   0f
        move.b  (%a1)+,(%a0)+
        addq.l  #1,%d0
        bra.s   9b
0:      rts
