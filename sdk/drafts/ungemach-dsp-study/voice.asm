; SPDX-License-Identifier: MIT
; Ungemach. Stereo DSP56300 source, one packet per 16 samples.
; X r7 + 0 paired pointer, 1..4 FM phase and increment. r5 = r7+5.
; X r5 + 0 Y base, 1..4 sub ramp and slopes, 5 noise LP, 6 feedback,
; 7..14 filter states/DC/previous output (4 per side), 15..31 scratch
; for noise and coefficients, 32..63 staging for pitch, cubic and output.
; Y base + 0..1023 waveforms. L base + 1024..1063 MUST be reserved
; in both X and Y. 20 phases, then 20 increments, all Q32 << 16.
init:
        move    #>$ffffff,m5
        move    #>$ffffff,m4
        move    r7,r5
        clr     a
        do      #$45,erased
        move    a,x:(r5)+
erased:
        nop
        move    x:>$213,r4
        move    x:(r4),r4
        lua     (r7+$05),r5
        move    r4,x:(r5)
        do      #$400,emptied
        move    a,y:(r4)+
emptied:
        nop
        move    r4,x:(r7)
        move    #>$2800,r5
        do      #$14,seeded
        move    p:(r5)+,x1
        move    p:(r5)+,x0
        move    x,l:(r4)+
seeded:
        nop
        do      #$14,cleared
        move    a10,l:(r4)+
cleared:
        nop
        rts

proc:
        move    x:(r0+$01),a
        tst     a
        beq     >rest
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        lua     (r7+$05),r5
        move    a1,x0
        jclr    #$e,x0,steady
        bsr     >pitch
steady:
        move    x:(r0+$01),a
        and     #>$7e,a
        beq     cached
        bsr     >slice
cached:
        move    x:(r0+$01),a
        lsr     #$c,a
        and     #$3,a
        add     #>$2828,a
        move    a1,r1
        move    p:(r1),a
        move    a1,x:(r5+$0f)
        move    x:(r0+$08),a
        and     #>$ff,a
        move    a1,x:(r5+$10)
        lua     (r0+$03),r1
        lua     (r5+$14),r2
        do      #$3,scaled
        move    x:(r1)+,a
        asl     #$b,a,a
        move    a1,x:(r2)+
scaled:
        nop
        lua     (r0+$0a),r1
        lua     (r5+$18),r2
        move    x:(r5+$05),x1
; Q12 noise weight 246 shifted to Q23.
        move    #>503808,y1
        do      #$4,dark
        move    x:(r1)+,a
        sub     #>$8000,a
        sub     x1,a
        asr     #$2,a,a
        add     x1,a
        move    a1,x0
        mpy     x0,y1,b         a1,x1
        move    b1,x:(r2)+
        move    b1,x:(r2)+
dark:
        nop
        move    x1,x:(r5+$05)
        lua     (r5+$18),r2
        move    r2,x:(r5+$11)
        lua     (r5+$20),r4
        do      #$8,halves
; With eight half-steps per packet, targets change at steps 3 and 7.
        move    lc,a
        and     #$3,a
        cmp     #$1,a
        bne     ramp
        bsr     >subvoices
ramp:
; FM sine and feedback share one full-precision phase offset.
        move    x:(r7+$01),a
        move    x:(r7+$02),a0
        move    x:(r5-$02),x1
        move    x:(r5-$01),x0
        add     x,a
        move    a1,x:(r7+$01)
        move    a0,x:(r7+$02)
        lsr     #$e,a
        add     #>$3000,a
        move    a1,r1
        move    p:(r1),x0
        move    x:(r0+$06),y1
        mpy     x0,y1,a
        move    x:(r5+$06),x0
        move    x:(r0+$07),y1
        mac     x0,y1,a
        asl     #$10,a,a
        move    a1,y1
        move    a0,y0
        move    x:(r7),r1
        lua     (r1+$14),r2
; The sub ramp keeps both values and steps in quarter samples.
; Each group pipelines the next phase into A while adding the current
; sample to B. L holds X:Y. Store A10 without limiting before adding
; the shared modulation. Read groups 3/3/2 on L and 3/2/3 on R.
        move    x:(r5+$01),b
        move    x:(r5+$03),x0
        add     x0,b
        move    b1,x:(r5+$01)
        asr     #$2,b,b
        move    l:(r1),a
        move    x:(r5),r3
        do      #$3,run00
        move    l:(r2)+,x
        add     x,a
        add     y,a             a10,l:(r1)+
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b            l:(r1),a
run00:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$3,run01
        move    l:(r2)+,x
        add     x,a
        add     y,a             a10,l:(r1)+
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b            l:(r1),a
run01:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$2,run02
        move    l:(r2)+,x
        add     x,a
        add     y,a             a10,l:(r1)+
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b            l:(r1),a
run02:
        move    b1,x:(r5+$13)
        move    x:(r5+$02),b
        move    x:(r5+$04),x0
        add     x0,b
        move    b1,x:(r5+$02)
        asr     #$2,b,b
        move    x:(r5),r3
        do      #$3,run10
        move    l:(r2)+,x
        add     x,a
        add     y,a             a10,l:(r1)+
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b            l:(r1),a
run10:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$2,run11
        move    l:(r2)+,x
        add     x,a
        add     y,a             a10,l:(r1)+
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b            l:(r1),a
run11:
        move    #>$100,n3
        lua     (r3+n3),r3
        do      #$3,run12
        move    l:(r2)+,x
        add     x,a
        add     y,a             a10,l:(r1)+
        lsr     #$10,a
        move    a1,n3
        move    y:(r3+n3),x0
        add     x0,b            l:(r1),a
run12:
        nop

; Mid/side width, then noise equally on both channels.
        move    b1,b
        move    x:(r5+$13),a
        sub     b,a             a1,x1
        asr     #$3,a,a
        add     x1,b            a1,x0
        asr     #$3,b,b
        move    b1,b
        move    x:(r5+$0f),y1
        mpy     x0,y1,a
        asl     #$b,a,a
        move    a1,x1
        move    x:(r5+$11),r2
        move    x:(r2)+,x0
        add     x0,b
        move    r2,x:(r5+$11)
        move    b1,a
        sub     x1,b
        move    b1,x:(r5+$12)
        add     x1,a
        lua     (r5+$07),r1
        bsr     >channel
        cmp     x1,a
        tgt     x1,a
        cmp     y0,a
        tlt     y0,a
        move    a1,x:(r5+$06)
        bsr     >blockdc
        move    x:(r5+$12),a
        bsr     >channel
        bsr     >blockdc
        lua     (r4+$02),r4
halves:
        nop
        lua     (r5+$20),r4
        do      #$20,copied
        move    x:(r4)+,a
        move    a1,x:(r0)+
copied:
        nop
        rts
rest:
        clr     a
        do      #$20,quiet
        move    a,x:(r0)+
quiet:
        nop
        rts

; One channel. r1 advances across band, low, DC, previous.
channel:
        move    x:(r1+$01),x1
        sub     x1,a            x:(r1),x0
        lua     (r5+$14),r2
        move    x:(r2)+,y1
        mpy     x0,y1,b         x:(r2)+,y1
        mpy     x0,y1,a         a1,x0
        mac     x0,y1,b         x:(r2),y1
        mac     x0,y1,a         x:(r1),x0
        move    a1,y0
        move    b1,a
        asl     a               y0,b
        sub     x0,a            #>$40000,x0
        cmp     x0,a
        tgt     x0,a
        move    #>-262144,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x:(r1)+
        add     x1,b
        move    b1,a
        asl     a
        sub     x1,a
        cmp     x0,a
        tgt     x0,a
        cmp     y0,a
        tlt     y0,a
        move    a1,x:(r1)+

; Drive. Truncate both powers separately to Q15 before applying gain.
        move    b1,x0
        move    x:(r5+$10),y1
        mpy     x0,y1,a         #>32767,x1
        asl     #$13,a,a
        cmp     x1,a
        tgt     x1,a
        move    #>-32767,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,b         a1,a
        asl     #$8,b,b
        add     x0,a            b1,x0
        mpy     x0,y1,b
        asl     #$8,b,b
        add     y1,a            b1,x0
        sub     x0,a
        asr     a
        move    a1,x0
        move    x:(r0+$09),y1
        mpy     x0,y1,a
        asl     #$b,a,a
        move    a1,b
        rts
blockdc:
; DC += output - ceil(DC/256). The feedback tap precedes this.
        move    x:(r1),a
        add     a,b             b1,x1
        add     #>$ff,a
        asr     #$8,a,a
        move    a1,x0
        sub     x0,b
        move    b1,x:(r1)+
        asr     #$8,b,b
        move    x1,a
        move    b1,x0
        sub     x0,a
        abs     a               a1,x1
        sub     #>24575,a
        ble     output
; Original bend with linear interpolation in the soft knee.
        move    #>$1ffff,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,b
        lsr     #$7,a
        add     #>$3400,a
        move    a1,r2
        and     #>$7f,b
        asl     #$10,b,b
        move    b1,y1
        move    p:(r2)+,a
        move    p:(r2),b
        sub     a,b
        move    b1,x0
        mac     x0,y1,a
        move    a1,a
        jclr    #$17,x1,posbend
        neg     a
posbend:
        move    a1,x1
output:
        move    x:(r1),b
        add     x1,b            x1,x:(r1)+
        asr     b
        move    b1,b
        asl     #$8,b,b
        move    b1,x:(r4)
        move    x1,a
        asl     #$8,a,a
        move    a1,x:(r4+$02)
        lua     (r4+$01),r4
        rts

; Four interpolated subs on the fourth page, updated twice per packet.
subvoices:
        move    x:(r7),r2
        move    x:(r5),a
        add     #>$300,a
        move    a1,r3
        move    r4,x:(r5+$17)
        lua     (r5+$01),r4
        lua     (r2+$10),r1
        lua     (r1+$14),r2
        do      #$2,subpair
        clr     b
        do      #$2,subread
        move    l:(r1),a
        move    l:(r2)+,x
        add     x,a
        move    a10,l:(r1)+
        move    a1,x1
        lsr     #$10,a
        move    a1,n3
        move    x1,a
        and     #>$fffe,a
        asl     #$7,a,a
        move    a1,y1
        move    y:(r3+n3),x1
        move    n3,a
        add     #$1,a
        and     #>$ff,a
        move    a1,n3
        move    y:(r3+n3),a
        sub     x1,a
        move    a1,x0
        move    x1,a
        mac     x0,y1,a
        move    a1,x0
        add     x0,b
subread:
        nop
        move    b1,x0
        move    #>5871616,y1
        mpy     x0,y1,a
        move    x:(r4),b
        asr     #$2,b,b
        move    b1,x0
        sub     x0,a
        move    a1,x:(r4+$02)
        lua     (r4+$01),r4
subpair:
        nop
        move    x:(r5+$17),r4
        rts

; Slow pitch block. Unpack 16 Q16 deviations, then add a correction
; rounded down at the original 32-bit boundary, before doubling.
; Group triples in scratch hold high, low and g >> 10. For each run,
; (2 * (g >> 10) * delta) << 17 leaves the correction in B1.
; Discard B0, align to Q32, then add g and advance by 2 or 8 samples.
pitch:
        lua     (r0+$14),r1
        lua     (r5+$2c),r2
        do      #$4,unpacked
        clr     b
        move    x:(r1)+,a
        and     #>$fff,a
        sub     #>$400,a
        move    a1,x:(r2)+
        move    x:(r1-$01),a
        and     #>$f000,a
        lsr     #$c,a
        add     a,b
        move    x:(r1)+,a
        and     #>$fff,a
        sub     #>$400,a
        move    a1,x:(r2)+
        move    x:(r1-$01),a
        and     #>$f000,a
        lsr     #$8,a
        add     a,b
        move    x:(r1)+,a
        and     #>$fff,a
        sub     #>$400,a
        move    a1,x:(r2)+
        move    x:(r1-$01),a
        and     #>$f000,a
        lsr     #$4,a
        add     a,b
        sub     #>$400,b
        move    b1,x:(r2)+
unpacked:
        nop
        move    #>-114,a
        move    a1,x:(r2)+
        move    #>75,a
        move    a1,x:(r2)+
        move    #>113,a
        move    a1,x:(r2)+
        move    #>-76,a
        move    a1,x:(r2)+
        move    x:(r0+$10),a
        move    x:(r0+$11),x0
        asl     #$10,a,a
        add     x0,a
        asr     #$8,a,a
        move    a1,x:(r5+$20)
        move    a0,x:(r5+$21)
        asr     #$2,a,b
        move    b1,x0
        move    b1,x:(r5+$22)
        asr     a
        move    a1,x:(r5+$29)
        move    a0,b
        and     #>$ff0000,b
        move    b1,x:(r5+$2a)
        asr     #$2,a,b
        move    b1,x:(r5+$2b)
        move    x:(r0+$12),y1
        mpy     x0,y1,a
        asl     #$f,a,a
        move    a1,x:(r5+$23)
        move    a0,x:(r5+$24)
        asr     #$2,a,b
        move    b1,x:(r5+$25)
        move    x:(r0+$13),y1
        mpy     x0,y1,a
        asl     #$f,a,a
        move    a1,x:(r5+$26)
        move    a0,x:(r5+$27)
        asr     #$2,a,b
        move    b1,x:(r5+$28)
        asl     a
        move    a1,x:(r5-$02)
        move    a0,x:(r5-$01)
        lua     (r5+$2c),r1
        move    x:(r7),r2
        lua     (r2+$14),r2
        move    x:(r5+$20),n2
        move    x:(r5+$21),y0
        move    x:(r5+$22),x0
        do      #$3,tuned0
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b10,l:(r2)+
tuned0:
        nop
        move    x:(r5+$23),n2
        move    x:(r5+$24),y0
        move    x:(r5+$25),x0
        do      #$3,tuned1
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b10,l:(r2)+
tuned1:
        nop
        move    x:(r5+$26),n2
        move    x:(r5+$27),y0
        move    x:(r5+$28),x0
        do      #$2,tuned2
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b10,l:(r2)+
tuned2:
        nop
        move    x:(r5+$20),n2
        move    x:(r5+$21),y0
        move    x:(r5+$22),x0
        do      #$3,tuned3
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b10,l:(r2)+
tuned3:
        nop
        move    x:(r5+$23),n2
        move    x:(r5+$24),y0
        move    x:(r5+$25),x0
        do      #$2,tuned4
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b10,l:(r2)+
tuned4:
        nop
        move    x:(r5+$26),n2
        move    x:(r5+$27),y0
        move    x:(r5+$28),x0
        do      #$3,tuned5
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$1,b,b
        move    b10,l:(r2)+
tuned5:
        nop
        move    x:(r5+$29),n2
        move    x:(r5+$2a),y0
        move    x:(r5+$2b),x0
        do      #$4,tuned6
        move    x:(r1)+,y1
        mpy     x0,y1,b         n2,y1
        asl     #$11,b,b
        move    b1,b
        asr     #$8,b,b
        add     y,b
        asl     #$3,b,b
        move    b10,l:(r2)+
tuned6:
        nop
        rts

; One 32-sample slice per packet while moving. Tables in P omit the
; duplicate end point. Short mips wrap by 64 and use the original cubic.
slice:
        sub     #$2,a
        asl     #$4,a,a
        move    x:(r5),x1
        add     x1,a
        move    a1,r3
        move    x:(r0+$0e),a
        add     #>$4000,a
        move    a1,r1
        move    x:(r0+$0f),a
        add     #>$4000,a
        move    a1,r2
        move    x:(r0+$08),a
        and     #>$ff00,a
        asl     #$7,a,a
        move    a1,y1
        move    x:(r0+$01),x0
        jset    #$0,x0,cubic
        do      #$20,longwave
        move    p:(r1)+,a
        move    p:(r2)+,b
        sub     a,b
        move    b1,x0
        mac     x0,y1,a
        move    a1,y:(r3)+
longwave:
        nop
        rts
cubic:
        move    #>$3f,m1
        move    #>$3f,m2
        lua     (r5+$20),r4
        do      #$b,shortwave
        move    p:(r1)+,a
        move    p:(r2)+,b
        sub     a,b
        move    b1,x0
        mac     x0,y1,a
        move    a1,x:(r4)+
shortwave:
        nop
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        lua     (r5+$20),r4
; rig.py bounds every cubic point before assembly.
        do      #$8,expanded
        move    x:(r4+$01),a
        move    a1,y:(r3)+
        move    #>-589824,y1
        move    x:(r4)+,x0
        mpy     x0,y1,a         #>7274496,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>1900544,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>-196608,y1
        move    x:(r4),x0
        mac     x0,y1,a
        lua     (r4-$03),r4
        move    a1,y:(r3)+
        move    #>-524288,y1
        move    x:(r4)+,x0
        mpy     x0,y1,a         #>4718592,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>4718592,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>-524288,y1
        move    x:(r4),x0
        mac     x0,y1,a
        lua     (r4-$03),r4
        move    a1,y:(r3)+
        move    #>-196608,y1
        move    x:(r4)+,x0
        mpy     x0,y1,a         #>1900544,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>7274496,y1
        move    x:(r4)+,x0
        mac     x0,y1,a         #>-589824,y1
        move    x:(r4),x0
        mac     x0,y1,a
        lua     (r4-$02),r4
        move    a1,y:(r3)+
expanded:
        nop
        rts
