; VCA COMP -- a per-track compressor in the manner of a 1970s VCA studio
; compressor: one true-RMS detector whose single time constant makes the
; attack and release follow the music, a threshold and a ratio, an output
; gain and a soft knee. MIT (LICENSE).
;
; A buffer-free stereo insert for FX1 or FX2 of any track, on either core:
; no allocator, no bus role, no absolute Y but the base's key bus (read
; only). State lives in X:(r7+$00..$07), which init clears.
;
; Signal path, per sample: the detector e follows the mean square of the
; key, (kL^2 + kR^2)/2, with one one-pole (36 ms, so a level falls at about
; 120 dB a second once the key stops); the key is this track's own input,
; or another track's audio from the key bus. Both channels take one gain g,
; which glides 1/16 of the way to its target every sample. MIX blends:
; out = dry + m (wet - dry), so MIX 0 returns the input bit for bit.
;
; Per call, the gain target from e as the last call left it, in "v" units
; (log2 / 64, so one log2 step is $020000):
;   lp   = log2(e): e normalised by shifts of 16, 16, 8, 4, 2 and 1, its
;          mantissa's log2(1 + t) from a quartic, e = 0 reads as -64
;   over = lp - T, T = THRS's threshold (-50 dB at 0 to 0 dB at 127, the mean
;          square against a full-scale square wave)
;   y    = the knee: HARD max(over, 0); SOFT over 10 dB, (over + h)^2 / 4h
;          inside -h..h, 0 below, over above
;   G    = OUT - k y / 2, k = RATI's 1 - 1/ratio (0 at 0, 1/2 at 64, all but
;          1 at 127), OUT -20 to +20 dB; G floored at -96 dB
;   g    = 2^G / 16: 2^f / 2 from a cubic on G's fraction, shifted by 3 - n
; At OUT 64 with no reduction g is $080000 exactly, and the output is the
; input bit for bit.
;
; Knobs, value<<16 with an LFO's fraction in bits 8-15:
;   x:(r6+$0) THRS  x:(r6+$1) RATI  x:(r6+$2) OUT  x:(r6+$3) KEY
;   x:(r6+$4) MIX   x:(r6+$c) bits 16-23: KNEE (0 HARD, else SOFT)
; KEY 0 is SELF; 1..8 read T1..T8 from the base's key bus once it is live on
; this core (its seed mark holds $10000 and its counter 0..3); otherwise, and
; above 8, the track keys itself. The bus (docs/OCTATRACK_PACKAGE_DSP_HOOKS.md,
; "The reader contract is generic"): a key on this core's tracks at
; Y:$7e00 + track*$40, one on the other core in the shared window two
; generations behind this core's counter, at $33e00 (tracks 5-8 publish) or
; $3be00 (tracks 1-4) + (index*4 + generation)*$20; the current track at
; X:$420 says which core this is. A trig split's second call reads from the
; same offset in the block: r0 & $1f. Nothing is written there.
;
; State: $00/$01 e hi/lo, $02 g, $03 g's target, $04 seeded, $05 m's target,
; $06 m, $07 spare. Every product is the signed mpy/mac x0,y1 form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #8,>vc00
        move    a,x:(r5)+
vc00:
        nop
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m4
; ---- lp = log2(e) ------------------------------------------------------------
        move    x:(r7+$0),a
        move    x:(r7+$1),a0
        clr     b
        tst     a
        bgt     vc01
        move    #>$800000,x0
        bra     vc10
vc01:
        move    #>$000080,x0
        cmp     x0,a
        bge     vc02
        asl     #16,a,a
        move    #>$200000,y0
        add     y0,b
vc02:
        move    #>$000080,x0
        cmp     x0,a
        bge     vc03
        asl     #16,a,a
        move    #>$200000,y0
        add     y0,b
vc03:
        move    #>$008000,x0
        cmp     x0,a
        bge     vc04
        asl     #8,a,a
        move    #>$100000,y0
        add     y0,b
vc04:
        move    #>$080000,x0
        cmp     x0,a
        bge     vc05
        asl     #4,a,a
        move    #>$080000,y0
        add     y0,b
vc05:
        move    #>$200000,x0
        cmp     x0,a
        bge     vc06
        asl     #2,a,a
        move    #>$040000,y0
        add     y0,b
vc06:
        move    #>$400000,x0
        cmp     x0,a
        bge     vc07
        asl     #1,a,a
        move    #>$020000,y0
        add     y0,b
vc07:
; t = 2 m - 1, m the mantissa in 0.5..1; log2(1 + t) / 2 by Horner.
        move    a1,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        asl     #1,a,a
        move    a,x0
        move    #>$fa9b45,y1
        mpy     x0,y1,a
        move    #>$14b609,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$d49a7a,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$5c1121,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        asr     #5,a,a
        move    #>$020000,y0
        sub     y0,a
        sub     b,a
        move    a,x0
vc10:
; ---- over = lp - T, T = T0 + THRS T1 ---------------------------------------------
        move    x0,x1
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$217b19,y1
        mpy     x0,y1,a
        move    #>$dec7dd,y0
        add     y0,a
        move    a,y0
        move    x1,a
        sub     y0,a
        move    a,x1
; ---- the knee: h = 0 (HARD) or 5 dB (SOFT) ---------------------------------------
        move    x:(r6+$c),b
        and     #>$7f0000,b
        move    #>0,y0
        beq     vc11
        move    #>$03526a,y0
vc11:
        move    x1,a
        sub     y0,a
        bge     vc12
        move    x1,a
        add     y0,a
        ble     vc13
        move    a,x0
        move    a,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$4d104d,y1
        mpy     x0,y1,a
        asl     #4,a,a
        bra     vc14
vc12:
        move    x1,a
        bra     vc14
vc13:
        clr     a
vc14:
; ---- the reduction k y / 2, k = RATI (1 + 1/128) ------------------------------------
        move    a,y1
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        asr     #7,a,a
        add     x0,a
        move    a,x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a,x1
; ---- G = OUT - k y / 2, OUT = (knob - 64) 20/64 dB, floored at -96 dB ---------------
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    #>$400000,y0
        sub     y0,a
        move    a,x0
        move    #>$0d49a8,y1
        mpy     x0,y1,a
        sub     x1,a
        move    #>$e00000,y0
        cmp     y0,a
        tlt     y0,a
        move    a,x0
; ---- g = 2^G / 16: f = G's fraction, n its floor, shift 3 - n -----------------------
        move    x0,a
        and     #>$01ffff,a
        move    a1,y0
        move    x0,a
        sub     y0,a
        move    a,x1
        move    #>$060000,b
        sub     x1,b
        move    y0,a
        asl     #6,a,a
        move    a,x0
        move    #>$04f3ce,y1
        mpy     x0,y1,a
        move    #>$0e8630,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$2c81ed,y0
        add     y0,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$400000,y0
        add     y0,a
        move    #>$200000,y0
        cmp     y0,b
        blt     vc15
        asr     #16,a,a
        sub     y0,b
vc15:
        move    #>$100000,y0
        cmp     y0,b
        blt     vc16
        asr     #8,a,a
        sub     y0,b
vc16:
        move    #>$080000,y0
        cmp     y0,b
        blt     vc17
        asr     #4,a,a
        sub     y0,b
vc17:
        move    #>$040000,y0
        cmp     y0,b
        blt     vc18
        asr     #2,a,a
        sub     y0,b
vc18:
        move    #>$020000,y0
        cmp     y0,b
        blt     vc19
        asr     #1,a,a
vc19:
        move    a,x:(r7+$3)
; ---- MIX: knob/128, 127 and above exactly full --------------------------------------
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$5)
; ---- the first call starts each glide on its target; a glide within 16 LSB snaps ----
        move    x:(r7+$4),a
        tst     a
        bne     vc20
        move    x:(r7+$3),x0
        move    x0,x:(r7+$2)
        move    x:(r7+$5),x0
        move    x0,x:(r7+$6)
        move    #>1,x0
        move    x0,x:(r7+$4)
vc20:
        move    x:(r7+$3),a
        move    x:(r7+$2),x0
        sub     x0,a
        abs     a
        move    #>16,x0
        cmp     x0,a
        bge     vc21
        move    x:(r7+$3),x0
        move    x0,x:(r7+$2)
vc21:
        move    x:(r7+$5),a
        move    x:(r7+$6),x0
        sub     x0,a
        abs     a
        move    #>16,x0
        cmp     x0,a
        bge     vc22
        move    x:(r7+$5),x0
        move    x0,x:(r7+$6)
vc22:
; ---- KEY: SELF, or T1..T8 from the key bus while it is live on this core ----------
        move    x:(r6+$3),a
        and     #>$7f0000,a
        beq     vc40
        move    #>$090000,y0
        cmp     y0,a
        bge     vc40
        move    #>$010000,y0
        sub     y0,a
        asr     #16,a,a
        move    a1,y1
        move    x:>$420,b
        and     #<4,b
        move    b1,x1
        move    x1,a
        asl     #13,a,a
        move    a1,y0
        move    #>$3bdfe,a
        sub     y0,a
        move    a1,r1
        move    y:(r1)+,a
        move    #>$010000,x0
        cmp     x0,a
        bne     vc40
        move    y:(r1),a
        and     #>$fffffc,a
        bne     vc40
        move    r0,b
        and     #<$1f,b
        move    b1,x0
        move    y1,a
        and     #<4,a
        cmp     x1,a
        bne     vc30
; the key on this core: its bus
        move    y1,a
        asl     #6,a,a
        add     x0,a
        move    #>$7e00,x0
        add     x0,a
        move    a1,r1
        bra     vc41
vc30:
; the key on the other core: its region of the window, two generations behind
        move    y:(r1),a
        add     #<2,a
        and     #<3,a
        move    a1,x1
        move    y1,a
        and     #<3,a
        asl     #2,a,a
        add     x1,a
        asl     #5,a,a
        add     x0,a
        move    #>$33e00,x0
        add     x0,a
        add     y0,a
        move    a1,r1
        bra     vc41
; ---- the sample loops --------------------------------------------------------------
vc40:
        do      n7,>vc42
        move    r0,r4
        move    x:(r4)+,x0
        move    x:(r4),x1
        bsr     vcdet
        bsr     vcout
        move    a,x:(r0)+
vc42:
        nop
        rts
vc41:
        do      n7,>vc43
        move    y:(r1)+,x0
        move    y:(r1)+,x1
        bsr     vcdet
        bsr     vcout
        move    a,x:(r0)+
vc43:
        nop
        rts

; The detector: key L in x0, R in x1; e += C ((kL^2 + kR^2)/2 - e), 48 bits.
vcdet:
        move    x0,y1
        mpy     x0,y1,a
        move    x1,x0
        move    x1,y1
        mac     x0,y1,a
        asr     #1,a,a
        move    x:(r7+$0),b
        move    x:(r7+$1),b0
        sub     b,a
        move    a,x0
        move    #>$0014a2,y1
        mac     x0,y1,b
        move    b1,x:(r7+$0)
        move    b0,x:(r7+$1)
        rts

; The glides, then L stored and R returned in a.
vcout:
        move    x:(r7+$3),a
        move    x:(r7+$2),x0
        sub     x0,a
        asr     #4,a,a
        add     x0,a
        move    a1,x:(r7+$2)
        move    x:(r7+$5),a
        move    x:(r7+$6),x0
        sub     x0,a
        asr     #4,a,a
        add     x0,a
        move    a1,x:(r7+$6)
        bsr     vcch
        move    a,x:(r0)+
        bsr     vcch
        rts

; One channel at x:(r0): wet = 16 g dry; out = dry + 2 m (wet/2 - dry/2).
vcch:
        move    x:(r0),x0
        move    x:(r7+$2),y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    x0,b
        asr     #1,b,b
        sub     b,a
        move    a,x0
        move    x:(r7+$6),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    x:(r0),y0
        add     y0,a
        rts
