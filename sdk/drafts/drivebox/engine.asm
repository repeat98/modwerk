; DRIVEBOX -- an original heavy distortion for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py: edit those, not this.
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y. Four voicings of one distortion (MODE, page 2
; slot 6): CRNCH a single stage into a hard knee; SAW an upper-mid push into two stages; METAL two high-gain stages
; with a full EQ after; TUBE a biased single soft stage that SAG squashes and blooms.
; Per channel: half-scale input, TIGHT's 48-bit high-pass, the pre-emphasis band (two one-poles, their difference x8
; PB added back), the drive (x512) and the bias, the curve c + W (c - c^3) once (less the curve of the bias, so
; silence in is exact silence out) or twice (G2 x512 between), quarter scale; the EQ split around MIDF (a 48-bit low
; one-pole and a 24-bit high one) at LOW, MID and HIGH x the mode's voicing, x8; the cabinet one-pole (PRES opens it);
; a 10 Hz 48-bit DC blocker; LEVL (x8) and the gate; MIX against the dry.
;
; Knobs, value<<16: page 1 GAIN r6+0, LOW r6+1, MID r6+2, HIGH r6+3, LEVL r6+4, MIX r6+5; page 2 MODE slot 6 (r6+$c
; bits 16-23), MIDF slot 7 (r6+$c 8-15), TIGHT slot 8 (r6+$d 16-23), GATE slot 9 (r6+$d 8-15), PRES slot 10 (r6+$e
; 16-23), SAG slot 11 (r6+$e 8-15).
; Once a call: the level follower (the last call's peak, a quarter up, a 32nd down), each knob's target and a step a
; sample a 16th of the way to it (the gate's opens in a 16th, closes a 512th); a MODE change zeroes LEVL's target for
; until its run reaches nothing, then swaps the constants (and clears the DC blockers).
;
; State (X, offsets from r7; init clears $00..$4f):
;   channel block, L at $00, R at $10: +0/+1 TIGHT's low-pass, +2 the pre band's low one-pole, +4 its high one,
;     +5 the EQ's low split, +7 its high split, +8 and +3 the cabinet's poles, +9/+a the DC blocker, +b the dry,
;     +c the band into the clipper
;   once a call: $20 the drive, $22 low, $24 mid, $26 high; runs (value, step a sample): $28 LEVL, $2a MIX, $2c the gate
;   $2e the clipper band's k, $2f the gate's hold (samples)
;   $30 TIGHT's k, $31/$32 the split's k, $33 the cabinet's k, $34 the bias, $35 its curve, $36 the mode in use,
;   $37 a change pending, $38 seeded, $39 the level follower, $3a the call's peak, $3b the gate's threshold,
;   $3c SAG, $3d PRES, $3e GATE, $3f MODE (scratch), $40-$4c and $4e the mode's constants, $4d scratch
; Nothing above $4f is touched. Every product is the signed mpy/mac x0,y1 form. Labels are db and two characters.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #80,>dbcl
        move    a,x:(r5)+
dbcl:
        nop
        rts

proc:
        move    #>$ffffff,m5
; page 2: MODE (0-3) to $3f, SAG, PRES, GATE to $3c-$3e
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>$3,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$3f)
        move    x:(r6+$e),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    x0,x:(r7+$3c)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,x:(r7+$3d)
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    x0,x:(r7+$3e)
; the mode: at the first call at once; a change fades LEVL out and swaps once its run has reached nothing
        move    x:(r7+$38),a
        tst     a
        beq     dbm1
        move    x:(r7+$37),a
        tst     a
        beq     dbm2
        move    x:(r7+$28),a
        tst     a
        bgt     dbm9
        bra     dbm1
dbm2:
        move    x:(r7+$3f),a
        move    x:(r7+$36),x0
        cmp     x0,a
        beq     dbm9
        move    #>$1,x0
        move    x0,x:(r7+$37)
        bra     dbm9
dbm1:
        bsr     dbmd
        clr     a
        move    a,x:(r7+$37)
dbm9:
; the level follower
        move    x:(r7+$3a),a
        asl     #1,a,a
        move    a,x1
        move    x1,a
        move    x:(r7+$39),x0
        cmp     x0,a
        ble     dbe1
        sub     x0,a
        asr     #2,a,a
        bra     dbe2
dbe1:
        sub     x0,a
        asr     #5,a,a
dbe2:
        add     x0,a
        move    a1,x:(r7+$39)
        clr     a
        move    a,x:(r7+$3a)
; TIGHT's k, the split's k (MIDF), the cabinet's k (PRES)
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x1
        move    x1,y1
        mpy     x0,y1,a
        move    a,x1
        move    x1,x0
        move    #>$0f0a4e,y1
        mpy     x0,y1,a
        move    #>$005d3d,y0
        add     y0,a
        move    a,x:(r7+$30)
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x1
        move    x1,x0
        move    #>$14f464,y1
        mpy     x0,y1,a
        move    #>$01a5b0,y0
        add     y0,a
        move    a,x:(r7+$31)
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x1
        move    x1,x0
        move    #>$463d20,y1
        mpy     x0,y1,a
        move    #>$07c724,y0
        add     y0,a
        move    a,x:(r7+$32)
        move    x:(r7+$3d),x0
        move    x:(r7+$4c),y1
        mpy     x0,y1,a
        move    x:(r7+$4b),y0
        add     y0,a
        move    a,x:(r7+$33)
; the bias: BIAS + the follower x SAG x the mode's SAG share (TUBE's); its curve
        move    x:(r7+$3c),x0
        move    x:(r7+$4e),y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$39),x0
        mpy     x0,y1,a
        move    x:(r7+$46),y0
        add     y0,a
        move    a,x:(r7+$34)
        move    x:(r7+$34),a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$45),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        move    a,x:(r7+$35)
; the gate's threshold: GATE^2 x GATE_MAX
        move    x:(r7+$3e),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$0f5c29,y1
        mpy     x0,y1,a
        move    a,x:(r7+$3b)
; the drive: G0 + G1 GAIN, less the follower x SAG x SAG_G
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x:(r7+$44),y1
        mpy     x0,y1,a
        move    x:(r7+$43),y0
        add     y0,a
        move    a,x1
        move    x:(r7+$3c),x0
        move    #>$600000,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$39),x0
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    a,y1
        move    x1,x0
        mpy     x0,y1,a
        move    a,x:(r7+$20)
; LOW, MID: knob^2 x the voicing; HIGH also + PRES x PRES_H
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$48),y1
        mpy     x0,y1,a
        move    a,x:(r7+$22)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$49),y1
        mpy     x0,y1,a
        move    a,x:(r7+$24)
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$4a),y1
        mpy     x0,y1,a
        move    x:(r7+$3d),x0
        move    #>$166666,y1
        mac     x0,y1,a
        move    a,x:(r7+$26)
; LEVL: knob x LV, none while a mode change is pending
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$200000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$37),b
        tst     b
        beq     dbl1
        move    #>$0,x0
dbl1:
        move    x:(r7+$38),b
        tst     b
        bne     db01
        move    x0,x:(r7+$28)
db01:
        move    x0,a
        move    x:(r7+$28),y0
        sub     y0,a
        asr     #4,a,a
        move    a,x:(r7+$29)
; MIX: 127 and above exactly full wet
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x0
        move    x:(r7+$38),b
        tst     b
        bne     db02
        move    x0,x:(r7+$2a)
db02:
        move    x0,a
        move    x:(r7+$2a),y0
        sub     y0,a
        asr     #4,a,a
        move    a,x:(r7+$2b)
; the clipper's band: KB0 - GAIN x KBR
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$279f96,y1
        mpy     x0,y1,b
        move    #>$68d7ac,a
        sub     b,a
        move    a,x:(r7+$2e)
; the gate's hold: the follower above the threshold sets it; between half and the threshold it stays; else it counts down
        move    x:(r7+$39),a
        move    x:(r7+$3b),y0
        cmp     y0,a
        ble     dbh1
        move    #>2048,x0
        move    x0,x:(r7+$2f)
        bra     dbh9
dbh1:
        move    x:(r7+$2f),b
        tst     b
        ble     dbh9
        move    x:(r7+$3b),a
        asr     #1,a,a
        move    a1,y0
        move    x:(r7+$39),a
        cmp     y0,a
        bgt     dbh9
        move    n7,x0
        move    #>$0,y0
        sub     x0,b
        tlt     y0,b
        move    b1,x:(r7+$2f)
dbh9:
; the gate: open with GATE 0 or while held; opens in a 16th, closes in a 512th
        move    #>$7fffff,x0
        move    x:(r7+$3e),a
        tst     a
        beq     dbg1
        move    x:(r7+$2f),a
        tst     a
        bgt     dbg1
        move    #>$0,x0
dbg1:
        move    x:(r7+$38),b
        tst     b
        bne     dbg2
        move    x0,x:(r7+$2c)
dbg2:
        move    x0,a
        move    x:(r7+$2c),y0
        sub     y0,a
        bgt     dbg3
        asr     #5,a,a
dbg3:
        asr     #4,a,a
        move    a,x:(r7+$2d)
        move    #>$1,x0
        move    x0,x:(r7+$38)
; the samples: the runs step, then each channel; one stage or two by the mode
        move    x:(r7+$47),a
        tst     a
        bne     dbtw
        do      n7,>dbon
        move    x:(r7+$28),a
        move    x:(r7+$29),x0
        add     x0,a
        move    a,x:(r7+$28)
        move    x:(r7+$2a),a
        move    x:(r7+$2b),x0
        add     x0,a
        move    a,x:(r7+$2a)
        move    x:(r7+$2c),a
        move    x:(r7+$2d),x0
        add     x0,a
        move    a,x:(r7+$2c)
        move    r7,r5
        bsr     dbch
        move    a,x:(r0)+
        lua     (r7+$10),r5
        bsr     dbch
        move    a,x:(r0)+
dbon:
        nop
        rts
dbtw:
        do      n7,>dbtt
        move    x:(r7+$28),a
        move    x:(r7+$29),x0
        add     x0,a
        move    a,x:(r7+$28)
        move    x:(r7+$2a),a
        move    x:(r7+$2b),x0
        add     x0,a
        move    a,x:(r7+$2a)
        move    x:(r7+$2c),a
        move    x:(r7+$2d),x0
        add     x0,a
        move    a,x:(r7+$2c)
        move    r7,r5
        bsr     dbct
        move    a,x:(r0)+
        lua     (r7+$10),r5
        bsr     dbct
        move    a,x:(r0)+
dbtt:
        nop
        rts

; The mode's constants, from the select at $3f; $36 the mode in use; the DC blockers start clean.
dbmd:
        clr     a
        move    a,x:(r7+$09)
        move    a,x:(r7+$0a)
        move    a,x:(r7+$19)
        move    a,x:(r7+$1a)
        move    x:(r7+$3f),x0
        move    x0,x:(r7+$36)
        move    x0,a
        move    #>$000000,y0
        cmp     y0,a
        bne     db03
        move    #>$08cd1e,x0
        move    x0,x:(r7+$40)
        move    #>$379b13,x0
        move    x0,x:(r7+$41)
        move    #>$133333,x0
        move    x0,x:(r7+$42)
        move    #>$028f5c,x0
        move    x0,x:(r7+$43)
        move    #>$200000,x0
        move    x0,x:(r7+$44)
        move    #>$066666,x0
        move    x0,x:(r7+$45)
        move    #>$000000,x0
        move    x0,x:(r7+$46)
        move    #>$000000,x0
        move    x0,x:(r7+$47)
        move    #>$200000,x0
        move    x0,x:(r7+$48)
        move    #>$233333,x0
        move    x0,x:(r7+$49)
        move    #>$200000,x0
        move    x0,x:(r7+$4a)
        move    #>$458930,x0
        move    x0,x:(r7+$4b)
        move    #>$1965e2,x0
        move    x0,x:(r7+$4c)
        move    #>$000000,x0
        move    x0,x:(r7+$4e)
        rts
db03:
        move    #>$000001,y0
        cmp     y0,a
        bne     db04
        move    #>$0c265f,x0
        move    x0,x:(r7+$40)
        move    #>$265b44,x0
        move    x0,x:(r7+$41)
        move    #>$4ccccd,x0
        move    x0,x:(r7+$42)
        move    #>$051eb8,x0
        move    x0,x:(r7+$43)
        move    #>$266666,x0
        move    x0,x:(r7+$44)
        move    #>$400000,x0
        move    x0,x:(r7+$45)
        move    #>$000000,x0
        move    x0,x:(r7+$46)
        move    #>$080000,x0
        move    x0,x:(r7+$47)
        move    #>$39999a,x0
        move    x0,x:(r7+$48)
        move    #>$166666,x0
        move    x0,x:(r7+$49)
        move    #>$366666,x0
        move    x0,x:(r7+$4a)
        move    #>$498e4d,x0
        move    x0,x:(r7+$4b)
        move    #>$17a6d0,x0
        move    x0,x:(r7+$4c)
        move    #>$000000,x0
        move    x0,x:(r7+$4e)
        rts
db04:
        move    #>$000002,y0
        cmp     y0,a
        bne     db05
        move    #>$047a9f,x0
        move    x0,x:(r7+$40)
        move    #>$18a13c,x0
        move    x0,x:(r7+$41)
        move    #>$200000,x0
        move    x0,x:(r7+$42)
        move    #>$066666,x0
        move    x0,x:(r7+$43)
        move    #>$333333,x0
        move    x0,x:(r7+$44)
        move    #>$400000,x0
        move    x0,x:(r7+$45)
        move    #>$000000,x0
        move    x0,x:(r7+$46)
        move    #>$0c0000,x0
        move    x0,x:(r7+$47)
        move    #>$266666,x0
        move    x0,x:(r7+$48)
        move    #>$200000,x0
        move    x0,x:(r7+$49)
        move    #>$266666,x0
        move    x0,x:(r7+$4a)
        move    #>$4d4ca7,x0
        move    x0,x:(r7+$4b)
        move    #>$17ff3e,x0
        move    x0,x:(r7+$4c)
        move    #>$000000,x0
        move    x0,x:(r7+$4e)
        rts
db05:
        move    #>$055b15,x0
        move    x0,x:(r7+$40)
        move    #>$2c8537,x0
        move    x0,x:(r7+$41)
        move    #>$0ccccd,x0
        move    x0,x:(r7+$42)
        move    #>$0147ae,x0
        move    x0,x:(r7+$43)
        move    #>$133333,x0
        move    x0,x:(r7+$44)
        move    #>$4ccccd,x0
        move    x0,x:(r7+$45)
        move    #>$2ccccd,x0
        move    x0,x:(r7+$46)
        move    #>$000000,x0
        move    x0,x:(r7+$47)
        move    #>$233333,x0
        move    x0,x:(r7+$48)
        move    #>$200000,x0
        move    x0,x:(r7+$49)
        move    #>$1ccccd,x0
        move    x0,x:(r7+$4a)
        move    #>$3c9564,x0
        move    x0,x:(r7+$4b)
        move    #>$1a78c1,x0
        move    x0,x:(r7+$4c)
        move    #>$400000,x0
        move    x0,x:(r7+$4e)
        rts

; One channel, one stage (CRNCH, TUBE): in x:(r0), state at r5, out in a.
dbch:
; the call's peak (halved), the dry, half scale
        move    x:(r0),a
        move    a,x:(r5+$b)
        asr     #1,a,a
        move    a1,x1
        abs     a
        move    x:(r7+$3a),x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$3a)
; TIGHT: hp = h - lp(h)
        move    x:(r5+$0),b
        move    x:(r5+$1),b0
        move    x1,a
        move    x:(r5+$0),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$30),y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x1
; the pre-emphasis band: hp + 8 PB (lp_hi(hp) - lp_lo(hp))
        move    x1,a
        move    x:(r5+$4),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$41),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$4)
        move    b1,x:(r7+$4d)
        move    x1,a
        move    x:(r5+$2),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$40),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$2)
        move    x:(r7+$4d),a
        move    b1,y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$42),y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    x1,y0
        add     y0,a
        move    a,x0
; band-limited into the clipper (narrower as GAIN rises), then the drive (x512)
        move    x0,x1
        move    x1,a
        move    x:(r5+$c),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$2e),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$c)
        move    b1,x0
        move    x:(r7+$20),y1
        mpy     x0,y1,a
        asl     #9,a,a
; the bias, one stage less the curve of the bias (silence in, silence out), quarter scale
        move    x:(r7+$34),y0
        add     y0,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$45),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        move    x:(r7+$35),y0
        sub     y0,a
        asr     #2,a,a
        move    a,x1
; the EQ: low (below the low split), mid (between), high (above), at their gains (/4), x16
        move    x1,a
        move    x:(r5+$7),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$32),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$7)
        move    b1,x:(r7+$4d)
        move    x1,a
        move    x:(r5+$5),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$31),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$5)
        move    b1,x0
        move    x:(r7+$22),y1
        mpy     x0,y1,a
        move    x:(r7+$4d),b
        sub     x0,b
        move    b,x0
        move    x:(r7+$24),y1
        mac     x0,y1,a
        move    x1,b
        move    x:(r7+$4d),y0
        sub     y0,b
        move    b,x0
        move    x:(r7+$26),y1
        mac     x0,y1,a
        asl     #4,a,a
        move    a,x1
; the cabinet, two poles; LEVL x8 (it may clip)
        move    x1,a
        move    x:(r5+$8),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$33),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$8)
        move    b1,x1
        move    x1,a
        move    x:(r5+$3),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$33),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$3)
        move    b1,x0
        move    x:(r7+$28),y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    a,x1
; the DC blocker after the level, so a clip of the biased stage's output adds no DC
        move    x:(r5+$9),b
        move    x:(r5+$a),b0
        move    x1,a
        move    x:(r5+$9),y0
        sub     y0,a
        move    a,x0
        move    #>$002ea7,y1
        mac     x0,y1,b
        move    b1,x:(r5+$9)
        move    b0,x:(r5+$a)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x1
; the gate, then MIX against the dry
        move    x1,x0
        move    x:(r7+$2c),y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r5+$b),y0
        move    x0,a
        sub     y0,a
        move    a,x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        add     y0,a
        rts

; One channel, two stages (SAW, METAL): in x:(r0), state at r5, out in a.
dbct:
; the call's peak (halved), the dry, half scale
        move    x:(r0),a
        move    a,x:(r5+$b)
        asr     #1,a,a
        move    a1,x1
        abs     a
        move    x:(r7+$3a),x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$3a)
; TIGHT: hp = h - lp(h)
        move    x:(r5+$0),b
        move    x:(r5+$1),b0
        move    x1,a
        move    x:(r5+$0),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$30),y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x1
; the pre-emphasis band: hp + 8 PB (lp_hi(hp) - lp_lo(hp))
        move    x1,a
        move    x:(r5+$4),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$41),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$4)
        move    b1,x:(r7+$4d)
        move    x1,a
        move    x:(r5+$2),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$40),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$2)
        move    x:(r7+$4d),a
        move    b1,y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$42),y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    x1,y0
        add     y0,a
        move    a,x0
; band-limited into the clipper (narrower as GAIN rises), then the drive (x512)
        move    x0,x1
        move    x1,a
        move    x:(r5+$c),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$2e),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$c)
        move    b1,x0
        move    x:(r7+$20),y1
        mpy     x0,y1,a
        asl     #9,a,a
; stage 1 (the curve), halved; stage 2 at G2 x512, a hard clip, quarter scale
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$45),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        asr     #1,a,a
        move    a,x0
        move    x:(r7+$47),y1
        mpy     x0,y1,a
        asl     #9,a,a
        move    a,x0
        move    x0,a
        asr     #2,a,a
        move    a,x1
; the EQ: low (below the low split), mid (between), high (above), at their gains (/4), x16
        move    x1,a
        move    x:(r5+$7),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$32),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$7)
        move    b1,x:(r7+$4d)
        move    x1,a
        move    x:(r5+$5),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$31),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$5)
        move    b1,x0
        move    x:(r7+$22),y1
        mpy     x0,y1,a
        move    x:(r7+$4d),b
        sub     x0,b
        move    b,x0
        move    x:(r7+$24),y1
        mac     x0,y1,a
        move    x1,b
        move    x:(r7+$4d),y0
        sub     y0,b
        move    b,x0
        move    x:(r7+$26),y1
        mac     x0,y1,a
        asl     #4,a,a
        move    a,x1
; the cabinet, two poles; LEVL x8 (it may clip)
        move    x1,a
        move    x:(r5+$8),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$33),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$8)
        move    b1,x1
        move    x1,a
        move    x:(r5+$3),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$33),y1
        move    y0,b
        mac     x0,y1,b
        move    b1,x:(r5+$3)
        move    b1,x0
        move    x:(r7+$28),y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    a,x1
; the gate, then MIX against the dry
        move    x1,x0
        move    x:(r7+$2c),y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r5+$b),y0
        move    x0,a
        sub     y0,a
        move    a,x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        add     y0,a
        rts
; The end of the code (perf.py measures the channel routines up to here).
dbzz:
        nop
