; Analog BD, one native DSP56300 source call. r0 audio, r5 track state,
; r6 controls (12 bytes + trig offset or -1), n7 = 16. Both models have
; their own state, as in ab_glue. No Y memory or extra address registers.
; The voice writes one mono block. Only coloured hits visit the stereo desk.
; X:00..0c sweep and amplitude, 0d..19 attack, 1a..26 mixer, 27..2f
; controls and counters, 30..3c incoming record, 3d..3e last value and fade.
; Entry aliases match the released module. Both calls read TYPE at r6+6.

zq02:
zv02:
        move    #>@SEED@,x0
        bra     reset

; Both models retire below -96 dB. The initial counter is already saturated.
; A live block is split at the incoming trig. A is the length of each run.
zq01:
zv01:
        move    x:(r6+$c),a
        tst     a
        bge     active
        move    x:(r5+@PAD@),a
        tst     a
        beq     quiet
        move    x:(r5+@LEVEL@),a
        cmp     #>$80,a
        bge     active
        move    x:(r5+@AGE@),a
        cmp     #>$1000,a
        blt     active
        move    x:(r5+@RANDOM@),x0
        bsr     reset
quiet:
        clr     a
        do      #$20,asleep
        move    a,x:(r0)+
asleep:
        rts
active:
        lua     (r0+$10),r0
        move    x:(r6+$6),a
        tst     a
        bne     nineplay
        bsr     eightctl
        move    x:(r6+$c),a
        tst     a
        blt     whole
        bsr     render
        bra     fire
; A new accent must not scale the previous kick's tail before the trig.
; Keep live knob updates once per block when there is no new hit.
nineplay:
        move    x:(r6+$c),a
        tst     a
        blt     follow
        beq     applyctl
; The residual harmonic level follows the running envelope every block.
; Refresh it even when the new knob values wait for a mid-block strike.
        bsr     shape
        move    x:(r6+$c),a
        bsr     render
applyctl:
        bsr     ninectl
fire:
        bsr     strike
        move    n7,a
        move    x:(r6+$c),x0
        sub     x0,a
        bra     finish
follow:
        bsr     ninectl
whole:
        move    n7,a
finish:
        bsr     render
        lua     (r0-$20),r0
        bra     output

; 808. The transient states are PC,PS,DC ($0d..$0f) and TONE ($10).
; The bend is per-sample even when SWEP moves through a long tail.
eightctl:
        move    x:(r6),a
        move    a1,n1
        move    #>@B_INC@,r1
        move    x:(r1+n1),x0
        move    x0,x:(r5+@AINCB@)
        move    x:(r6+$1),a
        move    a1,n1
        move    #>@B_DP@,r1
        move    x:(r1+n1),x0
        move    x0,x:(r5+@DKP@)
        move    #>@B_BEND@,r1
        move    x:(r1+n1),x0
        move    x:(r6+$4),a
        asl     #$10,a,a
        move    a,y1
        mpy     x0,y1,a
        asl     a
        move    a,x:(r5+@ASINCA@)
        move    x:(r6+$1),a
        move    #>@B_DE@,r1
        bsr     curve
        move    a,x:(r5+@TAU@)
        move    x:(r6+$1),a
        move    #>@B_GAIN@,r1
        bsr     curve
        move    a,x:(r5+@GAIN@)
        move    x:(r6+$2),a
        move    #>@B_TONE@,r1
        bsr     curve
        move    a,x:(r5+$05)
        move    x:(r6+$8),a
        tst     a
        move    #>$1,x0
        teq     x0,a
        move    a,x0
        move    #>$408102,y1
        mpy     x0,y1,a
        asl     #$11,a,a
        move    a,x:(r5+$0b)
        move    x:(r6+$3),x0
        mpy     x0,y1,a
        asl     #$11,a,a
        move    a,x:(r5+$0c)
        rts

strike:
        clr     a
        move    a,x:(r5+@AGE@)
        move    x:(r5+@RANDOM@),x0
        move    #>@LCGK@,y0
        mpy     y0,x0,b         #0,x1
        add     x,b             #>@LCGC@,y0
        move    #0,y1
        add     y,b
        move    b0,x0
        move    x:(r6+$7),a
        tst     a
        beq     vary
        move    #>@SEED@,x0
        move    x0,x:(r5+@RANDOM@)
        move    #0,x0
        bra     seeded
vary:
        move    x0,x:(r5+@RANDOM@)
seeded:
        move    x:(r6+$6),a
        tst     a
        bne     ninehit
; @ontrig@
        move    #>$7fffff,a
        move    a,x:(r5+@EP@)
        move    a,x:(r5+@LEVEL@)
        move    #>$ffffff,a
        move    a,x:(r5+@FINE@)
        move    #>@U8@,a
        move    a,x:(r5+@U@)
        move    #>@KVJ@,y1
        mpy     x0,y1,a
        move    a,y1
        move    #>@PC0@,x0
        tfr     x0,a
        mac     x0,y1,a
        move    a,x:(r5+$0d)
        move    #>@PS0@,x0
        tfr     x0,a
        mac     x0,y1,a
        move    a,x:(r5+$0e)
        move    #>@DC0@,x0
        tfr     x0,a
        mac     x0,y1,a
        move    a,x:(r5+$0f)
        rts

; Run either voice. The 808 can drop its trigger after 36 ms. The
; age counter counts samples, saturating even on a very long idle.
render:
        tst     a
        beq     done
        move    x:(r6+$6),b
        tst     b
        bne     ninerun
        move    x:(r5+@AGE@),b
; @save@
        move    a1,x1
        add     x1,b
        move    b,x:(r5+@AGE@)
        do      a1,eightend
        bsr     osc
        move    #>@ROUND0@,r1
        move    x:(r1+n1),x0
        move    #>@ROUND1@,r1
        move    x:(r1+n1),a
        sub     x0,a
        tfr     x0,a            a,x0
        mac     x0,y1,a         (r4)+
        move    (r4)+
        move    a,x1
        bsr     decay
        move    x:(r4)+,y1
        mpy     x0,y1,a         x:(r4)+,y1
        move    a,x0
        mpy     x1,x0,a
        move    x:(r5+@AGE@),b
        cmp     #>$640,b
        bge     tone
        move    a,x:(r5+$11)
        move    x:(r4)+,y1
        move    x:(r4)+,x0
        move    x:(r4)-,a
        move    a,x1
        tfr     x0,b            #>@PK@,y0
        mac     -x1,y0,b
        move    b,x0
        mac     y0,x0,a         #>@PD@,y0
        move    a,x1
        mac     -y0,x0,b
        move    b,x:(r4)+
        mac     -x1,y0,a
        move    a,x:(r4)+
        move    x:(r4),x0
        tfr     x0,a            #>@DD@,y0
        mac     -y0,x0,a
        move    a,x:(r4)
        move    a,x0
        add     x0,b
        move    b,x0
        mpy     x0,y1,a
        asl     a
        move    x:(r5+$11),x0
        add     x0,a
        move    x:(r5+$0b),y1
tone:
        move    x:(r5+$10),x0
        tfr     x0,b            a,x1
        move    x:(r5+$05),y0
        mac     x1,y0,b
        mac     -y0,x0,b
        move    b,x:(r5+$10)
        asl     #$2,b,b
        move    b,x0
        mpy     x0,y1,a
        move    a,x:(r0)+
eightend:
; @blend@
done:
        rts

; Settle the excursion and feedthrough in the same time as the SRC controls.
; The neutral desk also leaves a non-zero PAD once a block has played.
ninectl:
        move    x:(r6),a
        move    a1,n1
        move    #>@T_INCB@,r1
        move    x:(r1+n1),b
        move    #>@T_AP@,r1
        move    x:(r1+n1),x0
        move    x:(r6+$2),a
        move    a1,n1
        move    #>@T_GT@,r1
        move    x:(r1+n1),y0
        add     #>@KTFB0@,b
        move    #>@KTFB@,x1
        mac     x1,y0,b
        move    b,x:(r5+@INCB@)
        mpyr    y0,x0,a
        move    #>@T_DKP@,r1
        move    x:(r1+n1),x1
        move    x1,x:(r5+@DKP@)
        move    a,x0
        move    x:(r6+$4),a
        move    a1,n1
        move    #>@T_GD@,r1
        move    x:(r1+n1),y0
        mpyr    y0,x0,a         #>@KA_INC@,y0
        move    a,x0
        mpyr    y0,x0,b
        move    x:(r5+@PAD@),a
        tst     a
        beq     depthset
        move    x:(r5+@SINCA@),x1
        sub     x1,b
        asr     #$2,b,b
        add     x1,b
depthset:
        move    b,x:(r5+@SINCA@)
        move    x0,a
        asr     #$10,a,a
        move    #>@T_THS@,r1
        bsr     curve
        move    a,y0
        move    x:(r6+$8),a
        asl     #$10,a,a
        move    a,x0
        mpy     x0,x0,a
        move    a,x0
        mpyr    y0,x0,b         #>@K_BODY@,y0
        mpyr    y0,x0,a
        move    a,x:(r5+@GBODY@)
        asr     b
        move    x:(r5+@PAD@),a
        tst     a
        beq     dcset
        move    x:(r5+@SGDCH@),x0
        sub     x0,b
        asr     #$2,b,b
        add     x0,b
dcset:
        move    b,x:(r5+@SGDCH@)
        move    x:(r5+@AGE@),a
        cmp     #>$90,a
        blt     shape
        bsr     release
        move    x:(r5+@AGE@),a
        cmp     #>$ba0,a
        blt     shape
        move    x:(r6+$1),a
        move    #>@T_DKD@,r1
        bsr     curve
        move    a,x:(r5+@TAU@)
        bra     shape

; One random value per strike. The pitch envelope and discharge share
; the same excitation. FIXD sets the deviation to zero and resets the noise.
ninehit:
        move    #>@KEBASE@,a
        move    #>@KEJIT@,y1
        mac     x0,y1,a
        move    a,x:(r5+@EP@)
        move    #>@KPBASE@,b
        move    #>@KPJIT@,y1
        mac     x0,y1,b
        move    b,x:(r5+@E2@)
        move    x:(r5+@LAST@),x0
        move    x0,x:(r5+@FADE@)
        move    #>$feaaab,y1
        mpy     x0,y1,b
        move    b,x:(r5+@STEP@)
        clr     a
        move    a,x:(r5+@O@)
        move    a,x:(r5+@TH@)
        move    a,x:(r5+@AINCB@)
        move    a,x:(r5+@ASINCA@)
        move    a,x:(r5+@NPREV@)
        move    a,x:(r5+@NH@)
        move    a,x:(r5+@N1@)
        move    a,x:(r5+@N2@)
        move    #>@U0@,x0
        move    x0,x:(r5+@U@)
        move    x0,x:(r5+@MH@)
        move    #>$ffffff,x0
        move    x0,x:(r5+@ML@)
        move    #>@DKDROOP@,x0
        move    x0,x:(r5+@TAU@)
        move    x:(r6+$8),a
        move    #>@T_VA@,r1
        bsr     curve
        asl     a
        move    a,x0
        move    x:(r5+@E2@),y1
        mpy     x0,y1,a
        move    a,x1
        move    x:(r6+$3),a
        asl     #$10,a,a
        move    a,y1
; Two click weights, two decaying modes, charge and noise. The jittered
; excitation scales them together. The noise starts as equal exponentials.
        move    #>@GAINPAIRS@,r1
        lua     (r5+@G1@),r4
        do      #$6,excited
        move    x:(r1)+,a
        move    x:(r1)+,x0
        mac     x0,y1,a
        move    a,x0
        mpy     x1,x0,a
        move    a,x:(r4)+
excited:
        move    a,x:(r5+@GN16@)
        move    a,x:(r5+@E2N@)
        move    #>@CSTART@,x0
        move    x0,x:(r5+@POS@)
        bra     shape

; Age milestones at 96,112 and 144 are sample offsets from the trig. Split
; only the block that crosses one. Even a trig on sample 15 keeps its offset.
ninerun:
        move    a,x:(r5+@LEFT@)
        move    x:(r5+@AGE@),b
        cmp     #>$90,b
        bge     bodyrun
        move    #>$60,x0
        cmp     x0,b
        blt     rise
        move    #>$70,x0
        cmp     x0,b
        blt     hold
        move    #>$90,x0
hold:
        bsr     portion
        bsr     bodyrun
        bra     more
rise:
        bsr     portion
        move    x:(r5+@AGE@),b
        move    b1,n1
        move    #>@CHARGE@,r1
        lua     (r1)+n1,r1
        move    a1,x1
        add     x1,b
        move    b,x:(r5+@AGE@)
        move    x:(r5+@FADE@),b
        move    x:(r5+@STEP@),x1
        move    x:(r5+@E1@),y1
        do      a1,charged
        move    x:(r1)+,x0
        move    b,a
        mac     x0,y1,a
        add     x1,b            a,x:(r0)+
charged:
        move    b,x:(r5+@FADE@)
        move    a,x:(r5+@LAST@)
more:
        move    x:(r5+@AGE@),b
        cmp     #>$90,b
        bne     remain
        bsr     release
remain:
        move    x:(r5+@LEFT@),a
        tst     a
        bne     bodyrun
        rts
portion:
        move    b,x1
        move    x0,a
        sub     x1,a
        move    x:(r5+@LEFT@),x0
        cmp     x0,a
        tge     x0,a
        move    a,x1
        move    x0,b
        sub     x1,b
        move    b,x:(r5+@LEFT@)
        rts

; One oscillator with separate weights on the fundamental and residual.
; Both table reads use the same phase fraction. The VCA is already open
; by the end of the transient, so skip its slew on the whole decay.
bodyrun:
        move    a,x:(r5+@DENV@)
        do      a1,nineend
        bsr     osc
        move    #>@KKF@,y0
        mpy     y0,x0,a         #>@TD@,r1
        add     #>$400000,a
        move    a,x0
        move    x:(r1+n1),x1
        move    #>@TD1@,r1
        move    x:(r1+n1),a
        sub     x1,a            #>@CF@,r1
        tfr     x1,b            a,y0
        mac     y1,y0,b         x:(r1+n1),x1
        move    #>@CF1@,r1
        move    x:(r1+n1),a
        sub     x1,a
        tfr     x1,a            a,y0
        mac     y1,y0,a         b,x1
        move    x:(r4)+,y0
        mpy     x1,y0,a         a,y1
        mac     x0,y1,a
        move    a,y1
        move    x:(r5+@AGE@),a
        cmp     #>$400,a
        bge     opened
        move    x:(r4),x0
        move    #>@KA@,y0
        tfr     x0,a
        add     y0,a
        mac     -y0,x0,a
        move    a,x:(r4)+
        move    a,x1
        bsr     decay
        mpy     x1,x0,a
        move    a,x0
        bra     weighted
opened:
        move    (r4)+
        bsr     decay
weighted:
        mpy     x0,y1,a         x0,x1
        move    x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,a         x:(r4),x0
        tfr     x0,b            #>@KTH@,y0
        mac     x1,y0,b
        mac     -y0,x0,b
        move    b,x:(r4)+
        move    b,x0
        move    x:(r4)+,y0
        mac     -y0,x0,a
        asl     a
        move    x:(r5+@AGE@),b
        cmp     #>$70,b
        bge     excitegate
; Carry the end of the charge into the opening body. The pulse response
; continues the same offset and smoothly releases it to zero.
        move    x:(r5+@E1@),x0
        move    #>@DIP@,y1
        mac     x0,y1,a
        bra     record

excitegate:
        cmp     #>$d00,b
        bge     record
        bsr     attack
record:
        move    a,x:(r0)+
nineend:
        move    a,x:(r5+@LAST@)
        move    x:(r5+@AGE@),b
        move    x:(r5+@DENV@),x0
        add     x0,b
        move    b,x:(r5+@AGE@)
        rts

; The discharge contains two modes. Fold gain into each state and stop
; fetching the pulse response after its final row. Filter noise only
; during the audible transient, keeping its two time constants separate.
attack:
        move    x:(r5+@POS@),b
        cmp     #>@CEND@,b
        bge     slow
        move    b1,r1
        move    x:(r4)+,y0
        move    x:(r1)+,x0
        mac     y0,x0,a         x:(r1)+,x0
        move    x:(r4)+,y0
        mac     y0,x0,a         r1,b
        move    b,x:(r5+@POS@)
        bra     modes
slow:
        lua     (r5+@G3@),r4
modes:
        move    x:(r4),x0
        add     x0,a            #>@KPR@,y1
        mpy     x0,y1,b         #>@AHP@,y1
        move    b,x:(r4)+
        move    x:(r4),x0
        add     x0,a            #>@LCGK@,y0
        mpy     x0,y1,b         #0,x1
        move    b,x:(r4)
        lua     (r5+@RANDOM@),r4
        move    x:(r4),x0
        mpy     y0,x0,b         #0,y1
        add     x,b             #>@LCGC@,y0
        add     y,b             #>@BNH@,y0
        move    b0,x0
        move    x0,x:(r4)+
        move    x:(r4),y1
        mpy     y0,x0,b         x0,x:(r4)+
        mac     -y1,y0,b        #>@ANH@,y0
        move    x:(r4),x0
        mac     y0,x0,b         #>@KL1@,y0
        move    b,x:(r4)+
        move    x:(r4),x0
        tfr     x0,b            b,x1
        mac     x1,y0,b
        mac     -y0,x0,b        #>@KL2@,y0
        move    b,x:(r4)+
        move    x:(r4),x0
        tfr     x0,b            b,x1
        mac     x1,y0,b
        mac     -y0,x0,b        #>@K2@,y1
        move    b,x:(r4)
        move    b,x1
        move    x:(r5+@GN16@),x0
        mpy     x0,y1,b         #>@K3@,y1
        move    b,x:(r5+@GN16@)
        move    x:(r5+@E2N@),x0
        mpy     x0,y1,b         b,y0
        move    b,x:(r5+@E2N@)
        mac     x1,y0,a         b,y0
        mac     -x1,y0,a
        rts

; The voice has written the upper half of the 32-word stereo buffer.
; Output reads one sample before each pair of stores, meeting at word 31.
; Neutral voices skip the entire EQ. Keep the final dry input for LPF moves.
output:
; @check@
dry:
        move    x:(r0+$1f),a
        move    a,x:(r5+@YL@)
        move    #>@DRYDRIVE@,x0
        move    x0,x:(r5+@TIN@)
        move    #>@DRYPAD@,x0
        move    x0,x:(r5+@PAD@)
        lua     (r0+$10),r1
        move    x:(r6+$6),a
        tst     a
        beq     roundout
        do      n7,wide
        move    x:(r1)+,a
        asl     #$2,a,a
        move    a,x:(r0)+
        move    a,x:(r0)+
wide:
        rts
roundout:
; One fifth-order curve combines the two neutral saturators before trim.
        do      n7,dual
        move    x:(r1)+,x0
        bsr     bend
        move    #>@LIMIT@,y0
        mac     -y1,y0,a        #>@TRIM@,y0
        move    a,x0
        mpy     y0,x0,a
        move    a,x:(r0)+
        move    a,x:(r0)+
dual:
        rts

; @mix@
bend:
        mpy     x0,x0,a
        move    a,y0
        mpy     y0,y0,a
        move    a,y0
        mpy     y0,x0,a
        tfr     x0,a            a,y1
        rts
; A is a knob 0..127, r1 points to a 33-knot curve. A0 holds the
; fractional part of the integer product (two low bits of the knob).
curve:
        move    a1,x0
        move    #>$200000,y1
        mpy     x0,y1,a
        move    a1,n1
        move    a0,b
        lsr     b
        lua     (r1)+n1,r1
        move    x:(r1)+,x0
        move    x:(r1),a
        sub     x0,a            b1,y1
        tfr     x0,a            a,x0
        mac     x0,y1,a
        rts


; Shared oscillator. r4 advances from pitch to amplitude state. The signed
; cell is indexed about the centre, so a wrapping phase needs no mask.
osc:
        move    r5,r4
        move    x:(r4)+,a
        move    x:(r4)+,y0
        move    x:(r4)+,y1
        move    x:(r4),x0
        mac     y0,x0,a         x0,b
        mac     -x0,y1,b        #>$40,y0
        move    b,x:(r4)+
        move    x:(r4),x1
        add     x1,a            b,x0
        move    a1,x1
        mpy     x1,y0,a         x1,x:(r4)+
        move    a0,b
        lsr     b               a1,n1
        move    b1,y1
        rts

; 48-bit decay with feedback from the high word. r4 enters at TAU.
decay:
        move    x:(r4)+,y0
        move    x:(r4)+,b
        move    x:(r4)-,b0
        move    b1,x0
        mac     -y0,x0,b
        move    b,x:(r4)+
        move    b,x0
        move    b0,x:(r4)+
        rts


shape:
        move    x:(r5+@EP@),x0
        move    #>@KLE@,y0
        move    #>@KL0@,a
        mac     y0,x0,a
        move    x:(r5+@MH@),x0
        move    #>@KLM@,y0
        mac     -y0,x0,a
        move    a,x:(r5+@LR@)
        rts
release:
        move    x:(r5+@INCB@),x0
        move    x0,x:(r5+@AINCB@)
        move    x:(r5+@SINCA@),x0
        move    x0,x:(r5+@ASINCA@)
        rts


; Retire once, preserving only the random stream. A late trig may render
; a partial silent block before the strike. It must see no old tail.
reset:
        move    r5,r1
        clr     a
        do      #$30,cleared
        move    a,x:(r1)+
cleared:
        move    a,x:(r5+$3d)
        move    a,x:(r5+$3e)
        move    x0,x:(r5+@RANDOM@)
        move    #>$7fffff,x0
        move    x0,x:(r5+@AGE@)
        rts
