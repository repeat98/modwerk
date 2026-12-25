; FLANGER -- a through-zero flanger for FX1 or FX2 of any track.
; Copyright (c) 2026 Jannik Assfalg, MIT (LICENSE). Idea: the through-zero
; flanger mode of octabam's MODULATION; this is Modwerk's own design and code
; (reference.py says what it computes, bit for bit).
;
; One 1,024-word line a channel in the slot's own buffer (L at the allocator
; base, R at base + $400; 2,048 words, under an FX1 slot's 3,072). The line
; is read twice: a fixed reference tap 128 samples back (2.9 ms) and a swept
; tap at d = 128 + rc + A sin. MAN sets rc (0 to 381 samples), DEP sets A
; (0 to 127 samples), so with MAN at 0 the swept tap passes through the
; reference: the through-zero point. FB feeds the swept tap, DC-blocked,
; back into the line. MIX blends the swept tap into the reference:
;   out = ref - h ref + hm sweep,   h = MIX/2,   hm = +h or -h (POL)
; so MIX 0 is the reference alone (the track 2.9 ms late) and MIX 127 the
; two taps half and half; POL NEG cancels the track at the zero point.
;
; LFO: a 48-bit phase p in [-1, 1) a cycle, y = p (1 - |p|) and the sine
; sin(pi p) / 4 ~ 0.775 y + 0.9 y |y|. The rate is SPD's cube (0.03 to
; 10 Hz) or, with SYNC on a note value, tempo24 times that value's K.
;
; Knobs, value<<16: page 1 at x:(r6+0..5), slot 6 at +$c, slot 8 at +$d.
; tempo24 << 8 is halfword 31 of the track's frame record: r6+$13 on FX2,
; r6+$19 on FX1 (init picks by the allocator base, FX2 slots from $4000).
;
; The work of a block (at most 16 frames) goes one stage at a time over the
; whole block, the control first and then a channel at a time, so each loop
; keeps its coefficients and its last values in registers.
;
; State (X, offsets from r7; init clears $00..$3f):
;   $00/$01 phase hi/lo    $02/$03 increment hi/lo   $04 write position
;   $05 line base          $06 tempo offset
;   $07/$08 A run/target   $09/$0a rc run/target     $0b/$0c FB run/target
;   $0d/$0e h run/target   $0f/$10 hm run/target
;   $11/$12 L DC-block low-pass hi/lo   $13/$14 R's
;   $18..$1f SYNC's K, 8BAR .. 1/16
;   $20 the sine's 0.9, and 5976 in every frame of the scratch (init)
; Scratch, nothing else kept between calls:
;   $21..$33 the swept tap's steps   $34..$83 five words a frame
; Every product is a signed form: x0,y1  y0,x0  y1,x1  x1,x0  x1,y0. No rep.
; The lines are walked with modulo 1,024 pointers: every buffer stock and the
; Modwerk base hand out, FX1's included, starts on a multiple of 1,024.
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$40,>zclr_end
        move    a,x:(r5)+
zclr_end:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        move    x:(r4),x0
        move    x0,x:(r7+$05)
        move    x0,a
        move    #>$4000,y0
        sub     y0,a
        move    #>$19,b
        move    #>$13,y0
        tge     y0,b
        move    b1,x:(r7+$06)
        move    x:(r7+$05),r5
        clr     a
        do      #2048,>zline_end
        move    a,y:(r5)+
zline_end:
        nop
        lua     (r7+$1f),r5
        move    #>4432412,a
        do      #8,>ztab_end
        move    a,x:(r5)-
        asr     #1,a,a
ztab_end:
; The sine's 0.9, and the DC-block's 5976 (5 Hz) in every frame of the scratch.
        move    #>$733333,x0
        lua     (r7+$35),r5
        move    x0,x:(r7+$20)
        move    #5,n5
        move    #>5976,x0
        do      #16,>zcon_end
        move    x0,x:(r5)+n5
zcon_end:
        nop
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; The rate: SYNC 0 is SPD's cube, 1-8 tempo24 times K.
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,a
        asr     #16,a,a
        move    a1,x0
        move    x0,a
        move    #>8,y0
        cmp     y0,a
        tgt     y0,a
        tst     a
        beq     zfree
        move    a1,n4
        lua     (r7+$17),r4
        nop
        move    x:(r4+n4),y1
        move    x:(r7+$06),n4
        move    r6,r4
        nop
        move    x:(r4+n4),a
        and     #>$ffff00,a
        move    a1,x0
        move    x0,a
        asr     #8,a,a
        move    a1,x0
        move    x0,a
        move    #>720,y0
        cmp     y0,a
        move    #>2880,y0
        tlt     y0,a
        move    #>7200,y0
        cmp     y0,a
        tgt     y0,a
        move    a1,x0
        mpy     x0,y1,a
        asl     #1,a,a
        bra     zrate
zfree:
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>3804,y1
        mpy     x0,y1,a
        move    #>$7fffff,x0
        move    #>11,y1
        mac     x0,y1,a
zrate:
        move    a1,x:(r7+$02)
        move    a0,x:(r7+$03)
; DEP: A = 0.496 k^2 (a quarter of it is the sweep, in 1/1024ths of the line).
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$3f8000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$08)
; MAN: rc = 0.375 k.
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$300000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$0a)
; FB: (k - 1/2) x 1.8, -0.9 to 0.886.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        move    a,x0
        move    #>$733333,y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$0c)
; MIX: h = k x 0.504 (127 is a half); POL NEG makes hm = -h.
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$408102,y1
        mpy     x0,y1,a
        move    a,x:(r7+$0e)
        move    a,x0
        move    x0,b
        neg     b
        move    b,y0
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x1
        move    x1,a
        tst     a
        move    x0,b
        tne     y0,b
        move    b,x:(r7+$10)
; The control, a block at a time (at most 16 frames), five words a frame from $34:
; f, the constant 5976, FB, h, hm; while it is worked out the words but the second
; hold what the next loop reads. First A and rc glide, rc with the 128 samples added.
        lua     (r7+$7),r4
        lua     (r7+$36),r1
        move    #4,n1
        nop
        move    x:(r4)+,y0
        move    x:(r4)+,x0
        move    x:(r4)+,a
        move    x:(r4),b
        add     #>$100000,a
        add     #>$100000,b
        move    a,y1
        move    b,x1
        bsr     zglide
        move    y1,a
        move    y0,x:(r7+$7)
        sub     #>$100000,a
        move    r7,r4
        lua     (r7+$33),r1
        move    a,x:(r7+$9)
; The phase p, 48 bits, its high word wraps; |p| - 1.
        move    #>$7fffff,x1
        move    x:(r4)+,a
        move    x:(r4)+,a0
        move    x:(r4)+,y1
        move    x:(r4)+,y0
        add     y,a
        nop
        move    a1,x0
        add     y,a
        do      n7,>zph_end
        tfr     x0,b            b,x:(r1)+
        abs     b               x0,x:(r1)+n1
        sub     x1,b            a1,x0
        add     y,a
zph_end:
        move    b,x:(r1)
        sub     y,a
        sub     y,a
        lua     (r7+$34),r1
        lua     (r7+$33),r2
        move    a1,x:(r7+$0)
        move    a0,x:(r7+$1)
; The LFO, a quarter sine: y = p (1 - |p|), s = 0.775 y + 0.9 y |y|.
        move    #5,n2
        lua     (r7+$20),r3
        move    #>$633333,y0
        move    x:(r1)+n1,x0
        move    x:(r1)+,y1
        do      n7,>zsin_end
        mpy     -x0,y1,a
        move    b,x:(r2)+n2
        move    a,x0
        tfr     x0,a
        abs     a
        mpy     y0,x0,b
        move    a,y1
        mpy     x0,y1,a         x:(r1)+n1,x0
        move    x:(r3),y1
        move    a,x1
        mac     y1,x1,b         x:(r1)+,y1
zsin_end:
        lua     (r7+$36),r1
        move    b,x:(r2)
; d = 128 + rc + A s, in 1/1024ths of the line: whole samples i, fraction f, and at
; $24 on the swept tap's step, i before - i + 2 ($23 takes -i of the first frame).
; r2 steps ahead of its store, so it starts a frame early.
        lua     (r7+$38),r5
        lua     (r7+$2f),r2
        lua     (r7+$22),r3
        move    #5,n5
        move    #>$400,x1
        move    #>$fffffe,y0
        move    x:(r1)+,y1
        move    x:(r1)+n1,a
        move    x:(r5)+n5,x0
        do      n7,>zpos_end
        mac     x0,y1,a         b,x:(r3)+
        nop
        move    a,x0
        mpy     x1,x0,a
        tfr     y0,b            (r2)+n2
        move    a1,y0
        sub     y0,b            a0,x0
        tfr     x0,a            x:(r5)+n5,x0
        lsr     a               x:(r1)+,y1
        add     #2,b
        move    a1,x:(r2)
        move    x:(r1)+n1,a
zpos_end:
        move    #>2,x0
        move    b,x:(r3)+
        move    x0,x:(r3)
; FB and h, then hm.
        lua     (r7+$b),r4
        lua     (r7+$36),r1
        nop
        nop
        move    x:(r4)+,y0
        move    x:(r4)+,x0
        move    x:(r4)+,y1
        move    x:(r4)+,x1
        bsr     zglide
        move    y0,x:(r7+$b)
        move    y1,x:(r7+$d)
        lua     (r7+$38),r1
        move    x:(r7+$f),y1
        move    x:(r7+$10),x0
        move    #5,n1
        tfr     x0,a
        do      n7,>zhm_end
        sub     y1,a
        asr     #6,a,a
        add     y1,a
        nop
        tfr     x0,a            a,x:(r1)+n1     a,y1
zhm_end:
        move    y1,x:(r7+$f)
; The audio, a channel at a time; both lines are 1,024-aligned in every slot.
        move    x:(r7+$5),a
        move    x:(r7+$4),x0
        add     x0,a
        move    #>$3ff,m2
        move    #>$3ff,m4
        move    #>$3ff,m5
        move    #2,n0
        move    #2,n1
        move    a1,r2
        lua     (r7+$11),r5
        bsr     zchan
        move    n7,n0
        move    x:(r7+$5),a
        move    x:(r7+$4),x0
        add     #>$400,a
        move    (r0)-n0
        move    (r0)-n0
        add     x0,a
        move    (r0)+
        move    #2,n0
        move    a1,r2
        lua     (r7+$13),r5
        bsr     zchan
        move    (r0)-
; The write position moves on.
        move    n7,x0
        move    x:(r7+$4),a
        add     x0,a
        and     #>$3ff,a
        move    #>$ffffff,m2
        move    a1,x:(r7+$4)
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        rts

; Two glides, 1/64 a sample: runs in y0, y1, targets in x0, x1, to x:(r1) and
; x:(r1+1) of every frame.
zglide:
        tfr     x0,a
        tfr     x1,b
        do      n7,>zgl_end
        sub     y0,a
        sub     y1,b
        asr     #6,a,a
        asr     #6,b,b
        add     y0,a
        add     y1,b
        tfr     x0,a            a,x:(r1)+       a,y0
        tfr     x1,b            b,x:(r1)+n1     b,y1
zgl_end:
        nop
        rts

; One channel: in and out at x:(r0), two apart, the write at y:(r2), its DC-block's
; state at r5. The swept tap, linear between its two words; hp = sweep - lp; lp += c hp
; (48 bits); the line gets in + FB hp; out = ref - h ref + hm sweep.
zchan:
        move    x:(r5)+,b
        move    x:(r5)-,b0
        move    x:(r7+$23),n4
        move    r5,x:(r7+$21)
        move    #>$ffff80,n5
        move    r2,r4
        move    r2,r5
        lua     (r7+$24),r3
        lua     (r7+$34),r1
        move    (r4)+n4
        move    (r5)+n5
        move    x:(r3)+,n4
        move    x:(r1)+n1,x0
        move    y:(r4)-,y0
        nop
        nop
        move    y:(r4)+n4,a
        do      n7,>zch_end
        sub     y0,a            b1,x1
        move    x:(r3)+,n4
        tfr     y0,a            a,y1
        mac     x0,y1,a         x:(r1)-,x0
        nop
        sub     x1,a            a,y0
        move    x:(r1)+n1,x1
        move    a,y1
        mac     y1,x1,b         x:(r0),a
        mac     x0,y1,a         x:(r1)+,x0      y:(r5)+,y1
        move    x:(r1)+,x1
        tfr     y1,a            a,y:(r2)+
        mac     -x0,y1,a
        mac     x1,y0,a         x:(r1)+n1,x0
        move    y:(r4)-,y0
        move    a,x:(r0)+n0
        move    y:(r4)+n4,a
zch_end:
        move    x:(r7+$21),r5
        nop
        nop
        move    b1,x:(r5)+
        move    b0,x:(r5)+
        rts
