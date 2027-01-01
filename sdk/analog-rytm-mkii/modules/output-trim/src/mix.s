| SPDX-License-Identifier: GPL-3.0-or-later
| Output Trim's three audio loops for the ColdFire. trim.h has the same arithmetic in C for the host test.
|
| All run with MACSR at 0xa0 (fractional, saturating), so a sum past full scale is held there when it is read out and
| needs no test of its own. Each loop spreads its products over the accumulators and loads the next gain with the
| product before the last, so nothing waits for what it has just asked for. Every accumulator is left clear.

        .text

| void ot_restore(int32_t *q, int32_t r): 32 words, 48 bytes apart, each *q += 3 * r * *q
        .globl  ot_restore
        .align  4
ot_restore:
        movea.l 4(%sp),%a0
        move.l  8(%sp),%d1
        lea     -16(%sp),%sp
        movem.l %d2-%d5,(%sp)
        moveq   #8,%d5
1:      move.l  (%a0),%d0
        move.l  48(%a0),%d2
        move.l  96(%a0),%d3
        move.l  144(%a0),%d4
        move.l  %d0,%acc0
        move.l  %d2,%acc1
        move.l  %d3,%acc2
        move.l  %d4,%acc3
        .rept   3
        mac.l   %d0,%d1,%acc0
        mac.l   %d2,%d1,%acc1
        mac.l   %d3,%d1,%acc2
        mac.l   %d4,%d1,%acc3
        .endr
        movclr.l %acc0,%d0
        movclr.l %acc1,%d2
        movclr.l %acc2,%d3
        movclr.l %acc3,%d4
        move.l  %d0,(%a0)
        move.l  %d2,48(%a0)
        move.l  %d3,96(%a0)
        move.l  %d4,144(%a0)
        lea     192(%a0),%a0
        subq.l  #1,%d5
        bne.s   1b
        movem.l (%sp),%d2-%d5
        lea     16(%sp),%sp
        rts

| void ot_feed(const int32_t *rx, const int32_t *gain, int *delay, int *reverb): 32 frames of eight voices, 48 bytes
| apart; gain: delay L R, reverb L R for each voice, and two words more that are read and not used
        .globl  ot_feed
        .align  4
ot_feed:
        lea     -20(%sp),%sp
        movem.l %d2-%d4/%a2-%a3,(%sp)
        movea.l 24(%sp),%a0
        movea.l 32(%sp),%a2
        movea.l 36(%sp),%a3
        moveq   #32,%d4
1:      move.l  (%a2),%d0
        move.l  4(%a2),%d1
        move.l  (%a3),%d2
        move.l  4(%a3),%d3
        move.l  %d0,%acc0
        move.l  %d1,%acc1
        move.l  %d2,%acc2
        move.l  %d3,%acc3
        movea.l 28(%sp),%a1
        move.l  (%a1)+,%d1
        move.l  (%a1)+,%d2
        .rept   8
        move.l  (%a0)+,%d0
        mac.l   %d0,%d1,(%a1)+,%d1,%acc0
        mac.l   %d0,%d2,(%a1)+,%d2,%acc1
        mac.l   %d0,%d1,(%a1)+,%d1,%acc2
        mac.l   %d0,%d2,(%a1)+,%d2,%acc3
        .endr
        movclr.l %acc0,%d0
        movclr.l %acc1,%d1
        movclr.l %acc2,%d2
        movclr.l %acc3,%d3
        move.l  %d0,(%a2)+
        move.l  %d1,(%a2)+
        move.l  %d2,(%a3)+
        move.l  %d3,(%a3)+
        lea     16(%a0),%a0
        subq.l  #1,%d4
        bne.w   1b
        movem.l (%sp),%d2-%d4/%a2-%a3
        lea     20(%sp),%sp
        rts

| void ot_main(const int32_t *rx, const int32_t *gain, int32_t *pre): 32 frames of eight voices into the PRE pair,
| 24-bit words 64 bytes apart; gain: L R for each voice, and two words more that are read and not used
        .globl  ot_main
        .align  4
ot_main:
        lea     -12(%sp),%sp
        movem.l %d2-%d3/%a2,(%sp)
        movea.l 16(%sp),%a0
        movea.l 24(%sp),%a2
        moveq   #32,%d3
1:      move.l  (%a2),%d0
        move.l  4(%a2),%d1
        lsl.l   #8,%d0
        lsl.l   #8,%d1
        move.l  %d0,%acc0
        move.l  %d1,%acc1
        movea.l 20(%sp),%a1
        move.l  (%a1)+,%d1
        move.l  (%a1)+,%d2
        .rept   8
        move.l  (%a0)+,%d0
        mac.l   %d0,%d1,(%a1)+,%d1,%acc0
        mac.l   %d0,%d2,(%a1)+,%d2,%acc1
        .endr
        movclr.l %acc0,%d0
        movclr.l %acc1,%d1
        lsr.l   #8,%d0
        lsr.l   #8,%d1
        move.l  %d0,(%a2)
        move.l  %d1,4(%a2)
        lea     64(%a2),%a2
        lea     16(%a0),%a0
        subq.l  #1,%d3
        bne.w   1b
        movem.l (%sp),%d2-%d3/%a2
        lea     12(%sp),%sp
        rts
