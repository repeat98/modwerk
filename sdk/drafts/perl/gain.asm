; SPDX-License-Identifier: MIT
; One 16-frame interleaved stereo block. Linear addressing required.
; r0 points at PCM, r1 at 16 negative Q1.23 gain words (unity = -1).
; Clobbers r0, r1, x1, y0, a and loop hardware. Caller owns all buffers.
        do      #<16,>done
        move    x:(r1)+,y0
        move    x:(r0),x1
        mpy     -x1,y0,a
        move    a,x:(r0)+
        move    x:(r0),x1
        mpy     -x1,y0,a
        move    a,x:(r0)+
done:
        rts
