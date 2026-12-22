; SPDX-License-Identifier: MIT
; Copyright (c) 2026 Tim Hastie, ilia-murzinov, Jannik Assfalg (../LICENSE, ../upstream/cxosc/LICENSE-TIM)
; CX OSC's oscillators at the per-track source stage (dsp-sites.json site 5, feature 64). The voice is the DSP study's
; (sdk/drafts/cx-osc-dsp-study/voice.asm). send.c writes the record: every note, envelope, slew and phase is the
; ColdFire's. The feedback, ramp and pulse history is the DSP's.
;
; The record, 16-bit halves of the ColdFire's longs, w0 and w2 both $4358 (stock: a count's and a bounded ring
; position's high halves, so 0 or a small number), then one or two segments that make 16 samples:
;   samples | $100 fresh history | $200 silence (its first long only), SYMM, then in longs unless noted
;   carrier step, modulator step, carrier phase, modulator phase, index, feedback >> 4 and 0 (halves),
;   fold Q18 >> 2, fold target Q8 and mix Q8 (halves), PWM Q8 and CAR | MOD << 7 (halves), gain and the gain it
;   comes from in Q15 (halves), last modulator sample and 0 (halves: a fresh history's)
; X:$7e40 44 words a track:
;   00..07 carrier phase, mod phase, carrier step, mod step (hi24, lo8 << 16)   08 index  09 feedback  0a last sine
;   0b mix  0c, 0d CAR, MOD  0e, 0f their weights  10 lean  11 ramp amount  12 duty  13 pivot  14, 15 its slopes
;   16, 17 symmetry  18 fold target  19, 1a fold  1b gain Q4  1c its step  1d..1f ramp divisor  20, 21 last squares
;   22 pulse  23 last duty (0: none)  25 modulator  26 saw  27 dry  28 pulse on  29..2b slopes, outer weight
; X:$7ef0 the record's next word, samples left, PWM, modulator step's high half.
; Any track but its own costs b, r4 and x0. Its own replaces the stock source and keeps n4, n5, r2, r3, r7, n2,
; n3, n6, m2, m3 and m7.

cx_entry:
        move    a,x:>$20e               ; the stock instruction under the site
        move    x:>$209,r4
        move    #>$004358,x0
        move    x:(r4),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        bne     >cx_other
        move    x:(r4+$2),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        beq     >cx_own
cx_other:
        rts
cx_own:
        move    x:>$20b,a               ; the next track's FLEX ring
        add     #>$80,a
        move    a,x:>$20b
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        lua     (r4+$4),r4
        move    #$0,r0
        move    x:>$418,a               ; 32 a track: 44 = 32 + 8 + 4
        move    a1,b
        asr     #$2,b,b
        add     b,a
        asr     b
        add     b,a
        add     #>$7e40,a
        move    a1,r6
        move    r4,x:>$7ef0
        move    #>$10,x0
        move    x0,x:>$7ef1
cx_segment:
        move    x:>$7ef0,r4
        move    x:>$7ef1,b
        move    x:(r4)+,a
        move    a1,y0
        and     #>$1f,a
        move    a1,a
        tst     a
        beq     >cx_done
        sub     a,b
        blt     >cx_done                ; more than the frame: not a record of ours
        move    b1,x:>$7ef1
        move    a1,n7
        move    x:(r4)+,a
        jclr    #$9,y0,cx_loud
        move    r4,x:>$7ef0
        clr     a
        do      n7,cx_hush
        move    a,x:(r0)+
        move    a,x:(r0)+
cx_hush:
        nop
        jmp     cx_segment
cx_loud:
        and     #>$7f,a
        asl     #$f,a,a
        move    a1,x:(r6+$16)
        neg     a
        add     #>$400000,a
        move    a1,x:(r6+$17)
        bsr     >cx_long
        move    b1,x:(r6+$4)
        move    b0,x:(r6+$5)
        bsr     >cx_long
        move    b1,x:(r6+$6)
        move    b0,x:(r6+$7)
        lsr     #$8,b
        move    b1,x:>$7ef3
        bsr     >cx_long
        move    b1,x:(r6)
        move    b0,x:(r6+$1)
        bsr     >cx_long
        move    b1,x:(r6+$2)
        move    b0,x:(r6+$3)
        bsr     >cx_long
        asl     #$8,b,b
        move    b1,x:(r6+$8)
        bsr     >cx_half
        asl     #$4,a,a
        move    a1,x:(r6+$9)
        move    x:(r4)+,a
        bsr     >cx_long
        asl     #$8,b,b
        move    b1,x:(r6+$19)
        clr     b
        move    b1,x:(r6+$1a)
        bsr     >cx_half
        asl     #$8,a,a
        move    a1,x:(r6+$18)
        bsr     >cx_half
        asl     #$8,a,a
        move    a1,x:(r6+$b)
        bsr     >cx_half
        move    a1,x:>$7ef2
        bsr     >cx_half
        move    a1,y1
        and     #>$7f,a
        move    a1,x:(r6+$c)
        bsr     >weight
        move    x0,x:(r6+$e)
        move    y1,a
        asr     #$7,a,a
        and     #>$7f,a
        move    a1,x:(r6+$d)
        bsr     >weight
        move    x0,x:(r6+$f)
        bsr     >cx_half
        move    a1,b
        bsr     >cx_half
        sub     a,b
        asl     #$4,a,a
        move    b1,x:(r6+$1c)
        move    a1,x:(r6+$1b)
        move    x:(r4)+,a
        move    x:(r4)+,b
        move    r4,x:>$7ef0
        jclr    #$8,y0,cx_kept
        asl     #$8,a,a
        move    a1,a
        asr     #$8,a,a
        move    a1,x:(r6+$a)
        clr     a
        move    a1,x:(r6+$23)
cx_kept:
        move    x:>$7ef2,a
        sub     #>$4000,a
        move    a1,b
        asr     #$8,a,a
        move    a1,a
        asl     #$10,a,a
        move    a1,x:(r6+$10)
        abs     b
        asl     #$9,b,b
        neg     b
        move    b1,x:(r6+$11)
        move    x:>$7ef2,x0
        move    #>$5f,y1
        mpy     x0,y1,a
        asl     #$10,a,a
        move    a1,a
        add     #>$1000,a
        asl     #$9,a,a
        move    a1,x:(r6+$12)
        tst     b
        beq     >straight
        move    #>$6b85,y1
        mpy     x0,y1,a
        asl     #$8,a,a
        add     #>$a3d,a
        move    x:(r6+$13),x0
        move    a1,a
        cmp     x0,a
        beq     >slopes
        move    a1,x:(r6+$13)
        move    a1,x0
        neg     a
        add     #>$8000,a
        move    a1,x1
        bsr     >quotient
        move    a0,x:(r6+$14)
        move    x1,x0
        bsr     >quotient
        move    a0,x:(r6+$15)
slopes:
; Fuse the dry ramp and warped ramp on the carrier. Both meet at the
; same endpoints, so store the two interpolated slopes about those ends.
        move    x:(r6+$11),y1
        move    x:(r6+$14),a
        sub     #>$10000,a
        move    a1,x0
        move    #>$10000,a
        mac     -x0,y1,a
        move    a1,x:(r6+$29)
        move    x:(r6+$15),a
        sub     #>$10000,a
        move    a1,x0
        move    #>$10000,a
        mac     -x0,y1,a
        move    a1,x:(r6+$2a)
        bra     >dpwsetup
straight:
        move    #>$10000,x0
        move    x0,x:(r6+$29)
        move    x0,x:(r6+$2a)
dpwsetup:
        move    x:(r6+$0d),a
        tst     a
        bne     >hasdpw
        move    a,x:(r6+$23)
        bra     >render
hasdpw:
; Both sides of the morph interpolate outwards from the DPW saw.
; A negative weight represents full scale (-1.0) without saturation.
        move    x:(r6+$0f),a
        move    x:(r6+$0d),b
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
        move    a1,x:(r6+$2b)
        move    x:>$7ef3,a
        tst     a
        bne     >nonzero
        move    #>$1,a
nonzero:
        asl     a
        move    x:(r6+$1d),x0
        neg     a
        cmp     x0,a
        beq     >prime
        move    a1,x:(r6+$1d)
        neg     a
        asr     a
; For low notes divide by 256*dt, adjust by eight more bits after mpy.
        move    #>$7,x1
        cmp     #>$80,a
        bgt     >bigdt
        asl     #$8,a,a
        move    #>$f,x1
bigdt:
        move    x1,x:(r6+$1f)
        move    a1,x0
        bsr     >quotient
        move    a0,x:(r6+$1e)
prime:
        move    x:(r6+$23),a
        tst     a
        bne     >dutychange
        move    x:(r6+$02),a
        move    x:(r6+$03),a0
        bsr     >prior
        move    a1,x:(r6+$20)
; Prime the second parabola at the previous effective phase.
        move    x:(r6+$0a),x0
        move    x:(r6+$09),y1
        mpy     x0,y1,b
        asl     #$f,b,b
        move    x:(r6+$02),a
        move    x:(r6+$03),a0
        add     b,a
        move    x:(r6+$12),x0
        add     x0,a
        bsr     >prior
        move    a1,x:(r6+$21)
        bra     >normal
dutychange:
; One comparison per block. A large PWM jump holds just the first pulse.
        move    x:(r6+$12),x0
        sub     x0,a
        move    a1,a
        abs     a
        cmp     #>$10000,a
        blt     >normal
        clr     a
        move    a,x:(r6+$28)
        bra     >remember
normal:
        move    x:(r6+$0d),x0
        move    x0,x:(r6+$28)
remember:
        move    x:(r6+$12),x0
        move    x0,x:(r6+$23)
render:
        lua     (r6+$20),r4
        lua     (r6+$1f),r5
        do      n7,loopdone
; Feedback always comes from the clean modulator, before lean or DPW.
        move    x:(r6+$0a),x0
        move    x:(r6+$09),y1
        mpy     x0,y1,b
        asl     #$f,b,b
        move    x:(r6+$02),a
        move    x:(r6+$03),a0
        add     a,b
        move    b1,x1
        move    x:(r6+$06),b
        move    x:(r6+$07),b0
        add     b,a
        move    a1,x:(r6+$02)
        move    a0,x:(r6+$03)
        move    x1,a
        bsr     >sine
        move    a1,x:(r6+$0a)
        move    x:(r6+$0d),b
        tst     b               x1,a
        bne     >modshape
        move    x:(r6+$0a),a
        move    x:(r6+$10),b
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
        move    a1,x:(r6+$26)
        move    x1,a
        move    x:(r6+$12),x0
        add     x0,a
        lsr     #$8,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a         x:(r4),b
        asl     #$7,a,a
        move    a1,x0
        move    x:(r6+$28),a
        cmp     #>$40,a
        ble     >refresh
        sub     x0,b            x0,x:(r4)-
        bsr     >difference
        move    x:(r6+$26),b
        sub     a,b
        asr     b
        move    b1,x:(r6+$22)
        move    b1,y0
        bra     >mselect
refresh:
        move    x0,x:(r4)-
        move    x:(r6+$0d),a
        move    a1,x:(r6+$28)
        cmp     #>$40,a
        move    x:(r6+$0a),y0
        ble     >mselect
        move    x:(r6+$22),y0
mselect:
        move    x:(r6+$11),b
        tst     b               x1,a
        move    x:(r6+$26),b
        beq     >mfinish
        lsr     #$9,a
        move    a1,a
        move    x:(r6+$13),x0
        cmp     x0,a
        bge     >downslope
        move    a1,x0
        move    x:(r6+$14),y1
        mpy     x0,y1,a
        asl     #$7,a,a
        sub     #>$4000,a
        bra     >mblend
downslope:
        sub     x0,a
        move    a1,x0
        move    x:(r6+$15),y1
        mpy     x0,y1,a
        asl     #$7,a,a
mblend:
        move    x:(r6+$11),y1
        add     b,a
        move    a1,x0
        mac     x0,y1,b
mfinish:
        sub     y0,b            b1,a
        move    b1,x0
        move    x:(r6+$2b),y1
        mac     x0,y1,a
moddone:
        move    a1,x:(r6+$25)
        move    a1,x0
        move    x:(r6+$08),y1
        mpy     x0,y1,b         x:(r6),a
        asl     #$f,b,b
        move    x:(r6+$01),a0
        add     a,b
        move    b1,x1
        move    x:(r6+$04),b
        move    x:(r6+$05),b0
        add     b,a
        move    a1,x:(r6+$00)
        move    a0,x:(r6+$01)
        move    x:(r6+$0c),b
        cmp     #>$40,b
        bge     >uppershape
        move    x1,a
        bsr     >sine
        move    x:(r6+$10),b
        tst     b
        beq     >carcheck
        bsr     >lean
carcheck:
        move    x:(r6+$0c),b
        tst     b               a1,y0
        beq     >cardone
        bsr     >carrise
        move    x:(r6+$0e),y1
        sub     y0,a            y0,b
        move    a1,x0
        mac     x0,y1,b
        move    b1,a
        bra     >cardone
uppershape:
        bsr     >carrise
        move    x:(r6+$0c),b
        cmp     #>$40,b
        beq     >cardone
        move    a1,y0
        move    x1,a
        move    x:(r6+$12),x0
        cmp     x0,a
        move    #>$4000,a
        bcs     >below
        neg     a
below:
        cmp     #>$7f,b
        beq     >cardone
        move    x:(r6+$0e),y1
        sub     y0,a            y0,b
        move    a1,x0
        mac     x0,y1,b
        move    b1,a
cardone:
        move    x:(r6+$25),b
        move    x:(r6+$0b),y1
        sub     a,b
        move    b1,x0
        mac     x0,y1,a
        move    a1,x:(r6+$27)
; Smooth in Q23 with a full accumulator of guard bits. The Q23 value
; is both the blend weight and the input to the drive calculation.
        move    x:(r6+$19),b
        move    x:(r6+$1a),b0
        move    x:(r6+$18),a
        sub     b,a
        asr     #$c,a,a
        add     a,b
        move    b0,x:(r6+$1a)
        move    b1,x:(r6+$19)
        move    x:(r6+$27),a
        tst     b               b1,y1
        beq     >amp
        move    #>$c0000,x0
        mpy     x0,y1,b         y1,y0
        add     #>$10000,b
        tst     a               b1,x1
        move    x:(r6+$16),y1
        bge     >positive
        move    x:(r6+$17),y1
positive:
        move    a1,x0
        mpy     x0,y1,a         x1,y1
        asl     #$2,a,a
        move    a1,x0
        mpy     x0,y1,a
        asl     #$f,a,a
        bsr     >sine
        move    x:(r6+$27),b
        sub     b,a             y0,y1
        move    a1,x0
        mac     x0,y1,b
        move    b1,a
amp:
        move    a1,x0
        move    x:(r6+$1b),b
        move    x:(r6+$1c),y1
        add     y1,b
        move    b1,x:(r6+$1b)
        move    b1,y1
        mpy     x0,y1,a
        asl     #$c,a,a
        and     #>$ffff00,a
        move    a1,x:(r0)+
        move    a1,x:(r0)+
loopdone:
        nop
        jmp     cx_segment

weight:
        and     #>$3f,a
        add     #>$200,a
        add     #>cx_tables,a
        move    a1,r1
        nop
        move    p:(r1),x0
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
        move    x:(r6+$13),x0
        cmp     x0,a
        bge     >rightside
        move    a1,x0
        move    x:(r6+$29),y1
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
        move    x:(r6+$2a),y1
        mpy     x0,y1,a
        asl     #$7,a,a
        sub     #>$4000,a
        move    a1,a
        rts

prior:
        move    x:(r6+$06),b
        move    x:(r6+$07),b0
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
        move    x:(r6+$1d),x0
        cmp     x0,b
        ble     >clipped
        move    b1,x0
        move    x:(r6+$1e),y1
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
        add     #>cx_tables,a
        move    a1,r1
        and     #>$ffff,b
        asl     #$7,b,b
        move    b1,y1
        move    p:(r1)+,a
        move    p:(r1),x0
        mac     x0,y1,a
        rts

; A long as its high 24 bits in b1 and its low 8 at the top of b0; a half in a. The host port promises 16 bits a word.
cx_long:
        clr     b       x:(r4)+,x0
        move    x:(r4)+,b1
        asr     #$10,b,b
        move    x0,b1
        asl     #$8,b,b
        rts
cx_half:
        move    x:(r4)+,a
        and     #>$ffff,a
        move    a1,a
        rts

; What is left of a damaged record's frame is silent.
cx_done:
        move    x:>$7ef1,a
        tst     a
        beq     >cx_leave
        do      a,cx_blank
        clr     b
        move    b,x:(r0)+
        move    b,x:(r0)+
cx_blank:
        nop
cx_leave:
        move    ssh,x0                  ; drop the chain's return: the stock source is replaced
        jmp     @CONT@

; The packager puts the tables here (hook_engines.py cx_tables): 256 pairs of the sine in Q14 and its forward
; difference, then the morphs' 64 weights.
cx_tables:
        nop
