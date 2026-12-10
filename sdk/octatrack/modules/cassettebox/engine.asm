; CASSETTEBOX -- an original '80s cassette effect for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; The track goes onto a short tape, a ring of 1024 Y words at the slot's
; base (every FX1 base is 1024-aligned; FX2 bases are 16K-aligned), left at +0
; and right at +512: r5 writes left and r4 right, r2 and r3 read each dry 256
; behind, each stepping once a sample (m = $3ff), and r1 reads the head. The
; head reads d behind the writer (Q11.12), between two samples: d walks to a
; target each call, D0 (256) plus a slow sine drift, a wandering random,
; flutter and a decaying hiccup (WIDE parts the right channel's phases, its
; wander and its azimuth). The dry is read 256 behind, so MIX never combs.
; Each channel: the drive (x 4) and a cubic a - a^3/3, hiss on the tape
; (a 24-bit LCG, two steps a sample: left's word, then right's; seeded by the base), playback's top (a
; one-pole low-pass, DECK x TONE x wear x a dropout's dip), a head bump (110 Hz
; one-pole, DECK's level), dropouts' gain and crackle, then MIX.
; DECK: HIFI, HOME, POCKT, VHS (drift, flutter, drive, hiss, top, bump; VHS's
; negative bump cuts the lows).
; AGE: 0 keeps the tape fresh; 1-10 hold the wear; above it wears (AGE + 16) << 6 a call;
; wear lifts the drive, darkens the top, lowers the level and the bump, and
; scales the drift, flutter, hiss, dropouts, glitches, crackle and the pinch
; roller's thump (once a turn, about 0.9 Hz, a bump in speed and level).
;
; Knobs (value<<16): page 1 DRFT r6+0, FLUT r6+1, DRIV r6+2, HISS r6+3, GAPS
; r6+4, MIX r6+5; page 2 DECK slot 6 (r6+$c bits 16-23, 0-3), WIDE slot 7
; (r6+$c 8-15), DUST slot 8 (r6+$d 16-23), GLCH slot 9 (r6+$d 8-15), TONE slot
; 10 (r6+$e 16-23), AGE slot 11 (r6+$e 8-15).
;
; State (X, offsets from r7; init clears $00..$6f):
;   $00 the ring's base (Y)   $01 g, the artifacts' share (Q22)   $02 the pointer r5   $03 a dropout's frames left
;   $04 wear (Q23)   $05 LFSR   ($06/$07 unused)
;   The sample loop walks r6 (m6 linear) through $18..$21, then $08..$17, reading in order and writing 4 behind at
;   (r6+n6), n6 = -4, so its loads and stores ride in parallel moves:
;   $18 the click   $19 the hiss LCG (it is also right's last noise word)   $1a left's last noise word   $1b the hiss level
;   $1c/$1d right's and left's hiss x noise plus the click (a sample)   $1e/$1f left's head d (Q11.12) and its step
;   $20/$21 the drive and its step
;   $08-$0e left: its low-pass, its bump, its top's coefficient, its dropout gain, that gain's step, the bump's level,
;   MIX's step   $0f/$10 right's head d and its step
;   $11-$17 right: its low-pass, its bump, its top's coefficient, its dropout gain, that gain's step, the bump's level
;   (a copy), MIX
;   $22-$2d DRFT FLUT DRIV HISS GAPS MIX DECK WIDE DUST GLCH TONE AGE   $2e seeded   $2f wear's low word
;   $30/$31 drift's and flutter's swings (a call)   $32-$3b ten random words (a call)
;   $3c the speed bump, then the heads' centre (a call)   $3d WIDE's phase offset   $3e the call's loudest input
;   $40-$5f DECK's tables, four words each: drift, flutter, their rates, drive, hiss, top, bump
;   $60 half the drift's swing   $61 the level follower (loud highs dull, the hiss breathes)
;   $62 the pinch roller's phase   $63 the level (the roller's dip and wear's sag; it scales the dropout gain)
;   $64 right's wander, WIDE'd   $65 the drive's target   $66 drift's phase   $67 the hiccup's target   $68 flutter's phase
;   $69 the right head's wear phase   $6a a crease's frames left   $6b/$6c each channel's wander   $6d the dropout gain
;   $6e the hiccup (Q11.12)   $6f what the right head's level loses
; Nothing above $6f is touched. Every product is the signed mpy/mac x0,y1
; form. Labels are cb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$70,>cbi0
        move    a,x:(r5)+
cbi0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,x:(r7+$02)
        move    x0,r3
        move    #>$ffffff,m3
        do      #1024,>cbi1
        move    a,y:(r3)+
cbi1:
        nop
        move    x:(r7+$00),a
        move    #>$5a3c1f,x0
        eor     x0,a
        move    a1,x:(r7+$19)
        move    x:(r7+$00),a
        move    #>$2b1d5f,x0
        eor     x0,a
        move    a1,x:(r7+$05)
        move    #$10,x0
        move    x0,x:(r7+$1e)
        move    x0,x:(r7+$0f)
        move    #>$7fffff,x0
        move    x0,x:(r7+$0b)
        move    x0,x:(r7+$6d)
        move    x0,x:(r7+$14)
        move    #$01,x0
        move    x0,x:(r7+$40)
        move    #>$028000,x0
        move    x0,x:(r7+$41)
        move    #$03,x0
        move    x0,x:(r7+$42)
        move    #>$02c000,x0
        move    x0,x:(r7+$43)
        move    #>$003000,x0
        move    x0,x:(r7+$44)
        move    #>$006000,x0
        move    x0,x:(r7+$45)
        move    #>$00c000,x0
        move    x0,x:(r7+$46)
        move    #>$005000,x0
        move    x0,x:(r7+$47)
        move    #>$00068a,x0
        move    x0,x:(r7+$48)
        move    #>$000722,x0
        move    x0,x:(r7+$49)
        move    #>$000f75,x0
        move    x0,x:(r7+$4a)
        move    #>$000429,x0
        move    x0,x:(r7+$4b)
        move    #>$006aff,x0
        move    x0,x:(r7+$4c)
        move    #>$005338,x0
        move    x0,x:(r7+$4d)
        move    #>$0082c6,x0
        move    x0,x:(r7+$4e)
        move    #>$003580,x0
        move    x0,x:(r7+$4f)
        move    #$20,x0
        move    x0,x:(r7+$50)
        move    #$2a,x0
        move    x0,x:(r7+$51)
        move    #$3a,x0
        move    x0,x:(r7+$52)
        move    #$2c,x0
        move    x0,x:(r7+$53)
        move    #>$040c37,x0
        move    x0,x:(r7+$54)
        move    #>$0a2adb,x0
        move    x0,x:(r7+$55)
        move    #>$144961,x0
        move    x0,x:(r7+$56)
        move    #>$0e5ca1,x0
        move    x0,x:(r7+$57)
        move    #>$70e5a3,x0
        move    x0,x:(r7+$58)
        move    #>$61351e,x0
        move    x0,x:(r7+$59)
        move    #>$39a3b8,x0
        move    x0,x:(r7+$5a)
        move    #>$498e4d,x0
        move    x0,x:(r7+$5b)
        move    #>$2ccccd,x0
        move    x0,x:(r7+$5c)
        move    #>$2ccccd,x0
        move    x0,x:(r7+$5d)
        move    #$00,x0
        move    x0,x:(r7+$5e)
        move    #>$a33333,x0
        move    x0,x:(r7+$5f)
        rts

proc:
        move    #>$ffffff,m1
        move    r7,r1
; ---- the knobs: page 1 masked to $22..$27 (MIX 127 is whole), page 2 unpacked to $28..$2d
        move    #$7f,x0
        move    x:(r6+$0),a
        and     x0,a
        move    a1,x:(r7+$22)
        move    x:(r6+$1),a
        and     x0,a
        move    a1,x:(r7+$23)
        move    x:(r6+$2),a
        and     x0,a
        move    a1,x:(r7+$24)
        move    x:(r6+$3),a
        and     x0,a
        move    a1,x:(r7+$25)
        move    x:(r6+$4),a
        and     x0,a
        move    a1,x:(r7+$26)
        move    x:(r6+$5),b
        and     x0,b
        move    #>$7fffff,y0
        cmp     x0,b
        tge     y0,b
        move    b1,x:(r7+$27)
        move    x:(r6+$c),a
        and     x0,a
        asr     #16,a,a
        move    #>$3,y0
        cmp     y0,a
        tgt     y0,a
        move    a1,x:(r7+$28)
        move    #>$00ff00,x1
        move    x:(r6+$c),b
        and     x1,b
        asl     #8,b,b
        move    b1,x:(r7+$29)
        move    x:(r6+$d),a
        and     x0,a
        move    a1,x:(r7+$2a)
        move    x:(r6+$d),b
        and     x1,b
        asl     #8,b,b
        move    b1,x:(r7+$2b)
        move    x:(r6+$e),a
        and     x0,a
        move    a1,x:(r7+$2c)
        move    x:(r6+$e),b
        and     x1,b
        asl     #8,b,b
        move    b1,x:(r7+$2d)
; ---- ten random words, always in this order, to $32..$3b: wander L and R, a dropout's test, length and depth, a
; click's test and size, a glitch's test and kind, a crease's chance (its flicker, jitter and length share the
; click's size, a dropout's depth and its length); cbrn steps the LFSR in a, its 23-bit word to b1.
        move    x:(r7+$05),a
        move    #>$e10000,x0
        move    #>$7fffff,x1
        bsr     cbrn
        move    b1,x:(r7+$32)
        bsr     cbrn
        move    b1,x:(r7+$33)
        bsr     cbrn
        move    b1,x:(r7+$34)
        bsr     cbrn
        move    b1,x:(r7+$35)
        bsr     cbrn
        move    b1,x:(r7+$36)
        bsr     cbrn
        move    b1,x:(r7+$37)
        bsr     cbrn
        move    b1,x:(r7+$38)
        bsr     cbrn
        move    b1,x:(r7+$39)
        bsr     cbrn
        move    b1,x:(r7+$3a)
        bsr     cbrn
        move    b1,x:(r7+$3b)
        move    a1,x:(r7+$05)
; ---- wear: AGE 0 keeps the tape fresh; AGE 1-10 hold it; above, (AGE + 16) << 6 a call into wear's 48 bits, at most whole
        move    x:(r7+$2d),b
        tst     b
        bne     cbw1
        clr     a
        move    a,x:(r7+$04)
        move    a,x:(r7+$2f)
        bra     cbw2
cbw1:
        move    #$0a,x0
        cmp     x0,b
        ble     cbw2
        move    x:(r7+$04),a
        move    x:(r7+$2f),a0
        add     #>$100000,b
        asr     #18,b,b
        add     b,a
        move    #>$7fffff,b
        cmp     b,a
        tgt     b,a
        move    a1,x:(r7+$04)
        move    a0,x:(r7+$2f)
cbw2:
; ---- wear's own share of the artifacts: HISS, GAPS, DUST and GLCH each gain wear x a base (a worn tape hisses,
; drops out, crackles and glitches even from 0)
        move    x:(r7+$04),x0
        move    #$10,y1
        move    x:(r7+$25),a
        mac     x0,y1,a         #>$180000,y1
        move    a,x:(r7+$25)
        move    x:(r7+$26),a
        mac     x0,y1,a         #>$140000,y1
        move    a,x:(r7+$26)
        move    x:(r7+$2a),a
        mac     x0,y1,a         #>$0a0000,y1
        move    a,x:(r7+$2a)
        move    x:(r7+$2b),a
        mac     x0,y1,a
        move    a,x:(r7+$2b)
; g (Q22) at $01: AGE 0 applies the knobs at once (1); above, a fresh tape starts clean and every artifact grows
; with wear (2 wear): its knob at half wear, twice it worn out
        tfr     x0,a
        move    x:(r7+$2d),b
        tst     b
        move    #$40,x0
        teq     x0,a
        move    a1,x:(r7+$01)
; the level: the call's loudest input ($3e, limited) into a follower ($61), a quarter of the way up, a 64th down
        move    x:(r7+$3e),a
        move    x:(r7+$61),x0
        cmp     x0,a
        ble     cbe1
        sub     x0,a
        asr     #2,a,a
        bra     cbe2
cbe1:
        sub     x0,a
        asr     #6,a,a
cbe2:
        add     x0,a
        move    a1,x:(r7+$61)
        clr     a
        move    a,x:(r7+$3e)
; ---- the pinch roller: its phase (by the call's length); a pulse an eighth of a turn wide ($3c); the level ($63:
; 1 less the bump's dip and wear's sag), then the speed bump ($3c, from FLUT x g and wear)
        move    #>$000ab3,y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$62),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$62)
        bsr     cbtq
        move    x0,a
        sub     #>$600000,a
        asl     #2,a,a
        clr     b
        cmp     b,a
        tlt     b,a
        move    a,x:(r7+$3c)
        move    x:(r7+$23),x0
        move    #>$07ae14,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        tfr     x0,b            #>$0a3d71,y1
        move    x:(r7+$04),x0
        mac     x0,y1,b
        move    #>$7fffff,a
        move    b,y1
        move    x:(r7+$3c),x0
        mac     -x0,y1,a
        move    x:(r7+$04),x0
        move    #>$266666,y1
        mac     -x0,y1,a
        move    a,x:(r7+$63)
        move    x:(r7+$23),x0
        move    #>$00c000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        tfr     x0,b            #>$008000,y1
        move    x:(r7+$04),x0
        mac     x0,y1,b
        move    b,y1
        move    x:(r7+$3c),x0
        mpy     x0,y1,a
        move    a,x:(r7+$3c)
; ---- the deck's figures (x:(r1+n1), r1 = r7, n1 = DECK + $40 drift, $44 flutter, $48/$4c their rates, $50 drive,
; $54 hiss, $58 top, $5c bump): the drive's target ($65), the hiss, the top, the bump, the swings
        move    x:(r7+$24),x0
        move    #$3c,y1
        move    x:(r7+$28),a
        add     #>$50,a
        move    a1,n1
        nop
        move    x:(r1+n1),b
        mac     x0,y1,b
        move    x:(r7+$04),x0
        move    #$14,y1
        mac     x0,y1,b
        move    b,x:(r7+$65)
        move    x:(r7+$28),a
        add     #>$54,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    x:(r7+$25),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$1b)
; the top: DECK x TONE (1 - TONE x g x TONE_K, to x1) x wear (1 - wear x WEAR_HF, to y0)
        move    x:(r7+$2c),x0
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    #$60,y1
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,x1
        move    x:(r7+$04),x0
        move    #>$4ccccd,y1
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,y0
        move    x:(r7+$28),a
        add     #>$58,a
        move    a1,n1
        nop
        move    x:(r1+n1),x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x0
        move    y0,y1
        mpy     x0,y1,a
        move    a,x0
; a dropout muffles before it dips: x f twice, f = the dropout gain without the level's sag
        move    x:(r7+$0b),b
        add     #>$7fffff,b
        move    x:(r7+$63),y1
        sub     y1,b
        move    b,y1
        mpy     x0,y1,a
        move    a,x0
        mpy     x0,y1,a
        move    a,x1
; loud highs dull out: the top x (1 - level x DRIV x HFSAT)
        move    x:(r7+$24),x0
        move    #$60,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$61),x0
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,y1
        move    x1,x0
        mpy     x0,y1,a
        move    a,x:(r7+$0a)
; uneven heads: the right head's wear wanders ($69); its top less top x dull to $3f, its level's loss dull x LVL_IMB to $6f
        move    #>$000098,y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$69),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$69)
        bsr     cbtq
        move    #>$19999a,y1
        mpy     x0,y1,a
        add     #>$200000,a
        move    a,x0
        move    x:(r7+$04),y1
        mpy     x0,y1,b
        move    b,y1
        move    x:(r7+$0a),x0
        tfr     x0,a
        mac     -x0,y1,a
        move    a,x:(r7+$13)
        move    y1,x0
        move    #>$266666,y1
        mpy     x0,y1,a
        move    a,x:(r7+$6f)
; the hiss breathes a little: x (BREATH + level x BREATH_R)
        move    x:(r7+$61),x0
        move    #>$266666,y1
        mpy     x0,y1,a
        add     #>$59999a,a
        move    a,y1
        move    x:(r7+$1b),x0
        mpy     x0,y1,a
        move    a,x:(r7+$1b)
; the swings: drift's ($30, and half of it at $60) and flutter's ($31), each x g
        move    x:(r7+$28),a
        add     #>$40,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    x:(r7+$22),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$30)
        asr     #1,a,a
        move    a,x:(r7+$60)
        move    x:(r7+$28),a
        add     #>$44,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    x:(r7+$23),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$31)
; ---- drift's and flutter's phases (by the call's length); each channel's wander a 256th of the way to a new random word
        move    x:(r7+$28),a
        add     #>$48,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$66),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$66)
        move    x:(r7+$28),a
        add     #>$4c,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$68),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$68)
        move    x:(r7+$32),a
        sub     #>$400000,a
        asl     #1,a,a
        move    x:(r7+$6b),x0
        sub     x0,a
        asr     #8,a,a
        add     x0,a
        move    a1,x:(r7+$6b)
        move    x:(r7+$33),a
        sub     #>$400000,a
        asl     #1,a,a
        move    x:(r7+$6c),x0
        sub     x0,a
        asr     #8,a,a
        add     x0,a
        move    a1,x:(r7+$6c)
; WIDE: the right channel's phase offset ($3d), its wander between left's and its own ($64), the hiccup settling;
; the hiccup, the pinch roller's bump and the tape's centre D0 to $3c
        move    x:(r7+$29),y1
        move    #$20,x0
        mpy     x0,y1,a
        move    a1,x:(r7+$3d)
        move    x:(r7+$6c),a
        move    x:(r7+$6b),x1
        sub     x1,a
        move    a,x0
        mpy     x0,y1,a
        add     x1,a
        move    a,x:(r7+$64)
        move    x:(r7+$67),x0
        move    x:(r7+$6e),y0
        tfr     x0,a            #>$6ccccd,y1
        sub     y0,a
        asr     #4,a,a
        add     y0,a
        move    a1,x:(r7+$6e)
        mpy     x0,y1,b
        move    b,x:(r7+$67)
        move    x:(r7+$3c),x1
        add     x1,a
        add     #>$100000,a
        move    a1,x:(r7+$3c)
; a crease passing: both tops flicker (x 1 - a random word x CR_HF), the head jitters (a random word x CR_D)
        move    x:(r7+$6a),a
        tst     a
        ble     cbk1
        move    x:(r7+$38),x0
        move    #>$666666,y1
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,y1
        move    x:(r7+$0a),x0
        mpy     x0,y1,a
        move    a,x:(r7+$0a)
        move    x:(r7+$13),x0
        mpy     x0,y1,a
        move    a,x:(r7+$13)
        move    x:(r7+$36),a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        move    #>$001800,y1
        mpy     x0,y1,a
        move    x:(r7+$3c),x0
        add     x0,a
        move    a,x:(r7+$3c)
cbk1:
; ---- left's head target, clamped, and its step a sample (a 16th of the way)
        move    x:(r7+$66),a
        bsr     cbsn
        move    x:(r7+$30),y1
        mpy     x0,y1,b
        move    x:(r7+$60),y1
        move    x:(r7+$6b),x0
        mac     x0,y1,b
        move    x:(r7+$68),a
        bsr     cbtq
        move    x:(r7+$31),y1
        mac     x0,y1,b
        move    x:(r7+$3c),x0
        add     x0,b
        move    x:(r7+$1e),y0
        bsr     cbcl
        move    b,x:(r7+$1f)
; ---- right's head target, clamped, and its step a sample (a 16th of the way)
        move    x:(r7+$66),a
        move    x:(r7+$3d),x0
        add     x0,a
        bsr     cbsn
        move    x:(r7+$30),y1
        mpy     x0,y1,b
        move    x:(r7+$60),y1
        move    x:(r7+$64),x0
        mac     x0,y1,b
        move    x:(r7+$68),a
        move    x:(r7+$3d),x0
        add     x0,a
        add     x0,a
        bsr     cbtr
        move    x:(r7+$31),y1
        mac     x0,y1,b
        move    x:(r7+$3c),x0
        add     x0,b
        move    x:(r7+$29),x0
        move    #>$003000,y1
        mpy     x0,y1,a
        move    a,x0
        add     x0,b
        move    x:(r7+$0f),y0
        bsr     cbcl
        move    b,x:(r7+$10)
; ---- a dropout: one under way counts down, else GAPS (x wear) may start one
        move    x:(r7+$03),a
        tst     a
        ble     cbg1
        move    n7,x0
        sub     x0,a
        move    a1,x:(r7+$03)
        tst     a
        bgt     cbg3
        clr     a
        move    a,x:(r7+$03)
        move    #>$7fffff,x0
        move    x0,x:(r7+$6d)
        bra     cbg3
cbg1:
        move    x:(r7+$26),x0
        move    x0,y1
        mpy     x0,y1,a         #>$008000,y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$34),a
        cmp     x0,a
        bge     cbg3
        move    x:(r7+$35),x0
        move    #>7938,y1
        mpy     x0,y1,a
        move    a1,x0
        move    #>441,a
        add     x0,a
        move    a1,x:(r7+$03)
        move    x:(r7+$36),x0
        move    #$60,y1
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,x:(r7+$6d)
cbg3:
; ---- a glitch (GLCH x wear): a speed hiccup, or (none under way) a lost head contact
        move    x:(r7+$2b),x0
        move    x0,y1
        mpy     x0,y1,a         #>$004000,y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$39),a
        cmp     x0,a
        bge     cbg6
        move    x:(r7+$3a),a
        and     #>$400000,a
        tst     a
        beq     cbg4
        move    x:(r7+$3a),a
        sub     #>$600000,a
        asl     #2,a,a
        move    a,x0
        move    #$03,y1
        mpy     x0,y1,a
        move    a,x:(r7+$67)
        bra     cbg6
cbg4:
        move    x:(r7+$03),a
        tst     a
        bne     cbg6
        move    x:(r7+$3a),x0
        move    #>882,y1
        mpy     x0,y1,a
        move    a1,x0
        move    #>441,a
        add     x0,a
        move    a1,x:(r7+$03)
        move    #>$0ccccd,x0
        move    x0,x:(r7+$6d)
cbg6:
; ---- a click (DUST x wear): its size a random word x DUST's loudest
        move    x:(r7+$2a),x0
        move    x0,y1
        mpy     x0,y1,a         #$01,y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$37),a
        cmp     x0,a
        bge     cbg7
        move    x:(r7+$2a),x0
        move    #$0c,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$38),a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        mpy     x0,y1,a
        move    a,x:(r7+$18)
cbg7:
; ---- a crease (GAPS x wear): one passing counts down, else one may start
        move    x:(r7+$6a),a
        tst     a
        ble     cbk2
        move    n7,x0
        sub     x0,a
        move    a1,x:(r7+$6a)
        tst     a
        bgt     cbk3
        clr     a
        move    a,x:(r7+$6a)
        bra     cbk3
cbk2:
        move    x:(r7+$26),x0
        move    x0,y1
        mpy     x0,y1,a         #>$004000,y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$3b),a
        cmp     x0,a
        bge     cbk3
        move    x:(r7+$35),x0
        move    #>2646,y1
        mpy     x0,y1,a
        move    a1,x0
        move    #>3087,a
        add     x0,a
        move    a1,x:(r7+$6a)
cbk3:
; the bump's level ($3b, once the crease's random word there is read)
        move    x:(r7+$28),a
        add     #>$5c,a
        move    a1,n1
        nop
        move    x:(r1+n1),a
        move    x:(r7+$04),x0
        move    #>$266666,y1
        mac     -x0,y1,a
        move    a,x:(r7+$0d)
        move    a,x:(r7+$16)
; ---- the runs: the first call snaps them; then the drive and MIX walk a 16th of the way a call, the dropout gain
; (x the level) a 512th, a lost contact a 64th; the right head's gain its own level's
        move    x:(r7+$2e),a
        tst     a
        bne     cbf1
        move    x:(r7+$65),x0
        move    x0,x:(r7+$20)
        move    x:(r7+$27),x0
        move    x0,x:(r7+$17)
        move    #>$1,x0
        move    x0,x:(r7+$2e)
cbf1:
        move    x:(r7+$65),a
        move    x:(r7+$20),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$21)
        move    x:(r7+$6d),x0
        move    x:(r7+$63),y1
        mpy     x0,y1,a
        move    a,x1
        move    x:(r7+$0b),x0
        sub     x0,a
        move    x:(r7+$6d),b
        move    #>$0ccccd,y0
        cmp     y0,b
        beq     cbf2
        asr     #3,a,a
cbf2:
        asr     #6,a,a
        move    a,x:(r7+$0c)
        move    x:(r7+$6f),y1
        move    x1,x0
        tfr     x1,a
        mac     -x0,y1,a
        move    x:(r7+$14),x0
        sub     x0,a
        cmp     y0,b
        beq     cbf3
        asr     #3,a,a
cbf3:
        asr     #6,a,a
        move    a,x:(r7+$15)
        move    x:(r7+$27),a
        move    x:(r7+$17),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$0e)
; ---- a filter state or click within SNAP of zero is zero (truncation would hold it a few LSB off)
        move    #>64,x0
        move    #0,y0
        move    x:(r7+$08),a
        abs     a
        cmp     x0,a
        bgt     cbn0
        move    y0,x:(r7+$08)
cbn0:
        move    x:(r7+$11),a
        abs     a
        cmp     x0,a
        bgt     cbn1
        move    y0,x:(r7+$11)
cbn1:
        move    x:(r7+$09),a
        abs     a
        cmp     x0,a
        bgt     cbn2
        move    y0,x:(r7+$09)
cbn2:
        move    x:(r7+$12),a
        abs     a
        cmp     x0,a
        bgt     cbn3
        move    y0,x:(r7+$12)
cbn3:
        move    x:(r7+$18),a
        abs     a
        cmp     x0,a
        bgt     cbn4
        move    y0,x:(r7+$18)
cbn4:
; ---- the samples: straight-line. r5 the tape at the writer (m5 = $3ff), every read and write at (r5) or (r5+n5).
; y1 and y0 carry the LCG's A and C into each sample (loaded by the right channel's last instructions).
        move    x:(r7+$02),r5
        move    #>$3ff,m5
        move    #>$19660d,y1
        move    #>$6ef35f,y0
        do      n7,>cbsl
; the hiss: two LCG steps, v = v x A + C (the low word): left's word nl to x1, right's nr to y0 and $19 (it is also
; right's last word); the click falls ($18)
        move    x:(r7+$19),x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,b
        add     y0,b
        move    b1,x0
        mpy     x0,y1,a         #>$4ccccd,y1
        move    x0,x1
        asr     #1,a,a
        move    a0,b
        add     y0,b
        move    x:(r7+$18),x0
        mpy     x0,y1,a         b1,y0
        move    a,x:(r7+$18)
; tilted bright (each word less half the last), x the hiss level, plus the click: left's to $1d, right's to $1c
        move    x:(r7+$1a),b
        asr     b
        move    b,x0
        tfr     x1,b
        sub     x0,b
        move    x1,x:(r7+$1a)
        move    a,x1
        tfr     x1,a            b,x0
        move    x:(r7+$1b),y1
        mac     x0,y1,a
        move    a1,x:(r7+$1d)
        move    x:(r7+$19),b
        asr     b
        move    b,x0
        tfr     y0,b
        sub     x0,b
        move    y0,x:(r7+$19)
        tfr     x1,a            b,x0
        mac     x0,y1,a
        move    a1,x:(r7+$1c)
; onto the tape (left at +0, right at +512) and the call's loudest input, either channel ($3e, +1 limited)
        move    x:(r0)+,a
        move    x:(r0)-,b
        move    a,y:(r5)
        move    #>$200,n5
        abs     a
        move    b,y:(r5+n5)
        abs     b
        max     a,b
        move    x:(r7+$3e),x0
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r7+$3e)
; ---- left: the head at d (Q11.12), read between its two samples
        move    x:(r7+$1e),a
        move    x:(r7+$1f),x0
        add     x0,a
        move    a,x:(r7+$1e)
        move    #>$ffffff,b
        sub     a,b
        move    #>$fff,x0
        asr     #12,b,b
        and     x0,a
        move    b1,n5
        asl     #11,a,a
        move    a1,y1
        move    y:(r5+n5),a
        add     #>$1,b
        move    b1,n5
        move    x:(r7+$21),y0
        move    y:(r5+n5),x1
        sub     x1,a
        move    a,x0
        mpy     x0,y1,a
        add     x1,a
; the drive (x 4, stepping here for both channels), then hiss and crackle (the word at $1d) and the tape's cubic
        move    x:(r7+$20),b
        add     y0,b            a,x0
        move    b,x:(r7+$20)
        move    b,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    x:(r7+$1d),b
        move    a,x0
        add     x0,b
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a         #>$2aaaab,y1
        move    a,x0
        mac     -x0,y1,b
; playback's top (a one-pole low-pass), then the head bump
        move    x:(r7+$08),x1
        sub     x1,b
        move    b,x0
        move    x:(r7+$0a),y1
        mpy     x0,y1,a         #>$01fd8c,y1
        move    x:(r7+$09),y0
        add     x1,a
        move    a1,x:(r7+$08)
        sub     y0,a            a,x1
        move    a,x0
        mpy     x0,y1,a
        add     y0,a
; dropouts (the gain stepping), then MIX against the dry (256 behind)
        move    x:(r7+$0c),y0
        move    x:(r7+$0b),b
        add     y0,b            a,x0
        move    a1,x:(r7+$09)
        move    x:(r7+$0d),y1
        mpy     x0,y1,a
        add     x1,a            b,y1
        move    a,x0
        move    b,x:(r7+$0b)
        move    #>$ffff00,n5
        mpy     x0,y1,a
        move    y:(r5+n5),x1
        move    x:(r7+$17),b
        move    x:(r7+$0e),y1
        sub     x1,a
        add     y1,b            a,x0
        move    b,x:(r7+$17)
        move    b,y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x:(r0)+
; ---- right: the head at d (Q11.12), read between its two samples
        move    x:(r7+$0f),a
        move    x:(r7+$10),x0
        add     x0,a
        move    a,x:(r7+$0f)
        move    #>$1fffff,b
        sub     a,b
        move    #>$fff,x0
        asr     #12,b,b
        and     x0,a
        move    b1,n5
        asl     #11,a,a
        move    a1,y1
        move    y:(r5+n5),a
        add     #>$1,b
        move    b1,n5
        move    x:(r7+$21),y0
        move    y:(r5+n5),x1
        sub     x1,a
        move    a,x0
        mpy     x0,y1,a
        add     x1,a
; the drive (x 4), then hiss and crackle (the word at $1c) and the tape's cubic, a - a^3 / 3
        move    x:(r7+$20),y1
        move    a,x0
        mpy     x0,y1,a
        asl     #2,a,a
        move    x:(r7+$1c),b
        move    a,x0
        add     x0,b
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a         #>$2aaaab,y1
        move    a,x0
        mac     -x0,y1,b
; playback's top (a one-pole low-pass), then the head bump
        move    x:(r7+$11),x1
        sub     x1,b
        move    b,x0
        move    x:(r7+$13),y1
        mpy     x0,y1,a         #>$01fd8c,y1
        move    x:(r7+$12),y0
        add     x1,a
        move    a1,x:(r7+$11)
        sub     y0,a            a,x1
        move    a,x0
        mpy     x0,y1,a
        add     y0,a
; dropouts (the gain stepping), then MIX against the dry (256 behind)
        move    x:(r7+$15),y0
        move    x:(r7+$14),b
        add     y0,b            a,x0
        move    a1,x:(r7+$12)
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        add     x1,a            b,y1
        move    a,x0
        move    b,x:(r7+$14)
        move    #>$100,n5
        mpy     x0,y1,a
        move    y:(r5+n5),x1
        sub     x1,a            #>$6ef35f,y0
        move    a,x0
        move    x:(r7+$17),y1
        mpy     x0,y1,a         #>$19660d,y1
        add     x1,a
        move    a,x:(r0)+
        move    (r5)+
cbsl:
        nop
        move    r5,x:(r7+$02)
; Back to linear addressing, as the code after us expects: m5 held the ring's modulus.
cbzz:
        move    #>$ffffff,m5
        rts

; b = a head's step a sample from its target b and its d y0: the target clamped to DMIN..DMAX, a 16th of the way,
; at most STEPMAX either way.
cbcl:
        move    #>$1fd000,x0
        cmp     x0,b
        tgt     x0,b
        move    #>$002000,x0
        cmp     x0,b
        tlt     x0,b
        sub     y0,b
        asr     #4,b,b
        move    #>246,x0
        cmp     x0,b
        tgt     x0,b
        move    #>$ffff0a,x0
        cmp     x0,b
        tlt     x0,b
        rts

; x0 = a sine of the phase a1 (Q23 cycles): the triangle t, then t + t/2 - t^3/2 (b is used).
cbsn:
        bsr     cbtr
        move    x0,y1
        tfr     x0,b
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a         #$40,y1
        mac     x0,y1,b         a,x0
        mac     -x0,y1,b
        move    b,x0
        rts

; x0 = a triangle of the phase a1 (Q23 cycles), -1 .. 1: 4 (1/4 - |phase - 1/2|), which is 4 (phase - 1/4) over the
; first half and 4 (3/4 - phase) over the second; cbtq takes a phase already within $7fffff.
cbtr:
        and     #>$7fffff,a
cbtq:
        sub     #>$400000,a
        abs     a
        neg     a
        add     #>$200000,a
        asl     #2,a,a
        move    a,x0
        rts

; b1 = the next random word (23 bits); a carries the LFSR, x0 its taps, x1 the mask.
cbrn:
        lsr     a
        bcc     cbrc
        eor     x0,a
cbrc:
        move    a1,b
        and     x1,b
        rts
