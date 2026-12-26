; Johnson Johnson. Jannik Assfalg, MIT. 44.1 kHz stereo dry, mono wet.
; Grid and placement adapted from Dub Johnson. All X state relative to r7.
; 00..03 step, phase, fill, table. 04..07 target frequencies and damping.
; 08 hash, 09 density, 0a gain target, 0b packed trajectory, 0c size offset.
; 0d active effect. DECI and FM reuse 10..12. DECI also uses 0b and 13
; for the input filter weight and history.
; 0e..0f gap attenuation target and slew. Negative history means first block.
; 10..14 slewed frequencies, damping, mix. 16..1b three low/band pairs.
; 20..33 SHFT's five pairs of all-pass sections, each coefficient beside its
; state. 1f takes a spare write.
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        move    #>$ffffff,m4
        do      #$20,>jjzi
        move    a,x:(r5)+
jjzi:
        move    #>$fab1e0,r4
        do      #10,>jjzk
        move    p:(r4)+,x0
        move    x0,x:(r5)+
        move    a,x:(r5)+
jjzk:
        move    #>$ffffff,x0
        move    x0,x:(r7+$0f)
        move    r4,x:(r7+$03)
        rts
proc:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r7,a
        lsr     #8,a
        and     #$f,a
        lsl     #2,a
        add     #>$7fb1,a
        move    a1,r4
        move    x:(r4),a
        tst     a
        beq     jjno
        move    x:>$207,x0
        add     x0,a
        move    a1,r4
        move    x:(r4+$2),a
        and     #>$ffff,a
        move    a1,x:(r7+$02)
        move    x:(r4)+,a
        and     #>$ffff,a
        move    a1,x:(r7+$00)
        move    x:(r4)+,a
        and     #>$7fff,a
        lsl     #8,a
        move    a1,x:(r7+$01)
; One repeatable decision per grid position. Scat Johnson's two signed hashes.
        clr     a
        move    a,x:(r7+$0a)
        move    x:(r7+$00),b
        move    #>64,x0
        cmp     x0,b
        bge     jjof
        lsl     #8,b
        move    b1,x0
        move    x:(r6+$0),a
        and     #>$7f0000,a
        or      x0,a
        move    a1,x0
        bsr     jjhs
        move    x0,x:(r7+$08)
        move    x:(r6+$1),a
        lsr     #16,a
        and     #>$7f,a
        move    a1,x:(r7+$09)
        move    x:(r6+$c),b
        lsr     #16,b
        and     #>$7f,b
        move    #>$1,x0
        cmp     x0,b
        beq     jjra
        bgt     jjfi
        add     #$4,a
        asr     #3,a,a
        move    a1,x:(r7+$09)
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    #>$ff00,x0
        or      x0,a
        move    a1,x0
        bsr     jjhs
        move    x:(r7+$00),a
        add     x0,a
        and     #$f,a
        move    a1,x0
        move    x:(r7+$09),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        and     #$f,a
        move    x:(r7+$09),x0
        cmp     x0,a
        bge     jjof
        bra     jjon
jjfi:
        move    x:(r7+$02),x0
        move    x:(r7+$09),y1
        mpy     x0,y1,a
        asr     #15,a,a
        move    a0,x0
        move    x0,a
        move    #>127,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$09)
jjra:
        move    x:(r7+$08),a
        and     #>$7f,a
        move    x:(r7+$09),x0
        cmp     x0,a
        bge     jjof
jjon:
; The placement hash varies mostly in its low bits for neighbouring steps.
; Re-mix those bits for the mouth, independently of the DENS threshold.
        move    x:(r7+$08),x0
        move    #>$35a94b,y1
        mpy     x0,y1,a
        move    a0,x0
        move    x0,x:(r7+$08)
; The gate ends at (GATE+1)/128 of the current swung step.
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x0
        move    x:(r7+$01),a
        lsr     #16,a
        lsl     #16,a
        cmp     x0,a
        bgt     jjof
        move    x:(r6+$5),a
        and     #>$7f0000,a
        move    #>$7f0000,x0
        cmp     x0,a
        bne     jjgn
        move    #>$7fffff,a
jjgn:
        move    a1,x:(r7+$0a)
; Shape the hit inside the open gate. ENV is bipolar, with the
; original flat response at centre. Normalize swung phase by GATE.
        move    x:(r6+$d),b
        and     #>$7f00,b
        sub     #>$4000,b
        tst     b
        beq     jjen
        lsl     #9,b
        move    b1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x1
        move    x:(r6+$e),a
        lsr     #16,a
        and     #>$7f,a
        add     #1,a
        lsl     #15,a
        move    a1,x0
; 1/(GATE+1), rounded to the nearest 24-bit value: a dividend one part below
; 2^15 keeps the quotient of 1 in range and rounds the others alike.
        move    #>$7fff,a
        move    #>$ffffff,a0
        do      #25,>jjdi
        div     x0,a
jjdi:
        move    a0,x0
        clr     a
        move    x0,a1
        add     #1,a
        asr     a
        move    a,y1
        move    x:(r7+$01),x0
        mpy     x0,y1,a
        asl     #7,a,a
        move    a,x0
        tst     b
        blt     jjed
        move    #>$7fffff,a
        sub     x0,a
        move    a,x0
jjed:
        move    x1,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$0a),x0
        mpy     x0,y1,a
        move    a,x:(r7+$0a)
jjen:
; Setup C chooses the engine. DICE uses a second pair of scrambled bits.
        move    x:(r6+$d),a
        lsr     #16,a
        and     #>$7f,a
        move    #>4,x0
        cmp     x0,a
        blt     jjsl
        move    x:(r7+$08),a
        lsr     #13,a
        and     #3,a
jjsl:
        move    a1,x1
        move    x1,a
        move    x:(r7+$0d),x0
        cmp     x0,a
        beq     jjsm
; Keep the old kernel while fading to the gap level. Only change the meaning of
; the shared history after the previous insert is below -48 dB.
        move    x:(r7+$14),a
        move    #>$008000,x0
        cmp     x0,a
        blt     jjsw
        clr     a
        move    a,x:(r7+$0a)
        bra     >jjof
jjsw:
        bsr     jjcl
        move    x1,x:(r7+$0d)
jjsm:
        move    x1,a
        tst     a
        bne     jjpr
        move    #>$100000,a
        move    a1,x:(r7+$07)
; MTH moves the whole tract slightly as well as opening the first band.
        move    x:(r6+$4),a
        and     #>$7f0000,a
        sub     #>$400000,a
        asr     #19,a,a
        move    a1,x:(r7+$0c)
        move    x:(r6+$2),a
        lsr     #16,a
        and     #>$7f,a
        move    #>6,x0
        cmp     x0,a
        bge     jjgb
; VARY is the chance of borrowing a different gesture.
        move    x:(r6+$c),b
        and     #>$7f00,b
        move    b1,x0
        move    x:(r7+$08),b
        and     #>$7f00,b
        move    b1,x1
        move    x1,b
        cmp     x0,b
        bge     jjvc
        move    x:(r7+$08),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>6,y1
        mpy     x0,y1,a
        bra     jjvc
jjgb:
; GIBR draws one of twenty gestures, with independent mouth size variation.
        move    x:(r7+$08),a
        and     #>$7f00,a
        lsl     #8,a
        sub     #>$400000,a
        move    a1,x0
        move    x:(r6+$c),a
        and     #>$7f00,a
        lsl     #8,a
        move    a1,y1
        mpy     x0,y1,a
        asr     #18,a,a
        move    x:(r7+$0c),x0
        add     x0,a
        move    a1,x:(r7+$0c)
        move    x:(r7+$08),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>20,y1
        mpy     x0,y1,a
        add     #6,a
jjvc:
        move    a1,x0
        move    x0,a
        lsl     #4,a
        add     #>128,a
        move    x:(r7+$03),x0
        add     x0,a
        move    a1,x1
; Phase times MOVE / 64, limited to 15. MOVE zero freezes the first vowel.
        move    x:(r7+$01),x0
        move    x:(r6+$3),a
        and     #>$7f0000,a
        move    a1,y1
        mpy     x0,y1,a
        lsr     #18,a
        move    #>15,x0
        cmp     x0,a
        tgt     x0,a
        add     x1,a
        move    a1,r5
        move    p:(r5),a
        move    a1,x:(r7+$0b)
; MTH moves the first formant another octave either way.
        move    x:(r6+$4),a
        and     #>$7f0000,a
        sub     #>$400000,a
        asr     #18,a,a
        move    a1,x1
        move    x:(r7+$0b),a
        and     #>$7f,a
        add     x1,a
        bsr     jjcf
        move    x0,x:(r7+$04)
        move    x:(r7+$0b),a
        lsr     #8,a
        and     #>$7f,a
        bsr     jjcf
        move    x0,x:(r7+$05)
        move    x:(r7+$0b),a
        lsr     #16,a
        and     #>$7f,a
        bsr     jjcf
        move    x0,x:(r7+$06)
        bra     jjof
; All three alternate kernels use the same seven-position program knob.
; 04 and 05 hold the program constants, 06 the rate or duty, 07 the tone.
; 10 is the hold counter or carrier phase. 11 is the held sample or envelope.
; 12 holds a smoothed output. The low sixteen bits of page one are LFO fractions.
jjpr:
        move    x:(r6+$2),a
        lsr     #16,a
        and     #7,a
        move    #>6,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x1
; Use phase for the sweep and a stable signed jitter value per step for VARY.
        move    x:(r6+$4),a
        and     #>$7f0000,a
        sub     #>$400000,a
        move    a1,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,b
        move    x:(r7+$08),x0
        move    x:(r6+$c),a
        and     #>$7f00,a
        lsl     #8,a
        asr     #2,a,a
        move    a1,y1
        mac     x0,y1,b
        move    b,x0
        move    x:(r6+$3),a
        and     #>$7f0000,a
        add     x0,a
        clr     b
        tst     a
        tlt     b,a
        move    a,x:(r7+$06)
; Common output smoothing. Use signed 24-bit turn rates.
        move    #>$440000,y1
        move    y1,x:(r7+$07)
        move    x:(r7+$03),a
        add     x1,a
        add     #>544,a
        move    x:(r7+$0d),b
        move    #>2,x0
        cmp     x0,b
        blt     jjbc
        beq     jjsp
        add     #14,a
        move    a1,r5
        move    p:(r5),y1
        move    y1,x:(r7+$04)
        move    x:(r7+$06),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>1369569,y1
        mpy     x0,y1,a
        move    a,x:(r7+$05)
        bra     jjof
jjsp:
        add     #7,a
        move    a1,r5
        move    p:(r5),x0
        move    x:(r7+$06),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$04)
        bra     jjof
jjbc:
; DECI: round before masking. Each program follows its own hold curve.
; The mask is minus twice the rounding bias.
        move    a1,r5
        move    p:(r5),x0
        move    x0,x:(r7+$05)
        tfr     x0,a
        asl     a
        neg     a
        move    a1,x:(r7+$04)
; Hold curves: seven columns of seven bits in two words a position.
        move    x:(r7+$01),a
        lsr     #19,a
        move    x1,b
        cmp     #3,b
        blt     jjh0
        sub     #3,b
        add     #16,a
jjh0:
        move    b1,x0
        lsl     #3,b
        sub     x0,b
        add     #>565,a
        move    x:(r7+$03),x0
        add     x0,a
        move    b1,x1
        move    a1,r5
        clr     a
        move    p:(r5),x0
        move    x0,a1
        asr     x1,a,a
        and     #>$7f,a
        move    a1,x0
        move    x:(r7+$06),y1
        mpy     x0,y1,a
        asl     #1,a,a
; In DICE the same depth drives four different effects. Only rein in the
; extremes of the crusher. The explicit DECI choice keeps its entire range.
        move    a,x:(r7+$06)
        clr     b
        move    b,x:(r7+$0b)
        move    x:(r6+$d),b
        and     #>$7f0000,b
        move    #>$040000,x0
        cmp     x0,b
        blt     jjof
; A live switch from DECI can inherit a long countdown without a kernel change.
        move    x:(r7+$10),b
        move    #>19,x0
        cmp     x0,b
        tgt     x0,b
        move    b1,x:(r7+$10)
; Six bits minimum. Keep the rounding bias paired with its mask.
        move    x:(r7+$04),b
        move    #>$fc0000,x0
        cmp     x0,b
        bge     jjdl
; Use the original quantization step as the minimum smoothing weight.
        neg     b
        move    b1,x:(r7+$0b)
        move    x0,x:(r7+$04)
        move    #>$020000,x0
        move    x0,x:(r7+$05)
jjdl:
; Through 12 samples keep the original rate. Compress the excess 8:1,
; limiting the interval to 20 samples (2.205 kHz at 44.1 kHz).
        move    x:(r7+$06),a
        sub     #11,a
        clr     b
        tst     a
        ble     jjdm
        move    a,b
        asr     #3,a,a
        move    #>8,x0
        cmp     x0,a
        tgt     x0,a
        add     #11,a
        move    a,x:(r7+$06)
; Ease in a low pass before sampling, then slow the output slew. Both
; respond to the uncompressed interval, even when the rate has hit its cap.
        move    #>7,x0
        cmp     x0,b
        tgt     x0,b
        lsl     #20,b
jjdm:
; Above centre, bring in some damping even on the short part of a sweep.
; Y1 still holds the depth after BEND and VARY. Keep the strongest weight.
        move    x:(r7+$0b),x0
        cmp     x0,b
        tlt     x0,b
        move    y1,a
        sub     #>$400000,a
        asl     a
        move    #>$500000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x0
        cmp     x0,b
        tlt     x0,b
        move    b1,x:(r7+$0b)
        asr     #1,b,b
        move    #>$440000,a
        sub     b,a
        move    a,x:(r7+$07)
jjof:
; Raise the minimum dry attenuation only in the last quarter of MIX.
; The wet send and its slew stay independent. STOP returns to stereo dry.
        clr     a
        move    x:(r7+$00),b
        move    #>64,x0
        cmp     x0,b
        bge     jjdg
        move    x:(r6+$5),b
        and     #>$7f0000,b
        move    #>$600000,x0
        cmp     x0,b
        ble     jjdg
        sub     x0,b
        move    #>$1f0000,x0
        cmp     x0,b
        beq     jjmx
        asl     #2,b,b
        move    b1,x0
        move    x0,a
        bra     jjdg
jjmx:
        move    #>$7fffff,a
jjdg:
        move    a1,x:(r7+$0e)
        move    x:(r7+$0f),b
        tst     b
        bge     jjdv
        move    a1,x:(r7+$0f)
jjdv:
        move    x:(r7+$0a),a
        move    x:(r7+$14),x0
        add     x0,a
        bne     jjfx
        move    x:(r7+$0e),a
        move    x:(r7+$0f),x0
        add     x0,a
        beq     jjcl
; Only the dry gain moves: the same loop with no kernel (4).
        move    #>4,x0
        move    x0,x:(r7+$0d)
        bsr     jjfx
        bra     jjcl
jjno:
        move    #>$ffffff,x0
        move    x0,x:(r7+$0f)
jjcl:
; No lane or fully dry. Clear only the private slews and filter history.
        lua     (r7+16),r5
        clr     a
        move    #2,n5
        do      #16,>jjzc
        move    a,x:(r5)+
jjzc:
        move    (r5)+
        do      #10,>jjzd
        move    a,x:(r5)+n5
jjzd:
        move    a,x:(r7+$05)
        rts
jjcf:
        move    x:(r7+$0c),x0
        add     x0,a
        move    #>0,x0
        cmp     x0,a
        tlt     x0,a
        move    #>127,x0
        cmp     x0,a
        tgt     x0,a
        move    x:(r7+$03),x0
        add     x0,a
        move    a1,r5
        move    p:(r5),x0
        rts
jjhs:
        move    #>$6b2a4d,y1
        mpy     x0,y1,a
        eor     x0,a
        move    a1,x0
        move    x0,b
        lsr     #9,b
        move    #>$3f1c7b,y1
        mpy     x0,y1,a
        move    b1,x1
        eor     x1,a
        move    a1,x0
        rts

jjfx:
        move    #>$3ff,m1
        move    #>$100,n1
        lua     (r7+$20),r2
        lua     (r7+$1f),r3
        move    #2,n5
        do      n7,>jjfl
        move    x:(r7+$0a),a
        move    x:(r7+$14),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a            x:(r0)+,x0
        move    x:(r0)-,b
        move    a,x:(r7+$14)
        add     x0,b
        asr     b
        move    x:(r7+$0d),a
        move    b,x1
        cmp     #2,a
        blt     >jjlo
        bgt     >jjhi
; SHFT. At digital silence fixed-point poles can ring by a few counts.
; Clear the all-pass history after 4096 consecutive zero inputs.
        move    x1,a
        move    x:(r7+$05),b
        add     #1,b
        move    #0,y1
        tst     a
        tne     y1,b
        cmp     #>4096,b
        move    b,x:(r7+$05)
        bge     >jjzz
; Two chains of five first-order all-pass sections approach
; quadrature. Each section computes out = z + k*in, z = in - k*out.
; Coefficients minimize squared phase error on 600 log-spaced points
; from 45 Hz to 17 kHz. Leave two bits of headroom while filtering.
; X0 and Y0 carry the chains, Y1 and X1 their coefficients.
        move    r2,r4
        move    r3,r5
        asr     #2,a,a
        move    x:(r4)+,y1
        move    a,x0
        move    a,y0
        move    x:(r4)+,a
        do      #5,>jjap
        macr    x0,y1,a         x:(r4)+,x1
        tfr     x0,b            b,x:(r5)+n5
        move    a,x0
        macr    -x0,y1,b        x:(r4)+,a
        macr    x1,y0,a
        tfr     y0,b            b,x:(r5)+n5
        move    a,y0
        macr    -x1,y0,b        x:(r4)+,y1
        move    x:(r4)+,a
jjap:
        move    b,x:(r5)
        move    x:(r7+$10),a
        move    x:(r7+$04),x1
        add     x1,a
        move    a1,x:(r7+$10)
        bsr     jjsc
        move    a,x1
        move    b,y1
        mpy     x1,y0,a
        mac     -x0,y1,a
        asl     #2,a,a
        bra     >jjtn
jjzz:
        move    r2,r4
        clr     a
        do      #10,>jjzy
        move    (r4)+
        move    a,x:(r4)+
jjzy:
        move    a,x:(r7+$05)
        bra     >jjtn
jjhi:
        cmp     #3,a
        move    #0,x0
        bgt     >jjwt
; FM. The incoming track modulates oscillator frequency. Its own
; rectified level opens the carrier so there is no drone on a rest.
        move    x1,x0
        move    x:(r7+$05),y1
        move    x:(r7+$04),b
        mac     x0,y1,b
        move    x:(r7+$10),x0
        add     x0,b
        tfr     x1,a
        move    b1,x:(r7+$10)
        abs     a
        move    x:(r7+$11),x0
        sub     x0,a
        bgt     jjfa
        asr     #4,a,a
jjfa:
        asr     #4,a,a
        add     x0,a
        move    a,x:(r7+$11)
        move    b1,a
        bsr     jjsc
        move    x:(r7+$11),y1
        move    b,x0
        mpy     x0,y1,a
        bra     >jjtn
jjlo:
        tst     a
        beq     >jjvw
; DECI. Track the source even on short holds, so extending one starts from
; the current signal. A zero weight leaves the original quantizer input.
        tfr     b,a
        move    x:(r7+$0b),b
        tst     b
        beq     jjdp
        move    b1,y1
        move    x1,x0
        move    x1,a
        mac     -x0,y1,a
        move    x:(r7+$13),x0
        macr    x0,y1,a
        move    a,x1
jjdp:
        move    x1,x:(r7+$13)
        move    x:(r7+$10),b
        tst     b
        bne     jjhd
; Quantize magnitude before restoring sign so both rails round alike.
        abs     a
        move    x:(r7+$05),x0
        add     x0,a
        move    x:(r7+$06),b
        move    a,x0
        move    x0,a
        move    x:(r7+$04),x0
        and     x0,a
        move    a1,y1
        move    x1,a
        tst     a
        move    y1,a
        bpl     jjqp
        neg     a
jjqp:
        move    a1,x:(r7+$11)
        bra     jjst
jjhd:
        sub     #1,b
        move    x:(r7+$11),a
jjst:
        move    b,x:(r7+$10)
; The slowest rounded slew can stick five counts from zero after a hit.
; Clear that residue only when the held sample is silent and damped.
        tst     a
        bne     jjtn
        move    x:(r7+$0b),b
        tst     b
        beq     jjtn
        move    x:(r7+$12),b
        abs     b
        cmp     #5,b
        bgt     jjtn
        move    a,x:(r7+$12)
        bra     jjtn
jjvw:
; VOWL. Slew all coefficients at audio rate.
        move    x1,a
        lua     (r7+$04),r4
        asr     #4,a,a
        lua     (r7+$10),r5
        move    a,x1
        do      #4,>jjv4
        move    x:(r4)+,a
        move    x:(r5),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r5)+
jjv4:
; Three damped state-variable sections. low += f * band,
; band += f * (input/16 - low - damping * band).
        lua     (r7+$10),r4
        lua     (r7+$16),r5
        move    a,y0
        do      #3,>jjv3
        move    x:(r4)+,y1
        move    x:(r5)+,a
        move    x:(r5)-,x0
        macr    x0,y1,a         x1,b
        sub     a,b             a,x:(r5)+
        mac     -y0,x0,b
        tfr     x0,a
        move    b,x0
        macr    x0,y1,a
        move    a,x:(r5)+
jjv3:
; Compensate resonance, then round the top of the wet signal with a cubic.
        move    x:(r7+$17),a
        move    x:(r7+$19),x0
        move    #$70,y1
        mac     x0,y1,a
        move    x:(r7+$1b),x0
        move    #$34,y1
        mac     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #5,a,a
        move    a,x0
        mpy     x0,x0,a
        move    a,y1
        mpy     x0,y1,a
        tfr     x0,b
        asr     a
        sub     a,b
        tfr     x0,a
        asr     a
        add     b,a
        move    a,x0
        bra     jjwt
; Output smoothing of the three other kernels.
jjtn:
        move    x:(r7+$12),x0
        tfr     x0,b
        move    x:(r7+$07),y1
        mac     -x0,y1,b        a,x0
        macr    x0,y1,b
        move    b,x0
        move    x0,x:(r7+$12)
; X0 is the wet signal. Cancel the larger of the wet mix and the gap
; attenuation from dry. Snap the last 64 counts to exact -1.
jjwt:
        move    x:(r7+$14),y1
        mpy     x0,y1,b
        move    x:(r7+$0e),a
        move    b,x1
        move    x:(r7+$0f),x0
        sub     x0,a
        asr     #5,a,a
        add     x0,a
        cmp     y1,a
        move    a,x:(r7+$0f)
        tlt     y1,a
        neg     a
        cmp     #>$800040,a
        move    #$80,x0
        tlt     x0,a
        tfr     x1,b            x:(r0)+,x0
        move    a1,y1
        mac     x0,y1,b
        add     x0,b            x:(r0)-,x0
        tfr     x1,a
        mac     x0,y1,a         b,x:(r0)+
        add     x0,a
        move    a,x:(r0)+
jjfl:
        move    #>$ffffff,m1
        rts
; A1 is a full 24-bit turn. Cosine in A and sine in B: the OS's own 1,024-point
; sine at X:$6c00, read in place, plus a first-order step from the point below.
; R1 wraps in that table, so M1 is set for the loop and linear again after it.
jjsc:
        move    a1,b
        and     #>$3fff,a
        lsr     #14,b
        add     #>$6c00,b
        move    a1,x1
        move    b1,r1
        move    #>$6487ed,y1
        mpy     y1,x1,a
        asl     #2,a,a
        move    x:(r1)+n1,x1
        move    a,y1
        move    x:(r1),a
        mac     -y1,x1,a
        tfr     x1,b            x:(r1),x1
        mac     y1,x1,b
        rts
