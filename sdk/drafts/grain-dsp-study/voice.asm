; SPDX-License-Identifier: MIT
; Grain. One source block = 16 stereo frames. The loader reserves
; two Y words (mid/side) for every resident Flex frame on this core.
; X(r7) + 8*k: cursor hi/lo, phase, phase step, pan, reverse, onset,
; STOP flag. 48..63: packet state. 64..95: stereo sums. 96..111: reads.
init:
        move    #>$ffffff,m5
        move    r7,r5
        clr     a
        do      #$70,cleared
        move    a,x:(r5)+
cleared:
        nop
        move    x:>$213,r5
        move    x:(r5),r5
        move    r5,x:(r7+$30)
        rts

proc:
        move    x:(r0+$01),a
        tst     a
        beq     >quiet
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    a1,x0
        jset    #$e,x0,upload
        and     #$3,a
        asl     #$8,a,a
        add     #>$3000,a
        move    a1,x:(r7+$32)
        move    x0,a
        lsr     #$8,a
        and     #$3,a
        move    a1,x:(r7+$33)
        move    x:(r0+$03),a
        asl     #$8,a,a
        move    a1,x:(r7+$31)
        move    x:(r0+$04),x0
        move    x0,x:(r7+$34)
        move    x:(r0+$05),a
        asl     #$8,a,a
        move    x:(r0+$06),x0
        add     x0,a
        move    a1,x:(r7+$35)
        move    x:(r0+$0d),a
        tst     a
        beq     steady
; One new voice. A retrigger leaves the earlier grains sounding.
        sub     #$1,a
        asl     #$3,a,a
        move    r7,r1
        move    a1,n1
        lua     (r1+n1),r1
        move    x:(r0+$0e),a
        asl     #$8,a,a
        move    a1,x:(r1)+
        clr     a
        move    a,x:(r1)+
        move    a,x:(r1)+
        move    x:(r0+$10),a
        asl     #$10,a,a
        move    x:(r0+$11),x0
        add     x0,a
        move    a1,x:(r1)+
        move    x:(r0+$0f),a
        sub     #>$8000,a
        asl     #$8,a,a
        move    a1,x:(r1)+
        move    x:(r0+$13),a
        move    a1,x:(r1)+
        move    x:(r0+$12),a
        move    a1,x:(r1)+
        clr     a
        move    a,x:(r1)
steady:
        lua     (r7+$30),r5
        lua     (r5+$10),r5
        move    r5,x:(r7+$38)
        clr     a
        do      #$20,zeroes
        move    a,x:(r5)+
zeroes:
        nop
        move    r5,x:(r7+$39)
        lua     (r0+$07),r4
        move    r7,r1
        do      #$6,voices
        move    x:(r4)+,a
        tst     a
        beq     unused
        move    a1,x:(r7+$37)
        move    r4,x:(r7+$36)
        bsr     >grain
        move    x:(r7+$36),r4
unused:
        lua     (r1+$08),r1
voices:
        nop

; Mid or side outside 16 bits implies at least one clipped channel.
; Clamp both here, then limit L/R and clear the bottom eight bits.
        move    x:(r7+$38),r5
        move    #>32767,y1
        move    #>-32768,y0
        do      #$10,finished
        move    x:(r5)+,a
        move    x:(r5)+,b
        cmp     y1,a
        tgt     y1,a
        cmp     y0,a
        tlt     y0,a
        cmp     y1,b
        tgt     y1,b
        cmp     y0,b
        tlt     y0,b
        add     b,a             a1,x0
        neg     b
        add     x0,b
        asl     #$8,a,a
        asl     #$8,b,b
        move    a,x0
        move    b,x1
        move    x0,a
        move    x1,b
        and     #>$ffff00,a
        and     #>$ffff00,b
        move    a1,x:(r0)+
        move    b1,x:(r0)+
finished:
        nop
        rts

; The upload carries 14 pairs of unsigned, biased high halfwords.
; Cache mid/side once. This also handles mono (two identical lanes).
upload:
        move    x:(r0+$03),b
        asl     b
        move    x:(r7+$30),x1
        add     x1,b
        move    b1,r4
        lua     (r0+$04),r1
        and     #$f,a
        beq     quiet
        move    #>$8000,x1
        do      a,loaded
        move    x:(r1)+,a
        move    x:(r1)+,b
        sub     x1,a
        sub     x1,b
        add     b,a             a1,x0
        neg     b
        add     x0,b
        asr     a
        asr     b
        move    a1,y:(r4)+
        move    b1,y:(r4)+
loaded:
        nop
quiet:
        clr     a
        do      #$20,silence
        move    a,x:(r0)+
silence:
        nop
        rts

; Walk the source cursor in signed Q16.32. The fraction survives every
; pitch, direction and edge change. Build only this voice's address run.
grain:
        move    x:(r7+$34),b
        move    x:(r7+$35),b0
        move    x:(r1+$05),x0
        jclr    #$0,x0,forwards
        neg     b
forwards:
        move    b1,x1
        move    b0,x0
        move    x:(r7+$30),y1
        move    x:(r7+$31),y0
        move    x:(r7+$39),r2
        move    x:(r7+$37),n2
        move    x:(r1),a
        move    x:(r1+$01),a0
        move    x:(r1+$07),b
        tst     b
        bne     >drain
; At most 32 source frames in either direction. On interior runs
; omit the two per-sample comparisons and both branches.
        cmp     #>$2000,a
        blt     border
        move    y0,b
        sub     #>$2000,b
        cmp     b,a
        bge     border
        do      n2,interior
        asr     #$7,a,b
        and     #>$fffffe,b
        add     y1,b
        add     x,a             b1,x:(r2)+
interior:
        nop
        bra     walked
border:
        do      n2,edged
        asr     #$7,a,b
        and     #>$fffffe,b
        add     y1,b
        add     x,a             b1,x:(r2)+
        blt     crossed
        cmp     y0,a
        blt     valid
crossed:
        bsr     >boundary
valid:
        nop
edged:
        nop
walked:
        nop
        move    a1,x:(r1)
        move    a0,x:(r1+$01)
        move    x:(r7+$37),a
        move    r1,x:(r7+$3a)
        move    x:(r1+$02),r3
        move    x:(r1+$03),n3
        move    x:(r1+$04),x1
        move    x:(r1+$06),n5
        move    x:(r7+$38),r5
        lua     (r5+n5),r5
        clr     b
        move    b,x:(r1+$06)
        move    x:(r7+$39),r2
        move    x:(r7+$32),r1
        move    a1,n2
        move    x1,n5
; If the window stays in one bin, fetch it once and advance the
; phase for the whole run. The square plateau uses the same path.
        sub     #$1,a
        move    a1,y1
        move    n3,x0
        mpy     x0,y1,b
        asl     #$17,b,b
        move    r3,a
        add     a,b
        move    b1,r4
        lsr     #$10,a
        lsr     #$10,b
        cmp     a,b
        beq     fixed
        move    r1,x0
        move    x0,b
        cmp     #>$3300,b
        bne     >vary
        cmp     #$8,a
        blt     >vary
        move    r4,b
        lsr     #$10,b
        cmp     #>248,b
        bge     >vary
fixed:
        move    a1,n1
        move    r4,r3
        lua     (r3+n3),r3
        move    p:(r1+n1),n4
        move    x1,a
        tst     a
        beq     >holdzero
        bgt     >holdleft
        do      n2,metright
        move    x:(r2)+,r4
        move    n4,y1
        move    y:(r4)+,x0
        mpy     x0,y1,a         y:(r4),x0
        mpy     x0,y1,b         a1,y0
        add     y0,b            b1,x1
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,a         x:(r5)+,x0
        add     y0,a            a1,b
        add     x0,a            x:(r5)-,x0
        add     x1,b            a1,x:(r5)+
        add     x0,b
        move    b1,x:(r5)+
metright:
        nop
        bra     >save
; Left pan needs opposite products rounded down independently.
holdleft:
        do      n2,metleft
        move    x:(r2)+,r4
        move    n4,y1
        move    y:(r4)+,x0
        mpy     x0,y1,a         y:(r4),x0
        mpy     x0,y1,b         a1,y0
        sub     y0,b            b1,x1
        move    b1,x0
        move    n5,y1
        mpy     -x0,y1,b
        mpy     x0,y1,a         x:(r5)+,x0
        add     y0,a
        add     x0,a            x:(r5)-,x0
        add     x1,b            a1,x:(r5)+
        add     x0,b
        move    b1,x:(r5)+
metleft:
        nop
        bra     >save
holdzero:
        do      n2,metzero
        move    x:(r2)+,r4
        move    n4,y1
        move    y:(r4)+,x0
        mpy     x0,y1,a         y:(r4),x0
        mpy     x0,y1,b         a1,y0
        move    x:(r5)+,x0
        add     x0,a            x:(r5)-,x0
        add     x0,b            a1,x:(r5)+
        move    b1,x:(r5)+
metzero:
        nop
        bra     >save
vary:
        move    x1,a
        tst     a
        beq     >center
        bgt     >leftpan
; Right pan reduces the left component by the same integer in M and S.
        do      n2,rightdone
        move    r3,a
        lsr     #$10,a
        move    a1,n1
        move    x:(r2)+,r4
        move    p:(r1+n1),y1
        move    y:(r4)+,x0
        mpy     x0,y1,a         y:(r4),x0
        mpy     x0,y1,b         a1,y0
        lua     (r3+n3),r3
        add     y0,b            b1,x1
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,a         x:(r5)+,x0
        add     y0,a            a1,b
        add     x0,a            x:(r5)-,x0
        add     x1,b            a1,x:(r5)+
        add     x0,b
        move    b1,x:(r5)+
rightdone:
        nop
        bra     >save
; Left pan needs opposite products rounded down independently.
leftpan:
        do      n2,leftdone
        move    r3,a
        lsr     #$10,a
        move    a1,n1
        move    x:(r2)+,r4
        move    p:(r1+n1),y1
        move    y:(r4)+,x0
        mpy     x0,y1,a         y:(r4),x0
        mpy     x0,y1,b         a1,y0
        lua     (r3+n3),r3
        sub     y0,b            b1,x1
        move    b1,x0
        move    n5,y1
        mpy     -x0,y1,b
        mpy     x0,y1,a         x:(r5)+,x0
        add     y0,a
        add     x0,a            x:(r5)-,x0
        add     x1,b            a1,x:(r5)+
        add     x0,b
        move    b1,x:(r5)+
leftdone:
        nop
        bra     save
center:
        do      n2,straight
        move    r3,a
        lsr     #$10,a
        move    a1,n1
        move    x:(r2)+,r4
        move    p:(r1+n1),y1
        move    y:(r4)+,x0
        mpy     x0,y1,a         y:(r4),x0
        mpy     x0,y1,b         a1,y0
        lua     (r3+n3),r3
        move    x:(r5)+,x0
        add     x0,a            x:(r5)-,x0
        add     x0,b            a1,x:(r5)+
        move    b1,x:(r5)+
straight:
        nop
save:
        move    x:(r7+$3a),r1
        move    r3,x:(r1+$02)
        move    x:(r1+$07),a
        tst     a
        beq     complete
; A STOP shortened this run. Advance through its muted tail as well.
        move    x:(r7+$3b),a
        tst     a
        beq     complete
        do      a,tailsteps
        lua     (r3+n3),r3
tailsteps:
        nop
        move    r3,x:(r1+$02)
complete:
        rts

; A pitch or EDGE change can strand a live STOP grain beyond the
; source. Advance it silently. Remember a second crossing for the
; original BNCE clamp. A mode change takes effect after this block.
drain:
        move    x:(r1+$02),r3
        move    x:(r1+$03),n3
        do      n2,muteloop
        add     x,a
        lua     (r3+n3),r3
muteloop:
        nop
        move    r3,x:(r1+$02)
        tst     a
        blt     moreunder
        cmp     y0,a
        blt     testmode
        sub     y0,a
        bra     twice
moreunder:
        add     y0,a
twice:
        move    #>2,b
        move    b1,x:(r1+$07)
testmode:
        move    x:(r7+$33),b
        cmp     #$2,b
        beq     parked
        cmp     #$3,b
        bne     rejoin
        move    x:(r1+$05),b
        eor     #$1,b
        move    b1,x:(r1+$05)
        move    x:(r1+$07),b
        cmp     #$1,b
        bne     clampend
        sub     y0,a
        bsr     >mirror
        bra     rejoin
clampend:
        and     #>$ff,a
        add     y0,a
        sub     #>$100,a
rejoin:
        clr     b
        move    b,x:(r1+$07)
parked:
        move    a1,x:(r1)
        move    a0,x:(r1+$01)
        rts

; CLMP and WRAP differ only when the ColdFire chooses the start.
boundary:
        move    x:(r7+$33),b
        cmp     #$3,b
        beq     reflect
        cmp     #$2,b
        beq     stopped
        tst     a
        blt     under
        sub     y0,a
        rts
under:
        add     y0,a
        rts
stopped:
        move    lc,b
        sub     #$1,b
        move    b1,x:(r7+$3b)
        move    b1,y1
        move    n2,b
        sub     y1,b
        move    b1,x:(r7+$37)
        move    #>1,b
        move    b1,x:(r1+$07)
        move    x:(r7+$30),y1
        tst     a
        blt     negwrap
        sub     y0,a
        rts
negwrap:
        add     y0,a
        rts
reflect:
        move    x:(r1+$05),b
        eor     #$1,b
        move    b1,x:(r1+$05)
        move    x1,b
        move    x0,b0
        neg     b
        move    b1,x1
        move    b0,x0
mirror:
; Reflect the integer part and retain the original fraction.
        asr     #$8,a,b
        move    b1,n4
        move    a0,n5
        and     #>$ff,a
        move    a1,n1
        move    n4,b
        neg     b
        sub     #$1,b
        asl     #$8,b,b
        tst     b
        bge     forwardedge
        add     y0,b
        add     y0,b
forwardedge:
        cmp     y0,b
        blt     landed
        move    y0,b
        sub     #>$100,b
landed:
        move    n1,a
        add     b,a
        move    n5,a0
        rts
