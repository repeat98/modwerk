; SPDX-License-Identifier: MIT
; Autonomous VOL LINEAR. r0 addresses 16 interleaved frames; r3 addresses
; seven private X words: gain, step, remainder, length, error, left, sign.
; Gain is negative Q1.23. Only a command needs a new ramp record.
        do      #<16,>done
        move    x:(r3+5),a
        tst     a
        beq     apply
        sub     #>1,a
        move    a1,x:(r3+5)
        move    x:(r3+4),a
        move    x:(r3+2),x1
        add     x1,a
        move    x:(r3+3),x1
        cmp     x1,a
        blt     nocarry
        sub     x1,a
        move    x:(r3+6),x1
        bra     advance
nocarry:
        move    #0,x1
advance:
        move    a1,x:(r3+4)
        move    x:(r3),b
        add     x1,b
        move    x:(r3+1),x1
        add     x1,b
        move    b1,x:(r3)
apply:
        move    x:(r3),y0
        move    x:(r0),x1
        mpy     -x1,y0,a
        move    a,x:(r0)+
        move    x:(r0),x1
        mpy     -x1,y0,a
        move    a,x:(r0)+
done:
        rts
