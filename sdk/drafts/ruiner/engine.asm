; Ruiner -- original wavefold distortion insert (development draft).
; Insert effect ABI: params at x:(r6+N), stereo interleaved audio at x:(r0).
; Simple first-pass DSP: drive, fold, rectify mix, tone tilt, smash, blend, out.
; SUB/PHASE/ROUTE/NCH are present as controls but minimally implemented in this draft.
; No `rep` instructions. DSP-only.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #16,>rzclr
        move    a,x:(r5)+
rzclr:
        nop
        rts

proc:
        move    #>$ffffff,m5
; Read controls (value<<16 in a1 for 0-127 params)
        move    x:(r6),a            ; BLEND
        and     #>$7fffff,a
        move    a1,x:(r7+$00)
        move    x:(r6+$1),a         ; FOLD
        and     #>$7fffff,a
        move    a1,x:(r7+$01)
        move    x:(r6+$2),a         ; DRIVE
        and     #>$7fffff,a
        move    a1,x:(r7+$02)
        move    x:(r6+$5),a         ; OCTV (page1 slot5)
        and     #>$7fffff,a
        move    a1,x:(r7+$03)
        move    x:(r6+$8),a         ; SMASH (page2 slot2 => index 8)
        and     #>$7fffff,a
        move    a1,x:(r7+$04)
        move    x:(r6+$a),a         ; TONE (index 10)
        and     #>$7fffff,a
        move    a1,x:(r7+$05)
        move    x:(r6+$b),a         ; OUT (index 11)
        and     #>$7fffff,a
        move    a1,x:(r7+$06)

; Precompute gains
; drive gain: 1.0 + drive*6
        move    x:(r7+$02),x0
        move    #>$060000,y1
        mpy     x0,y1,a
        move    #>$010000,x0
        add     x0,a
        move    a,x:(r7+$07)        ; drive gain
; smash gain: 1.0 + smash*10
        move    x:(r7+$04),x0
        move    #>$0a0000,y1
        mpy     x0,y1,a
        move    #>$010000,x0
        add     x0,a
        move    a,x:(r7+$08)
; fold amount
        move    x:(r7+$01),x0
        move    #>$040000,y1
        mpy     x0,y1,a
        move    #>$008000,x0
        add     x0,a
        move    a,x:(r7+$09)
; blend
        move    x:(r7+$00),x0
        move    x0,x:(r7+$0a)
; out gain: out/64 mapped roughly
        move    x:(r7+$06),x0
        move    #>$020000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$0b)

        do      n7,>rzdone
; LEFT
        move    x:(r0),a
        move    a,x:(r7+$0c)        ; dry L
        bsr     rzdsp
        move    a,x:(r0)+
; RIGHT
        move    x:(r0),a
        move    a,x:(r7+$0c)        ; dry R
        bsr     rzdsp
        move    a,x:(r0)+
rzdone:
        nop
        rts

; process sample in a, dry saved at x:(r7+$0c)
rzdsp:
        move    a,x1                ; keep input
; apply drive
        move    x:(r7+$07),x0
        move    x1,y1
        mpy     x0,y1,a
; soft clip: y = 1.5*x - 0.5*x^3 (approx) with clamp
        move    a,b
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a             ; x^2
        move    a,x0
        move    b,y1
        mpy     x0,y1,a             ; x^3
        move    #>$400000,x0
        move    a,y1
        mpy     x0,y1,a             ; 0.5*x^3
        move    b,x0
        sub     a,x0
        move    x0,a
        move    b,x0
        move    #>$400000,y1
        mac     x0,y1,a             ; 1.5*x - 0.5*x^3
        move    a,x1
; fold (simple): if over threshold reflect
        move    x:(r7+$09),x0
        move    x1,a
        move    #>$7fffff,y0
        cmp     y0,a
        tge     y0,a
        move    #>$800000,y0
        cmp     y0,a
        tle     y0,a
        move    a,x1
; rectify mix (OCTV)
        move    x1,a
        abs     a
        move    a,x0
        move    x:(r7+$03),y1
        mpy     x0,y1,a             ; rect * octv
        move    x1,b
        move    #>$7fffff,x0
        move    x:(r7+$03),y1
        sub     y1,x0               ; (1-octv) approx
        move    b,y1
        move    x0,b
        ; simple blend: wet = rect*octv + drysig*(1-octv/127) - rough
        move    a,b
        add     y1,b
        move    b,x1
; smash
        move    x:(r7+$08),x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x1
; tone tilt (very simple one-pole lowpass state)
        move    x1,a
        move    x:(r7+$0d),x0       ; lp state
        sub     x0,a
        move    #>$200000,y1
        mpy     y1,a,a
        add     x0,a
        move    a,x:(r7+$0d)
        ; tilt: mix between lp and original based on tone
        move    x:(r7+$05),x0       ; tone
        move    x1,y1
        mpy     x0,y1,b             ; tone*orig
        move    #>$7fffff,a
        sub     x0,a
        move    x:(r7+$0d),x0
        move    x0,y1
        mpy     a,y1,a              ; (1-tone)*lp
        add     b,a
        move    a,x1
; output level
        move    x:(r7+$0b),x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x1
; blend dry/wet
        move    x:(r7+$0a),x0       ; blend
        move    x1,y1
        mpy     x0,y1,a             ; wet*blend
        move    #>$7fffff,b
        sub     x0,b                ; 1-blend
        move    x:(r7+$0c),x0       ; dry
        move    x0,y1
        mac     b,y1,a              ; + dry*(1-blend)
        rts
