; CYCLES_FORWARD_BRANCHES
; Plate Verb: a plate reverb on FX2 after Dattorro's 1997 tank. Written by generate.py; edit that.
; Own 16K allocator buffer used as a 15870-word ring (m = $003dfd): the slot's last 514 words,
; Sidechain Compressor's key window on T3 and T7, are never touched. State X:(r7+$00..$2f).
; $00 base $01 head $02 clear count $03 LFO phase $04/$05 DC low-pass (hi/lo) $06/$07 damping A/B
; $08 gate envelope $09 hold count $0a gate gain $0b f (size) $0c pre (samples) $0d/$0e decay target/smooth
; $0f/$10 damping coefficient target/smooth $11/$12 mix target/smooth $13 hold samples
; $16..$2b read offsets (tank lines, then taps) $2c f target $2d pre target $2e decay used $2f tank input
; Ring (write offset .. furthest read):
;   pre-delay 0..2032
;   input allpass 142: 2033..2175
;   input allpass 107: 2176..2283
;   input allpass 379: 2284..2663
;   input allpass 277: 2664..2941
;   mod1 401: 2942..3360
;   d1 2654: 3361..6015
;   ap1 1073: 6016..7089
;   d2 2217: 7090..9307
;   mod2 541: 9308..9866
;   d3 2513: 9867..12380
;   ap2 1583: 12381..13964
;   d4 1885: 13965..15850
;   15851..15869 unused

init:
        move    #>$ffffff,m4
        move    r7,r4
        clr     a
        do      #64,>pv_zero
        move    a,x:(r4)+
pv_zero:
        nop
        move    x:>$213,r4
        move    x:(r4),a
        move    a,x:(r7+$00)
        move    a,x:(r7+$01)
        move    #>$80,a
        move    a,x:(r7+$02)
        rts

proc:
; MODE (slot 6: bits 16-23 of r6+$c) picks the size and decay ranges.
        move    x:(r6+$c),a
        cmp     #>$010000,a
        blt     pv_mroom
        cmp     #>$020000,a
        blt     pv_mplate
        move    #>$59999a,x1           ; HALL: f 0.7..1.00
        move    #>$266666,y1
        move    #>$400000,b            ; decay 0.5..0.98
        move    #>$3d70a4,y0
        bra     pv_mdone
pv_mplate:
        move    #>$400000,x1           ; PLATE: f 0.5..0.85
        move    #>$2ccccd,y1
        move    #>$2ccccd,b            ; decay 0.35..0.93
        move    #>$4a3d71,y0
        bra     pv_mdone
pv_mroom:
        move    #>$266666,x1           ; ROOM: f 0.3..0.60
        move    #>$266666,y1
        move    #>$19999a,b            ; decay 0.2..0.85
        move    #>$533333,y0
pv_mdone:
        move    x:(r6),x0               ; SIZE
        mpy     x0,y1,a
        add     x1,a
        move    a,x:(r7+$2c)
        move    x:(r6+$1),x0            ; DECAY
        mpy     y0,x0,a
        add     b,a
        move    a,x:(r7+$0d)
; Damping coefficient 1 - 0.9 DAMP: DAMP 0 passes the tank's highs.
        move    x:(r6+$2),x0
        move    #>$733333,y1
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    a,x:(r7+$0f)
; PRE: 16 samples a step, 0..46 ms. An LFO dirties bits 8-15 (TRAPS.md, trap-lfo-word): mask them, or
; PRE 127 would read up to 15 samples past the pre-delay segment.
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #$c,a,a
        move    a1,x:(r7+$2d)
; GATE: hold 256 samples a step; under 256 the gate is off.
        move    x:(r6+$4),a
        and     #>$7f0000,a
        asr     #$8,a,a
        move    a1,x:(r7+$13)
; MIX: 0 exact dry, 127 full wet.
        move    x:(r6+$5),a
        and     #>$7f0000,a
        cmp     #>$7f0000,a
        blt     pv_mix
        move    #>$7fffff,a
pv_mix:
        move    a1,x:(r7+$11)
; The first 128 calls pass the dry signal and clear the ring, 128 words a call from the fifth.
        move    x:(r7+$02),a
        tst     a
        beq     pv_ready
        sub     #>$1,a
        move    a,x:(r7+$02)
        move    x:(r7+$2c),x0
        move    x0,x:(r7+$0b)
        move    x:(r7+$2d),x0
        move    x0,x:(r7+$0c)
        move    x:(r7+$0d),x0
        move    x0,x:(r7+$0e)
        move    x:(r7+$0f),x0
        move    x0,x:(r7+$10)
        cmp     #>$00007c,a
        bge     pv_clrx
        asl     #$7,a,a
        move    x:(r7+$00),x0
        add     x0,a
        move    a,r4
        move    #>$003dfd,m4
        clr     a
        do      #128,>pv_clear
        move    a,y:(r4)+
pv_clear:
        nop
        move    #>$ffffff,m4
pv_clrx:
        rts
pv_ready:
; f glides at most 2^-12 a block, so no read moves more than one sample a block.
        move    x:(r7+$2c),a
        move    x:(r7+$0b),b
        sub     b,a
        move    #>$000800,x0
        cmp     x0,a
        tgt     x0,a
        move    #>$fff800,x0
        cmp     x0,a
        tlt     x0,a
        add     b,a
        move    a,x:(r7+$0b)
; The pre-delay read glides one sample a block.
        move    x:(r7+$2d),x0
        move    x:(r7+$0c),b
        cmp     x0,b
        beq     pv_pdone
        blt     pv_pup
        sub     #>$1,b
        bra     pv_pdone
pv_pup:
        add     #>$1,b
pv_pdone:
        move    b,x:(r7+$0c)
; Read offsets: -(segment start + floor(f x length)).
        move    x:(r7+$0b),x0
        move    #>$000191,y1          ; mod1: 401 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$fff482,b
        sub     y0,b
        move    b,x:(r7+$16)
        move    #>$000a5e,y1          ; d1: 2654 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$fff2df,b
        sub     y0,b
        move    b,x:(r7+$17)
        move    #>$000431,y1          ; ap1: 1073 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffe880,b
        sub     y0,b
        move    b,x:(r7+$18)
        move    #>$0008a9,y1          ; d2: 2217 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffe44e,b
        sub     y0,b
        move    b,x:(r7+$19)
        move    #>$00021d,y1          ; mod2: 541 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffdba4,b
        sub     y0,b
        move    b,x:(r7+$1a)
        move    #>$0009d1,y1          ; d3: 2513 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffd975,b
        sub     y0,b
        move    b,x:(r7+$1b)
        move    #>$00062f,y1          ; ap2: 1583 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffcfa3,b
        sub     y0,b
        move    b,x:(r7+$1c)
        move    #>$00075d,y1          ; d4: 1885 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffc973,b
        sub     y0,b
        move    b,x:(r7+$1d)
        move    #>$00009f,y1          ; L0: 159 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffd975,b
        sub     y0,b
        move    b,x:(r7+$1e)
        move    #>$0006ed,y1          ; L1: 1773 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffd975,b
        sub     y0,b
        move    b,x:(r7+$1f)
        move    #>$000474,y1          ; L2: 1140 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffcfa3,b
        sub     y0,b
        move    b,x:(r7+$20)
        move    #>$0004a6,y1          ; L3: 1190 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffc973,b
        sub     y0,b
        move    b,x:(r7+$21)
        move    #>$0004a2,y1          ; L4: 1186 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$fff2df,b
        sub     y0,b
        move    b,x:(r7+$22)
        move    #>$00006f,y1          ; L5: 111 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffe880,b
        sub     y0,b
        move    b,x:(r7+$23)
        move    #>$00027b,y1          ; L6: 635 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffe44e,b
        sub     y0,b
        move    b,x:(r7+$24)
        move    #>$0000d2,y1          ; R0: 210 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$fff2df,b
        sub     y0,b
        move    b,x:(r7+$25)
        move    #>$000872,y1          ; R1: 2162 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$fff2df,b
        sub     y0,b
        move    b,x:(r7+$26)
        move    #>$0002dc,y1          ; R2: 732 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffe880,b
        sub     y0,b
        move    b,x:(r7+$27)
        move    #>$000639,y1          ; R3: 1593 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffe44e,b
        sub     y0,b
        move    b,x:(r7+$28)
        move    #>$0004ea,y1          ; R4: 1258 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffd975,b
        sub     y0,b
        move    b,x:(r7+$29)
        move    #>$0000c8,y1          ; R5: 200 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffcfa3,b
        sub     y0,b
        move    b,x:(r7+$2a)
        move    #>$000048,y1          ; R6: 72 x f
        mpy     x0,y1,a
        move    a1,y0
        move    #>$ffc973,b
        sub     y0,b
        move    b,x:(r7+$2b)
        move    #>$003dfd,m4
        move    #>$003dfd,m5
        move    x:(r7+$01),r5
        move    #>$1,n0
        do      n7,>pv_end
        move    x:(r7+$0d),a
        move    x:(r7+$0e),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$0e)
        move    x:(r7+$0f),a
        move    x:(r7+$10),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$10)
        move    x:(r7+$11),a
        move    x:(r7+$12),b
        sub     b,a
        asr     #$8,a,a
        add     b,a
        move    a,x:(r7+$12)
; Mono input / 8 (headroom), DC removed by a 48-bit one-pole high-pass (about 14 Hz).
        move    x:(r0),a
        move    x:(r0+n0),x0
        add     x0,a
        asr     #$3,a,a
        move    x:(r7+$04),b
        move    x:(r7+$05),b0
        sub     b,a
        move    a,x1                    ; high-passed input
        asr     #$9,a,a
        add     b,a
        move    a1,x:(r7+$04)
        move    a0,x:(r7+$05)
; Gate envelope: instant attack, 1/512 a sample release.
        move    x1,a
        abs     a
        move    x:(r7+$08),y0
        move    y0,b
        asr     #$9,b,b
        neg     b
        add     y0,b
        move    b,y0
        cmp     y0,a
        tlt     y0,a
        move    a,x:(r7+$08)
; Hold: reloaded while the envelope is over -42 dBFS, else counts down to 0.
        move    x:(r7+$09),b
        sub     #>$1,b
        move    #>$0,y0
        tlt     y0,b
        move    #>$004000,x0
        cmp     x0,a
        move    x:(r7+$13),y0
        tgt     y0,b
        move    b,x:(r7+$09)
; Gain: opens in about 1 ms while held, then falls 1/2048 a sample (-60 dB in about 320 ms) to 0.
        move    x:(r7+$0a),a
        tst     b
        beq     pv_grel
        move    a,y0
        move    #>$7fffff,a
        sub     y0,a
        asr     #$5,a,a
        add     y0,a
        bra     pv_gset
pv_grel:
        move    a,y0
        asr     #$b,a,a
        neg     a
        add     y0,a
        move    #>$001000,x0
        move    #>$0,y0
        cmp     x0,a
        tlt     y0,a
pv_gset:
        move    x:(r7+$13),b
        cmp     #>$000100,b
        move    #>$7fffff,y0
        tlt     y0,a
        move    a,x:(r7+$0a)
; A shut gate empties the tank: no feedback while the gain is 0.
        tst     a
        move    x:(r7+$0e),b
        move    #>$0,y0
        teq     y0,b
        move    b,x:(r7+$2e)
; Pre-delay.
        move    x1,y:(r5)
        move    x:(r7+$0c),b
        neg     b
        move    b,n5
        move    y:(r5+n5),a
; Input allpasses.
        move    #>$fff781,n5          ; allpass 142, g 0.75
        move    y:(r5+n5),b
        move    b,x0
        move    #>$600000,y1
        mac     -x0,y1,a
        move    #>$fff80f,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$fff715,n5          ; allpass 107, g 0.75
        move    y:(r5+n5),b
        move    b,x0
        move    #>$600000,y1
        mac     -x0,y1,a
        move    #>$fff780,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$fff599,n5          ; allpass 379, g 0.625
        move    y:(r5+n5),b
        move    b,x0
        move    #>$500000,y1
        mac     -x0,y1,a
        move    #>$fff714,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$fff483,n5          ; allpass 277, g 0.625
        move    y:(r5+n5),b
        move    b,x0
        move    #>$500000,y1
        mac     -x0,y1,a
        move    #>$fff598,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    a,x:(r7+$2f)
; Triangle LFO, about 0.6 Hz; the two modulated allpasses swing in opposite directions.
        move    x:(r7+$03),a
        add     #>$e4,a
        move    a1,x:(r7+$03)
        move    a1,x0
        move    x0,a
        abs     a
        move    a,x0
        move    x0,x:(r7+$15)
; Half A: mod1, d1, damping, decay, ap1, d2.
        move    x:(r7+$15),a
        move    a,b
        asr     #$13,a,a
        move    a1,x1                   ; whole samples, 0..15
        and     #>$07ffff,b
        asl     #$4,b,b
        move    b1,y0                   ; fraction
        move    x:(r7+$16),a
        sub     x1,a
        move    a,n5
        lua     (r5+n5),r4
        move    y:(r4)-,b
        move    y:(r4),a
        sub     b,a
        move    a,x0
        mpy     y0,x0,a
        add     b,a
        move    a,b                     ; interpolated read
        move    x:(r7+$2e),y1
        move    x:(r7+$1d),n5
        move    y:(r5+n5),x0
        move    x:(r7+$2f),a
        mac     x0,y1,a                 ; tank input + decay x other half
        move    b,x0
        move    #>$a66666,y1
        mac     -x0,y1,a
        move    #>$fff482,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$fff2df,n5
        move    a,y:(r5+n5)
        move    x:(r7+$17),n5
        move    y:(r5+n5),a
        move    x:(r7+$06),b
        sub     b,a
        move    a,x0
        move    x:(r7+$10),y1
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$06)
        move    a,x0
        move    x:(r7+$2e),y1
        mpy     x0,y1,a
        move    x:(r7+$18),n5
        move    y:(r5+n5),b
        move    b,x0
        move    #>$400000,y1
        mac     -x0,y1,a
        move    #>$ffe880,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$ffe44e,n5
        move    a,y:(r5+n5)
; Half B: mod2, d3, damping, decay, ap2, d4.
        move    x:(r7+$15),a
        move    a,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a,x0
        move    x0,a
        move    a,b
        asr     #$13,a,a
        move    a1,x1                   ; whole samples, 0..15
        and     #>$07ffff,b
        asl     #$4,b,b
        move    b1,y0                   ; fraction
        move    x:(r7+$1a),a
        sub     x1,a
        move    a,n5
        lua     (r5+n5),r4
        move    y:(r4)-,b
        move    y:(r4),a
        sub     b,a
        move    a,x0
        mpy     y0,x0,a
        add     b,a
        move    a,b                     ; interpolated read
        move    x:(r7+$2e),y1
        move    x:(r7+$19),n5
        move    y:(r5+n5),x0
        move    x:(r7+$2f),a
        mac     x0,y1,a                 ; tank input + decay x other half
        move    b,x0
        move    #>$a66666,y1
        mac     -x0,y1,a
        move    #>$ffdba4,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$ffd975,n5
        move    a,y:(r5+n5)
        move    x:(r7+$1b),n5
        move    y:(r5+n5),a
        move    x:(r7+$07),b
        sub     b,a
        move    a,x0
        move    x:(r7+$10),y1
        mpy     x0,y1,a
        add     b,a
        move    a,x:(r7+$07)
        move    a,x0
        move    x:(r7+$2e),y1
        mpy     x0,y1,a
        move    x:(r7+$1c),n5
        move    y:(r5+n5),b
        move    b,x0
        move    #>$400000,y1
        mac     -x0,y1,a
        move    #>$ffcfa3,n5
        move    a,y:(r5+n5)
        move    a,x0
        move    b,a
        mac     x0,y1,a
        move    #>$ffc973,n5
        move    a,y:(r5+n5)
; L: seven taps, x 0.6 x 16 (the input was / 8, the sum / 8 here, then 6 dB down), x gate gain, then MIX.
        move    x:(r7+$1e),n5
        move    y:(r5+n5),a
        move    x:(r7+$1f),n5
        move    y:(r5+n5),x0
        add     x0,a
        move    x:(r7+$20),n5
        move    y:(r5+n5),x0
        sub     x0,a
        move    x:(r7+$21),n5
        move    y:(r5+n5),x0
        add     x0,a
        move    x:(r7+$22),n5
        move    y:(r5+n5),x0
        sub     x0,a
        move    x:(r7+$23),n5
        move    y:(r5+n5),x0
        sub     x0,a
        move    x:(r7+$24),n5
        move    y:(r5+n5),x0
        sub     x0,a
        asr     #$3,a,a
        move    a,x0
        move    #>$4ccccd,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$0a),y1
        mpy     x0,y1,a
        asl     #$4,a,a
; Wet minus dry can pass full scale: scale it down for the multiplier and back up in the accumulator.
        move    x:(r7+$12),y1
        move    x:(r0),b
        sub     b,a
        asr     #$5,a,a
        move    a,x0
        mpy     x0,y1,a
        asl     #$5,a,a
        add     b,a
        move    a,x:(r0)+
; R: seven taps, x 0.6 x 16 (the input was / 8, the sum / 8 here, then 6 dB down), x gate gain, then MIX.
        move    x:(r7+$25),n5
        move    y:(r5+n5),a
        move    x:(r7+$26),n5
        move    y:(r5+n5),x0
        add     x0,a
        move    x:(r7+$27),n5
        move    y:(r5+n5),x0
        sub     x0,a
        move    x:(r7+$28),n5
        move    y:(r5+n5),x0
        add     x0,a
        move    x:(r7+$29),n5
        move    y:(r5+n5),x0
        sub     x0,a
        move    x:(r7+$2a),n5
        move    y:(r5+n5),x0
        sub     x0,a
        move    x:(r7+$2b),n5
        move    y:(r5+n5),x0
        sub     x0,a
        asr     #$3,a,a
        move    a,x0
        move    #>$4ccccd,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$0a),y1
        mpy     x0,y1,a
        asl     #$4,a,a
; Wet minus dry can pass full scale: scale it down for the multiplier and back up in the accumulator.
        move    x:(r7+$12),y1
        move    x:(r0),b
        sub     b,a
        asr     #$5,a,a
        move    a,x0
        mpy     x0,y1,a
        asl     #$5,a,a
        add     b,a
        move    a,x:(r0)+
        move    (r5)+
pv_end:
        nop
        move    r5,x:(r7+$01)
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        rts
