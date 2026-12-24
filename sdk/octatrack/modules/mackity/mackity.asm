; MACKITY -- DSP56300 port of Chris Johnson's Airwindows Mackity (MIT).
; Copyright (c) 2016 Chris Johnson (Airwindows), MIT.
; Upstream revision and full MIT licence: upstream/, LICENSE.
;
; A buffer-free stereo insert for FX1 or FX2: no allocator, no bus role,
; no absolute Y. Per channel, as MackityProc.cpp at 44.1 kHz:
;   one-pole high-pass (13 Hz), 19.16 kHz low-pass biquad (Q 0.43),
;   IN TRIM, clip at full scale, v - 0.1768 v^5, 19.16 kHz low-pass
;   biquad (Q 1.16), one-pole high-pass (2 Hz), OUT PAD.
; The trim is applied after the first biquad instead of before it: both
; are linear, so the result is the same while the trim holds still.
;
; Fixed point. The high-passes and biquads run at quarter scale (x/4), so
; neither biquad can overflow (their impulse responses sum to 1.54 and
; 2.52). The value going into the trim is limited at twice full scale
; (+6 dBFS), which keeps a +40 dB trim inside the accumulator's guard bits.
; The one-pole states are 48 bits (a 24-bit state stalls short of its
; input); their outputs subtract the state's high word, so silence in ends
; in exact silence out. The original's float dither and denormal noise are
; left out: the Octatrack's path is 24-bit fixed point.
;
; Knobs (page 1): TRIM x:(r6+0), PAD x:(r6+1), value<<16.
;   TRIM: gain (k/13)^2, the original's (10 A)^2 with A = k/130: 13 is
;         exactly 0 dB, 127 is +39.6 dB, 0 is silence.
;   PAD:  linear output gain k/128, 127 exactly 1.
; Both glide per sample (1/64 a sample, 1.45 ms) and snap onto their
; target at the start of a call once within 64 LSB, so a knob at rest is
; exact. The first call after init starts on the knobs.
;
; The work of a block (at most 16 frames) runs one stage at a time over the
; whole block, a channel at a time (the curve both), so each loop keeps its
; coefficients and its last values in registers.
;
; State (X, offsets from r7; init clears $00..$1f):
;   channel block, L at $00, R at $0c:
;     +0/+1 high-pass in, state high/low   +2/+3 biquad A x1/x2
;     +4/+5 biquad A y1/y2                 +6/+7 biquad B x1/x2
;     +8/+9 biquad B y1/y2                 +a/+b high-pass out, state hi/lo
;   $18 trim target, $19 trim run (gain/128)
;   $1b pad target, $1c pad run (pad/2), $1e seeded
; $1a, $1d and $1f are reserved.
;   $20..$24 constants (init): a1 a2 of biquad A, a1 a2 of B, -1/4
; Scratch, nothing kept between calls:
;   $25..$35 biquad A's output, its last first
;   $36..$55 TRIM, PAD of each frame
;   $56..$6a L, $6b..$7f R: biquad B's y1, x2 x1, biquad A's x2 x1, 16 frames
; Every product is a signed form: x0,x0  y0,y0  x0,y1  y0,x0  x1,x0  x1,y0  y1,y0.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #32,>mack_zero
        move    a,x:(r5)+
mack_zero:
; The biquads' feedback, and -1/4 for the curve.
        move    #>$afd9f8,x0
        move    x0,x:(r5)+
        move    #>$e88aaa,x0
        move    x0,x:(r5)+
        move    #>$9bfaa3,x0
        move    x0,x:(r5)+
        move    #>$d2db5a,x0
        move    x0,x:(r5)+
        move    #>$e00000,x0
        move    x0,x:(r5)+
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; TRIM: (kn^2 * 16384/169) = gain/128, kn = knob/128 with its fraction.
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$60f25e,y1
        mpy     x0,y1,a
        move    a,x:(r7+$18)
; PAD: pad/2, 127 and above exactly one half.
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,b
        asr     #1,b,b
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$400000,y1
        tge     y1,b
        move    b1,x:(r7+$1b)
; The first call after init starts on the knobs.
        move    x:(r7+$1e),a
        tst     a
        bne     mack_seeded
        move    x:(r7+$18),x0
        move    x0,x:(r7+$19)
        move    x:(r7+$1b),x0
        move    x0,x:(r7+$1c)
        move    #>1,x0
        move    x0,x:(r7+$1e)
mack_seeded:
; A glide within 64 LSB of its target snaps onto it; then both glide over the
; block (at most 16 frames), TRIM and PAD of a frame side by side.
        lua     (r7+$36),r1
        move    x:(r7+$18),x0
        move    x:(r7+$19),y0
        move    x:(r7+$1b),x1
        move    x:(r7+$1c),y1
        tfr     x0,a
        tfr     x1,b
        sub     y0,a
        sub     y1,b
        abs     a
        abs     b
        cmp     #>64,a
        move    y0,a
        tlt     x0,a
        cmp     #>64,b
        move    x1,b
        tge     y1,b
        move    r1,r3
        tfr     x0,a            a,y0
        tfr     x1,b            b,y1
        do      n7,>mack_ge
        sub     y0,a
        sub     y1,b
        asr     #6,a,a
        asr     #6,b,b
        add     y0,a
        add     y1,b
        tfr     x0,a            a,x:(r1)+       a,y0
        tfr     x1,b            b,x:(r1)+       b,y1
mack_ge:
        move    y0,x:(r7+$19)
        move    y1,x:(r7+$1c)
        move    #2,n0
        move    #2,n1
        move    #2,n3
        move    #2,n5
; Left, then right, up to the trim.
        move    r7,r5
        move    r0,r1
        lua     (r3+$23),r4
        bsr     mack_front
        lua     (r7+$36),r3
        lua     (r7+$c),r5
        lua     (r0+$1),r1
        nop
        lua     (r3+$38),r4
        bsr     mack_front
; Both channels: IN TRIM, the clip c, and the curve at quarter scale as
; c (1/4 - 0.0442 c^4), exactly c/4 - (0.1768/4) c^5.
        lua     (r7+$36),r1
        lua     (r7+$24),r2
        move    #>$05a858,x1
        lua     (r1+$23),r4
        lua     (r1+$38),r5
        lua     (r1+$38),r3
        move    x:(r1)+n1,y1
        move    x:(r4),x0
        do      n7,>mack_ce
        mpy     x0,y1,a         x:(r5),y0
        mpy     y1,y0,b         x:(r2),y1
        asl     #8,a,a
        asl     #8,b,b
        move    a,x0
        mpy     x0,x0,a         b,x:(r5)+       b,y0
        mpy     y0,y0,b         x0,x:(r4)
        move    a,x0
        mpy     x0,x0,a         b,y0
        mpy     y0,y0,b
        tfr     y1,a            a,x0
        tfr     y1,b            b,y0
        mac     x1,x0,a         x:(r4),y1
        mac     x1,y0,b         x:(r3),x0
        move    a,y0
        mpy     -y1,y0,a        b,y1
        mpy     -x0,y1,b        x:(r1)+n1,y1
        move    a,x:(r4)+
        move    x:(r4),x0
        move    b,x:(r3)+
mack_ce:
; Left, then right, from the curve to the output.
        lua     (r7+$36),r1
        lua     (r7+$6),r5
        move    n7,n0
        nop
        lua     (r1+$20),r4
        bsr     mack_back
        lua     (r7+$36),r1
        move    (r0)-n0
        move    (r0)-n0
        lua     (r7+$12),r5
        lua     (r1+$35),r4
        move    (r0)+
        bsr     mack_back
        move    (r0)-
        rts

; One channel up to the trimmer's input: in at x:(r1), two apart, state at r5, work
; words from r4 (the high-pass's first, empty store goes one further).
mack_front:
; High-pass in: s += K1 (h - s), y = h - s, h = x/4.
        move    x:(r5)+,b
        move    x:(r5)-,b0
        move    #>$003cfa,y1
        lua     (r4+$1),r2
        move    x:(r1)+n1,x1
        move    b1,y0
        do      n7,>mack_he
        tfr     x1,a            a,x:(r2)+
        asr     #2,a,a
        sub     y0,a            x:(r1)+n1,x1
        move    a,x0
        mac     x0,y1,b
        add     y0,a
        move    b1,y0
        sub     y0,a
mack_he:
        move    a,x:(r2)
        move    b1,x:(r5)+
        move    b0,x:(r5)+
; Biquad A, direct form 1, halved coefficients; the output doubled twice goes on.
        move    x:(r5)+,x1
        move    x:(r5)+,x0
        move    x0,x:(r4)+
        move    x1,x:(r4)-
        lua     (r7+$21),r2
        lua     (r7+$25),r3
        move    x:(r5)+,y0
        move    x:(r5)-n5,x0
        move    r4,r1
        move    x:(r2)-,y1
        mpy     x0,y1,b         y0,x:(r3)+
        move    #>$29e6d8,y1
        move    #>$53cdaf,x1
        move    x:(r4)+,x0
        do      n7,>mack_ae
        mac     x0,y1,b         x:(r4)+,x0
        mac     x1,x0,b         x:(r4)-,x0
        mac     x0,y1,b         x:(r2)+,x0
        mac     y0,x0,b         x:(r2)-,x0
        asl     #1,b,a
        mpy     y0,x0,b         x:(r4)+,x0
        asl     a               a,y0
        move    y0,x:(r3)+
        move    a,x:(r1)+
mack_ae:
        move    (r3)-n3
        move    x:(r4),x1
        move    x0,x:(r5)-
        move    x1,x:(r5)+n5
        move    x:(r3),x0
        move    y0,x:(r5)+
        move    x0,x:(r5)+
        rts

; One channel from the curve's output to x:(r0), two apart: state from biquad B at
; r5, work words at r4.
mack_back:
        move    #2,n0
        move    x:(r5)+,x1
        move    x:(r5)+,x0
        move    x:(r5)+,y0
        move    y0,x:(r4)+
        move    x0,x:(r4)+
        move    x1,x:(r4)-
        lua     (r7+$23),r2
        move    x:(r5)-n5,x0
        move    r4,r1
        move    r4,r3
        move    x:(r2)-,y1
        mpy     x0,y1,b
        move    #>$344a81,y1
        move    #>$689502,x1
        move    x:(r4)+,x0
        do      n7,>mack_be
        mac     x0,y1,b         x:(r4)+,x0
        mac     x1,x0,b         x:(r4)-,x0
        mac     x0,y1,b         x:(r2)+,x0
        mac     y0,x0,b         x:(r2)-,x0
        asl     #1,b,a
        mpy     y0,x0,b         x:(r4)+,x0
        move    a,x:(r1)+       a,y0
mack_be:
        move    (r1)-n1
        move    x:(r4),x1
        move    x0,x:(r5)-
        move    x1,x:(r5)+n5
        move    x:(r1),x0
        move    y0,x:(r5)+
        move    x0,x:(r5)+
; High-pass out: s += K2 (u - s), y = u - s; OUT PAD: y * (pad/2) * 8 = y * 4 * pad,
; back to full scale.
        move    r3,r1
        lua     (r7+$37),r3
        move    x:(r5)+,b
        move    x:(r5)-,b0
        move    #>$00096c,y1
        move    x:(r1)+,x1
        move    b1,y0
        do      n7,>mack_oe
        tfr     x1,a
        sub     y0,a            x:(r3)+n3,x1
        move    a,x0
        mac     x0,y1,b
        add     y0,a
        move    b1,y0
        sub     y0,a
        move    a,x0
        mpy     x1,x0,a         x:(r1)+,x1
        asl     #3,a,a
        move    a,x:(r0)+n0
mack_oe:
        move    b1,x:(r5)+
        move    b0,x:(r5)+
        move    n7,n0
        rts
