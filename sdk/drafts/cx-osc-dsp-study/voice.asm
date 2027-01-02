; CX OSC mono source, DSP56300. Host harness only, 16 samples per call.
; r0 = interleaved record in / stereo audio out, r7 = X voice, n7 = 16.
; State offsets in hex
; 00..07  carrier phase, mod phase, carrier step, mod step (hi24, lo8 << 16)
; 08..0f  effective index, feedback, clean previous sine, mix, carrier/mod morph + weights
; 10..17  lean, ramp amount, duty, ramp pivot, slopes, positive/negative symmetry
; 18..1f  fold target, fold accumulator hi/lo, gain Q4, gain step, DPW -2*dt, quotient, scale
; 20..23  previous squared phases, pulse, previous duty (0 on entry from sine)
; 25..28  audible mod, saw, dry, pulse enable after a duty jump
; 29..2b  carrier slopes and signed outer morph weight

init:
        move    #>$ffffff,m5
        move    r7,r5
        clr     a
        do      #$2c,clearend
        move    a,x:(r5)+
clearend:
        nop
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r0,r4
        move    x:(r4+$08),a
        move    x:(r4+$09),b
        bsr     >unpack
        move    a1,x:(r7+$04)
        move    b1,x:(r7+$05)
        move    x:(r4+$0a),a
        move    x:(r4+$0b),b
        bsr     >unpack
        move    a1,x:(r7+$06)
        move    b1,x:(r7+$07)
        move    x:(r4+$0d),a
        move    a1,x1
        and     #>$7,a
        asl     #$10,a,a
        move    x:(r4+$0c),x0
        add     x0,a
        move    a1,x:(r7+$08)
        move    x1,a
        asr     #$3,a,a
        and     #>$7f,a
        move    a1,x0
        move    #>$810,y1
        mpy     x0,y1,a
        asl     #$17,a,a
        move    a1,x:(r7+$09)
        move    x:(r4+$0e),a
        asl     #$8,a,a
        move    a1,x:(r7+$18)
        move    x:(r4+$0f),a
        asl     #$8,a,a
        move    a1,x:(r7+$0b)
        move    x:(r4+$11),a
        and     #>$7f,a
        move    a1,x:(r7+$0c)
        bsr     >weight
        move    x0,x:(r7+$0e)
        move    x:(r4+$11),a
        asr     #$7,a,a
        move    a1,x:(r7+$0d)
        bsr     >weight
        move    x0,x:(r7+$0f)
        move    x:(r4+$12),a
        asl     #$0f,a,a
        move    a1,x:(r7+$16)
        neg     a
        add     #>$400000,a
        move    a1,x:(r7+$17)
        jclr    #$a,x1,resumed
        move    x:(r7+$0c),a
        bsr     >startphase
        move    x0,x:(r7+$00)
        move    y1,x:(r7+$01)
        move    x:(r7+$0d),a
        bsr     >startphase
        move    x0,x:(r7+$02)
        move    y1,x:(r7+$03)
        move    x:(r7+$18),x0
        move    x0,x:(r7+$19)
        clr     a
        move    a,x:(r7+$1a)
        move    a,x:(r7+$1b)
        move    a,x:(r7+$0a)
        move    a,x:(r7+$22)
        move    a,x:(r7+$23)
resumed:
        move    x:(r7+$1b),a
        asr     #$4,a,a
        move    x:(r4+$13),b
        sub     a,b
        move    b1,x:(r7+$1c)
        move    x:(r4+$10),a
        sub     #>$4000,a
        move    a1,b
        asr     #$8,a,a
        move    a1,a
        asl     #$10,a,a
        move    a1,x:(r7+$10)
        abs     b
        asl     #$9,b,b
        neg     b
        move    b1,x:(r7+$11)
        move    x:(r4+$10),x0
        move    #>$5f,y1
        mpy     x0,y1,a
        asl     #$10,a,a
        move    a1,a
        add     #>$1000,a
        asl     #$9,a,a
        move    a1,x:(r7+$12)
        tst     b
        beq     >straight
        move    #>$6b85,y1
        mpy     x0,y1,a
        asl     #$8,a,a
        add     #>$a3d,a
        move    x:(r7+$13),x0
        move    a1,a
        cmp     x0,a
        beq     >slopes
        move    a1,x:(r7+$13)
        move    a1,x0
        neg     a
        add     #>$8000,a
        move    a1,x1
        bsr     >quotient
        move    a0,x:(r7+$14)
        move    x1,x0
        bsr     >quotient
        move    a0,x:(r7+$15)
slopes:
; Fuse the dry ramp and warped ramp on the carrier. Both meet at the
; same endpoints, so store the two interpolated slopes about those ends.
        move    x:(r7+$11),y1
        move    x:(r7+$14),a
        sub     #>$10000,a
        move    a1,x0
        move    #>$10000,a
        mac     -x0,y1,a
        move    a1,x:(r7+$29)
        move    x:(r7+$15),a
        sub     #>$10000,a
        move    a1,x0
        move    #>$10000,a
        mac     -x0,y1,a
        move    a1,x:(r7+$2a)
        bra     >dpwsetup
straight:
        move    #>$10000,x0
        move    x0,x:(r7+$29)
        move    x0,x:(r7+$2a)
dpwsetup:
        move    x:(r7+$0d),a
        tst     a
        bne     >hasdpw
        move    a,x:(r7+$23)
        bra     >render
hasdpw:
; Both sides of the morph interpolate outwards from the DPW saw.
; A negative weight represents full scale (-1.0) without saturation.
        move    x:(r7+$0f),a
        move    x:(r7+$0d),b
        cmp     #>$40,b
        bge     >highmod
        add     #>$800000,a
        bra     >saveweight
highmod:
        neg     a
        move    #>$800000,x0
        cmp     #>$7f,b
        teq     x0,a
saveweight:
        move    a1,x:(r7+$2b)
        move    x:(r4+$0a),a
        tst     a
        bne     >nonzero
        move    #>$1,a
nonzero:
        asl     a
        move    x:(r7+$1d),x0
        neg     a
        cmp     x0,a
        beq     >prime
        move    a1,x:(r7+$1d)
        neg     a
        asr     a
; For low notes divide by 256*dt, adjust by eight more bits after mpy.
        move    #>$7,x1
        cmp     #>$80,a
        bgt     >bigdt
        asl     #$8,a,a
        move    #>$f,x1
bigdt:
        move    x1,x:(r7+$1f)
        move    a1,x0
        bsr     >quotient
        move    a0,x:(r7+$1e)
prime:
        move    x:(r7+$23),a
        tst     a
        bne     >dutychange
        move    x:(r7+$02),a
        move    x:(r7+$03),a0
        bsr     >prior
        move    a1,x:(r7+$20)
; Prime the second parabola at the previous effective phase.
        move    x:(r7+$0a),x0
        move    x:(r7+$09),y1
        mpy     x0,y1,b
        asl     #$f,b,b
        move    x:(r7+$02),a
        move    x:(r7+$03),a0
        add     b,a
        move    x:(r7+$12),x0
        add     x0,a
        bsr     >prior
        move    a1,x:(r7+$21)
        bra     >normal
dutychange:
; One comparison per block. A large PWM jump holds just the first pulse.
        move    x:(r7+$12),x0
        sub     x0,a
        move    a1,a
        abs     a
        cmp     #>$10000,a
        blt     >normal
        clr     a
        move    a,x:(r7+$28)
        bra     >remember
normal:
        move    x:(r7+$0d),x0
        move    x0,x:(r7+$28)
remember:
        move    x:(r7+$12),x0
        move    x0,x:(r7+$23)
render:
        lua     (r7+$20),r4
        lua     (r7+$1f),r5
        do      n7,loopdone
; Feedback always comes from the clean modulator, before lean or DPW.
        move    x:(r7+$0a),x0
        move    x:(r7+$09),y1
        mpy     x0,y1,b
        asl     #$f,b,b
        move    x:(r7+$02),a
        move    x:(r7+$03),a0
        add     a,b
        move    b1,x1
        move    x:(r7+$06),b
        move    x:(r7+$07),b0
        add     b,a
        move    a1,x:(r7+$02)
        move    a0,x:(r7+$03)
        move    x1,a
        bsr     >sine
        move    a1,x:(r7+$0a)
        move    x:(r7+$0d),b
        tst     b               x1,a
        bne     >modshape
        move    x:(r7+$0a),a
        move    x:(r7+$10),b
        tst     b
        beq     >moddone
        bsr     >lean
        bra     >moddone
modshape:
; DPW uses the effective (feedback-modulated) phase. Maintain the second
; squared phase even below midpoint so crossing into pulse is continuous.
        lsr     #$8,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a         x:(r4),b
        asl     #$7,a,a
        move    a1,x0
        sub     x0,b            x0,x:(r4)+
        bsr     >difference
        move    a1,x:(r7+$26)
        move    x1,a
        move    x:(r7+$12),x0
        add     x0,a
        lsr     #$8,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a         x:(r4),b
        asl     #$7,a,a
        move    a1,x0
        move    x:(r7+$28),a
        cmp     #>$40,a
        ble     >refresh
        sub     x0,b            x0,x:(r4)-
        bsr     >difference
        move    x:(r7+$26),b
        sub     a,b
        asr     b
        move    b1,x:(r7+$22)
        move    b1,y0
        bra     >mselect
refresh:
        move    x0,x:(r4)-
        move    x:(r7+$0d),a
        move    a1,x:(r7+$28)
        cmp     #>$40,a
        move    x:(r7+$0a),y0
        ble     >mselect
        move    x:(r7+$22),y0
mselect:
        move    x:(r7+$11),b
        tst     b               x1,a
        move    x:(r7+$26),b
        beq     >mfinish
        lsr     #$9,a
        move    a1,a
        move    x:(r7+$13),x0
        cmp     x0,a
        bge     >downslope
        move    a1,x0
        move    x:(r7+$14),y1
        mpy     x0,y1,a
        asl     #$7,a,a
        sub     #>$4000,a
        bra     >mblend
downslope:
        sub     x0,a
        move    a1,x0
        move    x:(r7+$15),y1
        mpy     x0,y1,a
        asl     #$7,a,a
mblend:
        move    x:(r7+$11),y1
        add     b,a
        move    a1,x0
        mac     x0,y1,b
mfinish:
        sub     y0,b            b1,a
        move    b1,x0
        move    x:(r7+$2b),y1
        mac     x0,y1,a
moddone:
        move    a1,x:(r7+$25)
        move    a1,x0
        move    x:(r7+$08),y1
        mpy     x0,y1,b         x:(r7),a
        asl     #$f,b,b
        move    x:(r7+$01),a0
        add     a,b
        move    b1,x1
        move    x:(r7+$04),b
        move    x:(r7+$05),b0
        add     b,a
        move    a1,x:(r7+$00)
        move    a0,x:(r7+$01)
        move    x:(r7+$0c),b
        cmp     #>$40,b
        bge     >uppershape
        move    x1,a
        bsr     >sine
        move    x:(r7+$10),b
        tst     b
        beq     >carcheck
        bsr     >lean
carcheck:
        move    x:(r7+$0c),b
        tst     b               a1,y0
        beq     >cardone
        bsr     >carrise
        move    x:(r7+$0e),y1
        sub     y0,a            y0,b
        move    a1,x0
        mac     x0,y1,b
        move    b1,a
        bra     >cardone
uppershape:
        bsr     >carrise
        move    x:(r7+$0c),b
        cmp     #>$40,b
        beq     >cardone
        move    a1,y0
        move    x1,a
        move    x:(r7+$12),x0
        cmp     x0,a
        move    #>$4000,a
        bcs     >below
        neg     a
below:
        cmp     #>$7f,b
        beq     >cardone
        move    x:(r7+$0e),y1
        sub     y0,a            y0,b
        move    a1,x0
        mac     x0,y1,b
        move    b1,a
cardone:
        move    x:(r7+$25),b
        move    x:(r7+$0b),y1
        sub     a,b
        move    b1,x0
        mac     x0,y1,a
        move    a1,x:(r7+$27)
; Smooth in Q23 with a full accumulator of guard bits. The Q23 value
; is both the blend weight and the input to the drive calculation.
        move    x:(r7+$19),b
        move    x:(r7+$1a),b0
        move    x:(r7+$18),a
        sub     b,a
        asr     #$c,a,a
        add     a,b
        move    b0,x:(r7+$1a)
        move    b1,x:(r7+$19)
        move    x:(r7+$27),a
        tst     b               b1,y1
        beq     >amp
        move    #>$c0000,x0
        mpy     x0,y1,b         y1,y0
        add     #>$10000,b
        tst     a               b1,x1
        move    x:(r7+$16),y1
        bge     >positive
        move    x:(r7+$17),y1
positive:
        move    a1,x0
        mpy     x0,y1,a         x1,y1
        asl     #$2,a,a
        move    a1,x0
        mpy     x0,y1,a
        asl     #$f,a,a
        bsr     >sine
        move    x:(r7+$27),b
        sub     b,a             y0,y1
        move    a1,x0
        mac     x0,y1,b
        move    b1,a
amp:
        move    a1,x0
        move    x:(r7+$1b),b
        move    x:(r7+$1c),y1
        add     y1,b
        move    b1,x:(r7+$1b)
        move    b1,y1
        mpy     x0,y1,a
        asl     #$c,a,a
        and     #>$ffff00,a
        move    a1,x:(r0)+
        move    a1,x:(r0)+
loopdone:
        nop
        rts

; Two 16-bit halves to a 24:24 accumulator with Q32 phase in the top bits.
unpack:
        asl     #$8,a,a
        move    b1,x0
        asr     #$8,b,b
        move    b1,y1
        add     y1,a
        move    x0,b
        asl     #$10,b,b
        rts
weight:
        and     #>$3f,a
        add     #>@WEIGHT@,a
        move    a1,r1
        nop
        move    p:(r1),x0
        rts
startphase:
        asl     a
        add     #>@START@,a
        move    a1,r1
        nop
        move    p:(r1)+,x0
        move    p:(r1),y1
        rts
quotient:
        move    #>$80,a
        andi    #$fe,ccr
        do      #$18,divend
        div     x0,a
divend:
        nop
        rts


; A = sine, B = signed lean. Discard the fractional product before the
; second multiplication. Clamp the two steep sides of the transfer.
lean:
        move    b1,y1
        move    a1,x0
        mpy     x0,y1,b         x0,a
        abs     a               x0,y0
        neg     a
        add     #>$4000,a
        asl     #$9,a,a
        asl     #$2,b,b
        move    a1,y1
        move    b1,x0
        move    y0,a
        mac     x0,y1,a
        asl     #$9,a,a
        move    a,x0
        move    x0,a
        asr     #$9,a,a
        rts

; Interpolate inwards from either end. x1 keeps the original phase.
carrise:
        move    x1,a
        lsr     #$9,a
        move    a1,a
        move    x:(r7+$13),x0
        cmp     x0,a
        bge     >rightside
        move    a1,x0
        move    x:(r7+$29),y1
        mpy     x0,y1,a
        asl     #$7,a,a
        move    a1,a
        neg     a
        add     #>$4000,a
        rts
rightside:
        neg     a
        add     #>$8000,a
        move    a1,x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        asl     #$7,a,a
        sub     #>$4000,a
        move    a1,a
        rts

prior:
        move    x:(r7+$06),b
        move    x:(r7+$07),b0
        sub     b,a
parabola:
        lsr     #$8,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a
        asl     #$7,a,a
        move    a1,a
        rts
; B = previous square minus current square. Condition codes set on entry.
difference:
        bge     >wrapped
        move    x:(r7+$1d),x0
        cmp     x0,b
        ble     >clipped
        move    b1,x0
        move    x:(r7+$1e),y1
        mpy     -x0,y1,a        x:(r5),y1
        asl     y1,a,a
        move    a1,a
        neg     a
        add     #>$4000,a
        rts
wrapped:
        move    #>$4000,a
        rts
clipped:
        move    #>$ffc000,a
        rts

; P holds (sample, forward difference) pairs. The clean sine rounds down.
sine:
        move    a1,b
        lsr     #$f,a
        and     #>$1fe,a
        or      #>@SINE@,a
        move    a1,r1
        and     #>$ffff,b
        asl     #$7,b,b
        move    b1,y1
        move    p:(r1)+,a
        move    p:(r1),x0
        mac     x0,y1,a
        rts
