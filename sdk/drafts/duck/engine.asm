; DUCK. State X:(r7+0..6): live reduction Q22, previous phase, reduction
; at the last wrap, target depth, cycle position in percent Q16,
; last rate plus one (zero at rest), waiting for a new grid point.
init:
        clr     a
        move    a,x:(r7)
        move    a,x:(r7+1)
        move    a,x:(r7+2)
        move    a,x:(r7+5)
        move    a,x:(r7+6)
        rts
proc:
; The base owns the stream pointers. No assigned lane means dry.
        move    #>$ffffff,m4
        move    r7,a
        lsr     #8,a
        and     #>$f,a
        lsl     #2,a
        add     #>$7fb1,a
        move    a1,r4
        nop
        move    x:(r4),a
        tst     a
        beq     stopped
        move    x:>$207,x0
        add     x0,a
        move    a1,r4
        nop
        move    x:(r4),a
        and     #>$ffff,a
        move    a1,x0                  ; clear A2 after masking an unknown high byte
        move    x0,a
        move    #>$8000,x0
        cmp     x0,a
        bge     stopped
; Eight steps in Q15, folded to the selected duration.
        move    x:(r6+3),b
        lsr     #16,b
        move    x:(r7+5),x0
        add     #>1,b
        move    b1,x:(r7+5)
        cmp     x0,b
        beq     samegrid
        move    x0,b
        tst     b
        beq     samegrid
        move    b1,x:(r7+6)
        clr     b
        move    b,x:(r7+1)
samegrid:
        move    x:(r7+5),b
        sub     #>1,b
        move    #>2,x0
        cmp     x0,b
        bge     folded
        lsl     #1,a
        tst     b
        bne     folded
        lsl     #1,a
folded:
        and     #>$7fff,a
        move    x:(r7+6),b
        tst     b
        beq     normal
        move    #>1,x0                ; exactly on a new pulse
        cmp     x0,a
        blt     joined
        move    x:(r7+1),x0
        cmp     x0,a
        blt     joined
        move    a1,x:(r7+1)
        bra     recovered
joined:
        clr     b
        move    b,x:(r7+6)
normal:
        move    x:(r7+1),x0
        move    a1,x:(r7+1)
        cmp     x0,a
        bge     ascending
        move    x:(r7),y1
        move    y1,x:(r7+2)
ascending:
        lsl     #8,a
        move    a1,x0
        move    #>$640000,y1
        mpy     x0,y1,a
        move    a1,x:(r7+4)
; 100 percent corresponds to exactly 0x400000 reduction.
        move    x:(r6),a
        tst     a
        beq     recovered
        move    #>$640000,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        move    #>$51eb86,y1
        mpy     x0,y1,a
        move    a1,x:(r7+3)
        move    x:(r7+4),a
        move    x:(r6+1),x0
        cmp     x0,a
        blt     attack
        sub     x0,a
        move    x:(r6+2),x0
        cmp     x0,a
        bge     recovered
; u = elapsed / REL. Recovery reduction = depth * (1 - 3u^2 + 2u^3).
        andi    #$fe,ccr
        do      #24,>relquot
        div     x0,a
relquot:
        move    a0,x0
        move    a0,y1
        mpy     x0,y1,b
        move    b1,x0
        mac     -x0,y1,b
        asl     b
        add     x0,b
        move    b,x0
        move    x:(r7+3),y1
        move    y1,a
        mac     -x0,y1,a
        bra     ramp
attack:
        andi    #$fe,ccr
        do      #24,>atkquot
        div     x0,a
atkquot:
        move    a0,x0
        move    x:(r7+3),b
        move    x:(r7+2),a
        sub     a,b
        move    b1,y1
        move    y1,b                   ; discard sub-word residue even inside a split
        mac     x0,y1,a
        bra     ramp
stopped:
        clr     a
        move    a,x:(r7+1)
        move    a,x:(r7+2)
        move    a,x:(r7+5)
        move    a,x:(r7+6)
recovered:
        clr     a
ramp:
; Follow the block target continuously across trig splits. Limit abrupt
; changes to 1/64 of full scale per sample. Snap only the final 16 LSB.
        move    a,x1
        move    x:(r7),b
        do      n7,>stereo
        move    x1,a
        sub     b,a
        asr     #4,a,a
        move    #>$10000,x0
        cmp     x0,a
        tgt     x0,a
        move    #>$ff0000,x0
        cmp     x0,a
        tlt     x0,a
        add     a,b
        move    x1,a
        sub     b,a
        abs     a
        move    #>16,x0
        cmp     x0,a
        tlt     x1,b
        move    b1,y1
        move    y1,b                   ; discard sub-word residue even inside a split
        move    x:(r0),x0
        move    x0,a
        mac     -x0,y1,a
        mac     -x0,y1,a
        move    a,x:(r0)+
        move    x:(r0),x0
        move    x0,a
        mac     -x0,y1,a
        mac     -x0,y1,a
        move    a,x:(r0)+
stereo:
        nop
        move    b1,x:(r7)
        rts
