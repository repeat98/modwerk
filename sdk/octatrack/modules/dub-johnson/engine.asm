; Dub Johnson. Jannik Assfalg, MIT. One 22.05 kHz wet path, 44.1 kHz stereo dry.
; X state: 00 base, 01 write pointer, 02 valid, 03 table, 04/05 step and phase,
; 06/07 grid fraction, delay, 08 hash, 09 density, 0a gain, 0b gate, 0c depth,
; 0d..0f SVF, 10/11 integrators, 12 tape LP, 13 feedback/4, 14/15 dry/wet,
; 16/17 wow, 18..1b read head, 1c parity, 1d prior input, 1e/1f interpolator,
; 20..23 tape tone, 24..2b scratch, 2c..2f modulation, 30..32 FIR,
; 33/34 dry and wet ramps, 35 outgoing tap fraction, 36/37 high-pass
; remainders. All ring accesses Y.
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$38,>dji0
        move    a,x:(r5)+
dji0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,x:(r7+$01)
        move    #>$fab1e0,r5
        move    r5,x:(r7+$03)
        rts
proc:
        move    x:(r7+$00),a
        move    #>$4000,x0
        cmp     x0,a
        blt     djzz
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r7,a
        lsr     #8,a
        and     #>$f,a
        lsl     #2,a
        add     #>$7fb1,a
        move    a1,r4
        nop
        move    x:(r4),a
        tst     a
        beq     djzz
        move    x:>$207,x0
        add     x0,a
        move    a1,r4
        nop
        move    x:(r4+$7),a
        and     #>$ffff,a
        move    a1,x:(r7+$06)
        move    x:(r4)+,a
        and     #>$ffff,a
        move    a1,x:(r7+$04)
; 64 releases the send. 65 also invalidates the ring and clears the filters
; without clearing 15,870 words or touching another slot's delay memory.
        move    a1,x0
        move    x0,a
        move    #>65,x0
        cmp     x0,a
        bne     djph
        move    r7,r5
        clr     a
        move    (r5)+
        move    (r5)+
        move    a,x:(r5)+
        move    (r5)+
        do      #$34,>djkl
        move    a,x:(r5)+
djkl:
        nop
        rts
djph:
        move    x:(r4)+,a
        and     #>$7fff,a
        lsl     #8,a
        move    a1,x:(r7+$05)
        move    x:(r6+$2),a
        lsr     #16,a
        move    #>$4,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,n4
        nop
        move    (r4)+n4
        nop
        move    x:(r4),a
        and     #>$ffff,a
        lsl     #6,a
        move    a1,x0
        move    x0,a
        move    #>32768,x0
        cmp     x0,a
        blt     djzz
        move    #>4034560,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$07)
; One repeatable decision per grid position. Scat Johnson's two signed hashes.
        clr     a
        move    a,x:(r7+$0a)
        move    a,x:(r7+$0c)
        move    x:(r7+$04),b
        move    #>64,x0
        cmp     x0,b
        bge     djof
        lsl     #8,b
        move    b1,x0
        move    x:(r6+$0),a
        and     #>$7f0000,a
        or      x0,a
        move    a1,x0
        bsr     djhs
        move    x0,x:(r7+$08)
        move    x:(r6+$1),a
        lsr     #16,a
        and     #>$7f,a
        move    a1,x:(r7+$09)
        move    x:(r6+$c),b
        lsr     #16,b
        and     #>$7f,b
        move    #>$1,x0
        cmp     x0,b
        beq     djra
        bgt     djfi
        add     #>$4,a
        asr     #3,a,a
        move    a1,x:(r7+$09)
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    #>$ff00,x0
        or      x0,a
        move    a1,x0
        bsr     djhs
        move    x:(r7+$04),a
        add     x0,a
        and     #>$f,a
        move    a1,x0
        move    x:(r7+$09),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        and     #>$f,a
        move    x:(r7+$09),x0
        cmp     x0,a
        bge     djof
        bra     djon
djfi:
        move    x:(r7+$06),x0
        move    x:(r7+$09),y1
        mpy     x0,y1,a
        asr     #15,a,a
        move    a0,x0
        move    x0,a
        move    #>127,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$09)
djra:
        move    x:(r7+$08),a
        and     #>$7f,a
        move    x:(r7+$09),x0
        cmp     x0,a
        bge     djof
djon:
; Per-throw gate and send amount. Width = (0.09 + 0.91 gate) * (1 - 0.56 vary * card).
        move    x:(r6+$c),a
        and     #>$7f00,a
        lsl     #8,a
        move    a1,x0
        move    #>$480000,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$08),a
        lsr     a
        and     #>$7f8000,a
        move    a1,x0
        mpy     x0,y1,a
        move    #>$7fffff,b
        sub     a,b
        move    b,y1
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$750000,y0
        move    y1,x1
        move    y0,y1
        move    #>$0b8000,a
        mac     x0,y1,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a
        move    x:(r7+$05),x0
        cmp     x0,a
        ble     djof
        move    x:(r6+$c),a
        and     #>$7f00,a
        lsl     #8,a
        move    a1,x0
        move    #>$500000,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$08),a
        and     #>$ff00,a
        lsl     #7,a
        move    a1,x0
        mpy     x0,y1,a
        move    #>$7fffff,b
        sub     a,b
        move    b,x:(r7+$0a)
; Sweep amount, 32 positions in ascending or descending order.
        move    x:(r6+$4),a
        sub     #>$400000,a
        tst     a
        beq     djof
        blt     djdn
        move    #>$7fffff,b
        move    x:(r7+$05),x0
        sub     x0,b
        bra     djsw
djdn:
        neg     a
        move    x:(r7+$05),b
djsw:
        asl     #1,a,a
        move    a,x0
        move    b,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$0a),y1
        mpy     x0,y1,a
        move    a1,b
        lsr     #18,b
        move    x:(r6+$d),a
        and     #>$6000,a
        lsr     #8,a
        add     b,a
        move    a1,x0
        lsl     #1,a
        add     x0,a
        add     #>258,a
        move    x:(r7+$03),x0
        add     x0,a
        move    a1,r5
        move    #>$1,x0
        move    x0,x:(r7+$0c)
        move    p:(r5)+,x0
        move    x0,x:(r7+$0d)
        move    p:(r5)+,x0
        move    x0,x:(r7+$0e)
        move    p:(r5),x0
        move    x0,x:(r7+$0f)
djof:
; Playback colour from delay length and AGE. One shared table, no divisions.
        move    x:(r6+$e),a
        and     #>$600000,a
        lsr     #17,a
        move    x:(r7+$07),b
        lsr     #18,b
        add     b,a
        add     #>194,a
        move    x:(r7+$03),x0
        add     x0,a
        move    a1,r5
        move    x:(r6+$3),a
        move    p:(r5),x0
        move    x0,x:(r7+$12)
        lsr     #16,a
        and     #>$7f,a
        move    x:(r7+$03),x0
        add     x0,a
        move    a1,r5
        move    x:(r6+$5),b
        move    p:(r5),x0
        move    x0,x:(r7+$13)
        move    #>$7f0000,a
        sub     b,a
        move    a1,x0
        move    #>$020820,y1
        mac     x0,y1,a
        asl     #1,a,a
; Wet gain is in half units. Above centre only the return gains up to 6 dB.
        move    a,x:(r7+$14)
        move    b,x:(r7+$15)
; Start at the requested MIX. Subsequent changes follow short ramps.
        move    x:(r7+$02),x0
        move    x0,a
        tst     a
        bne     djmg
        move    x:(r7+$14),x0
        move    x0,x:(r7+$33)
        move    x:(r7+$15),x0
        move    x0,x:(r7+$34)
djmg:
; AGE drives both wobble and flutter. Two triangles in Q8 samples.
        move    n7,x0
        move    #>304,y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$16),a
        add     x0,a
        move    a1,x:(r7+$16)
        move    a1,x0
        move    x0,a
        abs     a
        sub     #>$400000,a
        move    a,x0
        move    #>40704,y1
        mpy     x0,y1,a
        move    a,x:(r7+$2c)
        move    n7,x0
        move    #>3451,y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$17),a
        add     x0,a
        move    a1,x:(r7+$17)
        move    a1,x0
        move    x0,a
        abs     a
        sub     #>$400000,a
        move    a,x0
        move    x:(r6+$e),a
        and     #>$7f0000,a
        lsr     #13,a
        add     #>256,a
        move    a1,y1
        move    x:(r7+$2c),a
        mac     x0,y1,a
        move    a,x0
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,y1
        move    x:(r7+$07),a
        mac     x0,y1,a
; Interpolated delay. Slew the wobble gently. Crossfade large time jumps.
        move    a1,x1
        move    x:(r7+$18),b
        tst     b
        beq     djst
        sub     b,a
        move    a,x0
        abs     a
        move    #>4096,y1
        cmp     y1,a
        bgt     djjp
        move    x0,a
        asr     #2,a,a
        add     b,a
        bra     djth
djjp:
        move    x:(r7+$1a),y1
        move    y1,x:(r7+$35)
        add     #>255,b
        lsr     #8,b
        move    b1,x:(r7+$2d)
        move    #>$7fffff,x0
        move    x0,x:(r7+$2e)
djst:
        move    x1,a
djth:
        move    a1,x:(r7+$18)
        add     #>255,a
        lsr     #8,a
        move    a1,x:(r7+$19)
        move    x:(r7+$01),r4
        move    #>$3dfd,m4
        move    #>$3dfd,m5
        move    #>$ffffff,m1
        move    #>$1,n0
        move    x:(r7+$18),a
        neg     a
        move    a1,b
        and     #>$ff,a
        lsl     #15,a
        move    a1,x:(r7+$1a)
        asr     #8,b,b
        move    b1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        do      n7,>djlp
; Phase persists over odd-length dispatches. Half-band FIR before decimation.
        move    x:(r7+$1c),a
        move    #>$1,x0
        eor     x0,a
        move    a1,x:(r7+$1c)
        tst     a
        beq     djhw
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #1,a,a
        move    a,x:(r7+$1d)
        move    x:(r7+$1e),a
        bra     djmx
djhw:
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #1,a,a
        move    a,x1
        move    x:(r7+$31),x0
        add     x0,a
        asr     #1,a,a
        move    a,x0
        move    #>$fae148,y1
        mpy     x0,y1,b
        move    x:(r7+$30),x0
        move    x0,x:(r7+$31)
        move    x:(r7+$2f),a
        add     x0,a
        asr     #1,a,a
        move    a,x0
        move    #>$251eb8,y1
        mac     x0,y1,b
        move    x:(r7+$32),x0
        move    #>$200000,y1
        mac     x0,y1,b
        move    x:(r7+$2f),x0
        move    x0,x:(r7+$30)
        move    x1,x:(r7+$2f)
        move    x:(r7+$1d),x0
        move    x0,x:(r7+$32)
        move    b,x:(r7+$24)
; Smooth the gate. Half gain through the state variable filter for headroom.
        move    x:(r7+$0b),a
        move    x:(r7+$0a),b
        sub     a,b
        move    b,x0
        move    #>$155555,y1
        mac     x0,y1,a
        move    a,x:(r7+$0b)
        move    a,y1
        move    x:(r7+$24),x0
        mpy     x0,y1,a
        move    x:(r7+$0c),b
        tst     b
        bne     djfl
        move    b,x:(r7+$10)
        move    b,x:(r7+$11)
        bra     djwr
djfl:
        move    x:(r7+$10),b
        sub     b,a
        move    a,x0
        move    x:(r7+$0e),y1
        mpy     x0,y1,a
        move    x0,x1
        move    x:(r7+$11),x0
        move    x:(r7+$0d),y1
        mac     x0,y1,a
        asl     #1,a,a
        sub     x0,a
        move    a,x:(r7+$11)
        move    x:(r7+$0e),y1
        mac     x0,y1,b
        move    x1,x0
        move    x:(r7+$0f),y1
        mac     x0,y1,b
        move    b,a
        asl     #1,b,b
        move    x:(r7+$10),x0
        sub     x0,b
        move    b,x:(r7+$10)
djwr:
        move    a,x:(r7+$24)
; Check the two heads independently on each wet sample, including the first
; block in which the recorded audio reaches a head.
        move    x:(r7+$19),b
        move    x:(r7+$02),x0
        cmp     x0,b
        ble     djrd
        move    (r5)+
        clr     a
        bra     djbl
djrd:
        move    y:(r5)+,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        move    x:(r7+$1a),y1
        mac     x0,y1,a
djbl:
        move    x:(r7+$2e),b
        tst     b
        beq     djhp
        move    a,x:(r7+$25)
        move    r5,x:(r7+$26)
        move    x:(r7+$2d),a
        move    x:(r7+$02),x0
        cmp     x0,a
        bgt     djnx
        neg     a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    y:(r5)+,b
        move    y:(r5),a
        sub     b,a
        move    a,x0
        move    x:(r7+$35),y1
        mac     x0,y1,b
        bra     djxf
djnx:
        clr     b
djxf:
        move    x:(r7+$26),r5
        move    x:(r7+$25),a
        sub     a,b
        move    b,x0
        move    x:(r7+$2e),y1
        mac     x0,y1,a
        move    y1,b
        sub     #>$8000,b
        move    #>$0,x0
        tmi     x0,b
        move    b1,x:(r7+$2e)
djhp:
; Keep the fractional accumulator on each slow DC estimate. Discarding it
; here can leave a small constant voltage after the last echo.
        move    #>$03d000,y1
        move    x:(r7+$20),b
        sub     b,a
        move    a,x0
        move    x:(r7+$36),b0
        mac     x0,y1,b
        move    b0,x:(r7+$36)
        move    b,x:(r7+$20)
        move    x:(r7+$21),b
        sub     b,a
        move    a,x0
        move    x:(r7+$37),b0
        mac     x0,y1,b
        move    b0,x:(r7+$37)
        move    b,x:(r7+$21)
        move    x:(r7+$12),y1
        move    x:(r7+$22),b
        sub     b,a
        move    a,x0
        mac     x0,y1,b
        rnd     b
        move    b,x:(r7+$22)
        move    x:(r7+$23),a
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$23)
; Record curve: LUT for 0..2, odd symmetry, six index bits and interpolation.
        move    a,x0
        move    x:(r7+$13),y1
        mpy     x0,y1,a
        move    x:(r7+$24),x0
        move    #>$17e000,y1
        mac     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x0,a
        move    x0,x:(r7+$27)
        abs     a
        move    a,x0
        move    x0,a
        move    a1,b
        lsr     #17,a
        add     #>128,a
        move    x:(r7+$03),x0
        add     x0,a
        move    a1,r1
        and     #>$1ffff,b
        lsl     #6,b
        move    b1,y1
        move    p:(r1)+,a
        move    p:(r1),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        rnd     a
        move    x:(r7+$27),b
        tst     b
        bpl     djps
        neg     a
djps:
        move    a,y:(r4)+
        move    x:(r7+$02),a
        add     #>$1,a
        move    #>15870,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$02)
; 32 wet samples and 64 dry samples have the same duration.
        move    x:(r7+$15),a
        move    x:(r7+$34),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$34)
        move    a,y1
        move    x:(r7+$23),x0
        mpy     x0,y1,a
        move    a,x0
        move    #>$347000,y1
        mac     x0,y1,a
        asl     #1,a,a
        move    x:(r7+$1e),b
        move    a,x:(r7+$1e)
        add     b,a
        asr     #1,a,a
djmx:
; Preserve a true bit-transparent dry path at zero.
        move    x:(r7+$34),b
        tst     b
        beq     djby
        move    a,x1
        move    x:(r7+$14),a
        move    x:(r7+$33),y1
        sub     y1,a
        asr     #6,a,a
        add     y1,a
        move    a,x:(r7+$33)
        move    a,y1
        move    x:(r0),x0
        move    x1,a
        mac     x0,y1,a
        move    a,x:(r0)+
        move    x:(r0),x0
        move    x1,a
        mac     x0,y1,a
        move    a,x:(r0)+
        bra     djnd
djby:
        move    (r0)+
        move    (r0)+
djnd:
        nop
djlp:
        nop
        move    r4,x:(r7+$01)
        move    #>$ffffff,m4
        move    #>$ffffff,m5
djzz:
        rts
djhs:
        move    #>$6b2a4d,y1
        mpy     x0,y1,a
        eor     x0,a
        move    a1,x0
        move    x0,b
        lsr     #9,b
        move    #>$3f1c7b,y1
        mpy     x0,y1,a
        move    b1,x1
        eor     x1,a
        move    a1,x0
        rts
