; LADDER FILTER -- one resonant filter for FX1 or FX2 of any track.
; Copyright (c) 2026 Jannik Assfalg, MIT (LICENSE). Idea: octabam's spectrum;
; this is Modwerk's own design and code (reference.py says what it computes).
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y.
; MODE 0 LADR: four one-poles y += G (in - y) on 48-bit states, half scale,
;   the fourth fed back (k = 4 x 0.975 RES) through v - v^3/3; G = 2g/(1+2g).
; MODE 1-3 LP12/BP12/HP12: the trapezoidal state-variable filter at 1/16
;   scale, a1 = 1/(1+g^2+gk), a2 = g a1, a3 = g a2, k = 2 (0.025 + 0.975 (1-RES)^2).
; g = T[n] (2^f / 2) x 4 from the cutoff c (octaves / 16 above 20 Hz):
;   FREQ x CF, + ENV x the envelope (last call's peak, ~100 ms release),
;   + LFO x a triangle at the tempo (tempo24 in the track's record, RATE
;   a note length), clamped to 0..CTOP. DRIV: x D, D = 2^(4 DRIV/128).
; Coefficients are worked out once a call and ramp over the samples (a
; sixteenth of the way a sample); MIX glides per sample. At the defaults
; the MIX target is 0: an exact passthrough. Half a second of digital
; silence in clears the filter states (no fixed-point limit cycle).
;
; State (X, offsets from r7; init clears $00..$45 and writes the tables):
;   $00-$03 DRIV table   $04-$0e T[0..10]   $0f-$16 LFO K[RATE]
;   $17 MODE+1 (0 before the first call)   $18 tempo offset from r6
;   $19 envelope  $1a peak  $1b/$1c LFO phase hi/lo
;   $1d MIX target  $1e MIX run  $1f -MIX run
;   $20-$25 coefficient targets  $26-$2b runs  $2c-$31 steps per sample
;     LADR: G, -k/4, (1+k/2)/4 x out, 0, D/32, out
;     SVF:  a1, a2, a3, -k/2, D/32, out   (out = 1 - DRIV, at least 0.7)
;   $32-$34 LP/BP/HP weights  $35 samples of silence in
;   $36-$3d left, $3e-$45 right: LADR y1..y4 hi/lo; SVF ic1, ic2, v1, v2
; Every product is the signed mpy/mac x0,y1 or y0,x0 form. No rep.
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #70,>lz01
        move    a,x:(r5)+
lz01:
        nop
        move    r7,r5
        move    #>$080000,x0
        move    x0,x:(r5)+
        move    #>$100000,x0
        move    x0,x:(r5)+
        move    #>$200000,x0
        move    x0,x:(r5)+
        move    #>$400000,x0
        move    x0,x:(r5)+
        move    #>$001758,x0
        move    x0,x:(r5)+
        move    #>$002eb0,x0
        move    x0,x:(r5)+
        move    #>$005d5f,x0
        move    x0,x:(r5)+
        move    #>$00babf,x0
        move    x0,x:(r5)+
        move    #>$01757e,x0
        move    x0,x:(r5)+
        move    #>$02eafc,x0
        move    x0,x:(r5)+
        move    #>$05d5f8,x0
        move    x0,x:(r5)+
        move    #>$0babef,x0
        move    x0,x:(r5)+
        move    #>$1757df,x0
        move    x0,x:(r5)+
        move    #>$2eafbe,x0
        move    x0,x:(r5)+
        move    #>$5d5f7b,x0
        move    x0,x:(r5)+
        move    #>$43a20e,x0
        move    x0,x:(r5)+
        move    #>$21d107,x0
        move    x0,x:(r5)+
        move    #>$10e883,x0
        move    x0,x:(r5)+
        move    #>$087442,x0
        move    x0,x:(r5)+
        move    #>$043a21,x0
        move    x0,x:(r5)+
        move    #>$021d10,x0
        move    x0,x:(r5)+
        move    #>$010e88,x0
        move    x0,x:(r5)+
        move    #>$008744,x0
        move    x0,x:(r5)+
; Which slot: the dispatcher hands state blocks out three a track, $6100 +
; $100 (3 pos + slot), FX1 first. tempo24 (halfword 31 of the track's record)
; is r6 + $19 on FX1 and r6 + $13 on FX2.
        move    r7,a
        sub     #>$6100,a
        asr     #8,a,a
        move    #>3,x0
        do      #4,>lz02
        cmp     x0,a
        blt     lz03
        sub     x0,a
lz03:
        nop
lz02:
        nop
        move    #>$19,x0
        cmp     #>1,a
        bne     lz04
        move    #>$13,x0
lz04:
        move    x0,x:(r7+$18)
        rts

proc:
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; MODE (slot 6, 0-3, else 0) and RATE (slot 7, 0-7), parked in the step words $2e/$2f
; until the steps are worked out (no address register is held over the call).
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        asr     #16,a,a
        move    #>3,x0
        cmp     x0,a
        ble     lz10
        clr     a
lz10:
        move    a1,x:(r7+$2e)
        move    x:(r6+$c),a
        and     #>$007f00,a
        move    a1,x0
        move    x0,a
        asr     #8,a,a
        move    #>7,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$2f)
; The MIX target: MIX, 127 and above $7fffff; 0 at the defaults.
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$1d)
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,x0
        cmp     x0,a
        bne     lz11
        move    x:(r6+$1),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        tst     a
        bne     lz11
        move    x:(r6+$2),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        tst     a
        bne     lz11
        move    x:(r6+$3),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        move    #>$400000,x0
        cmp     x0,a
        bne     lz11
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        tst     a
        bne     lz11
        move    #0,x0
        move    x0,x:(r7+$1d)
lz11:
; tempo24 (none or under 30 BPM: 120; over 300: 300), and the LFO's phase
; advances by (2 tempo24 n7) K[RATE] twice over.
        move    r6,r5
        move    x:(r7+$18),n5
        nop
        move    x:(r5+n5),a
        asr     #8,a,a
        move    a1,x0
        move    x0,a
        move    #>720,x0
        cmp     x0,a
        move    #>2880,x0
        tlt     x0,a
        move    #>7200,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        move    n7,y1
        mpy     x0,y1,a
        move    a0,x0
        move    x:(r7+$2f),n5
        lua     (r7+$f),r5
        nop
        move    x:(r5+n5),y1
        mpy     x0,y1,b
        move    x:(r7+$1b),a
        move    x:(r7+$1c),a0
        add     b,a
        move    a1,x:(r7+$1b)
        move    a0,x:(r7+$1c)
; The triangle, 2|phase| - 1, times LFO / 4: the LFO's cutoff offset.
        move    x:(r7+$1b),a
        abs     a
        asl     #1,a,a
        move    #>$400000,y0
        sub     y0,a
        sub     y0,a
        move    a,x0
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,y1
        mpy     x0,y1,a
        asr     #2,a,a
        move    a,x:(r7+$20)
; The envelope: the last call's peak, then the rest counter, then the release.
        move    x:(r7+$19),a
        move    x:(r7+$1a),x0
        cmp     x0,a
        tlt     x0,a
        move    x:(r7+$1a),b
        tst     b
        bne     lz20
        move    x:(r7+$35),b
        move    n7,x0
        add     x0,b
        move    #>22050,x0
        cmp     x0,b
        tgt     x0,b
        bra     lz21
lz20:
        clr     b
lz21:
        move    b1,x:(r7+$35)
        move    #>22050,x0
        cmp     x0,b
        bne     lz22
        lua     (r7+$36),r5
        clr     b
        do      #16,>lz23
        move    b,x:(r5)+
lz23:
        nop
lz22:
        move    n7,b
        asl     #18,b,b
        move    b,x0
        move    #>$00edc6,y1
        mpy     x0,y1,b
        move    b,x0
        move    x0,b
        neg     b
        move    b,y1
        move    a,x0
        mac     x0,y1,a
        move    a,x:(r7+$19)
        clr     b
        move    b,x:(r7+$1a)
; c = LFO offset + FREQ x CF + (ENV - 1/2) x envelope, clamped to 0..CTOP.
        move    x:(r7+$20),a
        move    x:(r6+$0),b
        and     #>$7fffff,b
        move    b1,x0
        move    #>$55460c,y1
        mac     x0,y1,a
        move    x:(r6+$3),b
        and     #>$7fffff,b
        move    b1,x0
        move    x0,b
        move    #>$400000,y0
        sub     y0,b
        move    b,x0
        move    x:(r7+$19),y1
        mac     x0,y1,a
        move    #0,x0
        tst     a
        tlt     x0,a
        move    #>$549b80,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x0
; g / 4 = T[c >> 19] x 2^f / 2, f = the octave's fraction; kept at $2c.
        move    x0,a
        asr     #19,a,a
        move    a1,n5
        move    x0,a
        and     #>$07ffff,a
        asl     #4,a,a
        move    a1,x0
        bsr     lz90
        move    a,x0
        lua     (r7+$4),r5
        nop
        move    x:(r5+n5),y1
        mpy     x0,y1,a
        move    a,x:(r7+$2c)
; DRIV: D / 32 = DT[DRIV >> 21] x 2^f / 2; kept at $2d.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        asr     #21,a,a
        move    a1,n5
        move    x0,a
        and     #>$1fffff,a
        asl     #2,a,a
        move    a1,x0
        bsr     lz90
        move    a,x0
        move    r7,r5
        nop
        move    x:(r5+n5),y1
        mpy     x0,y1,a
        move    a,x:(r7+$2d)
; The output gain, 1 - DRIV, not under 0.7 (DRIV 39 and up): heavy drive stays under full scale.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    #>$59999a,x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$25)
        move    x:(r7+$2e),a
        tst     a
        bne     lz35
; LADR: G = gq / (1/8 + gq), -k/4, (1 + k/2) / 4 x out.
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$7ccccd,y1
        mpy     x0,y1,a
        move    a,x1
        move    x:(r7+$2c),a
        move    #>$100000,y0
        add     y0,a
        move    a,x0
        move    x:(r7+$2c),a
        andi    #$fe,ccr
        do      #24,>lz30
        div     x0,a
lz30:
        move    a0,x:(r7+$20)
        move    x1,a
        neg     a
        move    a,x:(r7+$21)
        move    x1,a
        asr     #1,a,a
        move    #>$200000,y0
        add     y0,a
        move    a,x0
        move    x:(r7+$25),y1
        mpy     x0,y1,a
        move    a,x:(r7+$22)
        clr     a
        move    a,x:(r7+$23)
        move    a,x:(r7+$32)
        move    a,x:(r7+$33)
        move    a,x:(r7+$34)
        bra     lz40
; SVF: kh = 0.025 + 0.975 (1 - RES)^2; a1 = (1/32) / (1/32 + gq^2/2 + gq kh/4).
lz35:
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7fffff,b
        sub     a,b
        move    b,x0
        move    b,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$7ccccd,y1
        mpy     x0,y1,a
        move    #>$033333,y0
        add     y0,a
        move    a,x1
        move    x:(r7+$2c),x0
        move    x0,y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    x1,y1
        mpy     x0,y1,b
        asr     #2,b,b
        add     b,a
        move    #>$040000,y0
        add     y0,a
        move    a,x0
        move    #>$040000,a
        andi    #$fe,ccr
        do      #24,>lz36
        div     x0,a
lz36:
        move    a0,x:(r7+$20)
        move    x:(r7+$2c),x0
        move    x:(r7+$20),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x:(r7+$21)
        move    x:(r7+$21),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x:(r7+$22)
        move    x1,a
        neg     a
        move    a,x:(r7+$23)
        clr     a
        move    a,x:(r7+$32)
        move    a,x:(r7+$33)
        move    a,x:(r7+$34)
        move    #>$7fffff,x0
        move    x:(r7+$2e),n5
        lua     (r7+$31),r5
        nop
        move    x0,x:(r5+n5)
lz40:
        move    x:(r7+$2d),x0
        move    x0,x:(r7+$24)
; A new MODE, or the first call: the runs start on their targets, the filter
; from rest, MIX from its target (first call) or from dry (a MODE change).
        move    x:(r7+$2e),b
        move    #>1,x0
        add     x0,b
        move    b,y0
        move    x:(r7+$17),a
        cmp     y0,a
        beq     lz50
        lua     (r7+$20),r5
        lua     (r7+$26),r4
        do      #6,>lz51
        move    x:(r5)+,x0
        move    x0,x:(r4)+
lz51:
        nop
        lua     (r7+$36),r5
        clr     b
        do      #16,>lz52
        move    b,x:(r5)+
lz52:
        nop
        move    x:(r7+$1d),x0
        clr     b
        tst     a
        teq     x0,b
        move    b1,x:(r7+$1e)
        move    y0,x:(r7+$17)
lz50:
; Steps: a sixteenth of the way to each target, a sample.
        lua     (r7+$20),r5
        lua     (r7+$26),r4
        lua     (r7+$2c),r3
        do      #6,>lz53
        move    x:(r5)+,a
        move    x:(r4)+,x0
        sub     x0,a
        asr     #4,a,a
        move    a1,x:(r3)+
lz53:
        nop
; MIX within 64 LSB of its target snaps onto it.
        move    x:(r7+$1d),a
        move    x:(r7+$1e),x0
        sub     x0,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        bge     lz54
        move    x:(r7+$1d),x0
        move    x0,x:(r7+$1e)
lz54:
        move    x:(r7+$17),a
        move    #>1,x0
        cmp     x0,a
        bne     lz60
        do      n7,>lz61
        bsr     lz80
        lua     (r7+$36),r4
        bsr     lz70
        lua     (r7+$3e),r4
        bsr     lz70
        nop
lz61:
        nop
        rts
lz60:
        do      n7,>lz62
        bsr     lz80
        lua     (r7+$36),r4
        bsr     lz75
        lua     (r7+$3e),r4
        bsr     lz75
        nop
lz62:
        nop
        rts

; One frame's ramps and MIX glide.
lz80:
        move    x:(r7+$26),a
        move    x:(r7+$2c),x0
        add     x0,a
        move    a1,x:(r7+$26)
        move    x:(r7+$27),a
        move    x:(r7+$2d),x0
        add     x0,a
        move    a1,x:(r7+$27)
        move    x:(r7+$28),a
        move    x:(r7+$2e),x0
        add     x0,a
        move    a1,x:(r7+$28)
        move    x:(r7+$29),a
        move    x:(r7+$2f),x0
        add     x0,a
        move    a1,x:(r7+$29)
        move    x:(r7+$2a),a
        move    x:(r7+$30),x0
        add     x0,a
        move    a1,x:(r7+$2a)
        move    x:(r7+$2b),a
        move    x:(r7+$31),x0
        add     x0,a
        move    a1,x:(r7+$2b)
        move    x:(r7+$1d),a
        move    x:(r7+$1e),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$1e)
        move    x:(r7+$1e),a
        neg     a
        move    a,x:(r7+$1f)
        rts

; LADR, one channel: x:(r0), state at r4; r0 advances.
lz70:
        move    x:(r0),a
        abs     a
        move    x:(r7+$1a),x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$1a)
        move    x:(r0),x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    x:(r4+$6),x0
        move    x:(r7+$27),y1
        mac     x0,y1,a
        asl     #3,a,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,a
        move    a,y0
        mpy     y0,x0,a
        move    a,x0
        move    #>$d55555,y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x0
        move    x0,a
        asr     #1,a,a
        move    x:(r7+$26),y1
        move    x:(r4+$0),x0
        sub     x0,a
        move    a,x0
        move    x:(r4+$0),b
        move    x:(r4+$1),b0
        mac     x0,y1,b
        move    b1,x:(r4+$0)
        move    b0,x:(r4+$1)
        move    x:(r4+$0),a
        move    x:(r4+$2),x0
        sub     x0,a
        move    a,x0
        move    x:(r4+$2),b
        move    x:(r4+$3),b0
        mac     x0,y1,b
        move    b1,x:(r4+$2)
        move    b0,x:(r4+$3)
        move    x:(r4+$2),a
        move    x:(r4+$4),x0
        sub     x0,a
        move    a,x0
        move    x:(r4+$4),b
        move    x:(r4+$5),b0
        mac     x0,y1,b
        move    b1,x:(r4+$4)
        move    b0,x:(r4+$5)
        move    x:(r4+$4),a
        move    x:(r4+$6),x0
        sub     x0,a
        move    a,x0
        move    x:(r4+$6),b
        move    x:(r4+$7),b0
        mac     x0,y1,b
        move    b1,x:(r4+$6)
        move    b0,x:(r4+$7)
        move    x:(r4+$6),x0
        move    x:(r7+$28),y1
        mpy     x0,y1,a
        asl     #4,a,a
        move    a,x0
; out = dry + m wet - m dry (the same four lines end lz75)
        move    x:(r7+$1e),y1
        move    x:(r0),a
        mac     x0,y1,a
        move    x:(r0),x0
        move    x:(r7+$1f),y1
        mac     x0,y1,a
        move    a,x:(r0)+
        rts

; LP12/BP12/HP12, one channel.
lz75:
        move    x:(r0),a
        abs     a
        move    x:(r7+$1a),x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$1a)
        move    x:(r0),x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        asl     #4,a,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,a
        move    a,y0
        mpy     y0,x0,a
        move    a,x0
        move    #>$d55555,y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x1
        move    x1,a
        asr     #4,a,a
        move    x:(r4+$1),x0
        sub     x0,a
        move    a,y0
        move    x:(r4+$0),x0
        move    x:(r7+$26),y1
        mpy     x0,y1,a
        move    x:(r7+$27),x0
        mac     y0,x0,a
        move    a,x:(r4+$2)
        move    x:(r4+$1),a
        move    x:(r4+$0),x0
        move    x:(r7+$27),y1
        mac     x0,y1,a
        move    x:(r7+$28),x0
        mac     y0,x0,a
        move    a,x:(r4+$3)
        move    x:(r4+$2),a
        asl     #1,a,a
        move    x:(r4+$0),x0
        sub     x0,a
        move    a,x:(r4+$0)
        move    x:(r4+$3),a
        asl     #1,a,a
        move    x:(r4+$1),x0
        sub     x0,a
        move    a,x:(r4+$1)
        move    x1,a
        asr     #4,a,a
        move    x:(r4+$3),x0
        sub     x0,a
        move    x:(r4+$2),x0
        move    x:(r7+$29),y1
        mac     x0,y1,a
        mac     x0,y1,a
        move    a,y0
        move    x:(r4+$3),x0
        move    x:(r7+$32),y1
        mpy     x0,y1,a
        move    x:(r4+$2),x0
        move    x:(r7+$33),y1
        mac     x0,y1,a
        move    x:(r7+$34),x0
        mac     y0,x0,a
        move    a,x0
        move    x:(r7+$2b),y1
        mpy     x0,y1,a
        asl     #5,a,a
        move    a,x0
        move    x:(r7+$1e),y1
        move    x:(r0),a
        mac     x0,y1,a
        move    x:(r0),x0
        move    x:(r7+$1f),y1
        mac     x0,y1,a
        move    a,x:(r0)+
        rts

; 2^f / 2 ~ 1/2 + f (E1H + E2H f) for f in x0; the result in a.
lz90:
        move    #>$15be4d,y1
        mpy     x0,y1,a
        move    #>$2a41b3,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$400000,y0
        add     y0,a
        rts
