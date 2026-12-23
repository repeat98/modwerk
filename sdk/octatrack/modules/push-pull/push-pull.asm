; PUSH PULL -- a passive program EQ: boost and cut at once. Original Modwerk design.
;
; A buffer-free stereo insert for FX1 or FX2: no allocator, no bus role, no
; absolute Y. Each side runs the same chain (tables.py has the design):
;   low shelf (LBA at CPS) -> low dip above it -> high peak (HBA at KPS, HQ
;   wide) -> high shelf cut -> TUBE (2nd and 3rd harmonics added in parallel, 10 Hz DC blocker) -> DELTA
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
;   KPS  x:(r6+3): 0..6 = 3, 4, 5, 8, 10, 12, 16 kHz (above 6 is 16)
;   HQ   x:(r6+4): the peak's width, sharp at 0, broad at 127 (rows 0..2)
;   HBA  x:(r6+5): high boost-and-cut, 0..127 over the rows 0..10
;   TUBE x:(r6+$c) (slot 6): 0 off (the curve skipped once it has faded), 1..127 drive, rows every 16
;   OUT  x:(r6+$d) (slot 8): (k/64)^2, 64 is 0 dB; glides like every setting (below)
;   DELTA x:(r6+$e) (slot 10): 0 off, 1 on: the change alone (wet - dry)
;
; State (X, offsets from r7; init clears $00..$5b):
;   $00..$13 scratch for the call's arithmetic (two blended rows, cos sin G, the band's q, u, d, ...),
;     then $00..$0e the glides' steps, ceil(target / 64), for the frame loop
;   $14..$22 the targets, in the order pp_chan reads them:
;     G(low shelf) LS, dip k/2 c/a0 -a2/2 g, peak k/2 c/a0 -a2/2 g, G(high shelf) SH, c2/16 c3/16 (TUBE:
;     harmonics added to the part below 3 kHz), OUT        $23 the last call kept its settings
;   $24..$32 the same fifteen as they run, each gliding 1/64 a sample. A band between two settings stays
;     stable: the stable (c, a2) pairs form a triangle, and a glide moves on the line between two of them
;   $33 DELTA   $34 TUBE runs (0: skipped)   $35 calls seen: 0, 1, 2 (more)
;   each side's block, L at $36, R at $49 (r5 in pp_chan):
;     +0/+1 low shelf hi/lo   +2..+6 dip x1 x2 y1 y2 residual   +7..+b peak the same
;     +c/+d high shelf hi/lo  +e/+f TUBE's 3 kHz split hi/lo   +10/+11 its DC blocker hi/lo   +12 the dry input
; Nothing above $5b is touched. Every product is the signed mpy/mac x0,y1 form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #92,>pp_zero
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
; A trig splits a block into two calls. A call of 8 frames or fewer goes on gliding to the targets it has and
; leaves the knobs to the next call, so the arithmetic below runs once a block, not twice: at most 8 samples
; late, inside the glide. Never on the first call, and never twice running. The second call ever keeps them
; too, so the first block costs no more than the rest.
        move    x:(r7+$35),a
        tst     a
        beq     pp_knobs
        move    #>2,x0
        cmp     x0,a
        blt     pp_second
        move    x:(r7+$23),a
        tst     a
        bne     pp_knobs
        move    n7,a
        move    #>8,x0
        cmp     x0,a
        bgt     pp_knobs
        move    #>1,x0
        move    x0,x:(r7+$23)
        bra     pp_run
pp_second:
        move    x0,x:(r7+$35)
        bra     pp_run
pp_knobs:
        clr     a
        move    a,x:(r7+$23)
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
        move    #>290,x0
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
        move    x0,x:(r7+$15)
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
        move    a,x:(r7+$19)
; ---- HIGH: KPS's row (KPSL, table word 269): base $49, Q trim $4a, group offset ----
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>6,x0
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
; the rows' start: HIGH (table word 345) + the group's offset + 55 j
        move    b1,x0
        tfr     x0,a
        asl     #3,a,a
        sub     x0,a
        asl     #3,a,a
        sub     x0,a
        move    x:(r7+$13),x0
        add     x0,a
        move    #>345,x0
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
; ---- TUBE: rows (0 is nothing added) every 16 (TUBE, table word 840), t = (k & 15)/16 ----
        move    x:(r6+$c),a
        and     #>$7f0000,a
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
        move    #>840,x0
        add     x0,a
        move    a1,n1
        move    r2,r1
        move    (r1)+n1
        lua     (r1+3),r3
        lua     (r7+$20),r4
        move    #>2,n0
        bsr     pp_blend
; OUT: (k/128)^2 = (k/64)^2 / 4; DELTA: nonzero is on
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x:(r7+$22)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r7+$33)
; The first call after init starts on the knobs.
        move    x:(r7+$35),a
        tst     a
        bne     pp_seeded
        lua     (r7+$14),r1
        lua     (r7+$24),r3
        do      #15,>pp_first
        move    x:(r1)+,x0
        move    x0,x:(r3)+
pp_first:
        nop
        move    #>1,x0
        move    x0,x:(r7+$35)
pp_seeded:
; Every setting within 64 LSB of its target snaps onto it; its step is ceil(target / 64), which holds a
; setting that has arrived exactly: floor(63/64 t + ceil(t / 64)) = t.
        lua     (r7+$14),r1
        lua     (r7+$24),r3
        lua     (r7+$00),r4
        move    #>64,x1
        move    #>63,y1
        do      #15,>pp_steps
        move    x:(r1)+,y0
        tfr     y0,a            x:(r3),x0
        sub     x0,a
        tfr     x0,b
        abs     a
        cmp     x1,a
        tlt     y0,b
        tfr     y0,a            b1,x:(r3)+
        add     y1,a
        asr     #6,a,a
        move    a1,x:(r4)+
pp_steps:
        nop
; TUBE runs while it is set, fades, or its DC blocker still holds something: cutting that off is a step.
; Then its memory is cleared, so the next note through it starts clean.
        move    #>1,x1
        move    x:(r7+$20),a
        tst     a
        bne     pp_tubeset
        move    x:(r7+$30),a
        tst     a
        bne     pp_tubeset
        move    x:(r7+$31),a
        tst     a
        bne     pp_tubeset
        move    #>2,x0
        move    x:(r7+$46),a
        abs     a
        cmp     x0,a
        bge     pp_tubeset
        move    x:(r7+$59),a
        abs     a
        cmp     x0,a
        bge     pp_tubeset
        clr     a
        move    a,x1
        move    a,x:(r7+$44)
        move    a,x:(r7+$45)
        move    a,x:(r7+$46)
        move    a,x:(r7+$47)
        move    a,x:(r7+$57)
        move    a,x:(r7+$58)
        move    a,x:(r7+$59)
        move    a,x:(r7+$5a)
pp_tubeset:
        move    x1,x:(r7+$34)
pp_run:
        move    #>$13,n5
        do      n7,>pp_frameend
; the glides: run = 63/64 run + step (stepping a setting once a call zippered and clicked)
        lua     (r7+$00),r1
        lua     (r7+$24),r3
        lua     (r7+$24),r4
        move    #>$7e0000,y1
        move    x:(r3)+,x0
        do      #15,>pp_glide
        mpy     x0,y1,a         x:(r1)+,b
        add     b,a             x:(r3)+,x0
        move    a,x:(r4)+
pp_glide:
        nop
        move    x:(r0),a
        asr     #4,a,a
        move    a,x1
        lua     (r7+$36),r5
        bsr     pp_chan
        move    a,x0
        move    x:(r7+$32),y1
        mpy     x0,y1,a
        asl     #6,a,a
        move    a,x:(r0)+
        move    x:(r0),a
        asr     #4,a,a
        move    a,x1
        move    (r5)+n5
        bsr     pp_chan
        move    a,x0
        move    x:(r7+$32),y1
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
        lua     (r7+$24),r4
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
; past it, so the harmonics of the highs do not fold back. r4 reads on into $30, $31.
        move    x:(r7+$34),a
        tst     a
        beq     pp_dry
        tfr     x1,a            x:(r3)+,b
        move    #>$16d365,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mpy     x0,y1,a
        add     a,b
        add     a,b             b,x0
        tfr     x0,a            b1,x:(r3)+
        move    b0,x:(r3)+
; u = 16 lp, limited to [-1, 1); the signal plus c2 u^2 + c3 u^3: harmonics added beside it, the
; fundamental left whole (a curve in series took up to 4 dB off a loud bass)
        asl     #4,a,a
        move    a,x0
        move    x0,y0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r4)+,y1
        mpy     x0,y1,b
        move    y0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r4)+,y1
        mac     x0,y1,b
        move    b,y0
; DC blocker on the harmonics alone, so TUBE leaves the dry bass as it is and can fade to nothing:
; s += KDC (h - s), y = x + h - s (48-bit state)
        tfr     y0,a            x:(r3)+,b
        move    #>$002ea7,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mac     x0,y1,b
        tfr     y0,a            b1,x:(r3)+
        move    b0,x:(r3)+
        move    b1,b
        sub     b,a
        add     x1,a
        move    a,x1
pp_dry:
; DELTA: subtract the dry input
        move    x:(r7+$33),b
        tst     b
        move    x:(r5+$12),x0
        tne     x0,b
        tfr     x1,a
        sub     b,a
        rts
