; PHASER -- a multi-stage all-pass phaser for FX1 or FX2 of any track.
; Copyright (c) 2026 Jannik Assfalg (repeat98), MIT (LICENSE).
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y.
; Per channel the input, at half scale plus FB times the chain's last output,
; runs through STGS first-order all-pass stages (4, 6, 8 or 12) on one swept
; coefficient c: y = s + c u, s' = u - c y (H(z) = (c + z^-1) / (1 + c z^-1)),
; both rounded (macr): truncated, the state would sit 1/(1 + c) LSB off, about
; 50 LSB a stage at the bottom of the sweep, and the tail would never settle.
; The output is s + m (y - s/2): MIX 0 the dry track exactly, MIX 127 the dry
; and the swept chain at equal parts, the deepest notches.
; The sweep: a triangle |phase| on a 48-bit phase (2^24 a cycle), centred,
; times DEP, plus CENT, kept inside 0 .. 1, read through a 17-point table of c
; (linear between points) on a log-frequency axis, 80 Hz to 10.24 kHz.
; Both channels share one coefficient, so the stereo image stays as it came in.
;
; Knobs, value<<16 (page 1 at x:(r6+0..4)):
;   SPD   slot 0. FREE: inc = 16 + 3000 (knob/128)^2 (about 0.042 to 7.8 Hz).
;         BEAT: one cycle in 8 bars, 4, 2, 1, 1/2, 1/4, 1/8 or 1/16 (knob/16),
;         at the tempo in the track's record: inc = t K 2^(i - 6).
;   DEP   slot 1, knob/128: the sweep's width, up to half the table each way.
;   FB    slot 2: 0.8 (knob - 64)/64, -0.8 .. +0.79, 64 none.
;   CENT  slot 3, knob/128: the sweep's centre on the table.
;   MIX   slot 4, knob/128, 127 and above exactly 1.
;   STGS  slot 6, bits 16-23 of x:(r6+$c): 0 4, 1 6, 2 8, 3 and up 12 stages.
;   SYNC  slot 8, bits 16-23 of x:(r6+$d): 0 FREE, else BEAT.
; CENT, DEP, FB and MIX glide per sample (1/64 a sample) and snap onto their
; target at the start of a call once within 64 LSB. A change of STGS clears
; every stage and the feedback. The LFO free-runs at the tempo; it does not
; restart on a trig or with the transport.
;
; State (X, offsets from r7; init clears $00..$4f):
;   $00..$0b L stages, $0c L's last chain output; $10..$1b R, $1c R's
;   glides, target then run: $20/$21 CENT, $22/$23 DEP, $24/$25 FB, $26/$27 MIX
;   $28/$29 phase hi/lo   $2a/$2b its step hi/lo   $2c seeded   $2d stages
;   $2e the tempo word's offset from r6 ($19 on FX1, $13 on FX2; init)
;   $30..$40 the coefficient table   $41 this sample's c
; Nothing above $4f is touched. Every product is the signed x0,y1 form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #80,>ph_cl
        move    a,x:(r5)+
ph_cl:
        nop
; The coefficient table: c at 80 Hz x 2^(7 k/16), k = 0 .. 16 (reference.py).
        move    #>$817361,x0
        move    x0,x:(r7+$30)
        move    #>$81f5f1,x0
        move    x0,x:(r7+$31)
        move    #>$82a5ed,x0
        move    x0,x:(r7+$32)
        move    #>$8392c3,x0
        move    x0,x:(r7+$33)
        move    #>$84d0cb,x0
        move    x0,x:(r7+$34)
        move    #>$867aa1,x0
        move    x0,x:(r7+$35)
        move    #>$88b2a6,x0
        move    x0,x:(r7+$36)
        move    #>$8ba491,x0
        move    x0,x:(r7+$37)
        move    #>$8f86ce,x0
        move    x0,x:(r7+$38)
        move    #>$949b4c,x0
        move    x0,x:(r7+$39)
        move    #>$9b2f45,x0
        move    x0,x:(r7+$3a)
        move    #>$a399af,x0
        move    x0,x:(r7+$3b)
        move    #>$ae38f0,x0
        move    x0,x:(r7+$3c)
        move    #>$bb728d,x0
        move    x0,x:(r7+$3d)
        move    #>$cbbc8c,x0
        move    x0,x:(r7+$3e)
        move    #>$dfc289,x0
        move    x0,x:(r7+$3f)
        move    #>$f8d5a5,x0
        move    x0,x:(r7+$40)
; Which slot: state blocks are $6100 + $100 (3 position + slot), FX1 first.
        move    r7,a
        move    #>$6100,x0
        sub     x0,a
        asr     #8,a,a
        move    #>3,x0
        do      #8,>ph_md
        cmp     x0,a
        blt     ph_mn
        sub     x0,a
ph_mn:
        nop
ph_md:
        nop
        move    #>$19,x0
        move    #>1,y0
        cmp     y0,a
        bne     ph_f1
        move    #>$13,x0
ph_f1:
        move    x0,x:(r7+$2e)
        rts

proc:
; Linear r1, r4 and r5: the effect before ours may leave a modulo in m1 or m5.
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; STGS: the select's word, masked clean, reloaded so the compares are clean.
        move    x:(r6+$c),a
        and     #>$ff0000,a
        move    a1,x0
        move    x0,a
        move    #>4,b
        move    #>$010000,y0
        cmp     y0,a
        move    #>6,x1
        tge     x1,b
        move    #>$020000,y0
        cmp     y0,a
        move    #>8,x1
        tge     x1,b
        move    #>$030000,y0
        cmp     y0,a
        move    #>12,x1
        tge     x1,b
; A change of STGS (and the first call) starts every stage and the feedback clean.
        move    x:(r7+$2d),x0
        cmp     x0,b
        beq     ph_ns
        move    b1,x:(r7+$2d)
        move    r7,r4
        clr     a
        do      #32,>ph_cs
        move    a,x:(r4)+
ph_cs:
        nop
ph_ns:
; DEP and CENT: knob/128.
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x:(r7+$22)
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x:(r7+$20)
; FB: 0.8 (knob - 1/2) x 2.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        move    a,x0
        move    #>$666666,y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$24)
; MIX: knob/128, 127 and above exactly 1.
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$26)
; The rate. SYNC (slot 8): 0 FREE, else BEAT.
        move    x:(r6+$d),a
        and     #>$ff0000,a
        move    a1,x0
        move    x0,a
        tst     a
        bne     ph_bt
; FREE: inc = 16 + 3000 (knob/128)^2.
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>3000,y1
        mpy     x0,y1,a
        move    #>16,x0
        add     x0,a
        bra     ph_rt
ph_bt:
; BEAT: tempo24 (BPM x 24) from the track's record, under 30 BPM 120, over 300 300;
; inc = t K 4 / 2^(8 - i), i = SPD/16, so a cycle is 2^(5 - i) quarter notes.
        move    r6,r1
        move    x:(r7+$2e),n1
        nop
        move    x:(r1+n1),a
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
        move    #>$43a20e,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    x:(r6+$0),b
        and     #>$700000,b
        move    b1,x1
        move    x1,b
        asr     #20,b,b
        move    b1,x1
        move    #>8,b
        sub     x1,b
        move    b1,x1
        do      x1,>ph_sh
        asr     #1,a,a
ph_sh:
        nop
ph_rt:
        move    a1,x:(r7+$2a)
        move    a0,x:(r7+$2b)
; The first call after init starts every glide on its target.
        move    x:(r7+$2c),a
        tst     a
        bne     ph_sd
        lua     (r7+$20),r4
        nop
        do      #4,>ph_se
        move    x:(r4)+,x0
        move    x0,x:(r4)+
ph_se:
        nop
        move    #>1,x0
        move    x0,x:(r7+$2c)
ph_sd:
; A glide within 64 LSB of its target snaps onto it.
        lua     (r7+$20),r4
        nop
        do      #4,>ph_sn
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
ph_sn:
        nop
        move    x:(r7+$2d),n5
        do      n7,>ph_lp
        bsr     ph_sw
        move    r7,r5
        bsr     ph_ch
        move    a,x:(r0)+
        lua     (r7+$10),r5
        bsr     ph_ch
        move    a,x:(r0)+
ph_lp:
        nop
        rts

; One sample's control: the four glides, the phase, the triangle and this
; sample's coefficient into $41. Straight-line, one rts.
ph_sw:
        move    x:(r7+$20),a
        move    x:(r7+$21),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$21)
        move    x:(r7+$22),a
        move    x:(r7+$23),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$23)
        move    x:(r7+$24),a
        move    x:(r7+$25),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$25)
        move    x:(r7+$26),a
        move    x:(r7+$27),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$27)
; The phase, 48 bits, wrapping.
        move    x:(r7+$28),a
        move    x:(r7+$29),a0
        move    x:(r7+$2a),b
        move    x:(r7+$2b),b0
        add     b,a
        move    a1,x:(r7+$28)
        move    a0,x:(r7+$29)
; x = CENT + DEP (|phase| - 1/2), floored at 0, limited below 1.
        move    x:(r7+$28),a
        abs     a
        move    #>$400000,x0
        sub     x0,a
        move    a,x0
        move    x:(r7+$23),y1
        mpy     x0,y1,a
        move    x:(r7+$21),x0
        add     x0,a
        move    #>0,y0
        tmi     y0,a
        move    a,x0
; c = T[i] + f (T[i+1] - T[i]), i the top 4 bits of x, f the rest.
        lua     (r7+$30),r4
        move    x0,a
        asr     #19,a,a
        move    a1,n4
        move    x0,a
        and     #>$07ffff,a
        asl     #4,a,a
        move    a1,y1
        move    (r4)+n4
        move    x:(r4)+,y0
        move    x:(r4),b
        sub     y0,b
        move    b,x0
        mpy     x0,y1,a
        add     y0,a
        move    a,x:(r7+$41)
        rts

; One channel: in x:(r0), its state block at r5; out in a (the caller's store
; limits it). One counted loop over the stages, one rts.
ph_ch:
        move    r5,r4
        move    x:(r0),a
        asr     #1,a,a
        move    x:(r5+$c),x0
        move    x:(r7+$25),y1
        mac     x0,y1,a
        move    a,x0
        move    x:(r7+$41),y1
        do      n5,>ph_st
        move    x:(r4),b
        macr    x0,y1,b
        move    x0,a
        move    b,x0
        macr    -x0,y1,a
        move    a,x:(r4)+
ph_st:
        nop
        move    x0,x:(r5+$c)
        move    x0,a
        move    x:(r0),b
        asr     #1,b,b
        sub     b,a
        move    a,x0
        move    x:(r7+$27),y1
        mpy     x0,y1,a
        move    x:(r0),b
        add     b,a
        rts
