; FET LIMITER -- a per-track peak limiter for FX1 or FX2 of any track.
; Copyright (c) 2026 Jannik Assfalg, MIT (LICENSE). Idea: MaMarko's FET76 for octabam;
; this is Modwerk's own design and code (reference.py says what it computes).
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y.
; Feed-forward in the log domain (LU = octaves / 16): the larger |L|, |R|
; is taken to LU, INPT added, the RAT step's fixed threshold taken off,
; and what is over it times the slope (1 - 1/ratio; ALL: 1.2) is the
; gain reduction the two stages follow:
;   fast  attack at ATK up, REL x 8 down;
;   slow  charges toward the fast one over 200 ms, lets go at REL,
; and the larger is taken, so a short peak lets go quickly and held
; limiting at REL's time. The gain 2^(16 (INPT + OUT - GR)) is applied as
; (x q(f)) tab[n] << 10, with V32 = (8 octaves - gain) / 32 split into its
; whole octaves n and fraction f. Then MIX: dry + m wet - m dry.
;
; Knobs, value<<16 (page 1 at x:(r6+0..5)):
;   INPT, OUT  (knob - 64) x 0.375 dB, as CG (knob/128 - 1/2) in LU
;   ATK, REL   cubics in knob/128: the one-pole coefficients
;   RAT        0-4: its row of the table at $30 (stride 4)
;   MIX        knob/128, 127 and above m = $7fffff
; INPT, OUT and MIX glide per sample (1/64 a sample) and snap onto their
; target at the start of a call once within 64 LSB.
;
; State (X, offsets from r7; init clears $00..$47 and writes the tables):
;   $00-$17 tab[n] = 2^-n / 2       $18/$19 fast stage hi/lo
;   $1a/$1b slow stage hi/lo        $1c/$1d INPT target/run
;   $1e/$1f OUT target/run          $20/$21 MIX target/run
;   $22 seeded   $23 threshold   $24 slope/2   $25 attack coefficient
;   $26 REL coefficient   $27 the fast stage's release   $29 -m
;   $30-$43 RAT rows: threshold, slope/2, attack factor, unused
; Every product is the signed mpy/mac x0,y1 or mpy y0,x0 form.
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #72,>flclr
        move    a,x:(r5)+
flclr:
        nop
        move    r7,r5
        move    #>$400000,a
        do      #24,>fltab
        move    a,x:(r5)+
        asr     #1,a,a
fltab:
        nop
        lua     (r7+$30),r5
        move    #>$e81506,x0
        move    x0,x:(r5)+
        move    #>$300000,x0
        move    x0,x:(r5)+
        move    #>$7fffff,x0
        move    x0,x:(r5)+
        move    (r5)+
        move    #>$eabd5a,x0
        move    x0,x:(r5)+
        move    #>$380000,x0
        move    x0,x:(r5)+
        move    #>$7fffff,x0
        move    x0,x:(r5)+
        move    (r5)+
        move    #>$ed65af,x0
        move    x0,x:(r5)+
        move    #>$3aaaab,x0
        move    x0,x:(r5)+
        move    #>$7fffff,x0
        move    x0,x:(r5)+
        move    (r5)+
        move    #>$f00e04,x0
        move    x0,x:(r5)+
        move    #>$3ccccd,x0
        move    x0,x:(r5)+
        move    #>$7fffff,x0
        move    x0,x:(r5)+
        move    (r5)+
        move    #>$e56cb1,x0
        move    x0,x:(r5)+
        move    #>$4ccccd,x0
        move    x0,x:(r5)+
        move    #>$2aaaab,x0
        move    x0,x:(r5)+
        rts

proc:
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; INPT, OUT: CG (knob/128 - 1/2) in LU.
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        move    a,x0
        move    #>$3fc7f1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1c)
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        move    a,x0
        move    #>$3fc7f1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1e)
; MIX: knob/128, 127 and above $7fffff.
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$20)
; RAT: k = 0-4, its row at $30 + 4k.
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        asr     #16,a,a
        move    #>4,y0
        cmp     y0,a
        tgt     y0,a
        asl     #2,a,a
        move    a1,n5
        lua     (r7+$30),r5
        nop
        move    (r5)+n5
        move    x:(r5)+,x0
        move    x0,x:(r7+$23)
        move    x:(r5)+,x0
        move    x0,x:(r7+$24)
        move    x:(r5),x1
; ATK: the cubic, times the row's attack factor.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$3bb33e,y1
        mpy     x0,y1,a
        move    #>$0d83e7,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$0dfddd,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$0390e4,y0
        add     y0,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$25)
; REL: the cubic; the fast stage's release is it x 8.
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$000d5a,y1
        mpy     x0,y1,a
        move    #>$fffd67,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$000311,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$0000a6,y0
        add     y0,a
        move    a,x0
        move    x0,x:(r7+$26)
        move    x0,a
        asl     #3,a,a
        move    a,x:(r7+$27)
; The first call starts every glide on its target.
        move    x:(r7+$22),a
        tst     a
        bne     flseeded
        lua     (r7+$1c),r4
        do      #3,>flseedend
        move    x:(r4)+,x0
        move    x0,x:(r4)+
flseedend:
        nop
        move    #>1,x0
        move    x0,x:(r7+$22)
flseeded:
; A glide within 64 LSB of its target snaps onto it.
        lua     (r7+$1c),r4
        do      #3,>flsnapend
        move    x:(r4)+,a
        move    x:(r4),x0
        sub     x0,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        move    x:(r4),b
        move    (r4)-
        move    x:(r4)+,y0
        tlt     y0,b
        move    b1,x:(r4)+
flsnapend:
        nop
        move    r7,r4
        do      n7,>flloop
        bsr     fl_sample
        nop
flloop:
        nop
        rts

; One stereo frame at x:(r0), x:(r0+1); r0 advances by two. Straight-line, one rts.
fl_sample:
; The glides, then -m.
        move    x:(r7+$1c),a
        move    x:(r7+$1d),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$1d)
        move    x:(r7+$1e),a
        move    x:(r7+$1f),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$1f)
        move    x:(r7+$20),a
        move    x:(r7+$21),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$21)
        move    x:(r7+$21),a
        neg     a
        move    a,x:(r7+$29)
; The detector: the larger |L|, |R|.
        move    x:(r0),a
        abs     a
        move    x:(r0+1),b
        abs     b
        move    b,x0
        cmp     x0,a
        tlt     x0,a
; Its log2 in LU: normalise by 4, 2 and 1 octaves (r2 counts them), then
; log2(1 + t) ~ t (C1 + C2 t) on the mantissa, floored at -1/2.
        move    #0,r2
        lua     (r2+4),r3
        asl     #4,a,b
        move    #>$080000,y0
        cmp     y0,a
        tlt     b,a r3,r2
        lua     (r2+2),r3
        asl     #2,a,b
        move    #>$200000,y0
        cmp     y0,a
        tlt     b,a r3,r2
        lua     (r2+1),r3
        asl     #1,a,b
        move    #>$400000,y0
        cmp     y0,a
        tlt     b,a r3,r2
        move    #>$400000,y0
        sub     y0,a
        asl     #1,a,a
        move    a,x0
        move    #>$e9d14e,y1
        mpy     x0,y1,a
        move    #>$562eb2,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        asr     #3,a,a
        move    r2,b
        asl     #19,b,b
        sub     b,a
        move    #>$080000,y0
        sub     y0,a
        move    #>$c00000,x0
        cmp     x0,a
        tlt     x0,a
        move    a,x1
; Over the threshold, times the slope.
        move    x1,a
        move    x:(r7+$1d),y0
        add     y0,a
        move    x:(r7+$23),y0
        sub     y0,a
        move    #0,x0
        tst     a
        tlt     x0,a
        move    a,x0
        move    x:(r7+$24),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x1
; The fast stage: up at the attack, down at REL x 8 (48-bit).
        move    x:(r7+$18),b
        move    x:(r7+$19),b0
        move    x1,a
        move    x:(r7+$18),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$27),a
        move    x:(r7+$25),y1
        tgt     y1,a
        move    a,y1
        mac     x0,y1,b
        move    b1,x:(r7+$18)
        move    b0,x:(r7+$19)
; The slow stage: toward the fast one over 200 ms, down at REL.
        move    x:(r7+$1a),b
        move    x:(r7+$1b),b0
        move    x:(r7+$18),a
        move    x:(r7+$1a),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$26),a
        move    #>$0003b7,y1
        tgt     y1,a
        move    a,y1
        mac     x0,y1,b
        move    b1,x:(r7+$1a)
        move    b0,x:(r7+$1b)
; GR, the larger; V32 = (8 octaves - INPT - OUT + GR) / 2 in LU.
        move    x:(r7+$1a),a
        move    x:(r7+$18),x0
        cmp     x0,a
        tlt     x0,a
        move    #>$400000,y0
        add     y0,a
        move    x:(r7+$1d),y0
        sub     y0,a
        move    x:(r7+$1f),y0
        sub     y0,a
        asr     #1,a,a
        move    a1,x0
; n: the whole octaves (into n4); f: the fraction; q = 2^-f / 2.
        move    x0,b
        asr     #18,b,b
        move    b1,n4
        move    x0,a
        and     #>$03ffff,a
        asl     #5,a,a
        move    a1,x0
        move    #>$0b03b0,y1
        mpy     x0,y1,a
        move    #>$d4fc50,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$400000,y0
        add     y0,a
        move    a,x1
        move    x:(r4+n4),y0
; Left: wet = (x q) tab << 10; out = dry + m wet - m dry.
        move    x:(r0),x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #10,a,a
        move    a,x0
        move    x:(r7+$21),y1
        move    x:(r0),a
        mac     x0,y1,a
        move    x:(r0),x0
        move    x:(r7+$29),y1
        mac     x0,y1,a
        move    a,x:(r0)+
; Right, the same.
        move    x:(r0),x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #10,a,a
        move    a,x0
        move    x:(r7+$21),y1
        move    x:(r0),a
        mac     x0,y1,a
        move    x:(r0),x0
        move    x:(r7+$29),y1
        mac     x0,y1,a
        move    a,x:(r0)+
        rts
