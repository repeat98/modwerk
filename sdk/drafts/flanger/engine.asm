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
; State (X, offsets from r7; init clears $00..$3f):
;   $00/$01 phase hi/lo    $02/$03 increment hi/lo   $04 write position
;   $05 line base          $06 tempo offset
;   $07/$08 A run/target   $09/$0a rc run/target     $0b/$0c FB run/target
;   $0d/$0e h run/target   $0f/$10 hm run/target
;   $11/$12 L DC-block low-pass hi/lo   $13/$14 R's   $15 -h   $16 f
;   $18..$1f SYNC's K, 8BAR .. 1/16
; Every product is the signed mpy/mac x0,y1 form. No rep, no modulo
; addressing (FX1 bases are not all 1,024-aligned): indices are masked.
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
        nop
        rts

proc:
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
        move    #>$400,n2
        move    #>$400,n3
        move    #>$400,n4
        move    #>$400,n5
        do      n7,>zloop_end
        bsr     zsamp
        nop
zloop_end:
        nop
        rts

; One stereo frame at x:(r0), x:(r0+1); r0 advances by two. Straight-line, one rts.
zsamp:
; The glides, 1/64 a sample: A, rc, FB, h, hm; then -h.
        move    x:(r7+$08),a
        move    x:(r7+$07),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$07)
        move    x:(r7+$0a),a
        move    x:(r7+$09),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$09)
        move    x:(r7+$0c),a
        move    x:(r7+$0b),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$0b)
        move    x:(r7+$0e),a
        move    x:(r7+$0d),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$0d)
        move    x:(r7+$10),a
        move    x:(r7+$0f),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$0f)
        move    x:(r7+$0d),a
        neg     a
        move    a,x:(r7+$15)
; The phase, 48 bits; its high word wraps.
        move    x:(r7+$00),b
        move    x:(r7+$01),b0
        move    x:(r7+$02),a
        move    x:(r7+$03),a0
        add     a,b
        move    b1,x:(r7+$00)
        move    b0,x:(r7+$01)
; The LFO, a quarter sine: y = p (1 - |p|), s = 0.775 y + 0.9 y |y|.
        move    x:(r7+$00),x0
        move    x0,a
        abs     a
        move    #>$7fffff,b
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        move    a,x0
        move    x0,a
        abs     a
        move    a,y1
        mpy     x0,y1,a
        move    a,x1
        move    #>$633333,y1
        mpy     x0,y1,b
        move    x1,x0
        move    #>$733333,y1
        mac     x0,y1,b
        move    b,x0
; d = 128 + rc + A s, in 1/1024ths of the line: whole samples i and fraction f.
        move    x:(r7+$07),y1
        mpy     x0,y1,a
        move    x:(r7+$09),y0
        add     y0,a
        move    #>$100000,y0
        add     y0,a
        move    a,x1
        move    x1,a
        and     #>$1fff,a
        asl     #10,a,a
        move    a1,x:(r7+$16)
        move    x1,a
        asr     #13,a,a
        move    a1,x0
; The addresses: r4 = i back, r5 = i + 1 back, r3 = the reference, r2 = the write.
        move    x:(r7+$04),a
        sub     x0,a
        and     #>$3ff,a
        move    a1,x0
        move    x:(r7+$05),b
        add     x0,b
        move    b1,r4
        move    x0,a
        move    #>1,x0
        sub     x0,a
        and     #>$3ff,a
        move    a1,x0
        move    x:(r7+$05),b
        add     x0,b
        move    b1,r5
        move    x:(r7+$04),a
        move    #>128,x0
        sub     x0,a
        and     #>$3ff,a
        move    a1,x0
        move    x:(r7+$05),b
        add     x0,b
        move    b1,r3
        move    x:(r7+$04),x0
        move    x:(r7+$05),b
        add     x0,b
        move    b1,r2
; Left: the swept tap, linear between its two words.
        move    x:(r7+$16),y1
        move    y:(r4),a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mpy     x0,y1,b
        add     a,b
        move    b,x1
; hp = sweep - lp; lp += c hp (5 Hz, 48 bits); the line gets in + FB hp.
        move    x1,a
        move    x:(r7+$11),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$11),b
        move    x:(r7+$12),b0
        move    #>5976,y1
        mac     x0,y1,b
        move    b1,x:(r7+$11)
        move    b0,x:(r7+$12)
        move    x:(r0),a
        move    x:(r7+$0b),y1
        mac     x0,y1,a
        move    a,y:(r2)
; out = ref - h ref + hm sweep.
        move    y:(r3),a
        move    a,x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    x1,x0
        move    x:(r7+$0f),y1
        mac     x0,y1,a
        move    a,x:(r0)+
; Right, the same, a line further on.
        move    (r2)+n2
        move    (r3)+n3
        move    (r4)+n4
        move    (r5)+n5
        move    x:(r7+$16),y1
        move    y:(r4),a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mpy     x0,y1,b
        add     a,b
        move    b,x1
        move    x1,a
        move    x:(r7+$13),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$13),b
        move    x:(r7+$14),b0
        move    #>5976,y1
        mac     x0,y1,b
        move    b1,x:(r7+$13)
        move    b0,x:(r7+$14)
        move    x:(r0),a
        move    x:(r7+$0b),y1
        mac     x0,y1,a
        move    a,y:(r2)
        move    y:(r3),a
        move    a,x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    x1,x0
        move    x:(r7+$0f),y1
        mac     x0,y1,a
        move    a,x:(r0)+
; The write position moves on.
        move    x:(r7+$04),a
        move    #>1,x0
        add     x0,a
        and     #>$3ff,a
        move    a1,x:(r7+$04)
        rts
