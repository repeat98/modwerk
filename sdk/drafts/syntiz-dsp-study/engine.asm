; SPDX-License-Identifier: MIT
; SYNTIZ at the per-track source stage (dsp-sites.json site 5), with no wave table on the DSP.
; The kernels are voice.asm's. send.c owns every phase and looks up the samples each block reads; the DSP keeps
; three words a track and, for ENS and CHOIR, a chorus line of 828 samples packed three to two Y words.
;
; The record, 16-bit halves of the ColdFire's longs (the DSP's high byte is noise): w0 and w2 'WV', w1 where the
; second segment starts (0: none), then one or two segments: the frame up to a trig, and from it, 16 samples in all.
;   0 samples | flags << 8 (1 fresh state, 2 clear the chorus line, 4 the second lane is there)   1 model | words << 8
;   2 drive   3 sub gain   4 sub2 gain   5 gain   6 increment   8 sub phase   10 sub2 phase
;   SAW    12 outer gain, then five of increment, phase      PULSE 12 width, then three
;   ENS    12 second saw's gain  13 voices  14 its offset  16 dry  17 wet  18 tap, fraction  20 tap, fraction
;          22 write position  23 chorus line, then a voice each of increment, phase
;   CHOIR  the same 24 words, then a voice each of samples   TABLE 12 crossfade, then one or two lanes of samples
;   MORPH  5 mix  6 mask, gain  8 mask, gain  10 fade  12 step, then new 1, (old 1), new 2, (old 2)
;
; X, 101 words at @STATE@: 00 four words a track (emphasis, last input, DC), 10 saved registers, 17 scratch,
; 20 the segment's words, 38 the chorus samples over its voices. The mix is X:$0-$f, MORPH's old pair $10-$1f.
; Any track but its own costs b, r4 and x0. Its own keeps r2, r3, r7, n0, n2-n6 and every m but m0, m1, m4-m6.

syn_entry:
        move    a,x:>$20e               ; the stock instruction under the site
        move    x:>$209,r4
        move    #>$005756,x0
        move    x:(r4),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        bne     >syn_other
        move    x:(r4+$2),b
        and     #>$ffff,b
        move    b1,b
        cmp     x0,b
        beq     >syn_own
syn_other:
        rts
syn_own:
        move    x:>$20b,a               ; the next track's FLEX ring
        add     #>$80,a
        move    a,x:>$20b
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        move    #>@STATE@,r0
        move    n2,x:(r0+$10)
        move    n3,x:(r0+$11)
        move    n4,x:(r0+$12)
        move    n5,x:(r0+$13)
        move    r2,x:(r0+$14)
        move    r4,x:(r0+$1d)
        clr     a
        move    #>0,r5
        do      #$10,syn_clear
        move    a,x:(r5)+
syn_clear:
        nop
        move    a,x:(r0+$1e)            ; samples made
        move    #>$10,x0
        move    x0,x:(r0+$1f)           ; samples left
        lua     (r4+$4),r4
syn_segment:
        move    x:(r4),a
        and     #>$1f,a
        move    a1,a
        tst     a
        beq     >syn_leave
        move    a1,n7
        move    x:(r0+$1f),b
        sub     a,b
        blt     >syn_leave                ; more than the frame: not a record of ours
        move    b1,x:(r0+$1f)
        move    x:(r4+$1),a
        lsr     #$8,a
        and     #>$3f,a
        move    a1,a
        tst     a
        beq     >syn_leave
        lua     (r0+$20),r5
        move    #>$ffff,y0
        do      a,syn_words
        move    x:(r4)+,b
        and     y0,b
        move    b1,x:(r5)+
syn_words:
        nop
        move    r4,r1                   ; the samples
        move    x:(r0+$1e),r4
        move    x:>$418,a
        asr     #$3,a,a
        move    r0,x0
        add     x0,a
        move    a1,r6
        clr     a
        move    x:(r0+$20),x0
        jclr    #$8,x0,syn_kept
        move    a,x:(r6)
        move    a,x:(r6+$1)
        move    a,x:(r6+$2)
syn_kept:
        lua     (r0+$2e),r5
        move    x:(r0+$21),a
        and     #>$7,a
        move    a1,a
        tst     a
        beq     >syn_next
        cmp     #$04,a
        beq     >syn_table
        cmp     #$05,a
        beq     >syn_morph
        cmp     #$06,a
        beq     >syn_choir
        cmp     #$03,a
        beq     >syn_ensemble
; SAW and PULSE.
        move    #>$8000,n2
        move    #>0,n1
        cmp     #$02,a
        bne     syn_base
        move    #>$4000,n2
        move    #>$8000,n1
        lua     (r0+$2c),r5
        bsr     >syn_pair
        move    a1,y0
syn_base:
        bsr     >syn_osc
        move    x:(r0+$25),a
        tst     a
        beq     syn_alone
        move    x:(r0+$21),b
        and     #>$7,b
        move    b1,b
        cmp     #$02,b
        bne     syn_inner
        asr     a
syn_inner:
        move    a1,n2
        bsr     >syn_osc
        bsr     >syn_osc
        bra     syn_outer
syn_alone:
        lua     (r5+$08),r5
syn_outer:
        move    n1,a
        tst     a
        bne     >syn_subs               ; PULSE
        move    x:(r0+$2c),a
        tst     a
        beq     >syn_subs
        move    a1,n2
        bsr     >syn_osc
        bsr     >syn_osc
        bra     >syn_subs

syn_ensemble:
        bsr     >syn_pair
        move    a1,y0
        lua     (r0+$38),r5
        move    x:(r0+$2c),n1
        move    x:(r0+$25),n2
        move    x:(r0+$2d),a
        do      a,syn_chord
        bsr     >syn_osc
        nop
syn_chord:
        nop
        bra     >syn_subs

; CHOIR: each voice is truncated on its own, as voice.asm does.
syn_choir:
        move    x:(r0+$25),n2
        move    x:(r0+$2d),a
        do      a,syn_singers
        move    x:(r0+$1e),r4
        do      n7,syn_voice
        move    x:(r1)+,b
        asl     #$8,b,b
        move    b1,x0
        move    n2,y1
        mpy     x0,y1,b
        asl     #$4,b,b
        move    x:(r4),y1
        add     y1,b
        move    b1,x:(r4)+
syn_voice:
        nop
        nop
syn_singers:
        nop
        bra     >syn_subs

syn_table:
        move    r1,r5
        move    x:(r0+$20),x0
        jclr    #$a,x0,syn_single
        move    n7,n1
        nop
        lua     (r1)+n1,r5
syn_single:
        move    x:(r0+$2c),a
        asl     #$8,a,a
        move    a1,n4
        do      n7,syn_mixed
        move    x:(r1)+,a
        asl     #$8,a,a
        move    x:(r5)+,b
        asl     #$8,b,b
        move    a1,y1
        sub     y1,b
        move    b1,x0
        move    y1,b
        move    n4,y1
        mac     x0,y1,b
        and     #>$ffff00,b
        asr     #$4,b,b
        move    b1,x:(r4)+
syn_mixed:
        nop
        bra     >syn_subs

; MORPH: both lanes at their resolution, then MIX, for the new pair and in a TIME transition the old one.
syn_morph:
        move    x:(r0+$26),n4
        move    x:(r0+$27),n5
        bsr     >syn_crushlane
        move    x:(r0+$20),x0
        jclr    #$a,x0,syn_new
        move    x:(r0+$1e),a
        add     #$10,a
        move    a1,r4
        bsr     >syn_crushlane
syn_new:
        move    x:(r0+$28),n4
        move    x:(r0+$29),n5
        move    x:(r0+$25),y0
        move    x:(r0+$1e),r4
        bsr     >syn_mixlane
        move    x:(r0+$20),x0
        jclr    #$a,x0,syn_finish
        move    x:(r0+$1e),a
        add     #$10,a
        move    a1,r4
        bsr     >syn_mixlane
        move    x:(r0+$2a),a
        move    x:(r0+$2b),b
        asl     #$10,a,a
        add     b,a
        move    x:(r0+$2c),b
        asl     #$10,b,b
        move    x:(r0+$2d),x1
        add     x1,b
        move    b1,x1
        move    #>0,y0
        move    x:(r0+$1e),r4
        do      n7,syn_faded
        asr     #$9,a,b
        move    b1,y1
        move    x:(r4+$10),b
        move    x:(r4),x0
        sub     x0,b
        move    b1,x0
        mpy     x0,y1,b         x:(r4),x0
        asl     #$8,b,b
        add     x0,b
        and     #>$fffff0,b
        sub     x1,a            b1,x:(r4)+
        tlt     y0,a
syn_faded:
        nop
        bra     >syn_finish

syn_crushlane:
        do      n7,syn_firsts
        move    x:(r1)+,b
        add     #>2048,b
        move    n4,y1
        and     y1,b
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,b
        asl     #$b,b,b
        sub     #>2048,b
        move    b1,x:(r4)+
syn_firsts:
        nop
        rts

syn_mixlane:
        do      n7,syn_mixes
        move    x:(r1)+,b
        add     #>2048,b
        move    n4,y1
        and     y1,b
        move    b1,x0
        move    n5,y1
        mpy     x0,y1,b
        asl     #$b,b,b
        sub     #>2048,b
        move    x:(r4),y1
        sub     y1,b
        move    b1,x0
        move    y1,b
        move    y0,y1
        mpy     x0,y1,b         b1,y1
        asl     #$10,b,b
        add     y1,b
        move    b1,b
        asl     #$4,b,b
        move    b1,x:(r4)+
syn_mixes:
        nop
        rts

; The sub increments are exact shifts of the root increment. Drop the low bit(s) before accumulating.
syn_subs:
        lua     (r0+$26),r5
        bsr     >syn_read
        move    n3,x0
        move    x1,b
        move    x0,b0
        asr     b
        move    b1,x1
        move    b0,b
        and     #>$ff0000,b
        move    b1,n3
        move    x1,x:(r0+$1a)
        move    n3,x:(r0+$1b)
        move    x:(r0+$23),b
        tst     b
        beq     syn_sub2
        asr     b
        move    b1,n2
        move    #>$8000,n1
        move    #>$800000,y0
        bsr     >syn_wavepass
syn_sub2:
        move    x:(r0+$24),b
        tst     b
        beq     >syn_finish
        asl     #$8,b,b
        move    b1,n2
        lua     (r0+$2a),r5
        bsr     >syn_pair
        move    b1,a0
        move    x:(r0+$1b),x0
        move    x:(r0+$1a),b
        move    x0,b0
        asr     b
        move    b1,x1
        move    b0,b
        and     #>$ff0000,b
        move    b1,n3
        move    x:(r0+$1e),r4
; The original parabola and 0.225 correction. Factor x out of both
; quadratics and scale the sub gain once for a single MAC into the mix.
        do      n7,syn_sinedone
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
        move    x:(r4),b
        mac     x0,y1,b         n3,x0
        add     x,a             b1,x:(r4)+
syn_sinedone:
        nop
        bra     >syn_finish

syn_osc:
        bsr     >syn_read
syn_wavepass:
; For upper notes, reuse one reciprocal per block instead of dividing
; at every saw edge. The scale leaves at least 16 significant bits.
        move    #>0,r2
        move    #>$20000,b
        cmp     x1,b
        bge     syn_sparse
        andi    #$fe,ccr
        do      #$18,syn_inverse
        div     x1,b
syn_inverse:
        move    b0,b
        or      #$1,b
        move    b1,r2
syn_sparse:
        move    n1,b
        tst     b
        bne     syn_pulses
        do      n7,syn_sawdone
        move    a1,b
        abs     b               a1,y1
        cmp     x1,b            y1,b
        bge     syn_straight
        bsr     >syn_edge
        bra     syn_addsaw
syn_straight:
        eor     #>$800000,b
syn_addsaw:
        and     #>$ffff00,b
        move    b1,y1
        move    n2,x0
        move    x:(r4),b
        mac     x0,y1,b         n3,x0
        add     x,a             b1,x:(r4)+
syn_sawdone:
        nop
        rts

syn_pulses:
; Fold the second edge's shape gain into its level once per voice.
        move    n2,y1
        move    n1,x0
        mpy     x0,y1,b         n3,x0
        asl     #$8,b,b
        move    b1,n5
        do      n7,syn_pulsedone
        move    a1,b
        abs     b               a1,y1
        cmp     x1,b            y1,b
        bge     syn_leading
        bsr     >syn_edge
        bra     syn_trailing
syn_leading:
        eor     #>$800000,b
syn_trailing:
        and     #>$ffff00,b
        move    b1,n4
        move    a1,b
        add     y0,b
        move    b1,b
        abs     b               b1,y1
        cmp     x1,b            y1,b
        bge     syn_second
        bsr     >syn_edge
        bra     syn_addpair
syn_second:
        eor     #>$800000,b
syn_addpair:
        and     #>$ffff00,b
        move    b1,y1
        move    n5,x0
        move    x:(r4),b
        mac     -x0,y1,b        n2,x0
        move    n4,y1
        mac     x0,y1,b         n3,x0
        add     x,a             b1,x:(r4)+
syn_pulsedone:
        nop
        rts


; Signed distance from the wrap. At most two corrections per period. The Q15 residual is (1 - abs(distance)/increment)^2.
syn_edge:
        move    r2,x0
        jclr    #$0,x0,syn_slow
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
        bpl     syn_falling
        mac     x0,y1,b
        rts
syn_falling:
        mac     -x0,y1,b
        rts
syn_slow:
        move    b1,x:(r0+$17)
        abs     b
        andi    #$fe,ccr
        do      #$10,syn_ratio
        div     x1,b
syn_ratio:
        move    b0,b
        and     #>$7fff,b
        sub     #>$8000,b
        move    b1,x0
        move    b1,y1
        mpy     x0,y1,b
        asl     #$8,b,b
        move    b1,y1
        move    x:(r0+$17),b
        tst     b
        bmi     syn_down
        eor     #>$800000,b
        move    b1,b
        asr     #$8,b,b
        add     y1,b
        asl     #$8,b,b
        rts
syn_down:
        eor     #>$800000,b
        move    b1,b
        asr     #$8,b,b
        sub     y1,b
        asl     #$8,b,b
        rts


; Factor the divided difference of F inside the knee. With x and z in
; Q13, y = 2(x+z) [1 - (2/27)(x*x+z*z)/2^26]. No division and no
; subtracting two nearly equal integrals. When a segment crosses the
; knee integrate both endpoints explicitly, preserving the flat tops.
syn_finish:
        move    x:(r0+$1e),r4
        move    x:(r0+$22),n2
        move    x:(r6+$2),y0
        move    x:(r6),x1
        move    x:(r6+$1),n1
        do      n7,syn_saturated
        move    x:(r4),a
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
        bgt     syn_outside
        abs     b               b1,y1
        cmp     #>12288,b
        bgt     syn_clipped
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
        bra     >syn_dc
syn_outside:
        move    b1,y1
        move    #>40000,b
        cmp     b,a
        ble     syn_clipped
        move    x0,a
        tst     a               b1,x0
        bpl     syn_highlimit
        move    #>-40000,x0
syn_highlimit:
        move    x0,n1
syn_clipped:
; When the entire segment lies on one plateau its mean is exact.
        move    x0,a
        cmp     #>12288,a
        blt     syn_lowcheck
        move    y1,a
        cmp     #>12288,a
        bge     syn_positive
        bra     syn_crossing
syn_lowcheck:
        cmp     #>-12288,a
        bgt     syn_crossing
        move    y1,a
        cmp     #>-12288,a
        ble     syn_negative
syn_crossing:
        move    x0,a
        move    y1,b
        sub     b,a             x0,n4
        abs     a               a1,n5
        cmp     #$10,a
        bgt     syn_knee
        jset    #$17,x0,syn_negative
syn_positive:
        move    #>32768,a
        bra     syn_dc
syn_negative:
        move    #>-32768,a
        bra     syn_dc
syn_knee:
        move    y1,a
        bsr     >syn_primitive
        move    b1,x:(r0+$18)
        move    b0,x:(r0+$19)
        move    n4,a
        bsr     >syn_primitive
        move    x:(r0+$18),a
        move    x:(r0+$19),a0
        sub     a,b             n5,a
        abs     a
        move    a1,x0
        move    b1,y1
        move    n5,a
        eor     y1,a
        abs     b               a1,n4
        andi    #$fe,ccr
        do      #$10,syn_quotient
        div     x0,b
syn_quotient:
        move    b0,a
        and     #>$7fff,a
        asl     a
        move    n4,x0
        jclr    #$17,x0,syn_dc
        neg     a
syn_dc:
        move    a1,a
        asl     #$8,a,a
        sub     y0,a            y0,b
        asr     #$a,a,b
        add     y0,b            a,x:(r4)+
        move    b1,y0
syn_saturated:
        nop
        move    y0,x:(r6+$2)
        move    x1,x:(r6)
        move    n1,x:(r6+$1)
        move    x:(r0+$21),a
        and     #>$7,a
        move    a1,a
        cmp     #$03,a
        beq     >syn_chorus
        cmp     #$06,a
        beq     >syn_chorus
        bra     >syn_next


; The integral in Q24 shifted left by 12. Its linear section starts at
; 1.5. Scaling folds the Q14 output gain into the sixteen DIV steps.
syn_primitive:
        abs     a
        cmp     #>12288,a
        bge     syn_plateau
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
syn_plateau:
        asr     #$1,a,b
        sub     #>2304,b
        rts


; An oscillator's increment in x1 and n3, its phase in A, r4 at the segment's mix. ADD X,A keeps all 32 bits.
syn_read:
        bsr     >syn_pair
        move    a1,x1
        move    b1,n3
        bsr     >syn_pair
        move    b1,a0
        move    x:(r0+$1e),r4
        rts

; A phase or increment from the segment's words at r5: its top 24 bits in A, the low byte << 16 in b1.
syn_pair:
        move    x:(r5)+,a
        move    x:(r5)+,b
        asl     #$8,a,a
        move    b1,x0
        lsr     #$8,b
        add     b,a             x0,b
        asl     #$10,b,b
        rts

; The chorus over an 828-sample line: both taps are read before the block is written, as voice.asm's order is.
syn_chorus:
        move    x:(r0+$20),x0
        jclr    #$9,x0,syn_line
        move    x:(r0+$37),r1
        clr     a
        do      #$228,syn_empty
        move    a,y:(r1)+
syn_empty:
        nop
syn_line:
        move    x:(r0+$36),x0
        move    #>1,n1
        lua     (r0+$38),r5
        bsr     >syn_unpack
        move    y0,r6
        move    x:(r0+$32),x0
        move    #>7,n1
        lua     (r0+$3b),r5
        bsr     >syn_unpack
        move    y0,n5
        move    x:(r0+$34),x0
        move    r0,b
        add     #>$50,b
        move    b1,r5
        bsr     >syn_unpack
        move    y0,r5
        move    n5,r1
        move    x:(r0+$1e),r4
        move    x:(r0+$33),a
        asl     #$f,a,a
        move    a1,n3
        move    x:(r0+$35),a
        asl     #$f,a,a
        move    a1,n4
        move    x:(r0+$30),a
        asl     #$8,a,a
        move    a1,x1
        move    x:(r0+$31),a
        asl     #$8,a,a
        move    a1,y0
        do      n7,syn_blend
        move    x:(r1)+,a
        move    x:(r1),y1
        sub     y1,a            y1,b
        move    a1,x0
        move    n3,y1
        mac     x0,y1,b
        move    x:(r5)+,a
        move    x:(r5),y1
        sub     y1,a            b1,b
        add     y1,b            a1,x0
        move    n4,y1
        mac     x0,y1,b         x:(r4),a
        asr     #$8,a,a
        move    a1,x:(r6)+
        move    b1,x0
        move    y0,y1
        mpy     x0,y1,b         a1,x0
        move    x1,y1
        mac     x0,y1,b
        move    b1,a
        asl     #$8,a,a
        move    a,x:(r4)+
syn_blend:
        nop
; The block back into the line, from the triple its first sample falls in.
        move    x:(r0+$36),x0
        bsr     >syn_place
        add     #>2,a
        move    n7,x0
        add     x0,a
        move    a1,x0
        move    #>$2aaaab,y1
        mpy     x0,y1,a
        move    a1,a
        lua     (r0+$38),r5
        do      a,syn_packed
        move    x:(r5)+,a
        asl     #$8,a,a
        move    x:(r5)+,b
        asl     #$8,b,b
        move    b1,y1
        move    x:(r5)+,x0
        move    x0,b
        and     #>$ff,b
        or      y1,b
        move    b1,y1
        move    x0,b
        lsr     #$8,b
        and     #>$ff,b
        move    b1,x0
        or      x0,a
        move    a1,y:(r1)+
        move    y1,y:(r1)+
        move    r1,b
        cmp     x1,b
        bne     syn_on
        move    x:(r0+$37),r1
syn_on:
        nop
syn_packed:
        nop

syn_next:
        move    x:(r0+$1e),a
        move    n7,x0
        add     x0,a
        move    a1,x:(r0+$1e)
        move    x:(r0+$1f),a
        tst     a
        beq     >syn_leave
        move    x:(r0+$1d),r4
        move    x:(r4+$1),a
        and     #>$ff,a
        move    r4,x0
        add     x0,a
        move    a1,r4
        jmp     syn_segment

syn_leave:
        move    #>$f,r4
        move    #>$1f,r5
        do      #$10,syn_stereo
        move    x:(r4)-,a
        and     #>$ffff00,a
        move    a1,x:(r5)-
        move    a1,x:(r5)-
syn_stereo:
        nop
        move    x:(r0+$10),n2
        move    x:(r0+$11),n3
        move    x:(r0+$12),n4
        move    x:(r0+$13),n5
        move    x:(r0+$14),r2
        move    ssh,x0                  ; drop the chain's return: the stock source is replaced
        jmp     @CONT@

; n1 triples from sample x0's on, to r5; y0 where sample x0 landed.
syn_unpack:
        bsr     >syn_place
        move    r5,b
        add     b,a
        move    a1,y0
        do      n1,syn_open
        move    y:(r1)+,a
        asr     #$8,a,b
        move    b1,x:(r5)+
        move    b0,x0
        move    y:(r1)+,a
        asr     #$8,a,b
        move    b1,x:(r5)+
        and     #>$ff,a
        move    x0,b
        asr     #$8,b,b
        add     a,b
        move    b1,x:(r5)+
        move    r1,b
        cmp     x1,b
        bne     syn_go
        move    x:(r0+$37),r1
syn_go:
        nop
syn_open:
        nop
        rts

; Sample x0 of the line: r1 its triple's words, x1 the line's end, a its place in the triple.
syn_place:
        move    #>$2aaaab,y1            ; a third
        mpy     x0,y1,a
        move    a1,a
        asl     a
        move    a1,b
        move    x:(r0+$37),x1
        add     x1,a
        move    a1,r1
        move    x0,a
        sub     b,a
        asr     b
        sub     b,a
        move    x1,b
        add     #>$228,b
        move    b1,x1
        rts
