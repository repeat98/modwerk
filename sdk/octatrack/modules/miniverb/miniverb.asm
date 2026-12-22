; CYCLES_FORWARD_BRANCHES
; Mini Verb v4: four branches, eight in-loop allpass diffusers, 44.1 kHz.
; Own 16K allocator buffer, used as a 15,870-word ring (m = $3dfd): the slot's
; last $202 words, Sidechain Compressor's key window on T3 and T7, are never
; touched, but for this block's temporaries in the ring's unused words. r7+$20..$7f
; ($40..$7f this block's per-sample controls). No global writable state.
; Each stage runs over the whole block: safe because the shortest delay is 113 words.
; Four input allpasses, two interpolated/modulated in-loop allpasses.
; Orthogonal Householder feedback. INIT resets all state, preserves r1/n1/m1.
; 20 base,21 head,22 clear,23 mode step;24..27 targets;28..2a smooth decay/damp/F;
; 2b DC LP,2c diffused input,2d smoothed depth;2e tone target,2f tone smooth;
; 30..33 damping state;3c/3d stereo tone LP state;
; 34 mean,35 feedback*mean,36 negative send weight,37 bounded phase;
; 38..3b fully diffused branch taps,3e mix weight,3f started.
; Ring segments: write..furthest read (including modulation neighbor):
; AP: 0..113
; AP: 114..287
; AP: 288..625
; AP: 626..1075
; delay: 1076..2053
; AP mod: 2054..2466
; AP: 2467..3150
; delay: 3151..4580
; AP: 4581..5012
; AP: 5013..5900
; delay: 5901..7732
; AP mod: 7733..8361
; AP: 8362..9453
; delay: 9454..11667
; AP: 11668..12387
; AP: 12388..13749
; 13750..15869 unused; the ring wraps at 15870.

init:
        move    #>$ffffff,m4
        move    r7,r4
        move    #>$20,n4
        move    (r4)+n4
        clr     a
        do      #32,>mv_zero
        move    a,x:(r4)+
mv_zero:
        nop
        move    x:>$213,r4
        move    x:(r4),a
        move    a,x:(r7+$20)
        move    a,x:(r7+$21)
        move    #>$80,a
        move    a,x:(r7+$22)
        rts

proc:
; Bounded clearing: 128 dry calls, so the start-up timing is unchanged. The
; first four clear nothing; the last 124 clear 128 words each under the ring's
; modulus, the first of them wrapping two words to the ring start.
; Unconditional init resets every persistent scalar, even from dirty RAM.
        move    x:(r7+$22),a
        tst     a
        beq     mv_ready
        sub     #$1,a                    ; (6-bit immediate)
        move    a,x:(r7+$22)
        cmp     #>$00007c,a
        bge     mv_clrx
        asl     #$7,a,a
        move    x:(r7+$20),x0
        add     x0,a
        move    a,r4
        move    #>$3dfd,m4
        clr     a
        do      #128,>mv_clear
        move    a,y:(r4)+
mv_clear:
        nop
        move    #>$ffffff,m4
mv_clrx:
        rts
mv_ready:
; feedback .65 + .32 * knob/128, bounded at .9675.
        move    x:(r6),x0
        move    #>$28f5c3,y1
        mpy     x0,y1,a
        move    #>$533333,x0
        add     x0,a
        move    a,x:(r7+$24)
; damping lowpass coefficient .90 - .80 * knob/128.
        move    x:(r6+$1),x0
        move    #>$666666,y1
        mpy     x0,y1,b
        move    #>$733333,a
        sub     b,a
        move    a,x:(r7+$25)
; Full-wet endpoint, all other values knob/128; mix zero is exact dry.
        move    x:(r6+$5),a
        move    #$7f,x0                  ; (short immediate: bits 23-16)
        cmp     x0,a
        bne     mv_mix
        move    #>$7fffff,a
mv_mix:
        move    a,x:(r7+$26)
; SETUP A is the high field of the first packed pair. Only 1 selects SEND.
; Ramp -S between 0 (MIX) and -1 (SEND) in 256 samples, even across splits.
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    #$01,x0
        cmp     x0,a
        move    #>$008000,b
        move    #>$ff8000,x0
        teq     x0,b
        move    b,x:(r7+$23)
; Start in the requested mode. In particular SEND 0 must never seed a tail.
        move    x:(r7+$3f),a
        tst     a
        bne     mv_depth
        move    b,x:(r7+$3f)
        tst     b
        bge     mv_depth
        move    #$80,x0
        move    x0,x:(r7+$36)
mv_depth:
        move    x:(r6+$3),a
        move    a,x:(r7+$27)
; Signed wet-output tone. Center is exact neutral, endpoints are dark/bright.
        move    x:(r6+$2),a
        move    #$7f,x0                  ; (short immediate: bits 23-16)
        cmp     x0,a
        beq     mv_bright
        sub     #>$400000,a
        asl     #$1,a,a
        bra     mv_color
mv_bright:
        move    #>$7fffff,a
mv_color:
        move    a,x:(r7+$2e)
; Snap a settled sub-LSB remainder once per call, outside the sample loop.
        move    x:(r7+$2f),b
        sub     b,a
        abs     a
        move    #>$000100,x0
        cmp     x0,a
        bge     mv_glide
        move    x:(r7+$2e),a
        move    a,x:(r7+$2f)
mv_glide:
        ; RATE step 1..8, kept as an integer
        move    x:(r6+$4),a
        asr     #$10,a,a
        add     #$1,a
        nop
        move    a1,x:(r7+$3e)
        move    r0,x:(r7+$2c)
        move    r1,x:(r7+$34)
        move    n1,x:(r7+$35)
        move    m1,x:(r7+$38)
        move    r6,x:(r7+$39)
        move    n6,x:(r7+$3a)
        move    m6,x:(r7+$3b)
        move    #>$ffffff,m3
        move    #>$3dfd,x0
        move    x0,m1
        move    x0,m2
        move    x0,m4
        move    x0,m5
        move    x0,m6
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$25),x1
        move    x:(r7+$29),y1
        tfr     x1,a
        sub     y1,a
        asr     #$8,a,a
        add     y1,a
        do      n7,>mb_l01z
        tfr     x1,a        a,x:(r3)+n3 a,y1
        sub     y1,a
        asr     #$8,a,a
        add     y1,a
mb_l01z:
        move    y1,x:(r7+$29)
        move    #>$40,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$23),y0
        move    x:(r7+$36),b
        move    #0,x0
        do      n7,>mb_l02z
        add     y0,b
        tgt     x0,b
        move    b,x:(r3)+n3
mb_l02z:
        nop
        move    b,x:(r7+$36)
        move    #>$40,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$2,n3
        move    x:(r7+$26),x1
        move    x:(r7+$2a),a
        do      n7,>mb_l03z
        tfr     x1,a        a,y1
        sub     y1,a
        asr     #$8,a,a
        add     y1,a        x:(r3)+,y0
        move    a,x0
        mpy     y0,x0,b
        add     x0,b        b,y1
        tfr     y0,b        b,x:(r3)+
        sub     y1,b
        move    b,x:(r3)+n3
mb_l03z:
        nop
        move    a,x:(r7+$2a)
        move    #>$42,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$21),x0
        move    #>$000000,n5
        move    x0,r5
        move    #>$ffff8f,n4
        move    x0,r4
        move    #>$fffee1,n2
        move    x0,r2
        move    #>$fffd8f,n1
        move    x0,r1
        move    #>$fffbcd,n6
        move    x0,r6
        move    (r5)+n5
        move    (r4)+n4
        move    (r2)+n2
        move    (r1)+n1
        move    (r6)+n6
        move    #>$2,n4
        move    #>$2,n2
        move    #>$2,n1
        do      n7,>mb_l04z
        move    x:(r0)+,a
        move    x:(r0)+,x0
        add     x0,a        x:(r3),y1
        asr     #$3,a,a
        move    a,x1
        tfr     x1,a
        mac     y1,x1,a
        move    x:(r7+$2b),b
        sub     b,a         a,x1
        move    #>$0020c5,y1
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        tfr     x1,b        #$50,y0
        move    a,x:(r7+$2b)
        sub     a,b         #$60,y1
        move    y:(r4)-,x0
        move    b,a
        mac     -x0,y1,a
        tfr     x0,a        a,x0        a,y:(r5)+
        mac     x0,y1,a     y:(r2)-,x0
        mac     -x0,y1,a
        tfr     x0,a        a,x0        a,y:(r4)+n4
        mac     x0,y1,a     y:(r1)-,x0
        mac     -y0,x0,a
        tfr     x0,a        a,x0        a,y:(r2)+n2
        mac     y0,x0,a     y:(r6)+,x0
        mac     -y0,x0,a
        tfr     x0,a        a,x0        a,y:(r1)+n1
        mac     y0,x0,a
        move    a,x:(r3)+n3
mb_l04z:
        move    x:(r7+$21),x0
        move    #>$ffca18,n4
        move    x0,r4
        move    (r4)+n4
        move    x:(r7+$27),x1
        move    x:(r7+$2d),x0
        tfr     x1,a
        sub     x0,a
        asr     #$8,a,a
        add     x0,a
        do      n7,>mb_l05z
        tfr     x1,a        a,x0        a,y:(r4)+
        sub     x0,a
        asr     #$8,a,a
        add     x0,a
mb_l05z:
        move    x0,x:(r7+$2d)
        move    x:(r7+$21),x0
        move    #>$ffca18,n4
        move    x0,r4
        move    #>$ffc9b4,n5
        move    x0,r5
        move    (r4)+n4
        move    (r5)+n5
        move    x:(r7+$37),x1
        move    x:(r7+$3e),y0
        do      n7,>mb_l06z
        tfr     x1,a
        add     y0,a        y:(r4)+,y1
        and     #>$1ffff,a
        move    a1,x1
        sub     #>$10000,a
        abs     a
        asl     #$6,a,a
        move    a,x0
        mpy     x0,y1,a
        asr     #$4,a,a
        move    a,b
        asr     #$c,a,a
        and     #>$fff,b
        move    a1,y:(r5)+
        asl     #$b,b,b
        move    b,y:(r5)+
mb_l06z:
        move    x1,x:(r7+$37)
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$21),x0
        move    #>$fff7fb,n4
        move    x0,r4
        move    (r4)+n4
        move    #>$2,n4
        move    x:(r7+$30),x1
        do      n7,>mb_l07z
        move    y:(r4)-,a
        sub     x1,a        x:(r3)+n3,y1
        tfr     x1,a        a,x0
        mac     x0,y1,a
        move    a,x1        a,y:(r4)+n4
mb_l07z:
        move    x1,x:(r7+$30)
        move    x:(r7+$21),x0
        move    #>$fff7fa,n4
        move    x0,r4
        move    #>$fff69f,n5
        move    x0,r5
        move    #>$ffc9b4,n2
        move    x0,r2
        move    #>$fff65d,n1
        move    x0,r1
        move    #>$fff3b2,n6
        move    x0,r6
        move    (r4)+n4
        move    (r5)+n5
        move    (r2)+n2
        move    (r1)+n1
        move    (r6)+n6
        move    #>$2,n6
        move    #>$59999a,y1
        move    #$40,x1
        move    y:(r2)+,n5
        nop
        nop
        nop
        do      n7,>mb_l08z
        move    (r5)-n5
        move    y:(r5)-,b
        move    y:(r5)+n5,a
        sub     b,a         y:(r2)+,y0
        tfr     b,a         a,x0
        mac     y0,x0,a     (r5)+
        move    a,x0        y:(r4),a
        mac     -x0,y1,a    (r5)+
        tfr     x0,a        a,x0        a,y:(r4)+
        mac     x0,y1,a     y:(r6)-,x0
        mac     -x1,x0,a
        move    y:(r2)+,n5
        tfr     x0,a        a,x0        a,y:(r1)+
        mac     x1,x0,a
        move    a,y:(r6)+n6
mb_l08z:
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$21),x0
        move    #>$ffee1c,n4
        move    x0,r4
        move    #>$ffec6c,n1
        move    x0,r1
        move    #>$ffe8f4,n6
        move    x0,r6
        move    (r4)+n4
        move    (r1)+n1
        move    (r6)+n6
        move    #>$2,n4
        move    #>$2,n1
        move    #>$2,n6
        move    x:(r7+$31),b
        move    #>$59999a,y0
        move    #$40,x1
        do      n7,>mb_l09z
        move    y:(r4)-,a
        sub     b,a         x:(r3)+n3,y1
        tfr     b,a         a,x0
        mac     x0,y1,a     y:(r1)-,x0
        mac     -y0,x0,a    a,b
        tfr     x0,a        a,x0        a,y:(r4)+n4
        mac     y0,x0,a     y:(r6)-,x0
        mac     -x1,x0,a
        tfr     x0,a        a,x0        a,y:(r1)+n1
        mac     x1,x0,a
        move    a,y:(r6)+n6
mb_l09z:
        move    b,x:(r7+$31)
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$21),x0
        move    #>$ffe1cc,n4
        move    x0,r4
        move    (r4)+n4
        move    #>$2,n4
        move    x:(r7+$32),x1
        do      n7,>mb_l10z
        move    y:(r4)-,a
        sub     x1,a        x:(r3)+n3,y1
        tfr     x1,a        a,x0
        mac     x0,y1,a
        move    a,x1        a,y:(r4)+n4
mb_l10z:
        move    x1,x:(r7+$32)
        move    x:(r7+$21),x0
        move    #>$ffe1cb,n4
        move    x0,r4
        move    #>$ffdf58,n5
        move    x0,r5
        move    #>$ffc9b4,n2
        move    x0,r2
        move    #>$ffdf56,n1
        move    x0,r1
        move    #>$ffdb13,n6
        move    x0,r6
        move    (r4)+n4
        move    (r5)+n5
        move    (r2)+n2
        move    (r1)+n1
        move    (r6)+n6
        move    #>$2,n6
        move    #>$59999a,y1
        move    #$40,x1
        move    y:(r2)+,n5
        nop
        nop
        nop
        do      n7,>mb_l11z
        move    (r5)+n5
        move    y:(r5)+,b
        move    y:(r5)-n5,a
        sub     b,a         y:(r2)+,y0
        tfr     b,a         a,x0
        mac     y0,x0,a     
        move    a,x0        y:(r4),a
        mac     -x0,y1,a    
        tfr     x0,a        a,x0        a,y:(r4)+
        mac     x0,y1,a     y:(r6)-,x0
        mac     -x1,x0,a
        move    y:(r2)+,n5
        tfr     x0,a        a,x0        a,y:(r1)+
        mac     x1,x0,a
        move    a,y:(r6)+n6
mb_l11z:
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$21),x0
        move    #>$ffd26d,n4
        move    x0,r4
        move    #>$ffcf9d,n1
        move    x0,r1
        move    #>$ffca4b,n6
        move    x0,r6
        move    (r4)+n4
        move    (r1)+n1
        move    (r6)+n6
        move    #>$2,n4
        move    #>$2,n1
        move    #>$2,n6
        move    x:(r7+$33),b
        move    #>$59999a,y0
        move    #$40,x1
        do      n7,>mb_l12z
        move    y:(r4)-,a
        sub     b,a         x:(r3)+n3,y1
        tfr     b,a         a,x0
        mac     x0,y1,a     y:(r1)-,x0
        mac     -y0,x0,a    a,b
        tfr     x0,a        a,x0        a,y:(r4)+n4
        mac     y0,x0,a     y:(r6)-,x0
        mac     -x1,x0,a
        tfr     x0,a        a,x0        a,y:(r1)+n1
        mac     x1,x0,a
        move    a,y:(r6)+n6
mb_l12z:
        move    b,x:(r7+$33)
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$4,n3
        move    x:(r7+$24),x1
        move    x:(r7+$28),y1
        tfr     x1,a
        sub     y1,a
        asr     #$8,a,a
        add     y1,a
        do      n7,>mb_l13z
        tfr     x1,a        a,x:(r3)+n3 a,y1
        sub     y1,a
        asr     #$8,a,a
        add     y1,a
mb_l13z:
        move    y1,x:(r7+$28)
        move    #>$43,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$5,n3
        move    #>$3dfd,m0
        move    x:(r7+$21),x0
        move    #>$fffbcc,n0
        move    x0,r0
        move    #>$fff3b1,n1
        move    x0,r1
        move    #>$ffe8f3,n4
        move    x0,r4
        move    #>$ffdb12,n5
        move    x0,r5
        move    #>$ffca4a,n6
        move    x0,r6
        move    #>$ffc950,n2
        move    x0,r2
        move    (r0)+n0
        move    (r1)+n1
        move    (r4)+n4
        move    (r5)+n5
        move    (r6)+n6
        move    (r2)+n2
        do      n7,>mb_l14z
        move    y:(r1),a
        move    y:(r4),x0
        add     x0,a        y:(r5),x1
        add     x1,a        y:(r6)+,y0
        add     y0,a        x0,y:(r2)+
        asr     #$2,a,a
        move    x:(r3)-,y1
        move    a,x0        a,y:(r2)+
        mpy     x0,y1,a     x1,y:(r2)+
        move    y:(r1),x0
        move    a,b
        asl     b           x:(r3)+n3,a
        add     a,b
        tfr     b,a
        mac     -x0,y1,a    y:(r4),x0
        tfr     b,a         a,y:(r0)+
        mac     -x0,y1,a
        tfr     b,a         a,y:(r1)+
        mac     -y1,x1,a
        tfr     b,a         a,y:(r4)+
        mac     -y1,y0,a
        move    a,y:(r5)+
mb_l14z:
        move    #>$ffffff,m0
        move    #>$2,n0
        move    x:(r7+$2e),a
        move    x:(r7+$2f),x0
        or      x0,a
        tst     a
        beq     mb_neutral
        move    x:(r7+$21),x0
        move    #>$ffc8ec,n4
        move    x0,r4
        move    (r4)+n4
        move    x:(r7+$2e),x1
        move    x:(r7+$2f),x0
        tfr     x1,a
        sub     x0,a
        asr     #$8,a,a
        add     x0,a
        do      n7,>mb_l15z
        tfr     x1,a        a,x0        a,y:(r4)+
        sub     x0,a
        asr     #$8,a,a
        add     x0,a
mb_l15z:
        move    x0,x:(r7+$2f)
        move    #>$41,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$5,n3
        move    x:(r7+$21),x0
        move    #>$ffc950,n2
        move    x0,r2
        move    #>$ffca4a,n5
        move    x0,r5
        move    #>$ffc8ec,n4
        move    x0,r4
        move    (r2)+n2
        move    (r5)+n5
        move    (r4)+n4
        move    #>$2,n2
        move    x:(r7+$2c),r0
        nop
        nop
        nop
        move    (r0)+
        move    x:(r7+$3d),y0
        do      n7,>mb_l16z
        move    y:(r2)+,x0
        move    y:(r2)+n2,a
        asl     a
        sub     x0,a        y:(r5)+,x0
        sub     x0,a
        asl     a           #$08,y1
        sub     y0,a        a,x1
        tfr     y0,a        a,x0
        mac     x0,y1,a
        tfr     a,b         y:(r4)+,y1
        sub     x1,b        a,y0
        btst    #$17,y1
        tcs     b,a
        move    a,x0
        mpy     x0,y1,a
        tfr     x1,b
        sub     a,b
        move    x:(r0),x0
        move    b,a
        asr     #$3,a,b
        sub     x0,a
        tfr     x0,b        b,x1
        asr     #$3,a,a
        move    x:(r3)-,y1
        move    a,x0
        mpy     x0,y1,a     x:(r3)+n3,y1
        mac     -y1,x1,a
        asl     #$3,a,a
        add     b,a
        move    a,x:(r0)+n0
mb_l16z:
        move    y0,x:(r7+$3d)
        move    #>$41,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$5,n3
        move    x:(r7+$21),x0
        move    #>$ffc951,n2
        move    x0,r2
        move    #>$ffca4a,n5
        move    x0,r5
        move    #>$ffc8ec,n4
        move    x0,r4
        move    (r2)+n2
        move    (r5)+n5
        move    (r4)+n4
        move    #>$2,n2
        move    x:(r7+$2c),r0
        move    x:(r7+$3c),y0
        do      n7,>mb_l17z
        move    y:(r2)+,a
        asl     a           y:(r2)+n2,x0
        sub     x0,a        y:(r5)+,x0
        sub     x0,a
        asl     a           #$08,y1
        sub     y0,a        a,x1
        tfr     y0,a        a,x0
        mac     x0,y1,a
        tfr     a,b         y:(r4)+,y1
        sub     x1,b        a,y0
        btst    #$17,y1
        tcs     b,a
        move    a,x0
        mpy     x0,y1,a
        tfr     x1,b
        sub     a,b
        move    x:(r0),x0
        move    b,a
        asr     #$3,a,b
        sub     x0,a
        tfr     x0,b        b,x1
        asr     #$3,a,a
        move    x:(r3)-,y1
        move    a,x0
        mpy     x0,y1,a     x:(r3)+n3,y1
        mac     -y1,x1,a
        asl     #$3,a,a
        add     b,a
        move    a,x:(r0)+n0
mb_l17z:
        move    y0,x:(r7+$3c)
        bra     mb_done
mb_neutral:
        move    #>$41,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$5,n3
        move    x:(r7+$21),x0
        move    #>$ffc950,n2
        move    x0,r2
        move    #>$ffca4a,n5
        move    x0,r5
        move    (r2)+n2
        move    (r5)+n5
        move    #>$2,n2
        move    x:(r7+$2c),r0
        nop
        nop
        nop
        move    (r0)+
        do      n7,>mb_l18z
        move    y:(r2)+,x0
        move    y:(r2)+n2,a
        asl     a
        sub     x0,a        y:(r5)+,x0
        sub     x0,a
        asl     a           x:(r0),x0
        asr     #$3,a,b
        sub     x0,a
        tfr     x0,b        b,x1
        asr     #$3,a,a
        move    x:(r3)-,y1
        move    a,x0
        mpy     x0,y1,a     x:(r3)+n3,y1
        mac     -y1,x1,a
        asl     #$3,a,a
        add     b,a
        move    a,x:(r0)+n0
mb_l18z:
        move    #>$41,n3
        move    r7,r3
        nop
        nop
        move    (r3)+n3
        move    #>$5,n3
        move    x:(r7+$21),x0
        move    #>$ffc951,n2
        move    x0,r2
        move    #>$ffca4a,n5
        move    x0,r5
        move    (r2)+n2
        move    (r5)+n5
        move    #>$2,n2
        move    x:(r7+$2c),r0
        do      n7,>mb_l19z
        move    y:(r2)+,a
        asl     a           y:(r2)+n2,x0
        sub     x0,a        y:(r5)+,x0
        sub     x0,a
        asl     a           x:(r0),x0
        asr     #$3,a,b
        sub     x0,a
        tfr     x0,b        b,x1
        asr     #$3,a,a
        move    x:(r3)-,y1
        move    a,x0
        mpy     x0,y1,a     x:(r3)+n3,y1
        mac     -y1,x1,a
        asl     #$3,a,a
        add     b,a
        move    a,x:(r0)+n0
mb_l19z:
mb_done:
        move    x:(r7+$21),r5
        move    n7,n5
        nop
        nop
        nop
        move    (r5)+n5
        nop
        move    r5,x:(r7+$21)
        move    #>$ffffff,m2
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$1,n0
        move    x:(r7+$34),r1
        move    x:(r7+$35),n1
        move    x:(r7+$38),m1
        move    x:(r7+$39),r6
        move    x:(r7+$3a),n6
        move    x:(r7+$3b),m6
        rts
