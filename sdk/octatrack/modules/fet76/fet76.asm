; ---------------------------------------------------------------------------
; FET76 -- a feedback FET limiting amplifier modelled on a 1967 studio unit,
; a per-track insert.
;
; octabam's generate_asm.py wrote this from fet76.tmpl.asm and manifest.py's
; CONSTQ (upstream/modules/fet76/). Modwerk keeps the generated file and edits
; it directly; verify.py holds it bit for bit to fet76_ref.fixed(), which
; reads the same constants from manifest.py.
;
; Insert contract: frames in place at x:(r0)/x:(r0+n0), knobs from r6,
; state in this instance's r7 block. No buffer, nothing outside r7.
;
; ---- the circuit (its manual; upstream/modules/fet76/README.md) ---------------------
;   a    = x GIN / 32              INPUT into the fixed threshold (/32: headroom)
;   A    = max(|aL|, |aR|)         CR2/CR3, the stereo link
;   uA  -= (uA - uB) KXA           C27 shares its charge with C22 through Rx,
;   uB  += (uA - uB) KXB - uB kr   C22 lets go through R56 + R57 (RELEASE)
;   charge when  A G0 - YT > uA/(4S)        (the diode: S |y| - T > u, y = A G)
;     w   = ka S A G0^2,  lam = w / (1 + w)   (the loop closed in the sample,
;     u'  = (1-lam)((1-ka) uA - ka T) + lam (1 + 2 uA)      linearised at G0)
;     u'  = min(u', (1-ka) uA + ka EMAX), max(u', uA)
;   G    = 1 / (1 + uA)            the FET in the divider with R5
;   v    = a G + DZ a^2 (DC-free)  the FET's square-law residue, DZ ~ eps u G^3
;   z    = v GOUT 32, f = z - 0.02 z^3        OUTPUT, the class-A stage
;   out  = dry + MIX (f - dry)
; u is kept as u/8 (uA8, uB8), G as G/2 (g2).
;
; ---- r7 slots ---------------------------------------------------------------
; persistent: $10 uB8  $11 uA8  $12 g2 (G/2, 0.5 at init)  $13 DC L  $14 DC R
; what the sample loop reads, in its order (c: written once, in init; the
; rest per block): $15 GIN normf count  $16 GIN mantissa  $17 1 - KXA (c)
;   $18 KXA (c)  $19 KXB (c)  $1a 1 - KXB - kr  $1b 1 - ka  $1c ka
;   $1d EMAX/8 (c)  $1e (T + EMAX)/64  $1f SW  $20 1/16 (c)  $21 IS4  $22 YT  $23 1/8 (c)
;   $24 eps  $25 KDC (c)  $26 1 - KDC (c)  $27 GOUT mantissa  $28 GOUT count
;   $29 2^(bits past 7) / 32  $2a 0.02 (c)  $2b MIX
; per sample scratch: $2c aR  $2d aL  $2e yG  $2f the rail
; per block scratch: $30 f76_exp's count  $31 ALL's attack shift  $32 ALL flag
;
; Every mpy and mac is one of the signed encodings (verify.py: no mpysu).
; Every Tcc reads the cmp directly above it with only moves between.
; ---------------------------------------------------------------------------

init:
        clr     a
        move    #$40,x0
        move    a,x:(r7+$10)
        move    a,x:(r7+$11)
        move    a,x:(r7+$13)
        move    a,x:(r7+$14)
        move    x0,x:(r7+$12)            ; G = 1
        move    #>$7f66d7,x0
        move    x0,x:(r7+$17)            ; xKXA
        move    #>$009929,x0
        move    x0,x:(r7+$18)            ; KXA
        move    #>$000f59,x0
        move    x0,x:(r7+$19)            ; KXB
        move    #$60,x0
        move    x0,x:(r7+$1d)            ; c75
        move    #$08,x0
        move    x0,x:(r7+$20)            ; c16
        move    #$10,x0
        move    x0,x:(r7+$23)            ; c8
        move    #>$002554,x0
        move    x0,x:(r7+$25)            ; KDC
        move    #>$7fdaac,x0
        move    x0,x:(r7+$26)            ; xKDC
        move    #>$028f5c,x0
        move    x0,x:(r7+$2a)            ; C002
        rts

proc:
        move    #>$ffffff,x0
        move    x0,m5
        move    x0,m1
        move    x0,m2
        move    x0,m3
        move    #>$fab1e0,r4            ; the P table: EXP, KA, KR, BTN, EPS
; ===========================================================================
; PER BLOCK
; ===========================================================================
; ---- INPT: GIN/32 = 2^g, g = (w - 1/2) GK - 5/32 --------------------------------
        move    x:(r6+$0),a
        and     #>$7fffff,a
        sub     #>$400000,a
        move    a,x0
        move    #>$282d51,y1
        mpy     x0,y1,a
        add     #>$ec0000,a
        bsr     f76_exp
        move    y1,x:(r7+$16)
        move    b1,x:(r7+$15)
; ---- OUTP: 32 GOUT = 2^g, g = (w - 1/2) GK + 5/32 -------------------------------
        move    x:(r6+$1),a
        and     #>$7fffff,a
        sub     #>$400000,a
        move    a,x0
        move    #>$282d51,y1
        mpy     x0,y1,a
        add     #>$140000,a
        bsr     f76_exp
        move    y1,x:(r7+$27)
        move    b1,a                    ; the count: split it, so no single normf
        move    #>$fffff9,x0            ; shifts left by more than 7 (the 8 guard
        cmp     x0,a                    ; bits): c1 = max(c, -7), c2 = c - c1
        tlt     x0,a
        move    a1,x:(r7+$28)           ; c1
        move    a,x0
        sub     x0,b                    ; c2 (0 .. -4)
        move    #$04,a
        normf   b1,a
        move    a1,x:(r7+$29)           ; 2^-c2 / 32
; ---- RATI: the button's row (5 values; above 4 = ALL) ---------------------------
        move    x:(r6+$4),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$000004,x0
        cmp     x0,a
        tgt     x0,a                    ; above 4: ALL
        asl     #$3,a,a                 ; x8 words a row
        add     #>$000063,a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5)+,x0
        move    x0,x:(r7+$22)           ; YT
        move    p:(r5)+,x0
        move    x0,x:(r7+$21)           ; IS4
        move    p:(r5)+,x0
        move    x0,x:(r7+$1f)           ; SW
        move    p:(r5)+,a
        add     #>$0c0000,a
        move    a,x:(r7+$1e)            ; (T + EMAX)/64
        move    p:(r5)+,x0
        move    x0,x:(r7+$31)           ; ABI's attack shift
        move    p:(r5)+,x0
        move    x0,x:(r7+$32)           ; ABI flag
; ---- ATK: ka from the table; 0 = OFF (the threshold out of reach) --------------
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    x:(r7+$31),x0
        sub     x0,a                    ; ALL: three times slower
        move    #$01,x0                 ; (short immediate: bits 23-16)
        cmp     x0,a
        tlt     x0,a                    ; never below ATK 1
        move    #>$000021,y0
        bsr     f76_tab
        move    a,x:(r7+$1c)            ; ka
        move    a,x0
        move    #$80,b
        add     x0,b
        neg     b
        move    b,x:(r7+$1b)            ; 1 - ka
        move    x:(r6+$2),a
        and     #>$7f0000,a
        move    #>$7fffff,x0
        tst     a
        move    x:(r7+$22),a
        teq     x0,a                    ; OFF: YT out of reach
        move    a,x:(r7+$22)
; ---- REL: kr from the table ------------------------------------------------------
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    #>$000042,y0
        bsr     f76_tab
        move    a,x0
        move    #>$800f59,b
        add     x0,b
        neg     b
        move    b,x:(r7+$1a)            ; 1 - KXB - kr
; ---- REV (page 2, slot 6: x:(r6+$c)) and ALL: the FET's residue -------------------
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    #>$000001,x0
        clr     b
        tst     a
        tne     x0,b                    ; BLUE: 1
        move    x:(r7+$32),a
        asl     #$1,a,a                 ; ALL: 2
        add     a,b
        add     #>$00008b,b
        move    b1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5),x0
        move    x0,x:(r7+$24)           ; eps
; ---- MIX: value/128, 127 pinned to full scale ------------------------------------
        move    x:(r6+$5),a
        and     #>$7f0000,a
        move    #$7f,x0                 ; (short immediate: bits 23-16)
        cmp     x0,a
        move    #>$7fffff,x0
        teq     x0,a
        move    a1,x:(r7+$2b)
; ===========================================================================
; THE SAMPLE LOOP: r1 walks the constants, r2 the state, r3 aR aL yG rail
; ===========================================================================
        lua     (r7+$15),r1
        lua     (r7+$10),r2
        lua     (r7+$2c),r3
        move    #>$ffffea,n1            ; -22: from MIX back to the first constant
        move    #>$fffffe,n2
        move    x:(r1)+,y0              ; GIN's count
        move    x:(r1)+,y1              ; GIN
        do      n7,>f76_end
; ---- INPUT: a = x GIN/32, both channels; A = the larger --------------------------
        move    x:(r0)+,x1
        mpy     y1,x1,a x:(r0)-,x0
        normf   y0,a
        mpy     x0,y1,a a,x1            ; aL
        normf   y0,a
        tfr     x1,b    a,x0            ; aR
        tfr     x0,a    x0,x:(r3)+
        abs     b       x1,x:(r3)+
        abs     a       x:(r2)+,x0      ; uB
        max     a,b     x:(r2)+,y1      ; uA
; ---- C27 <-> C22, C22 released: uA (1 - KXA) + uB KXA, uB (1 - KXB - kr) + uA KXB --
        move    x:(r1)+,x1
        mpy     y1,x1,a x:(r1)+,x1
        mac     x1,x0,a x:(r1)+,x1
        mpy     y1,x1,b x:(r1)+,x1      b,y0    ; y0 = A
        mac     x1,x0,b a,y1            ; y1 = uA
        move    x:(r2)+n2,x0            ; G0/2
; ---- yG = A G0, P = (1 - ka) uA, the rail P + ka EMAX/8, ka A G0^2,
;      c0/32 = 2 (rail/8 - ka (T + EMAX)/64)
        mpy     y0,x0,a b,x:(r2)+       ; keep uB
        asl     a       x:(r1)+,x1
        mpy     y1,x1,b x:(r1)+,x1      a,y0    ; P; x1 = ka, y0 = yG
        mpy     y0,x0,a y0,x:(r3)+      ; keep yG
        asl     a       x:(r1)+,y0      ; EMAX/8
        mac     x1,y0,b x:(r1)+,x0      a,y0    ; the rail; x0 = (T + EMAX)/64
        mpy     x1,y0,a b,x:(r3)        ; keep the rail
        asr     #$3,b,b
        mac     -x1,x0,b x:(r1)+,x1     a,y0    ; x1 = SW, y0 = ka A G0^2
        asl     b
; ---- w/16384, lam = w/(1 + w) -------------------------------------------------------
        mpy     x1,y0,a b,x0            ; x0 = c0/32
        add     #>$000200,a             ; (1 + w)/16384
        clb     a,b
        normf   b1,a                    ; the divisor in [0.5, 1)
        mpy     x1,y0,a a,x1            ; w again
        normf   b1,a                    ; the dividend, by the same count
        tfr     y1,b    x:(r1)+,y0
        add     y0,b                    ; (1 + 2 uA)/16; clears C for the division
        move    #$0,a0
        do      #$18,>f76_dv1
        div     x1,a
f76_dv1:
; ---- u' = (1 - lam) c0 + lam (1 + 2 uA), in u/8 ---------------------------------
        tfr     x0,a    a0,y0           ; y0 = lam
        mac     -y0,x0,a b,x1
        asl     #$2,a,a
        mac     x1,y0,a x:(r3)-,b
        mac     x1,y0,a x:(r1)+,x1      ; u'/8; x1 = 1/(4S)
        cmp     b,a     x:(r3)-,y0
        tgt     b,a                     ; the rail
        mpy     y1,x1,b x:(r1)+,x1      ; uA/(32 S); x1 = YT
        add     x1,b
        cmp     y0,b    x:(r3)-,y0      ; the diode conducts when A G0 - YT > uA/(32 S)
        tge     y1,a
        cmp     y1,a    x:(r1)+,x1
        tlt     y1,a                    ; never below uA
; ---- aL^2, aR^2, G/2 = (1/16)/(1/8 + uA8) ---------------------------------------------
        mpy     y0,y0,b x:(r3)+,x0      a,y1    ; y1 = the new uA
        add     x1,a    b,x1            ; x1 = aL^2; clears C for the division (mpy keeps it)
        mpy     x0,x0,b a,x0            ; b = aR^2
        move    #$08,a
        do      #$18,>f76_dv2
        div     x0,a
f76_dv2:
        move    a0,x0                   ; g2
; ---- DZ/2 = 512 eps uA8 g2^3 ------------------------------------------------------
        mpy     x0,x0,a y1,x:(r2)+      ; keep uA
        move    a,y0
        mpy     y0,x0,a x0,x:(r2)+      ; keep g2
        move    a,y0
        mpy     y1,y0,a x:(r1)+,y1      ; y1 = eps
        move    a,y0
        mpy     y1,y0,a b,y1            ; y1 = aR^2
        asl     #$9,a,a
        move    a,y0                    ; DZ/2
; ---- the residue without its DC, the gain cell: L in a, R in b ----------------------
        mpy     x1,y0,a
        mpy     y1,y0,b x:(r1)+,y0      ; KDC
        asl     a
        asl     b       a,x1            ; e = DZ a^2
        mpy     x1,y0,a x:(r2)+,x0      b,y1
        mpy     y1,y0,b x:(r1)+,y0      ; 1 - KDC
        mac     y0,x0,a x:(r2)-,x0
        mac     y0,x0,b
        tfr     x1,a    a,x:(r2)+       a,y0    ; the new DC state
        sub     y0,a    x:(r3)-,x1      ; aL
        tfr     y1,b    b,x:(r2)+n2     b,y1
        sub     y1,b    x:(r2)+n2,x0    ; g2
        mac     x1,x0,a x:(r3),y1       ; aR
        mac     x1,x0,a
        mac     x0,y1,b
        mac     x0,y1,b x:(r1)+,x1      a,y0    ; v = a G + e - m; x1 = GOUT
; ---- OUTPUT and the class-A stage: from here L in b, R in a ----------------------------
        mpy     x1,y0,a x:(r1)+,y0
        normf   y0,a                    ; up to 7 bits, in the guard bits
        move    b,y1
        mpy     y1,x1,a a,x0            ; limited
        normf   y0,a
        move    x:(r1)+,y1              ; the rest, at most x 16 of a limited word
        mpy     x0,y1,b a,x1
        mpy     y1,x1,a
        asl     #$5,b,b
        asl     #$5,a,a
        move    b,x0                    ; z
        mpy     x0,x0,b a,y0
        mpy     y0,y0,a b,y1
        mpy     x0,y1,b a,y1
        mpy     y1,y0,a x:(r1)+,y1      ; z^3; y1 = 0.02
        tfr     x0,b    b,x1
        tfr     y0,a    a,x0
        mac     -y1,x1,b x:(r0)+,x1     ; f = z - 0.02 z^3, inside +-1; x1 = dry L
        mac     -x0,y1,a x:(r0)-,y0     ; dry R
; ---- MIX ----------------------------------------------------------------------------
        sub     x1,b    x:(r1)+n1,y1    ; y1 = MIX, r1 at the head again
        asr     b
        sub     y0,a
        asr     a       b,x0
        tfr     x1,b
        tfr     y0,a    a,x1
        mac     x0,y1,b
        mac     x0,y1,b
        mac     y1,x1,a x:(r1)+,y0      ; GIN's count
        mac     y1,x1,a b,x:(r0)+
        move    x:(r1)+,y1              ; GIN
        move    a,x:(r0)+
f76_end:
        nop
        rts

; ---------------------------------------------------------------------------
; f76_tab -- a = the P table at y0 + (a >> 18), interpolated by a's low 18 bits
; (a = a knob word, value << 16 | fraction). Uses x0 x1 y0 y1 b r5 n5.
; ---------------------------------------------------------------------------
f76_tab:
        move    a,x1
        asr     #$12,a,a                ; idx
        add     y0,a
        move    a1,n5
        move    x1,a
        and     #>$3ffff,a
        asl     #$5,a,a                 ; frac
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        move    p:(r5)+,y0              ; T[i]
        move    p:(r5),b                ; T[i+1]
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a
        rts

; ---------------------------------------------------------------------------
; f76_exp -- 2^g, g = a (gain bits / 32): y1 = the EXP mantissa 2^f/2,
; b1 = normf's count -(n + 1) (as in VCA160's VCA). Uses x0 x1 y0 b r5 n5.
; ---------------------------------------------------------------------------
f76_exp:
        move    a,x1                    ; g, limited
        move    x1,a
        asr     #$12,a,a                ; n
        move    a1,b
        add     #$1,b                    ; the 6-bit immediate (one word)
        neg     b                       ; -(n + 1)
        move    b1,x:(r7+$30)
        move    x1,a
        and     #>$3ffff,a              ; 32 g - n, as 18 bits
        move    a1,x1
        move    x1,a
        asr     #$d,a,a                 ; idx
        move    a1,n5
        move    x1,a
        and     #>$1fff,a
        asl     #$a,a,a                 ; frac
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a
        move    a,y1                    ; the mantissa, in [0.5, 1]
        move    x:(r7+$30),b
        rts
