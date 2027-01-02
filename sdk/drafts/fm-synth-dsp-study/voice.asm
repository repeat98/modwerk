; FM Synth source study for DSP56300, one track per call.
; r0 points at the synthetic control record and then receives dual mono.
; r7 points at four 12-word voice records followed by 16 mix words.
; Slot offsets 0..3 are the two Q32 phases (hi24, lo8 << 16).
; 4..6 hold the running index, feedback sample and Q4 gain.
; 7..10 hold the two Q32 increments, 11 the signed index step.

init:
        move    #>$ffffff,m5
        move    r7,r5
        clr     a
        do      #$30,zeroed
        move    a,x:(r5)+
zeroed:
        nop
        rts

proc:
; A zero header is a resting track. No phase or envelope runs at rest.
        move    x:(r0+$01),a
        tst     a
        beq     >rest
        move    #>$ffffff,m1
        move    #>$100,n1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        lua     (r7+$30),r3
        clr     a
        do      n7,cleared
        move    a,x:(r3)+
cleared:
        nop
        move    r7,r5
        lua     (r0+$04),r4
        move    x:(r0+$01),x0
        move    #>$ffffff,y0
        move    #>$4,a
        jclr    #$f,x0,voices
; Mono uses Q14 gain. Double it to match the chord multiply below.
        move    #>$fffffe,y0
        move    #>$1,a
voices:
        do      a,slotsdone
        move    x:(r4),a
        move    x:(r4+$01),b
        move    a1,x0
        add     b,a
        beq     >advance
        jclr    #$f,x0,warm
        clr     a
        move    a,x:(r5)
        move    a,x:(r5+$01)
        move    a,x:(r5+$02)
        move    a,x:(r5+$03)
        move    a,x:(r5+$04)
        move    a,x:(r5+$05)
        move    a,x:(r5+$06)
warm:
        move    x0,a
        and     #>$7fff,a
        asl     #$8,a,a
        move    b1,x0
        lsr     #$8,b
        add     b,a
        move    a1,x:(r5+$09)
        move    x0,b
        asl     #$10,b,b
        move    b1,x:(r5+$0a)
; ColdFire uses (carrier >> 8) * ratio_Q8, wrapping at 32 bits.
        move    a1,x0
        move    x:(r0+$01),a
        and     #>$1fff,a
        move    a1,y1
        mpy     x0,y1,b
        asl     #$f,b,b
        move    b1,x:(r5+$07)
        move    b0,x:(r5+$08)
        move    x:(r4+$03),a
        asl     #$8,a,a
        move    a1,a
        asr     #$8,a,a
        move    a1,x:(r5+$0b)
        move    x:(r5+$06),a
        asr     #$4,a,a
        move    x:(r4+$02),b
        sub     a,b
        move    b1,x1
        lua     (r5+$04),r2
        lua     (r7+$30),r3
        move    x:(r5+$05),x0
        do      n7,samplesdone

; n1 skips from each Q14 sine sample to its slope scaled by 128.
; Modulator phase offset is the previous interpolated sine times FDBK.
        move    x:(r0+$03),y1
        mpy     x0,y1,b         x:(r5),a
        asl     #$f,b,b
        move    x:(r5+$01),a0
        add     a,b
        move    b1,y1
        move    x:(r5+$07),b
        move    x:(r5+$08),b0
        add     b,a             y1,b
        move    a1,x:(r5)
        move    a0,x:(r5+$01)
        move    y1,a
        lsr     #$10,a
        or      #>@SINE@,a
        move    a1,r1
        and     #>$ffff,b
        move    b1,y1
        move    p:(r1)+n1,a
        move    p:(r1),x0
; Walk r2 through index, feedback and gain. Each ramp advances
; before the sample it controls. The parallel moves read the old values.
        mac     x0,y1,a         x:(r2),b
        move    x:(r5+$0b),y1
        add     y1,b            a1,x0
        move    b1,x:(r2)+
        move    b1,y1
        mpy     x0,y1,b         x0,x:(r2)+
        asl     #$f,b,b
        move    x:(r5+$02),a
        move    x:(r5+$03),a0
        add     a,b
        move    b1,y1
        move    x:(r5+$09),b
        move    x:(r5+$0a),b0
        add     b,a             y1,b
        move    a1,x:(r5+$02)
        move    a0,x:(r5+$03)
        move    y1,a
        lsr     #$10,a
        or      #>@SINE@,a
        move    a1,r1
        and     #>$ffff,b
        move    b1,y1
        move    p:(r1)+n1,a
        move    p:(r1),x0
        mac     x0,y1,a         x:(r2),b
        add     x1,b            a1,x0
        move    b1,x:(r2)-
        asr     #$4,b,b
        and     y0,b
        move    b1,y1
        mpy     x0,y1,a         x:(r3),b
        asl     #$e,a,a
        add     b,a             x:(r2)-,x0
        move    a1,x:(r3)+
samplesdone:
        nop
advance:
        lua     (r5+$0c),r5
        lua     (r4+$04),r4
        nop
slotsdone:
        nop

; Keep the module's source headroom. Quantize once after voice summing.
        lua     (r7+$30),r3
        do      n7,wrote
        move    x:(r3)+,a
        asr     a
        and     #>$ffff00,a
        move    a1,x:(r0)+
        move    a1,x:(r0)+
wrote:
        nop
        rts

rest:
        do      #$20,quiet
        move    a,x:(r0)+
quiet:
        nop
        rts
