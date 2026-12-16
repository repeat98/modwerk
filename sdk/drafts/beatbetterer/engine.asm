; BEATBETTERER -- an original one-knob loudness enhancer for FX1 or FX2.
; Copyright (c) 2026 mayrakissa, MIT (LICENSE).
;
; One effect: a three-band dynamics enhancer with four voicings of the same
; process. MODE (page 2, slot 6) only changes band weights and gain targets;
; it does not switch in a different effect. AMT (page 1, slot 0) is the only
; continuous control. At AMT 0 the sample loop copies the input bit for bit.
;
; Signal path, per channel, per sample:
;   two 48-bit one-pole low-passes at 250 Hz and 2.5 kHz split the input into
;   low = lp1, mid = lp2-lp1, high = x-lp2 (which sum back to x exactly).
;   Each band's 255/256 peak envelope drives a smoothed gain around a mode's
;   baseline: quiet bands come up, loud bands come down. The master envelope
;   drives one more smoothed gain. Gains are Q2.22 words, moved 1/64 a sample,
;   so a knob or MODE change has no zipper step.
;   wet = (low*gL + mid*gM + high*gH) * gMaster; out = dry + AMT*(wet-dry),
;   with the difference taken in a 56-bit accumulator before the blend. No
;   instantaneous waveshaper, no delay, no absolute Y, no bus, no ColdFire work.
;
; Knobs (value<<16 in the parameter block):
;   AMT  x:(r6+$0)  0..127, the blend; 0 is bit-exact passthrough.
;   MODE x:(r6+$c) bits 16-23: 0 PUNCH, 1 GLOSS, 2 SMOOTH, 3 TIGHT.
;
; X:(r7+...) state, all cleared by init and seeded on the first wet proc:
;   L block $00..$1f, R block $20..$3f:
;     +0/+1  lp1 48-bit state (hi/lo)
;     +2/+3  lp2 48-bit state (hi/lo)
;     +4     envelope low      +5 envelope mid
;     +6     envelope high     +7 envelope master
;     +8     gain low (Q2.22)  +9 gain mid
;     +a     gain high         +b gain master
;     +c     dry sample        +d low band
;     +e     mid band          +f high band
;   $40 pending MODE word      $41 seeded flag
;   $42-$44 band weights (Q1.23)    $45-$47 gain baselines (Q2.22)
;   $48-$4a band targets (Q1.23)    $4b master weight (Q1.23)
;   $4c master baseline (Q2.22)     $4d master target (Q1.23)
;   $4e AMT (Q1.23)             $50-$53 AMT x mode weights (Q2.22)
; Nothing above $53 is read or written. init preserves r1.
; CYCLES_FORWARD_BRANCHES

; ---------------------------------------------------------------------------
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #$54,>bbclr
        move    a,x:(r5)+
bbclr:
        nop
        rts

; ---------------------------------------------------------------------------
proc:
        move    #>$ffffff,m5

; MODE: mask the companion byte so a saved Part or an LFO's low bits cannot
; change which voicing is selected.
        move    x:(r6+$c),a
        and     #>$ff0000,a
        move    a1,x0
        move    x0,x:(r7+$40)

        move    #>$010000,y0
        cmp     y0,a
        beq     bb_m1
        move    #>$020000,y0
        cmp     y0,a
        beq     bb_m2
        move    #>$030000,y0
        cmp     y0,a
        beq     bb_m3

; PUNCH
        move    #>$2e147b,y0
        move    y0,x:(r7+$42)
        move    #>$1c28f6,y0
        move    y0,x:(r7+$43)
        move    #>$0f5c29,y0
        move    y0,x:(r7+$44)
        move    #>$433333,y0
        move    y0,x:(r7+$45)
        move    #>$400000,y0
        move    y0,x:(r7+$46)
        move    #>$3c28f6,y0
        move    y0,x:(r7+$47)
        move    #>$200000,y0
        move    y0,x:(r7+$48)
        move    #>$200000,y0
        move    y0,x:(r7+$49)
        move    #>$200000,y0
        move    y0,x:(r7+$4a)
        move    #>$147ae1,y0
        move    y0,x:(r7+$4b)
        move    #>$400000,y0
        move    y0,x:(r7+$4c)
        move    #>$1c28f6,y0
        move    y0,x:(r7+$4d)
        bra     bb_pre

bb_m1:
; GLOSS
        move    #>$0ccccd,y0
        move    y0,x:(r7+$42)
        move    #>$19999a,y0
        move    y0,x:(r7+$43)
        move    #>$35c28f,y0
        move    y0,x:(r7+$44)
        move    #>$3ccccd,y0
        move    y0,x:(r7+$45)
        move    #>$400000,y0
        move    y0,x:(r7+$46)
        move    #>$45c28f,y0
        move    y0,x:(r7+$47)
        move    #>$200000,y0
        move    y0,x:(r7+$48)
        move    #>$200000,y0
        move    y0,x:(r7+$49)
        move    #>$200000,y0
        move    y0,x:(r7+$4a)
        move    #>$19999a,y0
        move    y0,x:(r7+$4b)
        move    #>$400000,y0
        move    y0,x:(r7+$4c)
        move    #>$1c28f6,y0
        move    y0,x:(r7+$4d)
        bra     bb_pre

bb_m2:
; SMOOTH
        move    #>$19999a,y0
        move    y0,x:(r7+$42)
        move    #>$2e147b,y0
        move    y0,x:(r7+$43)
        move    #>$11eb85,y0
        move    y0,x:(r7+$44)
        move    #>$400000,y0
        move    y0,x:(r7+$45)
        move    #>$43d70a,y0
        move    y0,x:(r7+$46)
        move    #>$3d70a4,y0
        move    y0,x:(r7+$47)
        move    #>$200000,y0
        move    y0,x:(r7+$48)
        move    #>$200000,y0
        move    y0,x:(r7+$49)
        move    #>$200000,y0
        move    y0,x:(r7+$4a)
        move    #>$1eb852,y0
        move    y0,x:(r7+$4b)
        move    #>$400000,y0
        move    y0,x:(r7+$4c)
        move    #>$19999a,y0
        move    y0,x:(r7+$4d)
        bra     bb_pre

bb_m3:
; TIGHT
        move    #>$266666,y0
        move    y0,x:(r7+$42)
        move    #>$0ccccd,y0
        move    y0,x:(r7+$43)
        move    #>$147ae1,y0
        move    y0,x:(r7+$44)
        move    #>$39999a,y0
        move    y0,x:(r7+$45)
        move    #>$4147ae,y0
        move    y0,x:(r7+$46)
        move    #>$400000,y0
        move    y0,x:(r7+$47)
        move    #>$19999a,y0
        move    y0,x:(r7+$48)
        move    #>$19999a,y0
        move    y0,x:(r7+$49)
        move    #>$19999a,y0
        move    y0,x:(r7+$4a)
        move    #>$2e147b,y0
        move    y0,x:(r7+$4b)
        move    #>$400000,y0
        move    y0,x:(r7+$4c)
        move    #>$170a3d,y0
        move    y0,x:(r7+$4d)

bb_pre:
; AMT, then the four mode gains K = AMT x weight. The signed mpy's doubled
; product is the Q2.22 increment a gain adds to its Q2.22 baseline.
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,x:(r7+$4e)

; At 0 there is no wet signal: copy the block, touching no state at all. This
; keeps the bypass bit for bit even for odd samples, where half-scaling loses
; the low bit.
        move    x0,a
        tst     a
        beq     bb_passthru

        move    x:(r7+$42),y1
        mpy     x0,y1,a
        asr     #$1,a,a
        move    a,x:(r7+$50)
        move    x:(r7+$43),y1
        mpy     x0,y1,a
        asr     #$1,a,a
        move    a,x:(r7+$51)
        move    x:(r7+$44),y1
        mpy     x0,y1,a
        asr     #$1,a,a
        move    a,x:(r7+$52)
        move    x:(r7+$4b),y1
        mpy     x0,y1,a
        asr     #$1,a,a
        move    a,x:(r7+$53)

; The first wet proc after init starts every gain on its target, not on zero.
        move    x:(r7+$41),a
        tst     a
        bne     bb_noseed
        move    r7,r5
        bsr     bb_seed
        lua     (r7+$20),r5
        bsr     bb_seed
        move    #>1,x0
        move    x0,x:(r7+$41)

bb_noseed:
        do      n7,>bbend
        move    x:(r0),a
        move    r7,r5
        bsr     bb_chan
        move    a,x:(r0)+
        move    x:(r0),a
        lua     (r7+$20),r5
        bsr     bb_chan
        move    a,x:(r0)+
bbend:
        rts

; ---------------------------------------------------------------------------
; Exact passthrough, one block. Still uses only r0, so r1 survives.
bb_passthru:
        do      n7,>bbptend
        move    x:(r0),a
        move    a,x:(r0)+
        move    x:(r0),a
        move    a,x:(r0)+
bbptend:
        rts

; ---------------------------------------------------------------------------
; Seed the four gains of one channel from its zeroed envelopes. Straight-line,
; one rts; called from proc's precompute, never from the sample loop.
bb_seed:
        move    x:(r7+$45),a
        move    x:(r7+$48),x0
        move    x:(r7+$50),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r5+$8)

        move    x:(r7+$46),a
        move    x:(r7+$49),x0
        move    x:(r7+$51),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r5+$9)

        move    x:(r7+$47),a
        move    x:(r7+$4a),x0
        move    x:(r7+$52),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r5+$a)

        move    x:(r7+$4c),a
        move    x:(r7+$4d),x0
        move    x:(r7+$53),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r5+$b)
        rts

; ---------------------------------------------------------------------------
; One channel, one sample. In: a = dry sample. Out: a = mixed sample. r5 is
; this channel's block. Straight-line: one rts and no branch of any kind.
bb_chan:
        move    a,x:(r5+$c)

; lp1: s += k1 (x - s), 48-bit state, k1 = 250 Hz.
        move    x:(r5+$0),b
        move    x:(r5+$1),b0
        move    x:(r5+$0),y0
        move    x:(r5+$c),a
        sub     y0,a
        move    a,x0
        move    #>$047a9f,y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)

; lp2: s += k2 (x - s), k2 = 2.5 kHz.
        move    x:(r5+$2),b
        move    x:(r5+$3),b0
        move    x:(r5+$2),y0
        move    x:(r5+$c),a
        sub     y0,a
        move    a,x0
        move    #>$265b44,y1
        mac     x0,y1,b
        move    b1,x:(r5+$2)
        move    b0,x:(r5+$3)

; low = lp1, mid = lp2-lp1, high = x-lp2. Their sum is x before any gain.
        move    b1,a
        move    x:(r5+$0),x0
        sub     x0,a
        move    a,x:(r5+$e)
        move    x:(r5+$0),a
        move    a,x:(r5+$d)
        move    x:(r5+$c),a
        move    b1,y0
        sub     y0,a
        move    a,x:(r5+$f)

; Envelopes: e = max(|band|, e * 255/256). The magnitude is clamped to a
; positive 23-bit word so a negative full-scale band cannot read as negative.
        move    x:(r5+$4),a
        asr     #$8,a,a
        move    a,x:(r5+$4)
        move    a,x0
        move    x:(r5+$d),b
        abs     b
        and     #>$7fffff,b
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r5+$4)

        move    x:(r5+$5),a
        asr     #$8,a,a
        move    a,x:(r5+$5)
        move    a,x0
        move    x:(r5+$e),b
        abs     b
        and     #>$7fffff,b
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r5+$5)

        move    x:(r5+$6),a
        asr     #$8,a,a
        move    a,x:(r5+$6)
        move    a,x0
        move    x:(r5+$f),b
        abs     b
        and     #>$7fffff,b
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r5+$6)

        move    x:(r5+$7),a
        asr     #$8,a,a
        move    a,x:(r5+$7)
        move    a,x0
        move    x:(r5+$c),b
        abs     b
        and     #>$7fffff,b
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r5+$7)

; Four smoothed gains. target = G0 + (T - e) * K; K and e are non-negative,
; the signed difference is always the mpy's first operand.
        move    x:(r7+$48),a
        move    x:(r5+$4),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$45),a
        move    x:(r7+$50),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    x:(r5+$8),x0
        sub     x0,a
        asr     #$6,a,a
        add     x0,a
        move    a,x:(r5+$8)

        move    x:(r7+$49),a
        move    x:(r5+$5),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$46),a
        move    x:(r7+$51),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    x:(r5+$9),x0
        sub     x0,a
        asr     #$6,a,a
        add     x0,a
        move    a,x:(r5+$9)

        move    x:(r7+$4a),a
        move    x:(r5+$6),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$47),a
        move    x:(r7+$52),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    x:(r5+$a),x0
        sub     x0,a
        asr     #$6,a,a
        add     x0,a
        move    a,x:(r5+$a)

        move    x:(r7+$4d),a
        move    x:(r5+$7),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$4c),a
        move    x:(r7+$53),y1
        mpy     x0,y1,b
        add     b,a
        move    #>$200000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$600000,x0
        cmp     x0,a
        tgt     x0,a
        move    x:(r5+$b),x0
        sub     x0,a
        asr     #$6,a,a
        add     x0,a
        move    a,x:(r5+$b)

; Wet sum in one 48-bit accumulator, then the master gain.
        move    x:(r5+$d),x0
        move    x:(r5+$8),y1
        mpy     x0,y1,b
        move    x:(r5+$e),x0
        move    x:(r5+$9),y1
        mac     x0,y1,b
        move    x:(r5+$f),x0
        move    x:(r5+$a),y1
        mac     x0,y1,b
        asl     #$1,b,b
        move    b,a
        move    a,x0
        move    x:(r5+$b),y1
        mpy     x0,y1,a
        asl     #$1,a,a
        move    a,x0

; Full-scale blend in the accumulator: out = dry + AMT * (wet - dry). The
; signed mpy is x0,y1: AMT and the difference are both Q1.23, so its product
; is already the fraction of the difference to add.
        move    x:(r5+$c),y0
        move    x0,a
        sub     y0,a
        move    a,x0
        move    x:(r7+$4e),y1
        mpy     x0,y1,a
        move    x:(r5+$c),x0
        add     x0,a
        move    a,x0
        rts
