; SPDX-License-Identifier: MIT
; r0 wet/output, r4 dry input, r1 pairs of negative Q1.23 dry/wet gains.
        do      #<16,>done
        move    x:(r1),y0
        move    x:(r4)+,x1
        mpy     -x1,y0,a
        move    x:(r0),x1
        move    x:(r1+1),y0
        mac     -x1,y0,a
        move    a,x:(r0)+
        move    x:(r1)+,y0
        move    x:(r4)+,x1
        mpy     -x1,y0,a
        move    x:(r0),x1
        move    x:(r1)+,y0
        mac     -x1,y0,a
        move    a,x:(r0)+
done:
        rts
