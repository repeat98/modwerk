        move    x:(r6+$5),a
        tst     a
        bne     colour
        move    x:(r6+$9),a
        cmp     #>$40,a
        bne     colour
        move    x:(r6+$a),a
        cmp     #>$40,a
        bne     colour
        move    x:(r6+$b),a
        cmp     #>$7f,a
        bne     colour
        move    x:(r5+@PAD@),b
        tst     b
        beq     dry
        move    x:(r5+@TIN@),a
        cmp     #>@DRYLIMIT@,a
        bge     colour
; @stage@
; The drive, pad and band controls share the small interpolation routine.
; Ramp the drive and pad by 1/4 of the remaining distance in 16 steps.
colour:
        move    x:(r6+$b),a
        cmp     #>$7f,a
        beq     bypass
        move    #>@T_LPF@,r1
        bsr     curve
        bra     cutoff
bypass:
        move    #>$7fffff,a
cutoff:
        move    a,x:(r5+@KLP@)
        move    x:(r6+$9),a
        move    #>@T_GLH@,r1
        bsr     curve
        move    a,x:(r5+@GL@)
        move    x:(r6+$a),a
        move    #>@T_GLH@,r1
        bsr     curve
        move    a,x:(r5+@GH@)
        move    x:(r6+$5),a
        move    #>@T_TIN@,r1
        bsr     curve
        lua     (r5+@DTIN@),r4
        bsr     ramp
        move    x:(r6+$5),a
        move    #>@T_PAD@,r1
        bsr     curve
        lua     (r5+@DPAD@),r4
        bsr     ramp
        move    x:(r6+$5),a
; With coupling off, discard the integrator instead of holding a DC
; offset indefinitely when only the LPF or one band remains in use.
        tst     a
        bne     enabled
        move    a,x:(r5+@HPH@)
        move    a,x:(r5+@HPL@)
enabled:
        asl     #$10,a,a
        move    #>$100000,x0
        cmp     x0,a
        tge     x0,a
        move    a,x0
        move    #>@KHP8@,y0
        mpy     y0,x0,a
        move    a,x:(r5+@KHP@)
        lua     (r0+$10),r1
        do      n7,mixed
        lua     (r5+@KLP@),r4
        move    x:(r1)+,x1
        move    x:(r4)+,y0
        move    x:(r4),x0
        tfr     x0,a
        mac     x1,y0,a
        mac     -y0,x0,a
        move    a,x:(r4)+
        move    a,x1
        move    x:(r4)+,y0
        move    x:(r4)+,b
        move    x:(r4)-,b0
        mac     x1,y0,b         b,y1
        mac     -y1,y0,b
        move    b,x:(r4)+
        move    b0,x:(r4)+
        move    b,y1
        sub     y1,a            x:(r4)+,b
        move    x:(r4),y0
        add     y0,b            a,x1
        move    b,x:(r4)+
; Compute the low and high corrections before the single nonlinear stage.
; A carries the broadband signal. B is scratch for the two crossover poles.
        move    x:(r4),x0
        tfr     x0,b            #>@KB@,y0
        mac     x1,y0,b
        mac     -y0,x0,b        #>@KM@,y0
        move    b,x:(r4)+
        move    b,y1
        sub     y1,a            x:(r4),x0
        tfr     x0,b            a,x1
        mac     x1,y0,b
        mac     -y0,x0,b
        move    b,x:(r4)+
        move    b,x0
        sub     x0,a            x:(r4)+,y0
        add     x0,a            a,x1
        add     y1,a
        asr     #$3,a,a
        mac     y1,y0,a         x:(r4)+,y0
        mac     x1,y0,a
        move    x:(r5+@TIN@),x0
        move    a,y1
        mpy     x0,y1,a
        asl     #$9,a,a
        move    a,x0
        mpy     x0,x0,a
        move    a,y0
        mpy     y0,y0,a
        move    a,y0
        mpy     y0,x0,a         #>@KSAT@,y0
        tfr     x0,a            a,y1
        mac     -y1,y0,a        x:(r4)+,b
        move    x:(r4),y0
        add     y0,b            a,x0
        move    b,x:(r4)
        move    b,y0
        mpy     y0,x0,a
        move    x:(r6+$6),b
        tst     b
        bne     gain
        asl     a
        move    a,x0
        move    #>@TRIM@,y0
        mpy     y0,x0,a
        bra     write
gain:
        asl     #$3,a,a
write:
        move    a,x:(r0)+
        move    a,x:(r0)+
mixed:
        rts
ramp:
        move    x:(r4+$1),x0
        move    x:(r5+@PAD@),b
        tst     b
        bne     smooth
        move    a,x:(r4+$1)
        clr     a
        bra     delta
smooth:
        sub     x0,a
        asr     #$6,a,a
delta:
        move    a,x:(r4)
        rts
