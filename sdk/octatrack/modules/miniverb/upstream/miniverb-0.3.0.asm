; CYCLES_FORWARD_BRANCHES
; Mini Verb v4: four branches, eight in-loop allpass diffusers, 44.1 kHz.
; Own 16K allocator buffer, used as a 15,870-word ring (m = $3dfd): the slot's
; last $202 words, Sidechain Compressor's key window on T3 and T7, are never
; touched. r7+$20..$3f. No global writable state.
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
; RATE is an 8-way control: AGU step 1..8, 0.336..2.692 Hz.
        move    x:(r6+$4),a
        asr     #$10,a,a
        add     #$1,a                    ; (6-bit immediate)
        move    a,n2
        move    #>$ffffff,m2
        move    x:(r7+$37),r2
        move    #>$3dfd,m4
        move    #>$3dfd,m5
        move    x:(r7+$21),r5
        move    #>$1,n0
        do      n7,>mv_end
; Smooth target $24 into $28.
        move    x:(r7+$24),a
        move    x:(r7+$28),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$28)
; Smooth target $25 into $29.
        move    x:(r7+$25),a
        move    x:(r7+$29),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$29)
; Smooth target $26 into $2a.
        move    x:(r7+$26),a
        move    x:(r7+$2a),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$2a)
        move    x:(r7+$27),a
        move    x:(r7+$2d),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$2d)
; Smooth signed tone per sample. Sub-LSB settling happens outside the loop.
        move    x:(r7+$2e),a
        move    x:(r7+$2f),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$2f)
        move    #>$ffff8f,n5            ; AP 113's read offset, loaded well before its use
; The store limits at -1. Clamp the other end at zero. With smoothed F,
; feed = 1 - S + S*F and output = dry + F*(1-S)*(wet-dry) + S*wet.
; At S=0 this keeps the original mixer and the full input, bit for bit.
        move    x:(r7+$36),a
        move    x:(r7+$23),x0
        add     x0,a
        move    #0,x0
        tgt     x0,a
        move    a,x:(r7+$36)
        move    x:(r7+$2a),x0
        move    x:(r7+$36),y1
        mpy     x0,y1,b
        add     x0,b        b,x1
        move    b,x:(r7+$3e)
        move    y1,b
        sub     x1,b
        move    b,y1
; Mono input with headroom, DC highpass via a 0.001 lowpass subtraction.
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #$3,a,a
        move    a,x1
        move    x1,a
        mac     y1,x1,a
        move    a,x1
        move    x:(r7+$2b),b
        sub     b,a
        move    a,x0
        move    #>$0020c5,y1
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$2b)
        move    x1,b
        sub     a,b
        move    b,a
; The four input diffusers: each n5 offset is loaded right after the access
; before it, so the wait an address register needs before use overlaps the
; work between taps (the first is loaded above, before the DC highpass).
; Each allpass keeps its tap in x0. Load it into a while the limited
; write goes to x0, and read the following tap alongside the final MAC.
; Input diffuser 113, g=0.75.
        move    y:(r5+n5),x0
        move    #>$fffee1,n5            ; the next read (AP 173)
        move    #$60,y1                 ; 0.75 (short immediate: bits 23-16)
        mac     -x0,y1,a
        move    a,y:(r5)                ; offset 0: no n5
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
; Input diffuser 173, g=0.75: y1 still holds it from 113.
        move    #>$ffff8e,n5            ; this write
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$fffd8f,n5            ; the next read (AP 337)
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
; Input diffuser 337, g=0.625.
        move    #>$fffee0,n5            ; this write
        move    #$50,y1                 ; 0.625
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$fffbcd,n5            ; the next read (AP 449)
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
; Input diffuser 449, g=0.625: y1 still holds it from 337.
        move    #>$fffd8e,n5            ; this write
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$fff7fb,n5            ; branch 1's delay read, below the LFO
        tfr     x0,a        a,x0
        mac     x0,y1,a
        move    a,x:(r7+$2c)
; One continuous per-sample triangle; split calls do not change its timebase.
; Triangle Q23 * smoothed DEPTH -> Q12 samples (0..64); x1=whole,
; y0=fraction. First allpasses in branches 1/3 move in opposite directions with adjacent taps.
        move    (r2)+n2
        move    r2,a
        and     #>$1ffff,a             ; M=0x1ffff selects LINEAR, not modulo
        move    a1,r2                 ; phase is nonnegative, extension stays zero
        sub     #>$10000,a
        abs     a
        asl     #$6,a,a
        move    a,x0
        move    x:(r7+$2d),y1
        mpy     x0,y1,a
        asr     #$4,a,a
        move    a,b
        asr     #$c,a,a
        move    a1,x1                  ; integer only; do not negate fractional A0
        and     #>$fff,b
; B2 stays zero: phase/product/fraction are nonnegative and bounded.
        asl     #$b,b,b
        move    b,y0
; Branch 1: delay 977, damping, AP 347, AP 683.
        move    y:(r5+n5),a             ; n5 loaded after the last input diffuser
        move    x:(r7+$29),y1
        move    x:(r7+$30),b
        sub     b,a
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$30)
        move    a,y1             ; park input while interpolating the AP read
        move    #>$fff69f,a
        sub     x1,a
        move    a,n5
        lua     (r5+n5),r4
        move    #>$fff7fa,n5
        move    y:(r4)-,b
        move    y:(r4),a
        sub     b,a
        move    a,x0
        mpy     y0,x0,a
        add     b,a
        move    a,b
        move    y1,a
        move    b,x0
        move    #>$59999a,y1
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$fff3b2,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
        move    #>$fff65d,n5
        move    #$40,y1                 ; 0.5 (short immediate: bits 23-16)
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$ffee1c,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a
        move    a,x:(r7+$38)
; Branch 2: delay 1429, damping, AP 431, AP 887.
        move    y:(r5+n5),a
        move    #>$ffec6c,n5
        move    x:(r7+$29),y1
        move    x:(r7+$31),b
        sub     b,a
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$31)
        move    y:(r5+n5),x0
        move    #>$ffee1b,n5
        move    #>$59999a,y1
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$ffe8f4,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
        move    #>$ffec6b,n5
        move    #$40,y1                 ; 0.5 (short immediate: bits 23-16)
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$ffe1cc,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a
        move    a,x:(r7+$39)
; Branch 3: delay 1831, damping, AP 563, AP 1091.
        move    y:(r5+n5),a
        move    x:(r7+$29),y1
        move    x:(r7+$32),b
        sub     b,a
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$32)
        move    a,y1             ; park input while interpolating the AP read
        move    #>$ffdf58,a
        add     x1,a
        move    a,n5
        lua     (r5+n5),r4
        move    #>$ffe1cb,n5
        move    y:(r4)+,b
        move    y:(r4),a
        sub     b,a
        move    a,x0
        mpy     y0,x0,a
        add     b,a
        move    a,b
        move    y1,a
        move    b,x0
        move    #>$59999a,y1
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$ffdb13,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
        move    #>$ffdf56,n5
        move    #$40,y1                 ; 0.5 (short immediate: bits 23-16)
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$ffd26d,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a
        move    a,x:(r7+$3a)
; Branch 4: delay 2213, damping, AP 719, AP 1361.
        move    y:(r5+n5),a
        move    #>$ffcf9d,n5
        move    x:(r7+$29),y1
        move    x:(r7+$33),b
        sub     b,a
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$33)
        move    y:(r5+n5),x0
        move    #>$ffd26c,n5
        move    #>$59999a,y1
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$ffca4b,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a     y:(r5+n5),x0
        move    #>$ffcf9c,n5
        move    #$40,y1                 ; 0.5 (short immediate: bits 23-16)
        mac     -x0,y1,a
        move    a,y:(r5+n5)
        move    #>$fffbcc,n5
        tfr     x0,a        a,x0
        mac     x0,y1,a
        move    a,x:(r7+$3b)
; Store the MEAN, not half-sum: sum/2 can exceed Q23 and its saturation
; would break the intended matrix at large signal levels.
; Store mean and feedback*mean; reconstruct 2*g*mean - g*di in the wide
; accumulator using MAC, then add input and saturate only the final line.
        move    x:(r7+$38),a
        move    x:(r7+$39),x0
        add     x0,a
        move    x:(r7+$3a),x0
        add     x0,a
        move    x:(r7+$3b),x0
        add     x0,a
        asr     #$2,a,a
        move    a,x:(r7+$34)
        move    x:(r7+$28),y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x:(r7+$35)
; line 1 = diffused input + feedback * (half-sum - di).
        move    x:(r7+$2c),x1
        move    x:(r7+$35),a
        asl     #$1,a,a
        move    x:(r7+$38),x0
        mac     -x0,y1,a
        add     x1,a
        move    a,y:(r5+n5)
        move    #>$fff3b1,n5
; line 2 = diffused input + feedback * (half-sum - di).
        move    x:(r7+$35),a
        asl     #$1,a,a
        move    x:(r7+$39),x0
        mac     -x0,y1,a
        add     x1,a
        move    a,y:(r5+n5)
        move    #>$ffe8f3,n5
; line 3 = diffused input + feedback * (half-sum - di).
        move    x:(r7+$35),a
        asl     #$1,a,a
        move    x:(r7+$3a),x0
        mac     -x0,y1,a
        add     x1,a
        move    a,y:(r5+n5)
        move    #>$ffdb12,n5
; line 4 = diffused input + feedback * (half-sum - di).
        move    x:(r7+$35),a
        asl     #$1,a,a
        move    x:(r7+$3b),x0
        mac     -x0,y1,a
        add     x1,a
        move    a,y:(r5+n5)
; Tone lives outside the feedback tank and affects only wet audio. One pole
; per channel: complementary LP/HP at about 453 Hz, alpha=1/16.
; A shared fixed crossover avoids coefficient switching at neutral.
        move    #$08,y0                 ; 1/16 (short immediate: bits 23-16)
; Stereo projections reconstruct the matrix half-sum from its mean.
        move    x:(r7+$34),a
        asl     #$1,a,a
        move    x:(r7+$3a),x0
        sub     x0,a
        move    x:(r7+$3b),x0
        sub     x0,a
        asl     #$1,a,a                 ; recover wet level outside the tank
        move    x:(r7+$2f),b
        tst     b
        beq     mv_left_mix
        move    a,x1                    ; wet input to the stereo tone pole
        move    x:(r7+$3c),b
        sub     b,a
        move    a,x0
        mpy     y0,x0,a
        add     b,a
        move    a,x:(r7+$3c)
        move    x:(r7+$2f),b
        tst     b
        bge     mv_left_band
        sub     x1,a                    ; negative high band for dark tone
mv_left_band:
        move    a,x0                    ; bright removes low band
        move    b,y1
        mpy     x0,y1,a     x1,b         ; signed tone; park wet input in parallel
        sub     a,b
        move    b,a
mv_left_mix:
; Wet projection can reach +/-4 FS; dry is bounded to +/-1 FS.
; Scale their wide difference before the 24-bit multiplier, then restore it
; in the accumulator. Only the final store limits the mixed output.
; Save wet/8 for the independent send return. Restore the wide value
; (including the low bits in a0) before forming the original difference.
        asr     #$3,a,a
        move    a,x1
        asl     #$3,a,a
        move    x:(r7+$3e),y1
        move    x:(r0),b
        sub     b,a
        asr     #$3,a,a
        move    a,x0
        mpy     x0,y1,a
        move    x:(r7+$36),y1
        mac     -y1,x1,a
        asl     #$3,a,a
        add     b,a
        move    a,x:(r0)+
        move    x:(r7+$34),a
        asl     #$1,a,a
        move    x:(r7+$39),x0
        sub     x0,a
        move    x:(r7+$3b),x0
        sub     x0,a
        asl     #$1,a,a                 ; recover wet level outside the tank
        move    x:(r7+$2f),b
        tst     b
        beq     mv_right_mix
        move    a,x1                    ; wet input to the stereo tone pole
        move    x:(r7+$3d),b
        sub     b,a
        move    a,x0
        mpy     y0,x0,a
        add     b,a
        move    a,x:(r7+$3d)
        move    x:(r7+$2f),b
        tst     b
        bge     mv_right_band
        sub     x1,a                    ; negative high band for dark tone
mv_right_band:
        move    a,x0                    ; bright removes low band
        move    b,y1
        mpy     x0,y1,a     x1,b         ; signed tone; park wet input in parallel
        sub     a,b
        move    b,a
mv_right_mix:
        asr     #$3,a,a
        move    a,x1
        asl     #$3,a,a
        move    x:(r7+$3e),y1
        move    x:(r0),b
        sub     b,a
        asr     #$3,a,a
        move    a,x0
        mpy     x0,y1,a
        move    x:(r7+$36),y1
        mac     -y1,x1,a
        asl     #$3,a,a
        add     b,a
        move    a,x:(r0)+
        move    (r5)+
mv_end:
        nop
        move    r2,x:(r7+$37)
        move    #>$ffffff,m2
        move    #>$ffffff,m4
        move    r5,x:(r7+$21)
        move    #>$ffffff,m5
        rts
