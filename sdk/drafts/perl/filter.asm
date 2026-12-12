; SPDX-License-Identifier: MIT
; One channel, 16 samples, stride n0. Five Q2.22 coefficients per block
; at r2: b0,b1,b2,-a1,-a2. All sample and state words are signed Q1.23.
; r3: x[n-1], x[n-2], y[n-1], y[n-2], positive quantization residual/2.
; Residual feedback before the final shift prevents DC truncation buildup.
        do      #<16,>done
        clr     a
        move    x:(r3+4),a0
        move    x:(r0),x1
        move    x:(r2),y0
        mac     x1,y0,a
        move    x:(r3+1),x1
        move    x:(r2+2),y0
        mac     x1,y0,a
        move    x:(r3),x1
        move    x1,x:(r3+1)
        move    x:(r2+1),y0
        mac     x1,y0,a
        move    x:(r0),x1
        move    x1,x:(r3)
        move    x:(r3+3),x1
        move    x:(r2+4),y0
        mac     x1,y0,a
        move    x:(r3+2),x1
        move    x1,x:(r3+3)
        move    x:(r2+3),y0
        mac     x1,y0,a
        asl     a
        move    a,x:(r0)+n0
        move    a,x:(r3+2)
        move    a0,b
        lsr     b
        move    b1,x:(r3+4)
done:
        rts
