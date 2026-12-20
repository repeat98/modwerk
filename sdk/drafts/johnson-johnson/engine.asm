; Johnson Johnson. Jannik Assfalg, MIT. 44.1 kHz stereo dry, mono wet.
; Grid and placement adapted from Dub Johnson. All X state relative to r7.
; 00..03 step, phase, fill, table. 04..07 target frequencies and damping.
; 08 hash, 09 density, 0a gain target, 0b packed trajectory, 0c size offset.
; 0d active effect. CRSH/RING/CHOP reuse 10..12 for counter, hold and tone.
; 0e..0f gap attenuation target and slew. Negative history means first block.
; 10..14 slewed frequencies, damping, mix. 15 input. 16..1b three low/band pairs.
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$1c,>jjzi
        move    a,x:(r5)+
jjzi:
        nop
        move    #>$ffffff,x0
        move    x0,x:(r7+$0f)
        move    #>$fab1e0,r5
        move    r5,x:(r7+$03)
        rts
proc:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r7,a
        lsr     #8,a
        and     #>$f,a
        lsl     #2,a
        add     #>$7fb1,a
        move    a1,r4
        nop
        move    x:(r4),a
        tst     a
        beq     jjno
        move    x:>$207,x0
        add     x0,a
        move    a1,r4
        nop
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
        add     #>$4,a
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
        and     #>$f,a
        move    a1,x0
        move    x:(r7+$09),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        and     #>$f,a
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
; Setup C chooses the engine. DICE uses a second pair of scrambled bits.
        move    x:(r6+$d),a
        lsr     #16,a
        and     #>$7f,a
        move    #>4,x0
        cmp     x0,a
        blt     jjsl
        move    x:(r7+$08),a
        lsr     #13,a
        and     #>3,a
jjsl:
        move    a1,x1
        move    x1,a
        move    x:(r7+$0d),x0
        cmp     x0,a
        beq     jjsm
; Keep the old kernel while slewing to dry. Only change the meaning of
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
        move    x:(r6+$d),a
        and     #>$7f00,a
        lsl     #5,a
        move    a1,x0
        move    #>$180000,a
        sub     x0,a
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
        add     #>6,a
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
        nop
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
        and     #>7,a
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
; One-pole cutoff rises with setup D, from 1/32 to just below 1.
        move    x:(r6+$d),a
        and     #>$7f00,a
        lsl     #8,a
        add     #>$040000,a
        move    a,x:(r7+$07)
        move    x:(r7+$03),a
        add     x1,a
        add     #>544,a
        move    x:(r7+$0d),b
        move    #>2,x0
        cmp     x0,b
        blt     jjbc
        beq     jjrm
; CHOP: pulses per step, phase offset, pulse width. Derive the target
; from the transport phase, so tempo, swing and odd track lengths follow.
        add     #>21,a
        move    a1,r5
        nop
        move    p:(r5),y1
        move    x:(r7+$01),x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    x:(r7+$06),x0
        clr     b
        cmp     x0,a
        blt     jjhi
        move    b,x:(r7+$04)
        bra     jjof
jjhi:
        move    #>$7fffff,b
        move    b,x:(r7+$04)
        bra     jjof
jjrm:
; RING: the pitch knob sweeps from half to one-and-a-half times
; the selected carrier frequency. Phase wraps modulo one full turn.
        add     #>14,a
        move    a1,r5
        nop
        move    p:(r5),x0
        move    x:(r7+$06),y1
        mpy     x0,y1,a
        move    x0,b
        asr     #1,b,b
        add     b,a
        move    a,x:(r7+$04)
        bra     jjof
jjbc:
; CRSH: round before masking the mantissa. Hold 1..32 samples.
        move    a1,r5
        nop
        move    p:(r5),x0
        add     #>7,a
        move    a1,r5
        nop
        move    p:(r5),y1
        move    x0,x:(r7+$04)
        move    y1,x:(r7+$05)
        move    x:(r7+$06),a
        lsr     #18,a
        move    a1,x:(r7+$06)
        bra     jjof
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
        tst     a
        beq     jjrs
        move    x:(r7+$0d),a
        tst     a
        bne     jjfx
        move    #>$1,n0
        nop
        do      n7,>jjlp
; Slew all coefficients and the blend at audio rate.
        move    x:(r7+$04),a
        move    x:(r7+$10),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$10)
        move    x:(r7+$05),a
        move    x:(r7+$11),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$11)
        move    x:(r7+$06),a
        move    x:(r7+$12),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$12)
        move    x:(r7+$07),a
        move    x:(r7+$13),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$13)
        move    x:(r7+$0a),a
        move    x:(r7+$14),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$14)
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #5,a,a
        move    a,x:(r7+$15)
; Three damped state-variable sections. low += f * band,
; band += f * (input/16 - low - damping * band).
        move    x:(r7+$17),x0
        move    x:(r7+$10),y1
        move    x:(r7+$16),a
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$16)
        move    x:(r7+$15),b
        sub     a,b
        move    x:(r7+$13),y1
        mac     -x0,y1,b
        move    x0,a
        move    b,x0
        move    x:(r7+$10),y1
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$17)
        move    x:(r7+$19),x0
        move    x:(r7+$11),y1
        move    x:(r7+$18),a
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$18)
        move    x:(r7+$15),b
        sub     a,b
        move    x:(r7+$13),y1
        mac     -x0,y1,b
        move    x0,a
        move    b,x0
        move    x:(r7+$11),y1
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$19)
        move    x:(r7+$1b),x0
        move    x:(r7+$12),y1
        move    x:(r7+$1a),a
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$1a)
        move    x:(r7+$15),b
        sub     a,b
        move    x:(r7+$13),y1
        mac     -x0,y1,b
        move    x0,a
        move    b,x0
        move    x:(r7+$12),y1
        mac     x0,y1,a
        rnd     a
        move    a,x:(r7+$1b)
; Compensate resonance, then round the top of the wet signal with a cubic.
        move    x:(r7+$17),a
        move    x:(r7+$19),x0
        move    #>$700000,y1
        mac     x0,y1,a
        move    x:(r7+$1b),x0
        move    #>$340000,y1
        mac     x0,y1,a
        move    a,x0
        move    x:(r7+$13),y1
        mpy     x0,y1,a
        asl     #5,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    x0,b
        sub     a,b
        move    x0,a
        asr     #1,a,a
        add     b,a
        move    a,x0
        move    x:(r7+$14),y1
        mpy     x0,y1,a
        move    a,b
        bsr     jjdy
        move    x:(r0),x0
        mac     x0,y1,a
        add     x0,a
        move    a,x:(r0)+
        move    x:(r0),x0
        mac     x0,y1,b
        add     x0,b
        move    b,x:(r0)+
        nop
jjlp:
        nop
        rts
jjno:
        move    #>$ffffff,x0
        move    x0,x:(r7+$0f)
        bra     jjcl
jjrs:
        move    x:(r7+$0e),a
        move    x:(r7+$0f),x0
        add     x0,a
        tst     a
        beq     jjcl
        do      n7,>jjre
        clr     a
        move    a1,y1
        move    a,b
        bsr     jjdy
        move    x:(r0),x0
        mac     x0,y1,a
        add     x0,a
        move    a,x:(r0)+
        move    x:(r0),x0
        mac     x0,y1,b
        add     x0,b
        move    b,x:(r0)+
        nop
jjre:
        nop
jjcl:
; No lane or fully dry. Clear only the private slews and filter history.
        lua     (r7+16),r5
        clr     a
        do      #12,>jjzc
        move    a,x:(r5)+
jjzc:
        nop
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
        nop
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
        move    #>$1,n0
        nop
        do      n7,>jjfl
        move    x:(r7+$0a),a
        move    x:(r7+$14),y1
        sub     y1,a
        asr     #5,a,a
        add     y1,a
        move    a,x:(r7+$14)
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #1,a,a
        move    a,x1
        move    x:(r7+$0d),b
        move    #>2,x0
        cmp     x0,b
        blt     jjbh
        beq     jjrn
; Slew the gate edges over approximately one millisecond.
        move    x:(r7+$04),a
        move    x:(r7+$11),x0
        sub     x0,a
        asr     #5,a,a
        add     x0,a
        move    a,x:(r7+$11)
        move    a,y1
        move    x1,x0
        mpy     x0,y1,a
        bra     jjtn
jjrn:
        move    x:(r7+$10),a
        move    x:(r7+$04),x0
        add     x0,a
        move    a1,x:(r7+$10)
        move    a1,x0
        move    x0,a
        abs     a
        asl     #1,a,a
        sub     #>$7fffff,a
        move    a,y1
        move    x1,x0
        mpy     x0,y1,a
        bra     jjtn
jjbh:
        move    x:(r7+$10),b
        tst     b
        bne     jjhd
        move    x:(r7+$06),b
        move    x:(r7+$05),x0
        add     x0,a
        move    a,x0
        move    x0,a
        move    x:(r7+$04),x0
        and     x0,a
        move    a1,x:(r7+$11)
        bra     jjst
jjhd:
        sub     #>1,b
        move    x:(r7+$11),a
jjst:
        move    b,x:(r7+$10)
jjtn:
        move    a,x1
        move    x:(r7+$12),b
        move    b,x0
        move    x:(r7+$07),y1
        mac     -x0,y1,b
        move    x1,x0
        mac     x0,y1,b
        rnd     b
        move    b,x:(r7+$12)
        move    b,x0
        move    x:(r7+$14),y1
        mpy     x0,y1,a
        move    a,b
        bsr     jjdy
        move    x:(r0),x0
        mac     x0,y1,a
        add     x0,a
        move    a,x:(r0)+
        move    x:(r0),x0
        mac     x0,y1,b
        add     x0,b
        move    b,x:(r0)+
        nop
jjfl:
        nop
        rts

; B is the wet contribution. Cancel the larger of the wet mix and
; the gap attenuation from dry. Snap the last 64 counts to exact -1.
jjdy:
        move    x:(r7+$0e),a
        move    x:(r7+$0f),x0
        sub     x0,a
        asr     #5,a,a
        add     x0,a
        move    a,x:(r7+$0f)
        cmp     y1,a
        tlt     y1,a
        neg     a
        move    #>$800040,x0
        cmp     x0,a
        move    #>$800000,x0
        tlt     x0,a
        move    a1,y1
        move    b,a
        rts
