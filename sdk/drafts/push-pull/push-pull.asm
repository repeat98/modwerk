; PUSH PULL -- a passive program EQ: boost and cut at once. Original Modwerk design.
;
; A buffer-free stereo insert for FX1 or FX2: no allocator, no bus role, no
; absolute Y. Each side runs the same chain (tables.py has the design):
;   low shelf (LBA at CPS) -> low dip above it -> high peak (HBA at KPS, HQ
;   wide) -> high shelf cut -> TUBE (a soft curve, 10 Hz DC blocker) -> DELTA
;   (wet minus dry) -> OUT.
; Each band is y = x + g BP(x): the shelves' BP is the bilinear one-pole
; (low: g = As - 1 on the low-pass; high: -(1 - B) on the high-pass), the dip's
; and the peak's the Cookbook peaking biquad's band-pass part, normalised to 1
; at its centre, g = A^2 - 1. So no coefficient grows with the gain.
;
; Fixed point. The path runs at 1/16 scale (x/16, 24 dB above full scale
; before anything clips); OUT brings it back. One-pole states are 48 bits.
; Each call turns the knobs into the coefficient block X $20..$2f once:
; a knob's two neighbouring table rows (P table, tables.py) are blended by
; its position, a frequency's cos, sin and G read from FREQ at 1/8 octave
; and blended, and each biquad's 1/a0 found by three Newton steps from a
; linear first guess.
;
; Knobs (value<<16; page-1 words carry an LFO's fraction bits in 8-15):
;   CPS  x:(r6+0): 0..4 = 20, 30, 60, 100, 150 Hz (above 4 is 150)
;   LBA  x:(r6+2): low boost-and-cut, 0..127 over the rows 0..10
;   KPS  x:(r6+3): 0..7 = 1, 1.5, 3, 5, 8, 10, 12, 16 kHz (above 7 is 16)
;   HQ   x:(r6+4): the peak's width, sharp at 0, broad at 127 (rows 0..2)
;   HBA  x:(r6+5): high boost-and-cut, 0..127 over the rows 0..10
;   TUBE x:(r6+$c) (slot 6): 0 off (the curve skipped), 1..127 drive, rows every 16
;   OUT  x:(r6+$d) (slot 8): (k/64)^2, 64 is 0 dB; glides 1/64 a sample, snaps within 64 LSB
;   DELTA x:(r6+$e) (slot 10): 0 off, 1 on: the change alone (wet - dry)
;
; State (X, offsets from r7; init clears $00..$51):
;   $00..$13 scratch for the call's arithmetic (two blended rows, cos sin G, the band's q, u, d, ...)
;   $14..$1f the coefficient block, in the order pp_chan reads it:
;     G(low shelf) LS, dip k/2 c/a0 -a2/2 g, peak k/2 c/a0 -a2/2 g, G(high shelf) SH
;   $20 d/16  $21 d b  $22 N/2  $23 F(d b)/2     (TUBE)
;   $24/$25 OUT target/run   $26 DELTA   $27 TUBE (0 off)   $28 seeded
;   each side's block, L at $29, R at $3c (r5 in pp_chan):
;     +0/+1 low shelf hi/lo   +2..+6 dip x1 x2 y1 y2 residual   +7..+b peak the same
;     +c/+d high shelf hi/lo  +e/+f TUBE's 3 kHz split hi/lo   +10/+11 DC blocker hi/lo   +12 the dry input
;   $4f/$50 the targets of LS ($15) and the dip's g ($19), which glide like OUT
; Nothing above $51 is touched. Every product is the signed mpy/mac x0,y1 form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #82,>pp_zero
        move    a,x:(r5)+
pp_zero:
        nop
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$fab1e0,r2
; ---- LOW: CPS's base (CPSL, table word 264) to $49 ----
        move    x:(r6+$0),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>4,x0
        cmp     x0,a
        tgt     x0,a
        move    #>264,x0
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        move    p:(r1),x0
        move    x0,x:(r7+$10)
; LBA: pos/16 = k/128 x POS10, limited below row 10; row i = pos/16 >> 19, t = the rest x 16
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$50a143,y1
        mpy     x0,y1,a
        move    #>$4ffdf4,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        tfr     x0,b
        asr     #19,b,b
        tfr     x0,a
        and     #>$07ffff,a
        asl     #4,a,a
        move    a1,y1
        move    b1,x0
        tfr     x0,a
        asl     #2,a,a
        add     x0,a
        move    #>293,x0
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        lua     (r1+5),r3
        lua     (r7+$00),r4
        move    #>5,n0
        bsr     pp_blend
; $38 LS  $39 shelf ratio  $3a dip A/4  $3b dip q  $3c dip ratio; g = (A/4)^2 - 1/16 = (A^2 - 1)/16
        move    x:(r7+$10),a
        move    x:(r7+$01),x0
        add     x0,a
        bsr     pp_freq
        move    x:(r7+$0c),x0
        move    x0,x:(r7+$14)
        move    x:(r7+$00),x0
        move    x0,x:(r7+$4f)
        move    x:(r7+$03),x0
        move    x0,x:(r7+$0d)
        move    x:(r7+$10),a
        move    x:(r7+$04),x0
        add     x0,a
        lua     (r7+$16),r5
        bsr     pp_band
        move    x:(r7+$02),x0
        move    x0,y1
        mpy     x0,y1,a
        sub     #>$080000,a
        move    a,x:(r7+$50)
; ---- HIGH: KPS's row (KPSL, table word 269): base $49, Q trim $4a, group offset ----
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>7,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        tfr     x0,a
        asl     #1,a,a
        add     x0,a
        move    #>269,x0
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        move    p:(r1)+,x0
        move    x0,x:(r7+$10)
        move    p:(r1)+,x0
        move    x0,x:(r7+$11)
        move    p:(r1),x0
        move    x0,x:(r7+$13)
; HQ: pos/4 = k/128 x POS2, limited below row 2; row j = pos/4 >> 21, u = the rest x 4 to $4b
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$408102,y1
        mpy     x0,y1,a
        move    #>$3ff7cf,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        tfr     x0,b
        asr     #21,b,b
        tfr     x0,a
        and     #>$1fffff,a
        asl     #2,a,a
        move    a1,x:(r7+$12)
; the rows' start: HIGH (table word 348) + the group's offset + 55 j
        move    b1,x0
        tfr     x0,a
        asl     #3,a,a
        sub     x0,a
        asl     #3,a,a
        sub     x0,a
        move    x:(r7+$13),x0
        add     x0,a
        move    #>348,x0
        add     x0,a
        move    a1,x:(r7+$13)
; HBA: pos/16 = k/128 x POS10, limited below row 10; row i = >> 19, t = the rest x 16
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$50a143,y1
        mpy     x0,y1,a
        move    #>$4ffdf4,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        tfr     x0,b
        asr     #19,b,b
        tfr     x0,a
        and     #>$07ffff,a
        asl     #4,a,a
        move    a1,y1
        move    b1,x0
        tfr     x0,a
        asl     #2,a,a
        add     x0,a
        move    x:(r7+$13),x0
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        lua     (r1+5),r3
        lua     (r7+$00),r4
        move    #>5,n0
        bsr     pp_blend
        move    #>50,n1
        move    (r1)+n1
        lua     (r1+5),r3
        lua     (r7+$05),r4
        bsr     pp_blend
; between the two HQ rows: v = a + u (b - a), into $38..$3c
        move    x:(r7+$12),y1
        lua     (r7+$00),r1
        lua     (r7+$05),r3
        do      #5,>pp_hq
        move    x:(r1),b
        move    x:(r3)+,a
        sub     b,a
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r1)+
pp_hq:
        nop
; $38 peak A/4  $39 peak q  $3a peak ratio  $3b SH  $3c the shelf's frequency
        move    x:(r7+$01),x0
        move    x:(r7+$11),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$0d)
        move    x:(r7+$10),a
        move    x:(r7+$02),x0
        add     x0,a
        lua     (r7+$1a),r5
        bsr     pp_band
        move    x:(r7+$00),x0
        move    x0,y1
        mpy     x0,y1,a
        sub     #>$080000,a
        move    a,x:(r7+$1d)
        move    x:(r7+$04),a
        bsr     pp_freq
        move    x:(r7+$0c),x0
        move    x0,x:(r7+$1e)
        move    x:(r7+$03),x0
        move    x0,x:(r7+$1f)
; ---- TUBE: 0 skips the curve; else rows every 16 (TUBE, table word 843), t = (k & 15)/16 ----
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    a1,x:(r7+$27)
        tst     a
        beq     pp_tubeoff
        move    a1,x0
        tfr     x0,b
        asr     #20,b,b
        tfr     x0,a
        and     #>$0f0000,a
        asl     #3,a,a
        move    a1,y1
        move    b1,x0
        tfr     x0,a
        asl     #1,a,a
        add     x0,a
        move    #>843,x0
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        lua     (r1+3),r3
        lua     (r7+$20),r4
        move    #>3,n0
        bsr     pp_blend
; F(d b)/2 by the sample loop's own steps, so silence stays exact silence
        move    x:(r7+$21),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    x0,b
        asr     b
        move    a,x0
        move    #>$155555,y1
        mpy     x0,y1,a
        sub     a,b
        move    b,x:(r7+$23)
pp_tubeoff:
; OUT: (k/128)^2 = (k/64)^2 / 4; DELTA: nonzero is on
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x:(r7+$24)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r7+$26)
; The first call after init starts on the knob.
        move    x:(r7+$28),a
        tst     a
        bne     pp_seeded
        move    x:(r7+$24),x0
        move    x0,x:(r7+$25)
        move    x:(r7+$4f),x0
        move    x0,x:(r7+$15)
        move    x:(r7+$50),x0
        move    x0,x:(r7+$19)
        move    #>1,x0
        move    x0,x:(r7+$28)
pp_seeded:
; A glide within 64 LSB of its target snaps onto it.
        move    x:(r7+$24),y0
        move    x:(r7+$25),x0
        move    y0,a
        sub     x0,a
        abs     a
        move    #>64,x1
        cmp     x1,a
        move    x0,b
        tlt     y0,b
        move    b1,x:(r7+$25)
        move    x:(r7+$4f),y0
        move    x:(r7+$15),x0
        move    y0,a
        sub     x0,a
        abs     a
        cmp     x1,a
        move    x0,b
        tlt     y0,b
        move    b1,x:(r7+$15)
        move    x:(r7+$50),y0
        move    x:(r7+$19),x0
        move    y0,a
        sub     x0,a
        abs     a
        cmp     x1,a
        move    x0,b
        tlt     y0,b
        move    b1,x:(r7+$19)
        do      n7,>pp_frameend
; OUT, LS and the dip's g glide 1/64 a sample (LBA's two gains: stepping them once a call zippered)
        move    x:(r7+$24),a
        move    x:(r7+$25),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$25)
        move    x:(r7+$4f),a
        move    x:(r7+$15),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$15)
        move    x:(r7+$50),a
        move    x:(r7+$19),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$19)
        move    x:(r0),a
        asr     #4,a,a
        move    a,x1
        lua     (r7+$29),r5
        bsr     pp_chan
        move    a,x0
        move    x:(r7+$25),y1
        mpy     x0,y1,a
        asl     #6,a,a
        move    a,x:(r0)+
        move    x:(r0),a
        asr     #4,a,a
        move    a,x1
        lua     (r7+$3c),r5
        bsr     pp_chan
        move    a,x0
        move    x:(r7+$25),y1
        mpy     x0,y1,a
        asl     #6,a,a
        move    a,x:(r0)+
pp_frameend:
        nop
        rts

; A band at a = log2(f / F0)/16 with q = 1/(2 Q A)/4 in $45 -> k/2, c/a0, -a2/2 at x:(r5)+.
; u = sin w x q = alpha/(4A), d = a0/4 = 1/4 + u, r = 1/(8d) = 1/(2 a0).
pp_band:
        bsr     pp_freq
        move    x:(r7+$0b),x0
        move    x:(r7+$0d),y1
        mpy     x0,y1,a
        move    a,x0
        move    x0,x:(r7+$0e)
        tfr     x0,a
        add     #>$200000,a
        move    a,x0
        move    x0,x:(r7+$0f)
        move    #>$433333,y1
        mpy     x0,y1,a
        move    #>$468f5c,b
        sub     a,b
        move    b,x0
        do      #3,>pp_newton
        move    x:(r7+$0f),y1
        mpy     x0,y1,a
        move    #>$100000,b
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        asl     #3,a,a
        add     x0,a
        move    a,x0
pp_newton:
        nop
        move    x:(r7+$0e),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x:(r5)+
        move    x:(r7+$0a),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r5)+
        move    x:(r7+$0e),a
        sub     #>$200000,a
        move    a,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x:(r5)+
        rts

; a = log2(f / F0)/16, limited to the table -> cos $42, sin $43, G $44 (FREQ, table word 0)
pp_freq:
        move    #>$56ffbe,x0
        cmp     x0,a
        tgt     x0,a
        move    #>0,x0
        tst     a
        tlt     x0,a
        move    a1,x0
        tfr     x0,b
        asr     #16,b,b
        tfr     x0,a
        and     #>$00ffff,a
        asl     #7,a,a
        move    a1,y1
        move    b1,x0
        tfr     x0,a
        asl     #1,a,a
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        lua     (r1+3),r3
        lua     (r7+$0a),r4
        move    #>3,n0
        bsr     pp_blend
        rts

; n0 values blended: x:(r4)+ = p:(r1)+ + y1 (p:(r3)+ - p:(r1))
pp_blend:
        do      n0,>pp_bdone
        move    p:(r1)+,b
        move    p:(r3)+,a
        sub     b,a
        move    a,x0
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r4)+
pp_bdone:
        nop
        rts

; One side: x1 = its input /16, r5 its block; out in a (/16).
pp_chan:
        lua     (r7+$14),r4
        move    r5,r3
        move    #>2,n3
        move    x1,x:(r5+$12)
; low shelf: lp = s + G (x - s), s += 2 G (x - s); y = x + LS lp x 16
        tfr     x1,a            x:(r3)+,b
        move    x:(r4)+,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mpy     x0,y1,a         x:(r4)+,y1
        add     a,b
        add     a,b             b,x0
        mpy     x0,y1,a         b1,x:(r3)+
        asl     #4,a,a
        add     x1,a            b0,x:(r3)+
        move    a,x1
; dip: bp = 2 (k/2 (x - x2) + c/a0 y1 - a2/2 y2) + the last residual (fraction saving: the
; truncation's error fed back, so no dead band holds a low band's state off zero); y = x + g bp x 16
        tfr     x1,a            x:(r3)+,y0
        move    x:(r3)-,x0
        sub     x0,a            x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,a         x1,x:(r3)+
        move    y0,x:(r3)+
        move    x:(r3)+,y0
        move    y0,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        clr     b               x:(r4)+,y1
        mac     x0,y1,a
        asl     a               x:(r3),b0
        add     b,a
        move    a0,x:(r3)-
        move    y0,x:(r3)-
        move    a,x0
        move    x:(r4)+,y1
        mpy     x0,y1,a         x0,x:(r3)+
        asl     #4,a,a
        add     x1,a            (r3)+n3
        move    a,x1
; peak: the same
        tfr     x1,a            x:(r3)+,y0
        move    x:(r3)-,x0
        sub     x0,a            x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,a         x1,x:(r3)+
        move    y0,x:(r3)+
        move    x:(r3)+,y0
        move    y0,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        clr     b               x:(r4)+,y1
        mac     x0,y1,a
        asl     a               x:(r3),b0
        add     b,a
        move    a0,x:(r3)-
        move    y0,x:(r3)-
        move    a,x0
        move    x:(r4)+,y1
        mpy     x0,y1,a         x0,x:(r3)+
        asl     #4,a,a
        add     x1,a            (r3)+n3
        move    a,x1
; high shelf: lp as the low shelf's; y = x - SH (x - lp)
        tfr     x1,a            x:(r3)+,b
        move    x:(r4)+,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mpy     x0,y1,a         x:(r4)+,y1
        add     a,b
        add     a,b             b,y0
        tfr     x1,a            b1,x:(r3)+
        sub     y0,a            b0,x:(r3)+
        move    a,x0
        mpy     x0,y1,a
        tfr     x1,b
        sub     a,b
        move    b,x1
; TUBE: the part below 3 kHz (a one-pole low-pass at KTUBE, its state at +e) through the curve, the rest
; past it, so the curve's harmonics of the highs do not fold back. r4 reads on into $20..$23.
; c = d x 16 lp + d b, limited to [-1, 1); (F(c) - F(d b))/2 x N/2 / 4, F(c) = c - c^3/3
        move    x:(r7+$27),a
        tst     a
        beq     pp_dry
        tfr     x1,a            x:(r3)+,b
        move    #>$16d365,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mpy     x0,y1,a
        add     a,b
        add     a,b             b,x0
        tfr     x1,a            b1,x:(r3)+
        sub     x0,a            b0,x:(r3)+
        move    a,x1
        move    x:(r4)+,y1
        mpy     x0,y1,a         x:(r4)+,y0
        asl     #8,a,a
        add     y0,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a         x0,b
        asr     b               a,x0
        move    #>$155555,y1
        mpy     x0,y1,a         x:(r4)+,y1
        sub     a,b             x:(r4)+,y0
        sub     y0,b
        move    b,x0
        mpy     x0,y1,a
        asr     #2,a,a
        add     x1,a
        move    a,x1
; DC blocker after the curve: s += KDC (u - s), y = u - s (48-bit state)
        tfr     x1,a            x:(r3)+,b
        move    #>$002ea7,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mac     x0,y1,b
        tfr     x1,a            b1,x:(r3)+
        move    b0,x:(r3)+
        move    b1,b
        sub     b,a
        move    a,x1
pp_dry:
; DELTA: subtract the dry input
        move    x:(r7+$26),b
        tst     b
        move    x:(r5+$12),x0
        tne     x0,b
        tfr     x1,a
        sub     b,a
        rts
