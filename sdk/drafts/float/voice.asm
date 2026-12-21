; FLOAT DSP56300 source kernel, 16 frames a call. r4 = the source record.
; Memory from @STATE@, all X: four 8-word voices (phase 1, phase 2, band, low, gain, step),
; +$20 noise, +$22 the high-pass (share, two states), +$28 a 16-word scratch block, +$40 the expanded parameters, then for each
; oscillator at its weights +$24: the width d of a wave's upper half, 1/16d and 1/16(1-d).
; Record words 8..51, 16 bits each: for both oscillators width, saw, offset saw, triangle and
; sine weights (oscillator 2's width is always half; its place carries the high-pass), then noise and what centres a narrowed wave. Then per voice the two phase steps (high, low), filter
; g, a = 1/(1+g(g+k)), (g+k)/4 and the gain at the end of this block.
        lua     (r4+$8),r6
        move    #>@STATE@+$40,r1
        do      #<$c,fa01
        move    x:(r6)+,a
        asl     #$8,a,a
        move    a1,x:(r1)+
fa01:
        do      #<$4,fa04
        do      #<$2,fa02
        move    x:(r6)+,a
        asl     #$10,a,a
        move    a1,x0
        move    x:(r6)+,a
        and     #>$ffff,a
        or      x0,a
        move    a1,x:(r1)+
fa02:
        do      #<$4,fa03
        move    x:(r6)+,a
        asl     #$8,a,a
        move    a1,x:(r1)+
fa03:
        nop
fa04:
        move    #>@STATE@+$40,r4
        move    x:(r4),a
        move    #>$800000,x0
        cmp     x0,a
        beq     fa10
        bsr     fg01
fa10:
        move    #>@STATE@+$45,r4
        move    x:(r4),a
        move    a,x:>@STATE@+$22
        move    #>$800000,x0
        move    x0,x:(r4)
        move    #>@STATE@+$70,r1
        move    #>$04a71e,x0
        move    x0,x:(r1)+
        move    #>$d6d4d4,x0
        move    x0,x:(r1)+
        move    #>$6484b6,x0
        move    x0,x:(r1)+
        clr     a
        move    #$0,r0
        do      #<$20,fa05
        move    a,x:(r0)+
fa05:
        move    #>@STATE@,r5
        move    #>@STATE@+$4c,r6
        do      #<$4,fa09
        move    x:(r6+$5),a
        move    x:(r5+$4),b
        sub     b,a
        asr     #$4,a,a
        move    a,x:(r5+$5)
        move    x:(r6+$5),a
        tst     b
        bne     fa06
        tst     a
        bne     fa0a
        move    a,x:(r5+$2)
        move    a,x:(r5+$3)
        bra     fa08
; A silent voice starts its waves where they cross zero, so no note starts with a click.
fa0a:
        move    #>@STATE@+$40,r4
        bsr     fg02
        move    a1,x:(r5)
        move    #>@STATE@+$45,r4
        bsr     fg02
        move    a1,x:(r5+$1)
fa06:
        move    x:>@STATE@+$4b,a
        move    #>@STATE@+$28,r0
        do      #<$10,fa07
        move    a,x:(r0)+
fa07:
        move    #>@STATE@+$40,r4
        move    x:(r6),x1
        move    x:(r5),a
        bsr     fb01
        move    a1,x:(r5)
        move    #>@STATE@+$45,r4
        move    x:(r6+$1),x1
        move    x:(r5+$1),a
        bsr     fb01
        move    a1,x:(r5+$1)
        bsr     fe01
        bsr     ff01
fa08:
        lua     (r5+$8),r5
        lua     (r6+$6),r6
        nop
fa09:
        nop
; High-pass over the voices' sum, two one-pole stages of 6 dB. Off at 0 and once no voice sounds, its state
; then empty: rounding would hold a last trace of the sound in it for good.
fj01:
        move    x:>@STATE@+$4,a
        move    x:>@STATE@+$c,x0
        or      x0,a
        move    x:>@STATE@+$14,x0
        or      x0,a
        move    x:>@STATE@+$1c,x0
        or      x0,a
        clr     b
        tst     a
        beq     fj03
        move    x:>@STATE@+$22,a
        tst     a
        beq     fj03
        move    a,y1
        move    x:>@STATE@+$23,x1
        move    x:>@STATE@+$24,y0
        move    #$0,r1
        do      #<$10,fj02
        move    x:(r1),a
        sub     x1,a
        move    x1,b
        move    a,x0
        mac     x0,y1,b
        move    b,x1
        sub     y0,a
        move    y0,b
        move    a,x0
        mac     x0,y1,b
        move    b,y0
        move    a,x:(r1)+
        move    a,x:(r1)+
fj02:
        nop
        move    x1,x:>@STATE@+$23
        move    y0,x:>@STATE@+$24
        rts
fj03:
        move    b,x:>@STATE@+$23
        move    b,x:>@STATE@+$24
        rts
; The slopes for one oscillator's width.
fg01:
        move    x:(r4),a
        lsr     a
        move    a1,x0
        move    x0,x:(r4+$24)
        move    #>$080000,a
        bsr     fh01
        move    a0,x1
        move    x1,x:(r4+$25)
        move    #>$7fffff,a
        sub     x0,a
        move    a,x0
        move    #>$080000,a
        bsr     fh01
        move    a0,x1
        move    x1,x:(r4+$26)
        rts
; The phase one oscillator starts at: 0 for a saw, -d for a sine or triangle.
fg02:
        move    x:(r4+$3),a
        move    x:(r4+$4),x0
        or      x0,a
        tst     a
        beq     fg03
        move    x:(r4),a
        lsr     a
        move    a1,x0
        clr     a
        sub     x0,a
fg03:
        rts
; One oscillator into the scratch block. a = phase, x1 = step, r4 = its weights. Returns a.
fb01:
        move    a1,x:>@STATE@+$21
        move    x:(r4+$2),b
        tst     b
        beq     fb02
        move    b,y1
        move    x:(r4),x0
        add     x0,a
        move    a1,x0
        move    x0,a
        bsr     fc01
fb02:
        move    x:(r4+$3),a
        move    x:(r4+$4),x0
        or      x0,a
        tst     a
        beq     fb03
        bsr     fd01
fb03:
        move    x:(r4+$1),b
        tst     b
        bne     fb04
        move    x1,a
        asl     #$4,a,a
        move    x:>@STATE@+$21,x0
        add     x0,a
        rts
fb04:
        move    b,y1
        move    x:>@STATE@+$21,x0
        move    x0,a
; Saw of weight y1. A wrap inside the sample takes the average of both sides, which needs one
; division and only there: the box-filtered edge keeps aliasing down.
; The assembler writes a wrong displacement for bec and bes, so the wrap test is a compare.
; It also turns mpy x0,y0 and mac y0,y1 into the unsigned opcode: write y0,x0 and y1,y0.
fc01:
        move    #>@STATE@+$28,r0
        do      #<$10,fc05
        add     x1,a
        move    a1,x0
        move    x0,b
        cmp     a,b
        beq     fc04
        sub     #>$800000,b
        bsr     fh02
        move    b0,b
        asl     b
        neg     b
        add     #>$7fffff,b
        move    a1,y0
        move    b,x0
        move    y0,a
fc04:
        move    x:(r0),b
        mac     x0,y1,b
        move    b,x:(r0)+
fc05:
        nop
        rts
; Triangle and sine from the same phase, the upper half of the wave d wide.
; Split triangle-only (r4+$4 == 0) from sine, and fast-path 50% width ($800000, always true on Osc 2).
fd01:
        move    #>@STATE@+$28,r0
        move    x:>@STATE@+$21,x0
        move    x0,a
        move    x:(r4+$4),b
        tst     b
        bne     fd10
        move    x:(r4+$3),y0
        move    x:(r4),b
        move    #>$800000,x0
        cmp     x0,b
        beq     fd06
        do      #<$10,fd05
        add     x1,a
        move    a1,b
        move    b,a
        abs     b
        neg     b
        move    x:(r4+$24),y1
        add     y1,b
        move    b,x0
        move    x:(r4+$25),y1
        tst     b
        bpl     fd04
        move    x:(r4+$26),y1
fd04:
        mpy     x0,y1,b         x:(r0),y1
        asl     #$4,b,b
        move    b,x0
        move    y1,b
        mac     y0,x0,b
        move    b,x:(r0)+
fd05:
        nop
        rts
fd06:
        do      #<$10,fd07
        add     x1,a
        move    a1,b
        move    b,a
        abs     b
        neg     b
        add     #>$400000,b
        asl     b               x:(r0),y1
        move    b,x0
        move    y1,b
        mac     y0,x0,b
        move    b,x:(r0)+
fd07:
        nop
        rts
fd10:
        move    x:(r4+$4),x0
        move    x0,x:>@STATE@+$73
        move    #>@STATE@+$70,r1
        move    x:(r4),b
        move    #>$800000,x0
        cmp     x0,b
        beq     fd20
        lua     (r4+$24),r4
        do      #<$10,fd02
        add     x1,a
        move    a1,b
        move    b,a
        abs     b
        neg     b               x:(r4)+,y1
        add     y1,b
        move    b,x0
        move    x:(r4)+,y1
        tst     b
        bpl     fd03
        move    x:(r4),y1
fd03:
        mpy     x0,y1,b
        asl     #$4,b,b
        move    b,x0
        mpy     x0,x0,b         x:(r1)+,y1
        move    b,y0
        move    x:(r1)+,b
        mac     y1,y0,b
        move    b,y1
        move    x:(r1)+,b
        mac     y1,y0,b
        move    b,y1
        mpy     x0,y1,b         x:(r1),y1
        asl     b               x:(r0),y0
        move    b,x0
        move    y0,b
        mac     x0,y1,b
        move    b,x:(r0)+
        lua     (r4-$2),r4
        lua     (r1-$3),r1
fd02:
        lua     (r4-$24),r4
        rts
fd20:
        do      #<$10,fd21
        add     x1,a
        move    a1,b
        move    b,a
        abs     b
        neg     b
        add     #>$400000,b
        asl     b
        move    b,x0
        mpy     x0,x0,b         x:(r1)+,y1
        move    b,y0
        move    x:(r1)+,b
        mac     y1,y0,b
        move    b,y1
        move    x:(r1)+,b
        mac     y1,y0,b
        move    b,y1
        mpy     x0,y1,b         x:(r1),y1
        asl     b               x:(r0),y0
        move    b,x0
        move    y0,b
        mac     x0,y1,b
        move    b,x:(r0)+
        lua     (r1-$3),r1
fd21:
        nop
        rts
; White noise, shared by the voices. Skipped at level 0.
fe01:
        move    x:>@STATE@+$4a,y1
        move    y1,a
        tst     a
        beq     fe03
        move    #>@STATE@+$28,r0
        move    x:>@STATE@+$20,x0
        move    #>$19660d,x1
        do      #<$10,fe02
        mpy     x1,x0,a
        asr     a
        move    a0,x0
        move    x:(r0),b
        mac     x0,y1,b
        move    b,x:(r0)+
fe02:
        move    x0,x:>@STATE@+$20
fe03:
        rts
; Trapezoidal state-variable low-pass, then the ramped gain, added to both outputs.
; r4 walks r6+$4 (h) -> r6+$3 (d) -> r6+$2 (g) -> r6+$4 via parallel moves (0 extra cycles).
ff01:
        move    #>@STATE@+$28,r0
        move    #$0,r1
        lua     (r6+$4),r4
        move    x:(r5+$2),y0
        move    x:(r5+$3),x1
        move    x:(r5+$5),a
        tst     a
        beq     ff03
        do      #<$10,ff02
        move    x:(r0)+,a
        sub     x1,a            x:(r4)-,x0
        mpy     y0,x0,b
        asl     #$2,b,b
        sub     b,a             x:(r4)-,y1
        move    a,x0
        mpy     x0,y1,a         x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,a
        move    y0,b
        add     a,b
        add     b,a
        move    a,y0
        move    b,x0
        mpy     x0,y1,a
        move    x1,b
        add     a,b
        add     b,a             x:(r4)+,y1
        move    a,x1
        move    b,x0
        move    x:(r5+$4),b
        move    x:(r5+$5),a
        add     a,b
        move    b,x:(r5+$4)
        move    b,y1
        move    x:(r1),a
        mac     x0,y1,a
        move    a,x:(r1)+
        move    a,x:(r1)+
ff02:
        move    y0,x:(r5+$2)
        move    x1,x:(r5+$3)
        move    x:(r6+$5),a
        move    a,x:(r5+$4)
        rts
ff03:
        do      #<$10,ff04
        move    x:(r0)+,a
        sub     x1,a            x:(r4)-,x0
        mpy     y0,x0,b
        asl     #$2,b,b
        sub     b,a             x:(r4)-,y1
        move    a,x0
        mpy     x0,y1,a         x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,a
        move    y0,b
        add     a,b
        add     b,a
        move    a,y0
        move    b,x0
        mpy     x0,y1,a
        move    x1,b
        add     a,b
        add     b,a             x:(r4)+,y1
        move    a,x1
        move    b,x0
        move    x:(r5+$4),y1
        move    x:(r1),a
        mac     x0,y1,a
        move    a,x:(r1)+
        move    a,x:(r1)+
ff04:
        move    y0,x:(r5+$2)
        move    x1,x:(r5+$3)
        rts
; The 24 steps of a division, written out: a rep cannot be interrupted, and on the unit that holds up the ColdFire's
; transfers to this chip, which tears the sound (docs/OCTATRACK_HARDWARE_TRAPS.md). verify_native.py refuses a rep.
fh01:
        andi    #$fe,ccr
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        div     x0,a
        rts
fh02:
        andi    #$fe,ccr
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        div     x1,b
        rts
