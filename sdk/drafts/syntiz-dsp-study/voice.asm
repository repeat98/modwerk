; SPDX-License-Identifier: MIT
; SYNTIZ, independent DSP56300 source prototype, 16 stereo frames per call.
; r0 points at the 32 halfwords from bridge.c. r7 owns the track's X state.
; 00..0d: five oscillator and two sub phases (high 24, low byte << 16).
; 0e..11: emphasis, previous drive input and integral. 12: DC estimate.
; 13: allocated Y line, 14: write offset. 15..2f: scratch. 30..3f: mix.
init:
        move    #>$ffffff,m5
        move    r7,r5
        clr     a
        do      #$40,zeroed
        move    a,x:(r5)+
zeroed:
        nop
        move    x:>$213,r5
        move    x:(r5),r5
        move    r5,x:(r7+$13)
        do      #$400,empty
        move    a,y:(r5)+
empty:
        nop
        bra     >spread

proc:
        move    x:(r0+$03),a
        tst     a
        beq     started
        bsr     >spread
started:
        move    x:(r0+$01),a
        tst     a
        beq     >rest
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r7,r4
        lua     (r0+$08),r5
        lua     (r7+$30),r3
        clr     b
        do      n7,cleared
        move    b,x:(r3)+
cleared:
        nop
        cmp     #$04,a
        beq     >table
        cmp     #$05,a
        beq     >morph
        cmp     #$06,a
        beq     >choir
        cmp     #$03,a
        beq     >ensemble
; SAW and PULSE. Idle unison pairs keep their phase.
        move    #>$8000,n2
        move    #>0,n1
        cmp     #$02,a
        bne     base
        move    #>$4000,n2
        move    #>$8000,n1
        bsr     >offset
base:
        bsr     >osc
        move    x:(r0+$12),a
        tst     a
        beq     skipdetune
        move    x:(r0+$01),b
        cmp     #$02,b
        bne     inner
        asr     a
inner:
        move    a1,n2
        bsr     >osc
        bsr     >osc
        bra     outer
skipdetune:
        lua     (r5+$04),r5
        lua     (r4+$04),r4
outer:
        move    x:(r0+$13),a
        tst     a
        beq     >subs
        move    a1,n2
        bsr     >osc
        bsr     >osc
        bra     >subs

ensemble:
        bsr     >offset
        move    x:(r0+$13),n1
        move    x:(r0+$12),n2
        move    x:(r0+$05),a
        do      a,chord
        bsr     >osc
        nop
chord:
        nop
        bra     >subs

; CHOIR shares its cycle, note gain and chorus across the chord.
choir:
        move    x:(r0+$1c),a
        or      #>@BANK@,a
        move    a1,y0
        move    x:(r0+$12),n2
        move    x:(r0+$05),a
        do      a,singers
        bsr     >readincrement
        do      n7,cycle
        move    a1,b
        lsr     #$10,b
        or      y0,b
        move    b1,r1
        move    p:(r1),b
        jclr    #$f,a1,singlow
        lsr     #$c,b
singlow:
        and     #>$fff,b
        sub     #>2048,b
        move    b1,x0
        move    n2,y1
        mpy     x0,y1,b         x:(r3),y1
        asl     #$c,b,b
        add     y1,b            n3,x0
        add     x,a             b1,x:(r3)+
cycle:
        nop
        bsr     >storephase
        nop
singers:
        nop
        bra     >subs

; TABLE: nearest-neighbor cycles. Reset the slave on every master
; wrap even with SYNC disabled, so switching SYNC on is phase correct.
table:
        bsr     >readincrement
        move    a1,x:(r7+$18)
        move    a0,x:(r7+$19)
        move    x1,x:(r7+$1a)
        move    x0,x:(r7+$1b)
        lua     (r4+$02),r4
        bsr     >readincrement
        move    x1,y1
        move    x0,y0
        move    x:(r7+$1a),x1
        move    x:(r7+$1b),x0
        move    x:(r0+$14),b
        or      #>@BANK@,b
        move    b1,r1
        move    x:(r0+$15),b
        or      #>@BANK@,b
        move    b1,r2
        move    x:(r0+$12),b
        asl     #$8,b,b
        move    b1,n4
        move    x:(r0+$13),n5
        move    y1,x:(r7+$1c)
        do      n7,tbdone
        move    n5,b
        tst     b               a1,b
        bne     slave
        move    x:(r7+$18),b
slave:
        move    b1,x0
        lsr     #$10,b
        move    b1,n1
        move    b1,n2
        move    p:(r1+n1),b
        jclr    #$f,x0,talo
        lsr     #$c,b
talo:
        and     #>$fff,b
        move    b1,y1
        move    p:(r2+n2),b
        jclr    #$f,x0,tblo
        lsr     #$c,b
tblo:
        and     #>$fff,b
        move    b1,b
        sub     y1,b
        move    b1,x0
        move    y1,b
        move    n4,y1
        mac     x0,y1,b
        move    b1,b
        sub     #>2048,b
        asl     #$4,b,b
        move    b1,x:(r3)+
        move    x:(r7+$1c),y1
        move    x:(r7+$1b),x0
        move    x:(r7+$18),b
        move    x:(r7+$19),b0
        add     x,b
        move    b1,x:(r7+$18)
        move    b0,x:(r7+$19)
        move    b1,b
        cmp     x1,b
        bcs     syncwrap
        add     y,a
        bra     nowrap
syncwrap:
        clr     a
nowrap:
        nop
tbdone:
        nop
        bsr     >storephase
        move    x:(r7+$18),b
        move    b1,x:(r7)
        move    x:(r7+$19),b
        move    b1,x:(r7+$01)
        bra     >subs

; MORPH. Resolve the two lanes independently, preserving the previous
; pair at the same indices through a TIME transition. Resolution masks
; precede the full-range gain. With WID zero both phases start together.
morph:
        move    x:(r0+$13),a
        tst     a
        bne     separate
        move    x:(r7),a
        move    a1,x:(r7+$02)
        move    x:(r7+$01),a
        move    a1,x:(r7+$03)
separate:
; Skip both old cycle reads and the interpolation pass at steady state.
        move    x:(r0+$1c),a
        move    x:(r0+$1d),b
        add     b,a
        move    a1,x:(r7+$1d)
        move    x:(r0+$14),a
        or      #>@BANK@,a
        move    a1,r1
        move    x:(r0+$16),a
        or      #>@BANK@,a
        move    a1,r2
        move    x:(r0+$18),n4
        move    x:(r0+$19),n5
        bsr     >readincrement
        do      n7,firstlane
        move    a1,b
        lsr     #$10,b
        move    b1,n1
        move    b1,n2
        move    p:(r1+n1),b
        jclr    #$f,a1,mlow1
        lsr     #$c,b
mlow1:
        move    n4,y1
        and     y1,b
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,b
        asl     #$b,b,b
        sub     #>2048,b
        move    b1,x:(r3)
        move    x:(r7+$1d),b
        tst     b
        beq     firstnext
        move    p:(r2+n2),b
        jclr    #$f,a1,mlow2
        lsr     #$c,b
mlow2:
        move    n4,y1
        and     y1,b
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,b
        asl     #$b,b,b
        sub     #>2048,b
        move    b1,x:(r3-$10)
firstnext:
        move    n3,x0
        add     x,a             (r3)+
firstlane:
        nop
        bsr     >storephase
        move    x:(r0+$15),a
        or      #>@BANK@,a
        move    a1,r1
        move    x:(r0+$17),a
        or      #>@BANK@,a
        move    a1,r2
        move    x:(r0+$1a),n4
        move    x:(r0+$1b),n5
        move    x:(r0+$12),y0
        bsr     >readincrement
        do      n7,twolanes
        move    a1,b
        lsr     #$10,b
        move    b1,n1
        move    b1,n2
        move    p:(r1+n1),b
        jclr    #$f,a1,mlow3
        lsr     #$c,b
mlow3:
        move    n4,y1
        and     y1,b
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,b
        asl     #$b,b,b
        sub     #>2048,b
        move    x:(r3),y1
        sub     y1,b
        move    b1,x0
        move    y1,b
        move    y0,y1
        mpy     x0,y1,b         b1,y1
        asl     #$10,b,b
        add     y1,b
        move    x:(r7+$1d),x0
        move    b1,b
        asl     #$4,b,b
        move    b1,x:(r3)
        move    x0,b
        tst     b
        beq     skipold
        move    p:(r2+n2),b
        jclr    #$f,a1,mlow4
        lsr     #$c,b
mlow4:
        move    n4,y1
        and     y1,b
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,b
        asl     #$b,b,b
        sub     #>2048,b
        move    x:(r3-$10),y1
        sub     y1,b
        move    b1,x0
        move    y1,b
        move    y0,y1
        mpy     x0,y1,b         b1,y1
        asl     #$10,b,b
        add     y1,b
        move    b1,b
        asl     #$4,b,b
        move    b1,x:(r3-$10)
skipold:
        move    n3,x0
        add     x,a             (r3)+
twolanes:
        nop
        bsr     >storephase
        move    x:(r7+$1d),a
        tst     a
        beq     >finish
        move    x:(r0+$1c),a
        move    x:(r0+$1d),b
        asl     #$10,a,a
        add     b,a
        move    x:(r0+$1e),b
        asl     #$10,b,b
        move    x:(r0+$1f),x1
        add     x1,b
        move    b1,x1
        move    #>0,y0
        lua     (r7+$30),r3
        do      n7,xfaded
        asr     #$9,a,b
        move    b1,y1
        move    x:(r3-$10),b
        move    x:(r3),x0
        sub     x0,b
        move    b1,x0
        mpy     x0,y1,b         x:(r3),x0
        asl     #$8,b,b
        add     x0,b
        and     #>$fffff0,b
        sub     x1,a            b1,x:(r3)+
        tlt     y0,a
xfaded:
        nop
        bra     >finish

; An inaudible sub still advances. The sub increments are exact shifts
; of the root increment. Drop the low bit(s) before accumulating.
subs:
        lua     (r7+$0a),r4
        lua     (r0+$08),r5
        bsr     >readincrement
        move    x1,b
        move    x0,b0
        asr     b
        move    b1,x1
        move    b0,b
        and     #>$ff0000,b
        move    b1,x0
        move    x1,x:(r7+$15)
        move    x0,x:(r7+$16)
        move    x0,n3
        move    x:(r0+$06),b
        tst     b
        beq     skipone
        asr     b
        move    b1,n2
        move    #>$8000,n1
        move    #>$800000,y0
        bsr     >wavepass
        bra     sub2
skipone:
        bsr     >silent
sub2:
        move    x:(r7+$15),b
        move    x:(r7+$16),b0
        asr     b
        move    b1,x1
        move    b0,b
        and     #>$ff0000,b
        move    b1,x0
        bsr     >loadphase
        move    x:(r0+$07),b
        tst     b
        beq     skipsine
        asl     #$8,b,b
        move    b1,n2
; The original parabola and 0.225 correction. Factor x out of both
; quadratics and scale the sub gain once for a single MAC into the mix.
        do      n7,sinedone
        move    a1,b
        asr     #$8,b,b
        abs     b               b1,y1
        sub     #>32768,b
        move    b1,x0
        mpy     x0,y1,b
        asl     #$a,b,b
        move    b1,b
        neg     b
        abs     b               b1,y1
        sub     #>32768,b
        move    b1,x0
        mpy     x0,y1,b         y1,y0
        asl     #$8,b,b
        move    b1,y1
        move    y0,b
        move    #>1887488,x0
        mac     x0,y1,b         n2,x0
        move    b1,y1
        move    x:(r3),b
        mac     x0,y1,b         n3,x0
        add     x,a             b1,x:(r3)+
sinedone:
        nop
        bsr     >storephase
        bra     >finish
skipsine:
        bsr     >silent
        bra     >finish
silent:
        move    x1,b
        move    x0,b0
        asl     #$04,b,b
        add     b,a
        bra     >storephase

osc:
        bsr     >readincrement
wavepass:
; For upper notes, reuse one reciprocal per block instead of dividing
; at every saw edge. The scale leaves at least 16 significant bits.
        move    #>0,r2
        move    #>$20000,b
        cmp     x1,b
        bge     sparse
        andi    #$fe,ccr
        do      #$18,inverse
        div     x1,b
inverse:
        move    b0,b
        or      #$1,b
        move    b1,r2
sparse:
        move    n1,b
        tst     b
        bne     pulses
        do      n7,sawdone
        move    a1,b
        abs     b               a1,y1
        cmp     x1,b            y1,b
        bge     straight
        bsr     >edge
        bra     addsaw
straight:
        eor     #>$800000,b
addsaw:
        and     #>$ffff00,b
        move    b1,y1
        move    n2,x0
        move    x:(r3),b
        mac     x0,y1,b         n3,x0
        add     x,a             b1,x:(r3)+
sawdone:
        nop
        bra     >storephase

pulses:
; Fold the second edge's shape gain into its level once per voice.
        move    n2,y1
        move    n1,x0
        mpy     x0,y1,b         n3,x0
        asl     #$8,b,b
        move    b1,n5
        do      n7,pulsedone
        move    a1,b
        abs     b               a1,y1
        cmp     x1,b            y1,b
        bge     leading
        bsr     >edge
        bra     trailing
leading:
        eor     #>$800000,b
trailing:
        and     #>$ffff00,b
        move    b1,n4
        move    a1,b
        add     y0,b
        move    b1,b
        abs     b               b1,y1
        cmp     x1,b            y1,b
        bge     second
        bsr     >edge
        bra     addpair
second:
        eor     #>$800000,b
addpair:
        and     #>$ffff00,b
        move    b1,y1
        move    n5,x0
        move    x:(r3),b
        mac     -x0,y1,b        n2,x0
        move    n4,y1
        mac     x0,y1,b         n3,x0
        add     x,a             b1,x:(r3)+
pulsedone:
        nop
        bra     >storephase

; Signed distance from the wrap. At most two corrections per period. The Q15 residual is (1 - abs(distance)/increment)^2.
edge:
        move    r2,x0
        jclr    #$0,x0,slow
        move    b1,y1
        eor     #>$800000,b
        mpy     x0,y1,b         b1,r1
        asl     #$6,b,b
        abs     b
        add     #>$800000,b
        move    b1,x0
        move    b1,y1
        move    r1,b
        tst     b
        bpl     falling
        mac     x0,y1,b
        rts
falling:
        mac     -x0,y1,b
        rts
slow:
        move    b1,x:(r7+$17)
        abs     b
        andi    #$fe,ccr
        do      #$10,ratio
        div     x1,b
ratio:
        move    b0,b
        and     #>$7fff,b
        sub     #>$8000,b
        move    b1,x0
        move    b1,y1
        mpy     x0,y1,b
        asl     #$8,b,b
        move    b1,y1
        move    x:(r7+$17),b
        tst     b
        bmi     down
        eor     #>$800000,b
        move    b1,b
        asr     #$8,b,b
        add     y1,b
        asl     #$8,b,b
        rts
down:
        eor     #>$800000,b
        move    b1,b
        asr     #$8,b,b
        sub     y1,b
        asl     #$8,b,b
        rts

spread:
        clr     a
        move    a,x:(r7)
        move    a,x:(r7+$01)
        move    #>$249249,x0
        move    x0,x:(r7+$2)
        move    #>$240000,x0
        move    x0,x:(r7+$3)
        move    #>$492492,x0
        move    x0,x:(r7+$4)
        move    #>$480000,x0
        move    x0,x:(r7+$5)
        move    #>$6db6db,x0
        move    x0,x:(r7+$6)
        move    #>$6c0000,x0
        move    x0,x:(r7+$7)
        move    #>$924924,x0
        move    x0,x:(r7+$8)
        move    #>$900000,x0
        move    x0,x:(r7+$9)
        move    #>$400000,x0
        move    x0,x:(r7+$a)
        move    #>$0,x0
        move    x0,x:(r7+$b)
        move    #>$400000,x0
        move    x0,x:(r7+$c)
        move    #>$0,x0
        move    x0,x:(r7+$d)
        rts

; The second edge uses the top 24 bits of the offset.
offset:
        move    x:(r0+$14),a
        move    x:(r0+$15),b
        asl     #$8,a,a
        lsr     #$8,b
        add     b,a
        move    a1,y0
        rts

; Increment and phase in X and A. ADD X,A preserves all 32 phase bits.
readincrement:
        move    x:(r5)+,a
        move    x:(r5)+,b
        asl     #$8,a,a
        move    b1,x0
        lsr     #$8,b
        add     b,a             x0,b
        asl     #$10,b,b
        move    a1,x1
        move    b1,x0
loadphase:
        move    x0,n3
        move    x:(r4),a
        move    x:(r4+$01),a0
        lua     (r7+$30),r3
        rts

storephase:
        move    a1,x:(r4)+
        move    a0,x:(r4)+
        rts

; Factor the divided difference of F inside the knee. With x and z in
; Q13, y = 2(x+z) [1 - (2/27)(x*x+z*z)/2^26]. No division and no
; subtracting two nearly equal integrals. When a segment crosses the
; knee integrate both endpoints explicitly, preserving the flat tops.
finish:
        lua     (r7+$30),r3
        move    x:(r0+$04),n2
        move    x:(r7+$12),y0
        move    x:(r7+$0e),x1
        move    x:(r7+$0f),n1
        do      n7,saturated
        move    x:(r3),a
        asr     #$2,a,a
        move    a1,x0
        move    n2,y1
        mpy     x0,y1,a
        asl     #$14,a,a
        move    a,x0
        move    x0,a
        asr     #$8,a,a
        sub     x1,a            a1,b
        move    a1,x0
        move    #>2516480,y1
        mac     x0,y1,b         b1,x1
        move    b1,a
        move    n1,b
        move    a1,n1
        abs     a               a1,x0
        cmp     #>12288,a
        bgt     outside
        abs     b               b1,y1
        cmp     #>12288,b
        bgt     clipped
        move    x0,a
        add     y1,a            y1,b
        move    x0,y1
        mpy     x0,y1,b         b1,x0
        move    x0,y1
        mac     x0,y1,b
        asl     #$11,b,b
        move    b1,x0
        move    #>4971027,y1
        mpy     x0,y1,b
        asl     a               b1,x0
        move    a1,y1
        mac     -x0,y1,a
        bra     >dc
outside:
        move    b1,y1
        move    #>40000,b
        cmp     b,a
        ble     clipped
        move    x0,a
        tst     a               b1,x0
        bpl     highlimit
        move    #>-40000,x0
highlimit:
        move    x0,n1
clipped:
; When the entire segment lies on one plateau its mean is exact.
        move    x0,a
        cmp     #>12288,a
        blt     lowcheck
        move    y1,a
        cmp     #>12288,a
        bge     positive
        bra     crossing
lowcheck:
        cmp     #>-12288,a
        bgt     crossing
        move    y1,a
        cmp     #>-12288,a
        ble     negative
crossing:
        move    x0,a
        move    y1,b
        sub     b,a             x0,n4
        abs     a               a1,n5
        cmp     #$10,a
        bgt     knee
        jset    #$17,x0,negative
positive:
        move    #>32768,a
        bra     dc
negative:
        move    #>-32768,a
        bra     dc
knee:
        move    y1,a
        bsr     >primitive
        move    b1,x:(r7+$10)
        move    b0,x:(r7+$11)
        move    n4,a
        bsr     >primitive
        move    x:(r7+$10),a
        move    x:(r7+$11),a0
        sub     a,b             n5,a
        abs     a
        move    a1,x0
        move    b1,y1
        move    n5,a
        eor     y1,a
        abs     b               a1,n4
        andi    #$fe,ccr
        do      #$10,quotient
        div     x0,b
quotient:
        move    b0,a
        and     #>$7fff,a
        asl     a
        move    n4,x0
        jclr    #$17,x0,dc
        neg     a
dc:
        move    a1,a
        asl     #$8,a,a
        sub     y0,a            y0,b
        asr     #$a,a,b
        add     y0,b            a,x:(r3)+
        move    b1,y0
saturated:
        nop
        move    y0,x:(r7+$12)
        move    x1,x:(r7+$0e)
        move    n1,x:(r7+$0f)
        move    x:(r0+$01),a
        cmp     #$03,a
        beq     >chorus
        cmp     #$06,a
        beq     >chorus
stereo:
        lua     (r7+$30),r3
        do      n7,wrote
        move    x:(r3)+,a
        and     #>$ffff00,a
        move    a1,x:(r0)+
        move    a1,x:(r0)+
wrote:
        nop
        rts
rest:
        clr     a
        do      #$20,quiet
        move    a,x:(r0)+
quiet:
        nop
        rts

; The integral in Q24 shifted left by 12. Its linear section starts at
; 1.5. Scaling folds the Q14 output gain into the sixteen DIV steps.
primitive:
        abs     a
        cmp     #>12288,a
        bge     plateau
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,b
        asl     #$a,b,a
        asl     #$8,b,b
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a
        asl     #$d,a,a
        move    a1,x0
        move    #>9709,y1
        mpy     x0,y1,a
        asl     a
        sub     a,b
        rts
plateau:
        asr     #$1,a,b
        sub     #>2304,b
        rts

; A 1024-word line per track, two delays held across this block.
; Read each newer sample and its predecessor, then step forward by two.
chorus:
        move    x:(r7+$13),x0
        move    x:(r7+$14),a
        move    a1,b
        add     x0,a
        move    a1,r4
        move    x:(r0+$18),x1
        sub     x1,b
        and     #>$3ff,b
        add     x0,b
        move    b1,r1
        move    x:(r7+$14),b
        move    x:(r0+$1a),x1
        sub     x1,b
        and     #>$3ff,b
        add     x0,b
        move    b1,r2
        move    #>2,n1
        move    #>2,n2
        move    #>$3ff,m1
        move    #>$3ff,m2
        move    #>$3ff,m4
        lua     (r7+$30),r3
        move    x:(r0+$19),a
        asl     #$f,a,a
        move    a1,n3
        move    x:(r0+$1b),a
        asl     #$f,a,a
        move    a1,n4
        move    x:(r0+$16),a
        asl     #$8,a,a
        move    a1,x1
        move    x:(r0+$17),a
        asl     #$8,a,a
        move    a1,y0
        do      n7,blend
        move    y:(r1)-,y1
        move    y:(r1)+n1,a
        sub     y1,a            y1,b
        move    a1,x0
        move    n3,y1
        mac     x0,y1,b         y:(r2)-,y1
        move    y:(r2)+n2,a
        sub     y1,a            b1,b
        add     y1,b            a1,x0
        move    n4,y1
        mac     x0,y1,b         x:(r3)+,a
        asr     #$8,a,a
        move    a1,y:(r4)+
        move    b1,x0
        move    y0,y1
        mpy     x0,y1,b         a1,x0
        move    x1,y1
        mac     x0,y1,b
        move    b1,a
        asl     #$8,a,a
        move    a,x:(r0)+
        move    a,x:(r0)+
blend:
        nop
        move    r4,a
        and     #>$3ff,a
        move    a1,x:(r7+$14)
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m4
        rts
