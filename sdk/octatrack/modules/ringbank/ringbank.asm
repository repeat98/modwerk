; CYCLES_SEQUENTIAL_LOOPS
; ---------------------------------------------------------------------------
; RESONATOR -- 4-band Chamberlin SVF filter bank (FX1 station).
;
; S-4 RING style: wet = live input through four bandpasses. NOT a modal body.
;
; Per band (Chamberlin):
;   low  += f * band
;   high  = x - low - damp * band
;   band += f * high
;   y     = g_i * band
;
; P table (build rewrites the one table-base literal below), 99 words:
;   +0  F   33  Chamberlin f = 2*sin(pi*fc/fs), fc 40..4000
;   +33 DAMP 33  damp; squared spacing, index 0 = most resonant, 32 = widest
;   +66 SCAL 33 Q23 gain factors, 0 = mute, 127 = former SCAL 70
;
; Knobs: r6+0..3 = PIT1..PIT4, r6+4 = DECY, r6+5 = MIX
;        page 2: r6+$c/$d = GN1|GN2, GN3|GN4; r6+$e = SCAL|LIM
; REPLACE: out = lim(dry + MIX*(wet-dry)); MIX 127 forces wet only.
; wet = sum(g*band)*4. g = (GN/128)*SCAL_FACTOR*32.
; DECY high → low damp.
;
; LIM: shared current-block stereo peak limiter, one div outside sample DO.
; Ceiling = 0.75 - LIM*0.65/128 (LIM 0 bypass), near -2.5..-20 dBFS.
; Unity below ceiling, no makeup gain; approximately 63 ms block release.
; The second pass controls the first transient without nested DO/div.
; SCAL can overload the 24-bit band sum before this output limiter; LIM cannot
; undo distortion created earlier in the chain. RESONATOR's LIM reaches 0.1 FS.
;
; r7: $00 previous x L, $01..$08 L 4*(low,band), $09 previous x R, $0a..$11 R same,
;     $29 lim thresh (0 = off)  $2a lim level_s  $2b lim gain  $2e block peak  $2f block start
;     $30 damp  $31 SCAL Q23  $32..$39 4*(f,gain)
;
; CYCLES_FORWARD_BRANCHES -- LIM 0 skips the envelope/GR path after MIX
; ---------------------------------------------------------------------------

init:
        clr     a
        move    r7,r4
        move    #>$ffffff,m4
        do      #<$30,>rs_iz
        move    a,x:(r4)+
rs_iz:
        move    #>$7fffff,a
        move    a,x:(r7+$2b)            ; lim gain starts at unity
        rts

proc:
        move    #>$ffffff,x0            ; r1..r5 step linearly, whatever ran before
        move    x0,m1
        move    x0,m2
        move    x0,m3
        move    x0,m4
        move    x0,m5
        move    #>$fab1e0,r1
        lua     (r7+$30),r3
; MIX
        move    x:(r6+$5),a
        and     #>$7f0000,a
        move    #$7f,x1                 ; (short immediate: bits 23-16)
        cmp     x1,a
        move    #>$7fffff,x0
        teq     x0,a
        lua     (r1+$21),r1             ; the DAMP table; F is 33 before it, SCAL 33 behind
        move    a,n0
; DECY -> damp (high DECY = low damp index) + exc gain = 1 - u, 0 at DECY 127
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    a,y1
        move    x0,b
        sub     y1,b    x1,a
        sub     y1,a    r1,r5
        teq     a,b                     ; DECY 127: exc 0 (less dry feed into the BPs)
        move    b,n1
        bsr     rs_look
        move    a,n4
; SCAL
        move    x:(r6+$e),a
        and     #>$7f0000,a
        lua     (r1+$21),r5
        bsr     rs_look
        move    a,n2
; PIT1..4 -> f, GN1..4 -> kn/128, in turns
        move    r6,r4
        lua     (r6+$c),r2
        do      #<$2,>rs_fbd
        bsr     rs_pit
        move    x:(r2),a
        and     #>$7f0000,a
        move    a,x:(r3)+
        bsr     rs_pit
        move    x:(r2)+,a
        and     #>$00ff00,a
        asl     #$8,a,a
        move    a,x:(r3)+
rs_fbd:
; LIMIT_THRESHOLD
; samples. Held across the loop: n0 MIX, n1 the block's peak (signed), r2 exc, n2 SCAL's factor,
; n3 the step back over the coefficients, n4 damp, n5 0.02, r5 0.05, r1 the band sum.
        move    n1,r2
        move    #>$028f5c,n5
        move    #>$066666,r5
        move    #<$9,n3
        move    #<$0,n1
        lua     (r7+$32),r3
        lua     (r7+$1),r4
; LIMIT_PREPARE
        do      n7,>rs_sz
        do      #<$2,>rs_ch
; the drive: x while the previous sample is under 0.05 and this one over 0.02 (an edge), else exc*x
        move    x:(r0),x1
        move    r2,y0
        mpy     x1,y0,b r5,a            ; exc*x; 0.05
        move    x:-(r4),x0              ; previous x
        cmpm    x0,a    n5,a            ; 0.02
        tle     x1,a                    ; no edge: compare x with itself
        cmpm    x1,a    n4,y1           ; damp
        tlt     x1,b
        move    x1,x:(r4)+
        move    b,x1                    ; the drive
        move    #<$0,r1                 ; the sum
        move    x:(r3)+,y0
        move    x:(r4)+,a
; one Chamberlin band a pass. In: a = low, y0 = f, r4 -> band. The next pass's two reads
; fill this one's waits.
        do      #<$4,>rs_bl
        move    x:(r4)-,x0              ; band
        mac     y0,x0,a x1,b            ; low += f*band
        mac     -x0,y1,b                ; high = drive - damp*band ...
        move    a,x:(r4)+ a,y1
        sub     y1,b    x0,a            ; ... - low
        move    b,x0
        mac     y0,x0,a x:(r3)+,x0      ; band += f*high; the gain
        move    r1,b
        move    a,x:(r4)+ a,y0
        mpy     y0,x0,a n2,y0           ; band*GN/128; SCAL's factor
        move    a,x0
        mpy     y0,x0,a n4,y1           ; damp again
        asl     #$5,a,a                 ; x32
        add     a,b     x:(r3)+,y0      ; the next f
        move    x:(r4)+,a
        move    b,r1                    ; the sum, limited
rs_bl:
; dry + MIX*(wet - dry); MIX 127 ($7fffff) is the wet alone
        move    r1,a
        asl     a       (r3)-n3
        asl     a       x:(r0),x0
        move    a,y1                    ; wet
        tfr     y1,b    x0,a
        sub     x0,b    n0,y0
        move    b,x0
        mac     y0,x0,a #<$7f,b
        cmp     y0,b    n1,b            ; $7f0000 is under MIX at 127 alone; the peak
        tlt     y1,a
        maxm    a,b     a,x:(r0)+
        move    b,n1
rs_ch:
        lua     (r7+$1),r4
rs_sz:
        move    n1,a
        abs     a
        move    a,x:(r7+$2e)
; LIMIT_FINISH
rs_end:
        rts

; f of the next pit knob
rs_pit:
        move    x:(r4)+,a
        and     #>$7f0000,a
        lua     (r1-$21),r5
; a = knob<<16, r5 -> its table: the interpolated value, in a and x:(r3)+
rs_look:
        asr     #$12,a,a
        move    a1,n5                   ; knob >> 2
        move    a0,a                    ; the two bits left, as a fraction
        lsr     a
        move    a1,x0
        move    (r5)+n5
        move    p:(r5)+,y0
        move    p:(r5),b
        sub     y0,b
        tfr     y0,a
        move    b,y1
        mac     x0,y1,a
        move    a,x:(r3)+
        rts
