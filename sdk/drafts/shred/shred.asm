; CYCLES_FORWARD_BRANCHES
; SHRED: three EQ bells into a drive and a resonant high-cut whose cutoff a kick opens. An insert, no buffer.
; GnocchiBalboa, MIT. Every law (frequency, Q, gain) was measured from the stock EQUALIZER and FILTER on a unit
; (shred_ref.py); none of their code or tables is used. Labels are sNN, all one length (dsp_asm resolves by prefix).
;
; Mono, per sample (in place on x:(r0), interleaved L, R; the sum of both, the result written to both):
;   x/256 -> bell 1 (+24 dB) -> bell 2 (-24 dB) -> bell 3 (+24 dB) -> HDCR's low cut -> x256, limited (the FX boundary's clip)
;   -> limited at 0.8 (the stock EQ's clip) -> gain (DIST: 0 dB to 32, +0.37 dB a step above) -> hard clip at
;   -2 dB under a track's full scale (none at DIST 0), as the stock FILTER's DIST measured -> /32 -> 2-pole low-pass (CUT, Q) -> low cut 30 Hz 12 dB/oct -> x32 -> both sides
; Each filter is a zero-delay-feedback state-variable filter (g = tan(pi f/fs), k = 1/Q), stable at any setting:
;   hp = (x - (k + g) s1 - s2) / (1 + g (g + k)), bp = s1 + g hp, s1 = bp + g hp, lp = s2 + g bp, s2 = lp + g bp;
;   a bell is x + k (A - 1) bp, the low-pass lp. Its two integrators are 48-bit (S = s/4, hi and lo words): a 24-bit
;   one stalls at low cutoffs, where g hp is under one LSB, and lets the highs through.
; Coefficients are worked out once a call from the knobs and the P table, never per sample.
; The envelope: the track's trig restarts it at full (the trig bit of its frame record); it falls by DCY's factor
; every 16 samples. ENV sets how far it opens the high-cut: 127 all the way at the trig.
;
; Knobs: FRQ1 r6+0, FRQ2 r6+1, FRQ3 r6+2, ENV r6+3, DCY r6+4, HDCR r6+5 (knob words, k << 16); setup A Q1
;   r6+$c bits 16-23, B Q2 r6+$c bits 8-15, C Q3 r6+$d bits 16-23, D unused, E CUT r6+$e bits
;   16-23, F unused. HDCR also raises bell 3's boost. The high-cut's Q is fixed at the stock FILTER's Q 0, HDCR's low cut at 312 Hz (the old TFRQ 40).
; r7 slots: $00-$03 bell 1 (k+g)/8, 1/(1+g(g+k)), g/4, k(A-1)/8; $04-$07 bell 2; $08-$0b bell 3;
;   $0c-$0e low-pass (k+g)/8, 1/(1+g(g+k)), g/4; $0f drive, $10 envelope, $11 samples the last start still holds off, $15 attack steps left, $1c samples since the envelope's last step, $12 table base,
;   $13 g/4 (CUT's knob word before), $14 k/8, $16-$19, $3e and $3f the knob words the bells were worked out for, $1b set once they were, $1d the drive's ceiling / 32, $1e the slewed cutoff, $1f the trig word's offset from r6 (init); $34-$37 the tick filter's state, $38-$3a its coefficients, $3b how
;   much of the lows it takes out, $3c its steps left, $3d nonzero while it runs;
;   $20-$33 the state (bells 1..3, low-pass, low cut: S1 hi lo, S2 hi lo each).
; Every slot the loop reads is zeroed by init. init keeps r1/n1/m1 (the dispatcher's effect id).

init:
        move    r7,r4
        clr     a
        do      #$40,>s01
        move    a,x:(r4)+
s01:
        nop
; Which slot: the dispatcher hands state blocks out three a track, $6100 + $100 (3 pos + slot), FX1 first, FX2
; second. The trig word is r6 + $18 on FX1 and r6 + $12 on FX2 (both halfword 30 of the track's record).
        move    r7,a
        sub     #>$6100,a
        asr     #$8,a,a                 ; 3 pos + slot
        move    #>3,x0
        do      #4,>s10
        cmp     x0,a
        blt     s11
        sub     x0,a
s11:
        nop
s10:
        nop
        move    #>$18,x0                ; FX1
        cmp     #>1,a
        bne     s12
        move    #>$12,x0                ; FX2
s12:
        move    x0,x:(r7+$1f)
        rts

proc:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m2
        move    #>$fab1e0,r5            ; the P table's base, placed by the build
        move    r5,x:(r7+$12)
; ---- the envelope: it falls by ENV's factor a call, and the track's trig restarts it ---------------
; The trig: halfword 30 of the track's frame record, which the effect sees at r6 + $18 on FX1 and r6 + $12 on FX2
; (the record holds FX1's knobs at +6, FX2's at +12, their ids at +$1b/+$1c, the tempo at +$1f). Its bit 7 (word
; bit 15) is set in the frame of each trig and clear the next: found under the ColdFire port on stock 1.40C (a FLEX
; track trigged every 4 steps at 140 BPM set it at frames 2, 1183 and 2364), heard on an MKI with base 0.8.3
; through r6 (27 November 2026); read through x:$208 + $1e it never arrived on the unit. Its low nibble is the trig's
; place in the frame, not a count. A start holds the next off for 64 samples: the trig shows in a frame's record and
; in the record of the frame's split first call that follows, and no two trigs come that close.
        move    x:(r6+$4),a             ; DCY
        move    x:(r7+$12),r5
        move    #>165,n5
        bsr     s20                     ; a = the fall in 16 samples
        move    a,y1
        move    x:(r7+$1c),a            ; samples since the last step
        move    n7,x0
        add     x0,a
        move    #>16,x0                 ; at most two steps a call: the count stays under 16 and n7 is at most 16
        cmp     x0,a
        blt     >s16
        sub     x0,a
        move    a,x:(r7+$1c)
        bsr     >s24                    ; one step
        move    x:(r7+$1c),a
        move    #>16,x0
        cmp     x0,a
        blt     >s16
        sub     x0,a
        move    a,x:(r7+$1c)
        bsr     >s24                    ; another
        move    x:(r7+$1c),a
s16:
        move    a,x:(r7+$1c)
        move    r6,r1
        move    x:(r7+$1f),n1           ; $18 on FX1, $12 on FX2 (init)
        nop
        move    x:(r7+$11),a            ; samples the last start still holds off
        tst     a
        bgt     >s03
        move    x:(r1+n1),a             ; the trig word
        and     #>$008000,a             ; a trig in this frame?
        beq     >s03
        move    #>4,x0
        move    x0,x:(r7+$15)           ; the envelope rises to full over the next 4 steps (about 1.5 ms)
        move    x:(r6+$5),a             ; HDCR: any but 0 arms the low cut
        move    a,x:(r7+$3c)            ; the lows stay cut while the envelope is open (s24)
        clr     a
        move    a,x:(r7+$34)            ; the tick filter starts from rest (it has slept since the last one)
        move    a,x:(r7+$35)
        move    a,x:(r7+$36)
        move    a,x:(r7+$37)
        move    #>64,a                  ; and holds off the next start for 64 samples
s03:
        move    n7,x0
        sub     x0,a
        move    #>0,x0
        tst     a
        tlt     x0,a
        move    a,x:(r7+$11)
; ---- the low-pass: cutoff = CUT + (ENV / 127) env (top - CUT): ENV 127 opens it fully at the trig -------
        move    x:(r6+$e),a
        and     #>$7f0000,a             ; CUT
        move    a,x:(r7+$13)
        move    x:(r6+$3),x0            ; ENV, 0 .. 127/128
        move    x:(r7+$10),y1           ; the envelope
        mpy     x0,y1,a
        move    a,b
        asr     #$7,b,b
        add     b,a                     ; x 128/127: 127 is the whole way
        move    a,y1                    ; the share of the way up, limited to 1
        move    #>$7fff00,a
        move    x:(r7+$13),x0           ; CUT
        sub     x0,a                    ; the way up to the top
        move    a,x0
        mpy     x0,y1,a
        move    x:(r7+$13),x0
        add     x0,a                    ; the cutoff it wants
; the cutoff follows the envelope half the way every 16 samples (a time constant of about 0.5 ms): no jump the
; filter's coefficients could click on, and still as fast as ENV 0. A step limit of 1 a 16 samples (27 November)
; let every trig ring open for 46 ms whatever ENV said
        move    x:(r7+$1e),b            ; last call's cutoff
        sub     b,a
        move    a,x0                    ; the move it wants
        move    n7,a
        asl     #$12,a,a                ; n7 / 32: half the way in 16 samples
        move    a,y1
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$1e)
        move    x:(r7+$12),r5
        move    #>0,n5
        bsr     s20                     ; g/4
        move    a,x:(r7+$13)
        move    #>$1ec4ec,a             ; k/8 of the stock FILTER's Q 0 (no Q knob)
        move    a,x:(r7+$14)
        lua     (r7+$0c),r2
        bsr     s21
; ---- the bells' and the tick filter's coefficients: only when their knobs moved (or after init) -------------------------
        move    x:(r7+$1b),a            ; worked out once since init?
        tst     a
        beq     s04
        move    x:(r6+$0),a
        move    x:(r7+$16),x0
        cmp     x0,a
        bne     s04
        move    x:(r6+$1),a
        move    x:(r7+$17),x0
        cmp     x0,a
        bne     s04
        move    x:(r6+$2),a
        move    x:(r7+$18),x0
        cmp     x0,a
        bne     s04
        move    x:(r6+$c),a             ; Q1 and Q2
        move    x:(r7+$19),x0
        cmp     x0,a
        bne     s04
        move    x:(r6+$d),a
        and     #>$7f0000,a             ; Q3 alone
        move    x:(r7+$3e),x0
        cmp     x0,a
        bne     s04
        move    x:(r6+$5),a             ; HDCR: bell 3's boost
        move    x:(r7+$3f),x0
        cmp     x0,a
        beq     s05
s04:
        move    x:(r6+$0),x0
        move    x0,x:(r7+$16)
        move    x:(r6+$1),x0
        move    x0,x:(r7+$17)
        move    x:(r6+$2),x0
        move    x0,x:(r7+$18)
        move    x:(r6+$c),x0
        move    x0,x:(r7+$19)
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a,x:(r7+$3e)
        move    x:(r6+$5),x0
        move    x0,x:(r7+$3f)
        move    #>1,x0
        move    x0,x:(r7+$1b)
; ---- bell 1: FRQ1 over stock 26.3..42.0, Q1, +24 dB ---------------------------------------------
        move    x:(r6+$0),x0
        move    #>$0fdf3d,y1            ; (40/127)(50/127): the old knob's 20..70
        mpy     x0,y1,a
        add     #>$1a4c99,a             ; + the stock 26.3/128
        move    x:(r7+$12),r5
        move    #>0,n5
        bsr     s20
        move    a,x:(r7+$13)
        move    x:(r6+$c),a
        and     #>$7f0000,a             ; Q1
        move    x:(r7+$12),r5
        move    #>33,n5
        bsr     s20
        move    a,x:(r7+$14)
        lua     (r7+$00),r2
        bsr     s21
        move    x:(r7+$14),x0
        move    #>$76ca9d,y1            ; (A - 1) / 16, +24 dB
        mpy     x0,y1,a
        asl     #$3,a,a                 ; k (A - 1) / 16
        move    a,x:(r7+$03)
; ---- bell 2: FRQ2 over stock 26.3..42.0, Q2, -24 dB ---------------------------------------------
        move    x:(r6+$1),x0
        move    #>$0fdf3d,y1            ; (40/127)(50/127): the old knob's 20..70
        mpy     x0,y1,a
        add     #>$1a4c99,a             ; + the stock 26.3/128
        move    x:(r7+$12),r5
        move    #>0,n5
        bsr     s20
        move    a,x:(r7+$13)
        move    x:(r6+$c),a
        and     #>$007f00,a
        asl     #$8,a,a                 ; Q2
        move    x:(r7+$12),r5
        move    #>66,n5
        bsr     s20
        move    a,x:(r7+$14)
        lua     (r7+$04),r2
        bsr     s21
        move    x:(r7+$14),x0
        move    #>$881385,y1            ; A - 1, -24 dB (negative)
        mpy     x0,y1,a
        asr     #$1,a,a                 ; k (A - 1) / 16
        move    a,x:(r7+$07)
; ---- bell 3: FRQ3 over stock 60..110, Q3 (SETUP C), +16 dB at HDCR 0 to +23 dB at 127 ----------------------------------------
        move    x:(r6+$2),x0            ; FRQ3
        move    #>$3264ca,y1            ; 50/127
        mpy     x0,y1,a
        add     #>$3c0000,a             ; + 60/128
        move    x:(r7+$12),r5
        move    #>0,n5
        bsr     s20
        move    a,x:(r7+$13)
        move    x:(r6+$d),a
        and     #>$7f0000,a             ; Q3
        move    x:(r7+$12),r5
        move    #>33,n5
        bsr     s20
        move    a,x:(r7+$14)
        lua     (r7+$08),r2
        bsr     s21
        move    x:(r6+$5),a             ; HDCR
        move    x:(r7+$12),r5
        move    #>99,n5
        bsr     s20                     ; (A - 1) / 32: +16 dB at HDCR 0 to +23 dB at 127, fast at first
        move    a,y1
        move    x:(r7+$14),x0
        mpy     x0,y1,a
        asl     #$4,a,a                 ; k (A - 1) / 16
        move    a,x:(r7+$0b)
; ---- HDCR's low cut: fixed at the old TFRQ 40 of the 200..800 Hz law (about 312 Hz), Q 0.707 -------------
        move    #>$280000,x0            ; 40
        move    #>$157293,y1            ; (77.25 - 55.97) / 127 of the stock frequency law
        mpy     x0,y1,a
        add     #>$37f8d1,a             ; + 55.97 / 128: 200 Hz
        move    x:(r7+$12),r5
        move    #>0,n5
        bsr     s20
        move    a,x:(r7+$13)
        move    #>$16a09e,a             ; k/8, Q 0.707
        move    a,x:(r7+$14)
        lua     (r7+$38),r2
        bsr     s21
; ---- the drive: fixed at the stock FILTER's DIST 85 (+19.6 dB), so worked out with the bells ----------------
        move    #>$550000,a             ; DIST 85
        move    x:(r7+$12),r5
        move    #>132,n5
        bsr     s20
        move    a,x:(r7+$0f)
        move    #>$550000,a
        move    x:(r7+$12),r5
        move    #>198,n5
        bsr     s20
        move    a,x:(r7+$1d)
s05:
; ---- the tick runs this call only while a tick lasts or its cut is still letting go: free between kicks -----
        move    x:(r7+$3c),a
        move    x:(r7+$3b),x0
        add     x0,a
        move    a,x:(r7+$3d)
; ---- the samples ---------------------------------------------------------------------------------
; The bells run in the accumulator b at x/256, the low-pass at x/32; every integrator is 48-bit (S = s/4, hi and lo):
; at low frequencies g hp falls under one LSB, and a 24-bit one stalls (the highs leak, quiet bells lose their gain).
        move    #>2,n4
        move    #>2,n2
        do      n7,>s09
        lua     (r7+$20),r4             ; the state
        move    x:(r0)+,b               ; mono: (L + R) / 2, worked once and written to both sides
        move    x:(r0)-,x0
        add     x0,b
        asr     #$9,b,b                 ; (L + R) / 2 / 256
        lua     (r7+$00),r5             ; bell 1's coefficients
        do      #3,>s07
        move    x:(r4),y1               ; S1 hi
        move    x:(r5)+,x0              ; (k + g) / 8
        mpy     x0,y1,a
        move    x:(r4+n4),x0            ; S2 hi
        asl     #$3,a,a
        add     x0,a                    ; e = ((k + g) s1 + s2) / 4
        move    a,x0
        move    b,a
        sub     x0,a            x:(r5)+,y0      ; y0 = c2
        move    a,x0
        mpy     y0,x0,a         x:(r5)+,y0      ; y0 = g / 4
        asl     #$2,a,a
        move    a,x0                    ; hp
        move    x:(r4)+,a
        move    x:(r4)-,a0              ; S1, 48-bit
        mac     y0,x0,a
        move    a,y1                    ; bp / 4
        mac     y0,x0,a
        move    a,x:(r4)+
        move    a0,x:(r4)+
        move    y1,a
        asl     #$2,a,a
        move    a,x0                    ; bp
        move    x:(r4)+,a
        move    x:(r4)-,a0              ; S2, 48-bit
        mac     y0,x0,a
        mac     y0,x0,a
        move    a,x:(r4)+
        move    a0,x:(r4)+
        move    x:(r5)+,y1              ; k (A - 1) / 16: room for bell 3's +28 dB at its widest
        mpy     x0,y1,a
        asl     #$2,a,a
        add     a,b                     ; the bell
s07:
        nop
; ---- HDCR: after a trig, the lows under 312 Hz are taken out before the drive for DCY's time (while the envelope
; is above 1/e; HDCR 0 never), so the
; sample's mids alone drive it, as hardtekk kicks are made (EQ the mids before the distortion, the lows out); then
; they come back over about 1.5 ms. m (r7+$3b) is how much is taken out.
        move    x:(r7+$3d),a
        tst     a
        beq     >s29
        lua     (r7+$38),r5
        lua     (r7+$34),r2
        move    x:(r2),y1               ; S1 hi
        move    x:(r5)+,x0              ; (k + g) / 8
        mpy     x0,y1,a
        move    x:(r2+n2),x0            ; S2 hi
        asl     #$3,a,a
        add     x0,a
        move    a,x0
        move    b,a
        sub     x0,a            x:(r5)+,y0      ; y0 = c2
        move    a,x0
        mpy     y0,x0,a         x:(r5)+,y0      ; y0 = g / 4
        asl     #$2,a,a
        move    a,x0                    ; hp
        move    a,x1                    ; kept: the cut signal
        move    x:(r2)+,a
        move    x:(r2)-,a0              ; S1, 48-bit
        mac     y0,x0,a
        move    a,y1                    ; bp / 4
        mac     y0,x0,a
        move    a,x:(r2)+
        move    a0,x:(r2)+
        move    y1,a
        asl     #$2,a,a
        move    a,x0                    ; bp
        move    x:(r2)+,a
        move    x:(r2)-,a0              ; S2, 48-bit
        mac     y0,x0,a
        mac     y0,x0,a
        move    a,x:(r2)+
        move    a0,x:(r2)+
        move    x1,a
        asr     #$2,a,a                 ; hp in b's scale
        sub     b,a
        move    a,x0                    ; hp - x
        move    x:(r7+$3b),y1           ; m
        mpy     x0,y1,a
        add     a,b                     ; x + m (hp - x): the lows out, 12 dB an octave
s29:
; ---- the EQ's clip, the drive and its hard clip, as the stock EQ and FILTER do (shred_ref.py) ------------
        move    b,x0                    ; x / 256
        move    #>$500000,y1            ; 0.625
        mpy     x0,y1,a
        asl     #$9,a,a                 ; 1.25 x
        move    a,x0                    ; limited: the EQ's clip at 0.8 of a word
        move    x:(r7+$0f),y1           ; gain / ceiling / 640
        mpy     x0,y1,a
        asl     #$9,a,a
        move    a,x0                    ; limited: the hard clip (none at DIST 0)
        move    x:(r7+$1d),y1           ; the ceiling / 32
        mpy     x0,y1,a
        move    a,b                     ; / 32 for the resonant low-pass
; ---- the low-pass, 48-bit integrators ----------------------------------------------------------
        lua     (r7+$0c),r5
        move    x:(r4),y1               ; S1 hi
        move    x:(r5)+,x0              ; (k + g) / 8
        mpy     x0,y1,a
        move    x:(r4+n4),x0            ; S2 hi
        asl     #$3,a,a
        add     x0,a
        move    a,x0
        move    b,a
        asr     #$2,a,a
        sub     x0,a            x:(r5)+,y0      ; y0 = c2
        move    a,x0
        mpy     y0,x0,a         x:(r5)+,y0      ; y0 = g / 4
        asl     #$2,a,a
        move    a,x0                    ; hp
        move    x:(r4)+,a
        move    x:(r4)-,a0              ; S1, 48-bit
        mac     y0,x0,a
        move    a,y1                    ; bp / 4
        mac     y0,x0,a
        move    a,x:(r4)+
        move    a0,x:(r4)+
        move    y1,a
        asl     #$2,a,a
        move    a,x0                    ; bp
        move    x:(r4)+,a
        move    x:(r4)-,a0              ; S2, 48-bit
        mac     y0,x0,a
        move    a,b                     ; lp / 4
        mac     y0,x0,a
        move    a,x:(r4)+
        move    a0,x:(r4)+
; ---- the low cut: 30 Hz, 12 dB an octave (Butterworth, Q 0.707), fixed; 48-bit integrators ------------
        move    x:(r4),y1               ; S1 hi
        move    #>$16a95f,x0            ; (k + g) / 8
        mpy     x0,y1,a
        move    x:(r4+n4),x0            ; S2 hi
        asl     #$3,a,a
        add     x0,a
        move    a,x0
        move    b,a                     ; lp / 4: already the filter's x / 4
        sub     x0,a
        move    a,x0
        move    #>$7f9d1d,y0            ; c2
        mpy     y0,x0,a
        asl     #$2,a,a
        move    a,x0                    ; hp: the output
        move    a,b
        move    #>$001182,y0            ; g / 4
        move    x:(r4)+,a
        move    x:(r4)-,a0
        mac     y0,x0,a
        move    a,y1
        mac     y0,x0,a
        move    a,x:(r4)+
        move    a0,x:(r4)+
        move    y1,a
        asl     #$2,a,a
        move    a,x0                    ; bp
        move    x:(r4)+,a
        move    x:(r4)-,a0
        mac     y0,x0,a
        mac     y0,x0,a
        move    a,x:(r4)+
        move    a0,x:(r4)+
        asl     #$5,b,b                 ; x32
        move    b,x:(r0)+               ; out, limited, to both sides
        move    b,x:(r0)+
s09:
        nop
        rts

; ---------------------------------------------------------------------------------------------------
; s24: one envelope step (16 samples): rising a quarter while attack steps are left, else falling by y1.
; Uses a x0; keeps y1.
; ---------------------------------------------------------------------------------------------------
s24:
        move    x:(r7+$3c),a            ; armed by a trig while HDCR is not 0
        tst     a
        beq     >s26
        move    x:(r7+$15),a            ; the envelope still rising
        tst     a
        bne     >s30
        move    x:(r7+$10),a
        cmp     #>$2f16ac,a             ; or still above 1/e: within DCY's time constant
        bge     >s30
        clr     a
        move    a,x:(r7+$3c)            ; over: disarmed until the next trig
        bra     >s27
s30:
        move    #>$7fffff,a             ; the lows out
        bra     >s27
s26:
        clr     a                       ; the lows back
s27:
        move    x:(r7+$3b),x0
        sub     x0,a
        asr     #$2,a,a
        add     x0,a                    ; a quarter of the way a step (about 1.5 ms)
        cmp     #>$001000,a
        bge     >s28
        clr     a                       ; let go: the tick filter rests
s28:
        move    a,x:(r7+$3b)
        move    x:(r7+$15),a
        tst     a
        beq     s25
        sub     #>1,a
        move    a,x:(r7+$15)
        move    x:(r7+$10),a
        add     #>$200000,a
        move    a,x0                    ; limited at the top
        move    x0,x:(r7+$10)
        rts
s25:
        move    x:(r7+$10),x0
        mpy     x0,y1,a
        move    a,x:(r7+$10)
        rts

; ---------------------------------------------------------------------------------------------------
; s20: a = a knob word (0..$7fffff), r5 + n5 -> a 33-word law of the P table -> a = T[i] + f (T[i+1] - T[i]),
; i = bits 22-18, f = bits 17-8. Uses x0 x1 y0 y1 b n5; r5 moves.
; ---------------------------------------------------------------------------------------------------
s20:
        move    (r5)+n5
        and     #>$7fff00,a
        move    a1,x1
        move    x1,a
        asr     #$12,a,a
        move    a1,n5
        move    x1,a
        and     #>$03ff00,a
        asl     #$5,a,a
        move    a1,x0
        move    (r5)+n5
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a
        rts

; ---------------------------------------------------------------------------------------------------
; s21: g/4 at r7+$13, k/8 at r7+$14 -> (k+g)/8, c2 = 1/(1 + g (g + k)), g/4 at x:(r2)+.
; D/64 = 1/64 + (g/4)^2/4 + (g/4)(k/8)/2, c2 = (1/64) / (D/64). Uses a b x0 x1 y0 y1.
; ---------------------------------------------------------------------------------------------------
s21:
        move    x:(r7+$13),x0
        mpy     x0,x0,a
        asr     #$2,a,a
        move    x:(r7+$14),y1
        mpy     x0,y1,b
        asr     #$1,b,b
        add     b,a
        add     #>$020000,a
        move    a,x0                    ; D / 64
        move    #>$020000,a
        andi    #$fe,ccr
        do      #$18,>s22               ; do, not rep: stock never holds interrupts off
        div     x0,a
s22:
        move    a0,y0                   ; c2
        move    x:(r7+$13),a
        asr     #$1,a,a
        move    x:(r7+$14),x1
        add     x1,a
        move    a,x:(r2)+               ; (k + g) / 8
        move    y0,x:(r2)+              ; c2
        move    x:(r7+$13),x0
        move    x0,x:(r2)+              ; g / 4
        rts
