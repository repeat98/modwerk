; Vocoder: a ten-band channel vocoder for FX1 or FX2 of any track.
; Copyright (c) 2026 Jannik Assfalg, MIT (LICENSE). Idea: octabam's vocoder;
; this is Modwerk's own design and code, none of octabam's.
;
; A buffer-free insert: no allocator, no bus role, no absolute Y; all state
; is private to r7. The track's audio, (L+R)/4, is the modulator. Ten
; two-pole band-passes (Q 4, 200 Hz to 6.4 kHz, about 0.56 octave apart)
; split it; a follower per band (ATK rise, REL fall) tracks each band's
; level. The built-in carrier, two sawtooths an octave apart at NOTE + BEND
; crossfaded towards noise by NOIS, runs through ten more band-passes, SHFT
; half-band steps (-3..3) up or down from the analysis bands, and each is
; scaled by its follower. Mono wet on both sides, mixed in by MIX.
;
; Every band-pass is H(z) = g (1 - z^-2) / (1 - 2 c1h z^-1 - c2 z^-2), 0 dB
; at its centre. The numerator's input difference x[n] - x[n-2] is shared by
; every band of a bank, so a band costs three products. c1h is r cos w and
; is applied twice (2 r cos w reaches 2). Followers:
;   env += kr d + kd (d + |d|),  d = |y| - env,  kd = (ka - kr) / 2
; so a rise uses ka and a fall kr. Stores truncate towards minus infinity,
; so a fall always moves at least one LSB a sample and a tail reaches zero.
;
; Knobs, value<<16: NOTE x:(r6+0), BEND +1, SHFT +2, NOIS +3, REL +4, MIX +5,
; ATK slot 6 (bits 16-23 of x:(r6+$c)). The main call of a block (a != 0)
; decodes them; a split call before a trig (a = 0) keeps the last block's.
; NOIS and MIX ramp per sample over one block and snap within 32 LSB, so
; MIX 0 is exact passthrough. The pitch glides a quarter of the way to its
; target each block.
;
; State, X:(r7+$nn), 126 words, all zeroed by init:
;   $00/$01 modulator x[n-1], x[n-2]   $02/$03 carrier x[n-1], x[n-2]
;   $04 phase  $05 phase step  $06 the block's modulator peak  $07 noise seed
;   $08/$09 NOIS run, step  $0a/$0b MIX run, step  $0c kr  $0d kd
;   $0e silent blocks (to 256)
;   $10..$19 the ten followers
;   $1a..$4b analysis bands, five words each: g, c1h, y[n-1], c2, y[n-2]
;   $4c..$7d synthesis bands, the same
; P table (tables.py): BAND 0 (25 positions x g, c1h, c2), INC 75, ATK 197,
; REL 325. Analysis band k is position 3 + 2k, synthesis 3 + 2k + SHFT.
; Products use only the operand orders dsp_asm encodes signed.

init:
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m5
        clr     a
        move    r7,r2
        do      #>126,>vwipe
        move    a,x:(r2)+
vwipe:
        nop
; analysis bands: positions 3, 5 .. 21 (table offset 9), fixed
        bsr     vtable
        move    #>9,n5
        lua     (r7+$1a),r3
        bsr     vcopy
        rts

proc:
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        tst     a
        beq     vaudio
; ---- main call
        bsr     vtable
; pitch in 1/256 semitone: NOTE * 256 + (BEND - 64) * 48 (+-12 semitones),
; held to 12..120
        move    x:(r6+$0),a
        and     #>$7f0000,a
        asr     #$10,a,a
        asl     #$8,a,a
        move    x:(r6+$1),b
        and     #>$7f0000,b
        asr     #$10,b,b
        move    #>64,x0
        sub     x0,b
        asl     #$4,b,b
        move    b,x0
        asl     b
        add     x0,b
        add     b,a
        move    #>3072,x0
        cmp     x0,a
        tlt     x0,a
        move    #>30720,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,y1
        asr     #$8,a,a
        move    a1,x0
        move    #>75,a
        add     x0,a
        move    a1,n5
        lua     (r5)+n5,r2
        move    p:(r2)+,b
        move    p:(r2),a
        sub     b,a
        move    a,x0
        move    y1,a
        and     #>$ff,a
        asl     #$f,a,a
        move    a1,y1
        mac     x0,y1,b
        move    x:(r7+$5),a
        sub     a,b
        asr     #$2,b,b
        add     a,b
        move    b,x:(r7+$5)
; SHFT: s = floor((3 (v - 64) + 32) / 64) in -3..3; synthesis offset 9 + 3s
        move    x:(r6+$2),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>64,x0
        sub     x0,a
        tfr     a,b
        asl     b
        add     a,b
        move    #>32,x0
        add     x0,b
        asr     #$6,b,b
        move    b1,x0
        tfr     x0,b
        asl     b
        add     x0,b
        move    #>9,x0
        add     x0,b
        move    b1,n5
        move    r7,r3
        move    #>$4c,n3
        move    (r3)+n3
        bsr     vcopy
; REL then ATK: kr, and kd = (ka - kr) / 2
        bsr     vtable
        move    x:(r6+$4),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>325,x0
        add     x0,a
        move    a1,n5
        lua     (r5)+n5,r2
        move    p:(r2),b
        move    b,x:(r7+$c)
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>197,x0
        add     x0,a
        move    a1,n5
        lua     (r5)+n5,r2
        move    p:(r2),a
        sub     b,a
        asr     a
        move    a,x:(r7+$d)
; NOIS: v/128
        move    x:(r6+$3),a
        and     #>$7f0000,a
        lua     (r7+$8),r2
        bsr     vramp
; MIX: v/128 + v/16384, exactly $7fffff at 127
        move    x:(r6+$5),b
        and     #>$7f0000,b
        tfr     b,a
        asr     #$7,a,a
        add     b,a
        move    #>$7f0000,x1
        cmp     x1,b
        move    #>$7fffff,y1
        teq     y1,a
        lua     (r7+$a),r2
        bsr     vramp
; Digital silence: a block whose modulator peak ($06) is zero counts ($0e,
; held at 256); from 256 such blocks (93 ms) on, the analysis bands' states
; are cleared, so their fixed-point limit cycles (up to a few thousand LSB
; with no input) never reach the followers and the tail ends in exact zero.
        move    x:(r7+$6),a
        clr     b
        move    b,x:(r7+$6)
        move    x:(r7+$e),b
        add     #<1,b
        tst     a
        beq     vquiet
        clr     b
vquiet:
        move    #>256,x1
        cmp     x1,b
        tgt     x1,b
        move    b,x:(r7+$e)
        blt     vaudio
        clr     a
        lua     (r7+$1c),r2
        lua     (r7+$1e),r3
        move    #>5,n2
        move    #>5,n3
        do      #>10,>vclear
        move    a,x:(r2)+n2
        move    a,x:(r3)+n3
vclear:
        nop

vaudio:
        move    #>1,n0
        move    #>5,n2
        move    #>5,n3
        do      n7,>vframe
; ---- modulator (L+R)/4 and its difference x[n] - x[n-2]
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #$2,a,a
        move    x:(r7+$6),b
        maxm    a,b
        move    b,x:(r7+$6)
        move    x:(r7+$1),b
        move    x:(r7+$0),x1
        move    x1,x:(r7+$1)
        move    a,x:(r7+$0)
        sub     b,a
        move    a,x0
; ---- analysis bands (r4 reads, r3 writes y[n-1], r2 writes y[n-2])
        lua     (r7+$1a),r4
        lua     (r7+$1c),r3
        lua     (r7+$1e),r2
; band 0
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 1
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 2
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 3
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 4
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 5
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 6
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 7
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 8
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; band 9
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    a,x:(r3)+n3
; ---- followers: y0 = kr, y1 = kd
        lua     (r7+$1c),r2
        lua     (r7+$10),r5
        move    x:(r7+$c),y0
        move    x:(r7+$d),y1
        move    x:(r2)+n2,a
; follower 0
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 1
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 2
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 3
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 4
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 5
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 6
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 7
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 8
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b     x:(r2)+n2,a
        move    b,x:(r5)+
; follower 9
        abs     a           x:(r5),b
        sub     b,a
        abs     a           a,x1
        add     x1,a
        mac     x1,y0,b     a,x0
        mac     x0,y1,b
        move    b,x:(r5)+
; ---- carrier: 0.3 saw + 0.2 saw an octave up, towards 0.5 noise by NOIS
        move    x:(r7+$4),a
        move    x:(r7+$5),x0
        add     x0,a
        move    a1,x:(r7+$4)
        move    a1,y0
        asl     a
        move    a1,y1
        move    #>$266666,x0
        mpy     y0,x0,a
        move    #>$19999a,x1
        mac     y1,x1,a
        move    x:(r7+$7),x0
        clr     b
        move    #>$dde6be,b0
        move    #>$19660d,y1
        mac     x0,y1,b
        asr     b
        move    b0,x:(r7+$7)
        move    b0,x1
        tfr     x1,b
        asr     b
        sub     a,b
        move    b,x1
        move    x:(r7+$8),b
        move    x:(r7+$9),x0
        add     x0,b
        move    b,x:(r7+$8)
        move    b,y1
        mac     y1,x1,a
        move    x:(r7+$3),b
        move    x:(r7+$2),x1
        move    x1,x:(r7+$3)
        move    a,x:(r7+$2)
        sub     b,a
        move    a,x0
; ---- synthesis bands: r4 and r3 run on from the analysis bands into
; $4c; r5 walks the followers; b sums env * band
        lua     (r3+2),r2
        lua     (r7+$10),r5
        clr     b
; band 0
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 1
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 2
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 3
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 4
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 5
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 6
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 7
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 8
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; band 9
        move    x:(r4)+,y1
        mpy     x0,y1,a     x:(r4)+,y0
        move    x:(r4)+,x1
        mac     x1,y0,a     x:(r4)+,y1
        mac     x1,y0,a     x:(r4)+,y0
        mac     y1,y0,a     x1,x:(r2)+n2
        move    x:(r5)+,x1  a,y0
        mac     x1,y0,b     a,x:(r3)+n3
; ---- wet: the band sum x32; out = x - m x + m wet per side, m ramped
        asl     #$5,b,b
        move    b,x1
        move    x:(r7+$a),a
        move    x:(r7+$b),x0
        add     x0,a
        move    a,x:(r7+$a)
        move    a,y1
        move    x:(r0),x0
        tfr     x0,a
        mac     -x0,y1,a
        mac     y1,x1,a
        move    a,x:(r0)+
        move    x:(r0),x0
        tfr     x0,a
        mac     -x0,y1,a
        mac     y1,x1,a
        move    a,x:(r0)+
vframe:
        rts

; r5 = the table (the build rewrites the one literal below)
vtable:
        move    #>$fab1e0,r5
        rts

; Copy ten bands' g, c1h, c2 from the table at r5 + n5 (every second
; position) into the five-word bands from r3.
vcopy:
        lua     (r5)+n5,r2
        move    #>3,n2
        do      #>10,>vcloop
        move    p:(r2)+,x0
        move    x0,x:(r3)+
        move    p:(r2)+,x0
        move    x0,x:(r3)+
        move    p:(r2)+,x0
        move    (r3)+
        move    x0,x:(r3)+
        move    (r3)+
        move    (r2)+n2
vcloop:
        nop
        rts

; a = target, r2 -> run (step after it): step = (target - run) / 16, or
; snap within 32 LSB.
vramp:
        move    x:(r2),b
        sub     b,a
        move    a,x0
        abs     a
        move    #>32,x1
        cmp     x1,a
        blt     vsnap
        tfr     x0,a
        asr     #$4,a,a
        move    (r2)+
        move    a,x:(r2)
        rts
vsnap:
        add     x0,b
        move    b,x:(r2)+
        clr     a
        move    a,x:(r2)
        rts
