; TRANSIENT -- a transient shaper for FX1 or FX2 of any track, with no threshold.
; MIT licence: see LICENSE.
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y.
; One detector for both channels (the louder one), so the image stays put.
; Per call: the peak of the call's frames feeds a peak hold P, its log2 L
; (a shift ladder and a quadratic, in bits/32), a fast follower F of L
; (2.9 ms) and two slow references: A rises with TIME (5-50 ms) and falls
; with F, R rises with F and falls slowly (186 ms). F - A is positive only
; on an onset, R - F only in a tail, the same at any level, because they are
; differences of logs. Past a 0.5-bit dead zone each sets its amount (full
; at 2.5 bits): the onset amount or the tail amount;
; the gain in bits is onset x ATCK + tail x SUST + OUT, turned into a linear
; gain by exp2 (a quadratic and a shift). Every coefficient scales with the
; call's frame count n7, so a trig split does not change the timing.
; Per sample: the linear gain glides to its target (1/8 a sample), MIX
; glides (1/64), wet = dry x gain, out = dry + MIX (wet - dry); MIX at 127
; is exactly the wet, 0 exactly the dry. At ATCK = SUST = OUT = 0 the gain
; is exactly 2^-6 x 2^6, so the defaults are a bit-exact passthrough.
;
; Knobs, value<<16 (page 1 at x:(r6+0..4)):
;   ATCK, SUST, OUT  (knob - 64)/64 x 2 bits (+-12 dB), kept in bits/16
;   TIME             per-frame rise of S, 2^(16 h), h = H0 + H1 knob/128
;   MIX              knob/128, 127 and above exactly full wet
;
; State (X, offsets from r7; init writes $00..$0f):
;   $00 P (peak hold)  $01 F  $02 A  $03/$04 gain target/run
;   $05/$06 MIX target/run  $07 seeded  $08 A's rise this call
;   $09 ATCK  $0a SUST  $0b OUT  $0c the call's peak  $0d R
; Every product is the signed mpy/mac x0,y1 form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #16,>tsclr
        move    a,x:(r5)+
tsclr:
        nop
        move    #>$000080,x0
        move    x0,x:(r7+$00)
        move    #>$c00000,x0
        move    x0,x:(r7+$01)
        move    x0,x:(r7+$02)
        move    x0,x:(r7+$0d)
        rts

proc:
        move    #>$ffffff,m4
; ATCK, SUST, OUT: (word - 64<<16) / 4, in bits/16 (2 bits = $100000).
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        asr     #2,a,a
        move    a,x:(r7+$09)
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        sub     y0,a
        asr     #2,a,a
        move    a,x:(r7+$0a)
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        sub     y0,a
        asr     #2,a,a
        move    a,x:(r7+$0b)
; TIME: A's rise a frame, 2^(16 h), h = H0 + H1 t; times n7 for this call.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$e5371f,y1
        mpy     x0,y1,a
        move    #>$c1b911,y0
        add     y0,a
        bsr     tsexp
        move    a1,x0
        move    n7,a
        asl     #18,a,a
        move    a1,y1
        mpy     x0,y1,a
        asl     #5,a,a
        move    a1,x:(r7+$08)
; MIX: knob/128, 127 and above exactly full wet.
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$05)
; The call's peak: the larger |sample| of both channels.
        move    r0,r4
        clr     b
        do      n7,>tspeak
        move    x:(r4)+,a
        abs     a
        move    a,x0
        cmp     x0,b
        tlt     x0,b
        move    x:(r4)+,a
        abs     a
        move    a,x0
        cmp     x0,b
        tlt     x0,b
tspeak:
        nop
        move    b,x:(r7+$0c)
; P: the hold falls n7/1024 of itself a call (23 ms) and one LSB, rises to
; the peak at once, and never below 2^-16.
        move    n7,a
        asl     #13,a,a
        move    a1,y1
        move    x:(r7+$00),x0
        mpy     x0,y1,b
        move    x0,a
        sub     b,a
        move    #>1,y0
        sub     y0,a
        move    x:(r7+$0c),x0
        cmp     x0,a
        tlt     x0,a
        move    #>$000080,x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$00)
; L = log2 P in bits/32: shift P up to [0.5, 1), one bit at a time, counting.
        move    #>$fc0000,b
        do      #15,>tslog
        move    a1,x0
        asl     #1,a,a
        move    a1,x1
        move    b1,y0
        move    #>$040000,y1
        sub     y1,b
        move    b1,y1
        move    y0,b
        move    #>$400000,y0
        move    x0,a
        cmp     y0,a
        tlt     x1,a
        tlt     y1,b
tslog:
        nop
; The mantissa m in [0.5, 1): u = 2m - 1, log2(1 + u) ~ u + K u (1 - u).
        move    #>$400000,y0
        sub     y0,a
        asl     #1,a,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x1
        move    #>$562de0,y1
        mpy     x0,y1,a
        move    x1,x0
        move    #>$e9d220,y1
        mac     x0,y1,a
        asr     #4,a,a
        add     b,a
; F moves n7/128 of the way to L a call (2.9 ms).
        move    a1,x0
        move    n7,a
        asl     #16,a,a
        move    a1,y1
        move    x:(r7+$01),y0
        move    x0,a
        sub     y0,a
        move    a,x0
        mpy     x0,y1,a
        add     y0,a
        move    a1,x:(r7+$01)
; A (the onset reference) rises toward F by TIME's step and falls with F at
; once; R (the tail reference) rises with F at once and falls n7/8192 of the
; way a call (186 ms). So F - A > 0 only on an onset, R - F > 0 only in a tail.
        move    x:(r7+$01),a
        move    x:(r7+$02),x1
        sub     x1,a
        move    a,x0
        move    x:(r7+$08),y1
        mpy     x0,y1,b
        move    b,y0
        move    x1,a
        add     y0,a
        move    x0,b
        tst     b
        move    x:(r7+$01),y0
        tle     y0,a
        move    a1,x:(r7+$02)
        move    x:(r7+$0d),x1
        move    x:(r7+$01),a
        sub     x1,a
        move    a,x0
        move    n7,a
        asl     #10,a,a
        move    a1,y1
        mpy     x0,y1,a
        add     x1,a
        move    x0,b
        tst     b
        move    x:(r7+$01),y0
        tge     y0,a
        move    a1,x:(r7+$0d)
; Onset amount (F - A - 0.5 bit) x 16, tail amount (R - F - 0.5 bit) x 16,
; each limited to [0, 1); the gain in bits/16, less 6 bits for exp2.
        move    x:(r7+$01),a
        move    x:(r7+$02),x1
        sub     x1,a
        move    #>$020000,y0
        sub     y0,a
        asl     #4,a,a
        move    a,x0
        move    x0,a
        move    #>0,y0
        tst     a
        tlt     y0,a
        move    a1,x0
        move    x:(r7+$09),y1
        mpy     x0,y1,b
        move    x:(r7+$0d),a
        move    x:(r7+$01),x1
        sub     x1,a
        move    #>$020000,y0
        sub     y0,a
        asl     #4,a,a
        move    a,x0
        move    x0,a
        move    #>0,y0
        tst     a
        tlt     y0,a
        move    a1,x0
        move    x:(r7+$0a),y1
        mac     x0,y1,b
        move    x:(r7+$0b),y0
        add     y0,b
        move    #>$300000,y0
        sub     y0,b
        move    b,a
        bsr     tsexp
        move    a1,x:(r7+$03)
; The first call after init starts both glides on their targets.
        move    x:(r7+$07),a
        tst     a
        bne     tsseeded
        move    x:(r7+$03),x0
        move    x0,x:(r7+$04)
        move    x:(r7+$05),x0
        move    x0,x:(r7+$06)
        move    #>1,x0
        move    x0,x:(r7+$07)
tsseeded:
; A glide within 64 LSB of its target snaps onto it.
        move    x:(r7+$03),a
        move    x:(r7+$04),x0
        sub     x0,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        move    x:(r7+$04),b
        move    x:(r7+$03),y0
        tlt     y0,b
        move    b1,x:(r7+$04)
        move    x:(r7+$05),a
        move    x:(r7+$06),x0
        sub     x0,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        move    x:(r7+$06),b
        move    x:(r7+$05),y0
        tlt     y0,b
        move    b1,x:(r7+$06)
; The samples: both glides, then each channel in place.
        do      n7,>tsdone
        move    x:(r7+$03),a
        move    x:(r7+$04),x0
        sub     x0,a
        asr     #3,a,a
        add     x0,a
        move    a1,x:(r7+$04)
        move    x:(r7+$05),a
        move    x:(r7+$06),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$06)
        bsr     tsch
        move    b,x:(r0)+
        bsr     tsch
        move    b,x:(r0)+
tsdone:
        nop
        rts

; One channel: dry at x:(r0); out in b (the caller's store limits it).
; wet = dry x gain x 64, limited; out = dry + m (wet - dry), from halves so
; m = 0 is exactly the dry; m = $7fffff is exactly the wet.
tsch:
        move    x:(r0),x0
        move    x:(r7+$04),y1
        mpy     x0,y1,a
        asl     #6,a,a
        move    a,x1
        move    x0,y0
        move    x1,a
        sub     y0,a
        asr     #1,a,a
        move    a,x0
        move    x:(r7+$06),y1
        move    y0,b
        asr     #1,b,b
        mac     x0,y1,b
        asl     #1,b,b
        move    x:(r7+$06),a
        move    #>$7fffff,y0
        cmp     y0,a
        teq     x1,b
        rts

; exp2: a = h, -0.75 <= h < 0 (bits/16) -> a1 = 2^(16 h). n = floor(16 h),
; f = 16 h - n; 2^f / 2 ~ 1/2 + f (A/2 + B/2 f), shifted right -n - 1.
tsexp:
        move    a,b
        asr     #19,b,b
        move    b1,y1
        move    y1,b
        neg     b
        move    #>1,y0
        sub     y0,b
        move    b1,x1
        move    y1,b
        asl     #19,b,b
        sub     b,a
        asl     #4,a,a
        move    a1,x0
        move    #>$15be77,y1
        mpy     x0,y1,a
        move    #>$2a4189,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$400000,y0
        add     y0,a
        asr     x1,a,a
        rts
