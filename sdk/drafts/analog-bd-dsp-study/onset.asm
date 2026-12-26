; Optional 808 audition. Keep the end of the last run as the starting
; point for a retrigger. x0 still carries the random value for this hit.
        move    x:(r5+@LAST@),y0
        move    y0,x:(r5+@FADE@)
; @save@
        move    a,x:(r5+@LEFT@)
        move    b,x:(r5+@POS@)
; @blend@
; Only the first 11 samples need processing. At sample 12 the incoming
; weight is exactly one. Leave all oscillator and TONE state untouched.
        move    x:(r5+@POS@),b
        cmp     #>$b,b
        bge     remember
        move    b1,n1
        move    #>@ONSET@,r1
        lua     (r1)+n1,r1
        move    r0,a
        move    x:(r5+@LEFT@),x1
        sub     x1,a
        move    a1,r4
        move    b,x0
        move    #>$b,a
        sub     x0,a
        cmp     x1,a
        tge     x1,a
        move    x:(r5+@FADE@),x0
        do      a1,blended
        move    x:(r1)+,y0
        move    x:(r4),x1
        tfr     x0,a
        mac     -y0,x0,a
        mac     x1,y0,a
        move    a,x:(r4)+
blended:
        move    x:(r0-$1),a
remember:
        move    a,x:(r5+@LAST@)
