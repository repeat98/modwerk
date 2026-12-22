; SPDX-License-Identifier: MIT
; Grain's windows, pans and mix at the per-track source stage (dsp-sites.json site 5, feature 128). The mix is
; Model-TG's as gran.c has it, bit for bit, from the DSP study's (sdk/drafts/grain-dsp-study/voice.asm), but with no
; sample cache: send.h reads every grain's frames and puts them in the track's own 336-byte record; this mixes them,
; writes the packet's PCM where stock expects it and returns to the stock FLEX stage, which plays it. Nothing is kept
; from one frame to the next, and no Y memory is used.
;
; The record is 16-bit halves of the ColdFire's longs, their high bytes undefined. w2, 0 in a stock record, is $4700 +
; the packet's place in longs. Behind that packet's 8-word header:
;   control   runs | residual << 3 | frames << 4
;   each run  count | onset << 5 | shape << 10 | mono << 12, pan / 2, window phase >> 8, phase << 8 | step >> 16, step
;             (phase and step are 24 bits), then a spare word if the runs are even
;   residual  what the ColdFire mixed itself, mid and side + $20000, 18 bits each: mid << 14 | side >> 4 for each frame,
;             then side's low 4 bits, four frames a word from the top, the words in pairs
;   data      each run's frames in turn: left and right, or one word if mono, those padded to pairs
; X:$7b92, for one track at a time: 00 the caller's registers, 10 the packet's PCM, 11 frames, 12 runs left, 13 the next
; run, 14 its data, 15 its pan, 16 the caller's n5, 18 gains (24), 30 sums, mid and side (24 pairs).
; Site 5 may lose b, r4 and x0 only. The windows follow the code: hook_engines.py puts them in place of its last word.

gr_entry:
        move    x:>$209,r4
        move    #>$4700,x0
        move    x:(r4+$2),b
        and     #>$ff00,b
        move    b1,b
        cmp     x0,b
        beq     >gr_own
        rts
gr_own:
        move    a0,x:>$7b92
        move    a1,x:>$7b93
        move    a2,x:>$7b94
        move    x1,x:>$7b95
        move    y0,x:>$7b96
        move    y1,x:>$7b97
        move    r0,x:>$7b98
        move    r1,x:>$7b99
        move    r2,x:>$7b9a
        move    r5,x:>$7b9b
        move    n1,x:>$7b9c
        move    n5,x:>$7ba8
        move    m0,x:>$7b9d
        move    m1,x:>$7b9e
        move    m2,x:>$7b9f
        move    m4,x:>$7ba0
        move    m5,x:>$7ba1
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    x:(r4+$2),a
        and     #>$ff,a
        asl     #$1,a,a
        move    a1,b
        clr     a
        move    a,x:(r4+$2)             ; the stock header again
        move    #>$98,x0
        cmp     x0,b
        bgt     >gr_leave
        move    r4,a
        add     b,a
        add     #>$8,a
        move    a1,r4
        move    a1,x:>$7ba2
        move    x:(r4),a
        and     #>$ffff,a
        move    a1,y0
        lsr     #$4,a
        and     #>$1f,a
        move    a1,a
        tst     a
        beq     >gr_leave
        move    #>$18,x0
        cmp     x0,a
        bgt     >gr_leave
        move    a1,x:>$7ba3
        move    a1,n1
        asl     #$2,a,a
        add     b,a
        move    #>$a0,x0
        cmp     x0,a
        bgt     >gr_leave
        move    y0,a
        and     #>$7,a
        move    a1,x:>$7ba4
        move    a1,x0
        asl     #$2,a,a
        add     x0,a
        add     #>$2,a
        and     #>$fffffe,a
        move    r4,x0
        add     x0,a
        move    a1,r1                   ; the residual, or the first run's data
        move    x0,a
        add     #>$1,a
        move    a1,x:>$7ba5

        move    #>$7bc2,r0
        jset    #$3,y0,gr_residual
        clr     a
        do      n1,gr_zeroed
        move    a,x:(r0)+
        move    a,x:(r0)+
gr_zeroed:
        nop
        bra     >gr_summed
gr_residual:
        move    n1,a
        asl     #$1,a,a
        move    r1,x0
        add     x0,a
        move    a1,r5                   ; the low bits
        move    n1,a
        add     #>$3,a
        lsr     #$2,a
        move    a1,r4                   ; words of them, four frames each
        move    #>$20000,y1
        do      r4,gr_unpacked
        move    x:(r5)+,a
        asl     #$8,a,a
        move    a1,y0
        do      #$4,gr_quad
        move    x:(r1)+,a
        move    x:(r1)+,b
        asl     #$8,b,b
        move    b1,a0
        asl     #$2,a,a
        move    a0,x1
        and     #>$3ffff,a
        sub     y1,a
        move    a1,x:(r0)+
        clr     a
        move    x1,a0
        asl     #$e,a,a
        move    y0,a0
        asl     #$4,a,a
        move    a0,y0
        sub     y1,a
        move    a1,x:(r0)+
gr_quad:
        nop
gr_unpacked:
        nop
        jclr    #$0,r4,gr_paired
        move    (r5)+
gr_paired:
        move    r5,r1
gr_summed:
        move    r1,x:>$7ba6
        move    x:>$7ba4,a
        tst     a
        beq     >gr_mixed

gr_run:
        move    x:>$7ba5,r5
        move    x:(r5)+,a
        and     #>$ffff,a
        move    a1,y0
        move    a1,n5
        and     #>$1f,a
        move    a1,a
        tst     a
        beq     >gr_mixed
        move    a1,r4
        move    y0,b
        lsr     #$5,b
        and     #>$1f,b
        move    b1,b
        add     b,a
        move    x:>$7ba3,x0
        cmp     x0,a
        bgt     >gr_mixed               ; not one of ours: no word outside the sums
        asl     #$1,b,b
        add     #>$7bc2,b
        move    b1,r0
        move    x:(r5)+,a
        asl     #$8,a,a
        move    a1,x:>$7ba7
        move    x:(r5)+,a
        asl     #$8,a,a
        move    x:(r5),b
        and     #>$ffff,b
        lsr     #$8,b
        move    b1,x0
        add     x0,a
        move    x:(r5)+,b
        asl     #$10,b,b
        move    b1,x1
        move    x:(r5)+,b
        and     #>$ffff,b
        add     x1,b
        move    b1,x1                   ; the phase step, and the phase in b1
        move    a1,b
        move    r5,x:>$7ba5

; The window's gains in Q23. All but PERC are symmetric: | phase + 1/2 | folds the second half onto the first.
        move    #>$7baa,r2
        move    #>$800000,n1
        jset    #$a,y0,gr_ramp
        move    #>gr_tables,a
        jset    #$b,y0,gr_strike
        move    a1,y1
        do      r4,gr_curved
        move    b1,a
        move    n1,a0
        abs     a
        asr     #$10,a,a
        add     y1,a
        add     x1,b a1,r5
        move    p:(r5),x0
        move    x0,x:(r2)+
gr_curved:
        nop
        bra     >gr_gained
gr_strike:
        add     #>$80,a
        move    a1,y1
        do      r4,gr_struck
        move    b1,a
        lsr     #$10,a
        add     y1,a
        add     x1,b a1,r5
        move    p:(r5),x0
        move    x0,x:(r2)+
gr_struck:
        nop
        bra     >gr_gained
; TRI reaches the peak, 32767 less 3 dB, in 128 steps, SQR in 8.
gr_ramp:
        move    #>5938502,y1
        jset    #$b,y0,gr_steep
        do      r4,gr_risen
        move    b1,a
        move    n1,a0
        abs     a
        and     #>$7f0000,a
        lsr     #$8,a
        add     #>$80,a
        move    a1,x0
        mpyr    x0,y1,a
        asl     #$8,a,a
        add     x1,b a1,x:(r2)+
gr_risen:
        nop
        bra     >gr_gained
gr_steep:
        move    #>23197,y0
        do      r4,gr_stepped
        move    b1,a
        move    n1,a0
        abs     a
        and     #>$7f0000,a
        lsr     #$4,a
        add     #>$800,a
        move    a1,x0
        mpyr    x0,y1,a
        cmp     y0,a
        tgt     y0,a
        asl     #$8,a,a
        add     x1,b a1,x:(r2)+
gr_stepped:
        nop
gr_gained:
        move    #>$7baa,r2
        move    x:>$7ba6,r1
        move    x:>$7ba7,y0
        move    y0,a
        jset    #$c,n5,gr_mono
        tst     a
        beq     >gr_centre
        bmi     >gr_left
; Stereo. A grain to the right loses (mid + side) * pan from both.
        do      r4,gr_endright
        move    x:(r1)+,a
        asl     #$8,a,a
        move    a1,a
        move    x:(r1)+,b
        asl     #$8,b,b
        move    b1,x0
        move    a,b
        add     x0,a x:(r2)+,y1
        sub     x0,b
        asr     #$9,a,a
        asr     #$9,b,b
        move    a1,x0
        mpy     x0,y1,a b1,x0
        mpy     x0,y1,b y0,y1
        move    a1,a
        move    b1,b
        add     b,a
        sub     b,a a1,x0
        mac     -x0,y1,a
        mac     -x0,y1,b x:(r0)+,x0
        add     x0,a x:(r0)-,x0
        add     x0,b a1,x:(r0)+
        move    b1,x:(r0)+
gr_endright:
        nop
        bra     >gr_done
; To the left, (mid - side) * pan moves from the middle to the side, each rounded down.
gr_left:
        do      r4,gr_endleft
        move    x:(r1)+,a
        asl     #$8,a,a
        move    a1,a
        move    x:(r1)+,b
        asl     #$8,b,b
        move    b1,x0
        move    a,b
        add     x0,a x:(r2)+,y1
        sub     x0,b
        asr     #$9,a,a
        asr     #$9,b,b
        move    a1,x0
        mpy     x0,y1,a b1,x0
        mpy     x0,y1,b y0,y1
        move    a1,a
        move    b1,b
        sub     b,a
        add     b,a a1,x0
        mac     x0,y1,a
        mac     -x0,y1,b x:(r0)+,x0
        add     x0,a x:(r0)-,x0
        add     x0,b a1,x:(r0)+
        move    b1,x:(r0)+
gr_endleft:
        nop
        bra     >gr_done
gr_centre:
        do      r4,gr_endcentre
        move    x:(r1)+,a
        asl     #$8,a,a
        move    a1,a
        move    x:(r1)+,b
        asl     #$8,b,b
        move    b1,x0
        move    a,b
        add     x0,a x:(r2)+,y1
        sub     x0,b
        asr     #$9,a,a
        asr     #$9,b,b
        move    a1,x0
        mpy     x0,y1,a b1,x0
        mpy     x0,y1,b x:(r0)+,x0
        add     x0,a x:(r0)-,x0
        add     x0,b a1,x:(r0)+
        move    b1,x:(r0)+
gr_endcentre:
        nop
        bra     >gr_done
; Mono: -v * pan is what goes to the side, -v * | pan | what leaves the middle.
gr_mono:
        abs     a
        move    a1,x1
        do      r4,gr_endmono
        move    x:(r1)+,a
        asl     #$8,a,a
        move    x:(r2)+,y1
        move    a1,x0
        mpy     x0,y1,a x1,y1
        asr     #$8,a,a
        move    a1,x0
        move    x0,a
        mac     -x0,y1,a y0,y1
        mpy     -x0,y1,b x:(r0)+,x0
        add     x0,a x:(r0)-,x0
        add     x0,b a1,x:(r0)+
        move    b1,x:(r0)+
gr_endmono:
        nop
        jclr    #$0,r4,gr_done
        move    (r1)+

gr_done:
        move    r1,x:>$7ba6
        move    x:>$7ba4,a
        sub     #>$1,a
        move    a1,x:>$7ba4
        tst     a
        beq     >gr_mixed
        jmp     gr_run

; gran_render's end: mid and side held to 16 bits, then left and right.
gr_mixed:
        move    x:>$7ba3,n1
        move    #>$7bc2,r0
        move    x:>$7ba2,r1
        move    #>32767,y1
        move    #>-32768,y0
        move    #>$0,x1
        do      n1,gr_written
        move    x:(r0)+,a
        move    x:(r0)+,b
        cmp     y1,a
        tgt     y1,a
        cmp     y0,a
        tlt     y0,a
        cmp     y1,b
        tgt     y1,b
        cmp     y0,b
        tlt     y0,b
        add     b,a             a1,x0
        neg     b
        add     x0,b
        cmp     y1,a
        tgt     y1,a
        cmp     y0,a
        tlt     y0,a
        cmp     y1,b
        tgt     y1,b
        cmp     y0,b
        tlt     y0,b
        and     #>$ffff,a
        and     #>$ffff,b
        move    a1,x:(r1)+
        move    x1,x:(r1)+
        move    b1,x:(r1)+
        move    x1,x:(r1)+
gr_written:
        nop
gr_leave:
        move    x:>$7ba1,m5
        move    x:>$7ba0,m4
        move    x:>$7b9f,m2
        move    x:>$7b9e,m1
        move    x:>$7b9d,m0
        move    x:>$7b9c,n1
        move    x:>$7ba8,n5
        move    x:>$7b9b,r5
        move    x:>$7b9a,r2
        move    x:>$7b99,r1
        move    x:>$7b98,r0
        move    x:>$7b97,y1
        move    x:>$7b96,y0
        move    x:>$7b95,x1
        move    x:>$7b94,a2
        move    x:>$7b93,a1
        move    x:>$7b92,a0
        rts
gr_tables:
        nop
