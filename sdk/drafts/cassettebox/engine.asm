; CASSETTEBOX -- an original '80s cassette effect for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; The track goes onto a short tape, a ring of 1024 Y words at the slot's
; base (every FX1 base is 1024-aligned; FX2 bases are 16K-aligned), left at +0
; and right at +512, one pointer r5 (m5 = $3ff) stepping once a sample and
; every read and write at (r5+n5), as Mini Verb and E-Verb address theirs. The
; head reads d behind the writer (Q11.12), between two samples: d walks to a
; target each call, D0 (256) plus a slow sine drift, a wandering random,
; flutter and a decaying hiccup (WIDE parts the right channel's phases, its
; wander and its azimuth). The dry is read 256 behind, so MIX never combs.
; Each channel: the drive (x 4) and a cubic a - a^3/3, hiss on the tape
; (a 24-bit LCG, two steps a sample: left's word, then right's; seeded by the base), playback's top (a
; one-pole low-pass, DECK x TONE x wear x a dropout's dip), a head bump (110 Hz
; one-pole, DECK's level), dropouts' gain and crackle, then MIX.
; DECK: STUDIO, HOME, POCKET, VHS (drift, flutter, drive, hiss, top, bump; VHS's
; negative bump cuts the lows).
; AGE: 0 keeps the tape fresh; above it wears (AGE + 16) << 6 a call (48-bit);
; wear lifts the drive, darkens the top, lowers the level and the bump, and
; scales the drift, flutter, hiss, dropouts, glitches, crackle and the pinch
; roller's thump (once a turn, about 0.9 Hz, a bump in speed and level).
;
; Knobs (value<<16): page 1 DRFT r6+0, FLUT r6+1, DRIV r6+2, HISS r6+3, GAPS
; r6+4, MIX r6+5; page 2 DECK slot 6 (r6+$c bits 16-23, 0-3), WIDE slot 7
; (r6+$c 8-15), DUST slot 8 (r6+$d 16-23), GLCH slot 9 (r6+$d 8-15), TONE slot
; 10 (r6+$e 16-23), AGE slot 11 (r6+$e 8-15).
;
; State (X, offsets from r7; init clears $00..$70):
;   $00 the ring's base (Y)   $01 g, the artifacts' share (Q22)   $02 the pointer r5   $03 the hiss LCG (left's noise)   $04 wear (Q23)
;   $05 LFSR   $06/$07 each head's d (Q11.12)   $08/$09 its step a sample   $0a drift's phase   $0b flutter's
;   $0c/$0d each channel's wander   $0e/$0f playback's low-pass states   $10/$11 the bump's states
;   $12/$13 the drive and its step   $14/$15 the dropout gain and its step   $16/$17 MIX and its step
;   $18 the click   $1a the top's coefficient   $1b the bump's level   $1c the hiss level
;   $19 left's last noise word   $1d a dropout's frames left   $1e its gain   $1f the hiccup (Q11.12)   $20 the right head's dropout gain
;   $21-$2c DRFT FLUT DRIV HISS GAPS MIX DECK WIDE DUST GLCH TONE AGE   $2d/$2e each channel's even-harmonic offset   $2f right's last noise word
;   $30/$31 drift's and flutter's swings (a call), then each channel's softened noise (a sample)   $32-$3a nine random words   $3b right's noise
;   $3c the dry (scratch)   $3d WIDE's phase offset, then the right head's gain step   $3e right's wander, then the even
;   harmonic's k   $3f the drive's target, then the right head's top (the samples read these at short offsets)
;   $40-$5f DECK's tables, four words each: drift, flutter, their rates, drive, hiss, top, bump
;   $60 the call's loudest input, either channel (halved)   $61 the level follower (loud highs dull, the hiss breathes)
;   $62 the pinch roller's phase   $63 the level (the roller's dip and wear's sag; it scales the dropout gain)
;   $64 wear's low word   $65 seeded   $66 the right head's top   $67 the hiccup's target
;   $69 the right head's wear phase   $6a a crease's frames left   $6d its chance's random word
;   $6f what the right head's level loses   $70 the even harmonic's k
; Nothing above $70 is touched. Every product is the signed mpy/mac x0,y1
; form. Labels are cb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$71,>cbi0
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
        move    a1,x:(r7+$03)
        move    x:(r7+$00),a
        move    #>$2b1d5f,x0
        eor     x0,a
        move    a1,x:(r7+$05)
        move    #>$100000,x0
        move    x0,x:(r7+$06)
        move    x0,x:(r7+$07)
        move    #>$7fffff,x0
        move    x0,x:(r7+$14)
        move    x0,x:(r7+$1e)
        move    x0,x:(r7+$20)
        move    #>$010000,x0
        move    x0,x:(r7+$40)
        move    #>$020000,x0
        move    x0,x:(r7+$41)
        move    #>$030000,x0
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
        move    #>$000a1b,x0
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
        move    #>$200000,x0
        move    x0,x:(r7+$50)
        move    #>$2a0000,x0
        move    x0,x:(r7+$51)
        move    #>$3a0000,x0
        move    x0,x:(r7+$52)
        move    #>$2c0000,x0
        move    x0,x:(r7+$53)
        move    #>$0014ad,x0
        move    x0,x:(r7+$54)
        move    #>$003a45,x0
        move    x0,x:(r7+$55)
        move    #>$00a43b,x0
        move    x0,x:(r7+$56)
        move    #>$00679f,x0
        move    x0,x:(r7+$57)
        move    #>$70e5a3,x0
        move    x0,x:(r7+$58)
        move    #>$59dee0,x0
        move    x0,x:(r7+$59)
        move    #>$39a3b8,x0
        move    x0,x:(r7+$5a)
        move    #>$498e4d,x0
        move    x0,x:(r7+$5b)
        move    #>$2ccccd,x0
        move    x0,x:(r7+$5c)
        move    #>$200000,x0
        move    x0,x:(r7+$5d)
        move    #>$000000,x0
        move    x0,x:(r7+$5e)
        move    #>$a33333,x0
        move    x0,x:(r7+$5f)
        rts

proc:
        move    #>$ffffff,m1
        move    r7,r1
; ---- the knobs
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    a1,x:(r7+$21)
        move    x:(r6+$1),a
        and     #>$7f0000,a
        move    a1,x:(r7+$22)
        move    x:(r6+$2),a
        and     #>$7f0000,a
        move    a1,x:(r7+$23)
        move    x:(r6+$3),a
        and     #>$7f0000,a
        move    a1,x:(r7+$24)
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    a1,x:(r7+$25)
        move    x:(r6+$5),a
        and     #>$7f0000,a
        move    #>$7f0000,x0
        cmp     x0,a
        move    #>$7fffff,x0
        tge     x0,a
        move    a1,x:(r7+$26)
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>$3,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$27)
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$28)
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x:(r7+$29)
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$2a)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r7+$2b)
        move    x:(r6+$e),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$2c)
; ---- wear: AGE 0 keeps the tape fresh; above, AGE << 6 a call into wear's 48 bits, at most whole
        move    x:(r7+$2c),b
        tst     b
        bne     cbw1
        clr     a
        move    a,x:(r7+$04)
        move    a,x:(r7+$64)
        bra     cbw2
cbw1:
        move    x:(r7+$04),a
        move    x:(r7+$64),a0
        add     #>$100000,b
        asr     #18,b,b
        add     b,a
        move    #>$7fffff,b
        cmp     b,a
        tgt     b,a
        move    a1,x:(r7+$04)
        move    a0,x:(r7+$64)
cbw2:
; ---- wear's own share of the artifacts: HISS, GAPS, DUST and GLCH each gain wear x a base (a worn tape hisses,
; drops out, crackles and glitches even from 0)
        move    x:(r7+$24),a
        move    x:(r7+$04),x0
        move    #>$100000,y1
        mac     x0,y1,a
        move    a,x:(r7+$24)
        move    x:(r7+$25),a
        move    x:(r7+$04),x0
        move    #>$180000,y1
        mac     x0,y1,a
        move    a,x:(r7+$25)
        move    x:(r7+$29),a
        move    x:(r7+$04),x0
        move    #>$140000,y1
        mac     x0,y1,a
        move    a,x:(r7+$29)
        move    x:(r7+$2a),a
        move    x:(r7+$04),x0
        move    #>$0a0000,y1
        mac     x0,y1,a
        move    a,x:(r7+$2a)
; g (Q22) at $01: AGE 0 applies the knobs at once (1); above, a fresh tape starts clean and every artifact grows
; with wear (2 wear): its knob at half wear, twice it worn out
        move    x:(r7+$04),a
        move    x:(r7+$2c),b
        tst     b
        move    #>$400000,x0
        teq     x0,a
        move    a1,x:(r7+$01)
; the level: the call's loudest left input (halved, $60) into a follower ($61), a quarter of the way up, a 64th down
        move    x:(r7+$60),a
        asl     #1,a,a
        move    a,x1
        move    x1,a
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
        move    a,x:(r7+$60)
; ---- the pinch roller: its phase (by the call's length); a pulse an eighth of a turn wide ($3c); the speed bump
; ($3b, from FLUT x g and wear) and the level ($63: 1 less the bump's dip and wear's sag)
        move    #>$000ab3,y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$62),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$62)
        bsr     cbtr
        move    x0,a
        sub     #>$600000,a
        asl     #2,a,a
        clr     b
        cmp     b,a
        tlt     b,a
        move    a,x:(r7+$3c)
        move    x:(r7+$22),x0
        move    #>$00c000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x0,b
        move    x:(r7+$04),x0
        move    #>$008000,y1
        mac     x0,y1,b
        move    b,y1
        move    x:(r7+$3c),x0
        mpy     x0,y1,a
        move    a,x:(r7+$3b)
        move    x:(r7+$22),x0
        move    #>$07ae14,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x0,b
        move    x:(r7+$04),x0
        move    #>$0a3d71,y1
        mac     x0,y1,b
        move    b,y1
        move    x:(r7+$3c),x0
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    x:(r7+$04),x0
        move    #>$266666,y1
        mpy     x0,y1,b
        sub     b,a
        move    a,x:(r7+$63)
; ---- the deck's figures: the drive, the hiss, the top, the bump, the swings
        move    x:(r7+$27),a
        add     #>$50,a
        move    a1,n1
        nop
        move    x:(r1+n1),x0
        move    x0,b
        move    x:(r7+$23),x0
        move    #>$3c0000,y1
        mac     x0,y1,b
        move    x:(r7+$04),x0
        move    #>$140000,y1
        mac     x0,y1,b
        move    b,x:(r7+$3f)
        move    x:(r7+$23),x0
        move    #>$11eb85,y1
        mpy     x0,y1,a
        add     #>$07ae14,a
        move    a,x:(r7+$70)
        move    x:(r7+$27),a
        add     #>$54,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    x:(r7+$24),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x0,x:(r7+$1c)
        move    x:(r7+$2b),x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    #>$7fffff,a
        move    #>$600000,y1
        mpy     x0,y1,b
        sub     b,a
        move    a,x:(r7+$3c)
        move    #>$7fffff,a
        move    x:(r7+$04),x0
        move    #>$4ccccd,y1
        mpy     x0,y1,b
        sub     b,a
        move    a,x:(r7+$3d)
        move    x:(r7+$27),a
        add     #>$58,a
        move    a1,n1
        nop
        move    x:(r1+n1),x0
        move    x:(r7+$3c),y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$3d),y1
        mpy     x0,y1,a
        move    a,x0
; a dropout muffles before it dips: x f twice, f = the dropout gain without the level's sag
        move    x:(r7+$14),b
        add     #>$7fffff,b
        move    x:(r7+$63),y1
        sub     y1,b
        move    b,y1
        mpy     x0,y1,a
        move    a,x0
        mpy     x0,y1,a
        move    a,x1
; loud highs dull out: the top x (1 - level x DRIV x HFSAT)
        move    x:(r7+$23),x0
        move    #>$600000,y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$61),x0
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    a,y1
        move    x1,x0
        mpy     x0,y1,a
        move    a,x:(r7+$1a)
; uneven heads: the right head's wear wanders ($69); its top less top x dull to $66, its level's loss dull x LVL_IMB to $6f
        move    #>$000098,y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$69),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$69)
        bsr     cbtr
        move    #>$19999a,y1
        mpy     x0,y1,a
        add     #>$200000,a
        move    a,x0
        move    x:(r7+$04),y1
        mpy     x0,y1,b
        move    b,x1
        move    x1,y1
        move    x:(r7+$1a),x0
        mpy     x0,y1,b
        move    x0,a
        sub     b,a
        move    a,x:(r7+$66)
        move    x1,x0
        move    #>$266666,y1
        mpy     x0,y1,a
        move    a,x:(r7+$6f)
; the hiss breathes: x (BREATH + level x BREATH_R)
        move    x:(r7+$61),x0
        move    #>$533333,y1
        mpy     x0,y1,a
        move    #>$2ccccd,x0
        add     x0,a
        move    a,y1
        move    x:(r7+$1c),x0
        mpy     x0,y1,a
        move    a,x:(r7+$1c)
        move    x:(r7+$27),a
        add     #>$5c,a
        move    a1,n1
        nop
        move    x:(r1+n1),x0
        move    x0,a
        move    x:(r7+$04),x0
        move    #>$266666,y1
        mpy     x0,y1,b
        sub     b,a
        move    a,x:(r7+$1b)
        move    x:(r7+$27),a
        add     #>$40,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    x:(r7+$21),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x0,x:(r7+$30)
        move    x:(r7+$27),a
        add     #>$44,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    x:(r7+$22),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x0,x:(r7+$31)
; ---- nine random words, always in this order: wander L and R, a dropout's test, length and depth, a click's test and size, a glitch's test and kind
        bsr     cbrn
        move    x0,x:(r7+$32)
        bsr     cbrn
        move    x0,x:(r7+$33)
        bsr     cbrn
        move    x0,x:(r7+$34)
        bsr     cbrn
        move    x0,x:(r7+$35)
        bsr     cbrn
        move    x0,x:(r7+$36)
        bsr     cbrn
        move    x0,x:(r7+$37)
        bsr     cbrn
        move    x0,x:(r7+$38)
        bsr     cbrn
        move    x0,x:(r7+$39)
        bsr     cbrn
        move    x0,x:(r7+$3a)
; and a crease's chance (its flicker, jitter and length share the click's size, a dropout's depth and its length)
        bsr     cbrn
        move    x0,x:(r7+$6d)
; ---- drift's and flutter's phases (by the call's length); each channel's wander a 256th of the way to a new random word
        move    x:(r7+$27),a
        add     #>$48,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$0a),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$0a)
        move    x:(r7+$27),a
        add     #>$4c,a
        move    a1,n1
        nop
        move    x:(r1+n1),y1
        move    n7,x0
        mpy     x0,y1,a
        asr     #5,a,a
        move    a0,x0
        move    x:(r7+$0b),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$0b)
        move    x:(r7+$32),a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        move    x0,a
        move    x:(r7+$0c),x0
        sub     x0,a
        asr     #8,a,a
        add     x0,a
        move    a1,x:(r7+$0c)
        move    x:(r7+$33),a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        move    x0,a
        move    x:(r7+$0d),x0
        sub     x0,a
        asr     #8,a,a
        add     x0,a
        move    a1,x:(r7+$0d)
; WIDE: the right channel's phase offset, its wander between left's and its own, the hiccup settling
        move    x:(r7+$28),x0
        move    #>$200000,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$3d)
        move    x:(r7+$0d),a
        move    x:(r7+$0c),x1
        sub     x1,a
        move    a,x0
        move    x:(r7+$28),y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x:(r7+$3e)
        move    x:(r7+$67),a
        move    x:(r7+$1f),x0
        sub     x0,a
        asr     #4,a,a
        add     x0,a
        move    a1,x:(r7+$1f)
        move    x:(r7+$67),x0
        move    #>$6ccccd,y1
        mpy     x0,y1,a
        move    a,x:(r7+$67)
        move    x:(r7+$1f),a
        move    x:(r7+$3b),x0
        add     x0,a
        move    a,x:(r7+$3b)
; a crease passing: both tops flicker (x 1 - a random word x CR_HF), the head jitters (a random word x CR_D)
        move    x:(r7+$6a),a
        tst     a
        ble     cbk1
        move    x:(r7+$38),x0
        move    #>$666666,y1
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    a,y1
        move    x:(r7+$1a),x0
        mpy     x0,y1,a
        move    a,x:(r7+$1a)
        move    x:(r7+$66),x0
        mpy     x0,y1,a
        move    a,x:(r7+$66)
        move    x:(r7+$36),a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        move    #>$001800,y1
        mpy     x0,y1,a
        move    x:(r7+$3b),x0
        add     x0,a
        move    a,x:(r7+$3b)
cbk1:
; ---- left's head target, clamped, and its step a sample (a 16th of the way)
        move    x:(r7+$0a),a
        bsr     cbsn
        move    x:(r7+$30),y1
        mpy     x0,y1,b
        move    x:(r7+$30),a
        asr     #1,a,a
        move    a,y1
        move    x:(r7+$0c),x0
        mac     x0,y1,b
        move    x:(r7+$0b),a
        bsr     cbtr
        move    x:(r7+$31),y1
        mac     x0,y1,b
        move    x:(r7+$3b),x0
        move    x0,a
        add     a,b
        move    #>$100000,x0
        move    x0,a
        add     a,b
        move    b,x1
        move    x1,a
        move    #>$1fd000,x0
        cmp     x0,a
        tgt     x0,a
        move    #>$002000,x0
        cmp     x0,a
        tlt     x0,a
        move    x:(r7+$06),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x1
        move    x1,a
        move    #>246,x0
        cmp     x0,a
        tgt     x0,a
        move    #>$ffff0a,x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$08)
; ---- right's head target, clamped, and its step a sample (a 16th of the way)
        move    x:(r7+$0a),a
        move    x:(r7+$3d),x0
        add     x0,a
        bsr     cbsn
        move    x:(r7+$30),y1
        mpy     x0,y1,b
        move    x:(r7+$30),a
        asr     #1,a,a
        move    a,y1
        move    x:(r7+$3e),x0
        mac     x0,y1,b
        move    x:(r7+$0b),a
        move    x:(r7+$3d),x0
        add     x0,a
        add     x0,a
        bsr     cbtr
        move    x:(r7+$31),y1
        mac     x0,y1,b
        move    x:(r7+$3b),x0
        move    x0,a
        add     a,b
        move    x:(r7+$28),x0
        move    #>$003000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x0,a
        add     a,b
        move    #>$100000,x0
        move    x0,a
        add     a,b
        move    b,x1
        move    x1,a
        move    #>$1fd000,x0
        cmp     x0,a
        tgt     x0,a
        move    #>$002000,x0
        cmp     x0,a
        tlt     x0,a
        move    x:(r7+$07),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x1
        move    x1,a
        move    #>246,x0
        cmp     x0,a
        tgt     x0,a
        move    #>$ffff0a,x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$09)
; ---- a dropout: one under way counts down, else GAPS (x wear) may start one
        move    x:(r7+$1d),a
        tst     a
        ble     cbg1
        move    n7,x0
        sub     x0,a
        move    a1,x:(r7+$1d)
        tst     a
        bgt     cbg3
        clr     a
        move    a,x:(r7+$1d)
        move    #>$7fffff,x0
        move    x0,x:(r7+$1e)
        bra     cbg3
cbg1:
        move    x:(r7+$25),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$008000,y1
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
        move    a1,x:(r7+$1d)
        move    x:(r7+$36),x0
        move    #>$600000,y1
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    a,x:(r7+$1e)
cbg3:
; ---- a glitch (GLCH x wear): a speed hiccup, or (none under way) a lost head contact
        move    x:(r7+$2a),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$004000,y1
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
        move    #>$030000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$67)
        bra     cbg6
cbg4:
        move    x:(r7+$1d),a
        tst     a
        bne     cbg6
        move    x:(r7+$3a),x0
        move    #>882,y1
        mpy     x0,y1,a
        move    a1,x0
        move    #>441,a
        add     x0,a
        move    a1,x:(r7+$1d)
        move    #>$0ccccd,x0
        move    x0,x:(r7+$1e)
cbg6:
; ---- a click (DUST x wear): its size a random word x DUST's loudest
        move    x:(r7+$29),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$010000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$37),a
        cmp     x0,a
        bge     cbg7
        move    x:(r7+$29),x0
        move    #>$0c0000,y1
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
        move    x:(r7+$25),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$004000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$01),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$6d),a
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
; ---- the runs: the first call snaps them; then the drive and MIX walk a 16th of the way a call, the dropout gain
; (x the level) a 32nd, a lost contact a quarter
        move    x:(r7+$65),a
        tst     a
        bne     cbf1
        move    x:(r7+$3f),x0
        move    x0,x:(r7+$12)
        move    x:(r7+$26),x0
        move    x0,x:(r7+$16)
        move    #>$1,x0
        move    x0,x:(r7+$65)
cbf1:
        move    x:(r7+$3f),a
        move    x:(r7+$12),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$13)
        move    x:(r7+$1e),x0
        move    x:(r7+$63),y1
        mpy     x0,y1,a
        move    a,x1
        move    x1,a
        move    x:(r7+$14),x0
        sub     x0,a
        move    x:(r7+$1e),b
        move    #>$0ccccd,y1
        cmp     y1,b
        beq     cbf2
        asr     #3,a,a
cbf2:
        asr     #6,a,a
        move    a,x:(r7+$15)
        move    x:(r7+$6f),y1
        move    x1,x0
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,x1
        move    x1,a
        move    x:(r7+$20),x0
        sub     x0,a
        move    x:(r7+$1e),b
        move    #>$0ccccd,y1
        cmp     y1,b
        beq     cbf3
        asr     #3,a,a
cbf3:
        asr     #6,a,a
        move    a,x:(r7+$3d)
        move    x:(r7+$26),a
        move    x:(r7+$16),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$17)
; for the samples, at short offsets: the even harmonic's k ($3e) and the right head's top ($3f; $3d holds its gain's step)
        move    x:(r7+$70),x0
        move    x0,x:(r7+$3e)
        move    x:(r7+$66),x0
        move    x0,x:(r7+$3f)
; ---- a filter state or click within SNAP of zero is zero (truncation would hold it a few LSB off)
        move    x:(r7+$0e),a
        abs     a
        move    #>64,x0
        cmp     x0,a
        bgt     cbn0
        clr     a
        move    a,x:(r7+$0e)
cbn0:
        move    x:(r7+$0f),a
        abs     a
        move    #>64,x0
        cmp     x0,a
        bgt     cbn1
        clr     a
        move    a,x:(r7+$0f)
cbn1:
        move    x:(r7+$10),a
        abs     a
        move    #>64,x0
        cmp     x0,a
        bgt     cbn2
        clr     a
        move    a,x:(r7+$10)
cbn2:
        move    x:(r7+$11),a
        abs     a
        move    #>64,x0
        cmp     x0,a
        bgt     cbn3
        clr     a
        move    a,x:(r7+$11)
cbn3:
        move    x:(r7+$18),a
        abs     a
        move    #>64,x0
        cmp     x0,a
        bgt     cbn4
        clr     a
        move    a,x:(r7+$18)
cbn4:
; ---- the samples: straight-line
        move    x:(r7+$02),r5
        move    #>$3ff,m5
        do      n7,>cbsl
; the hiss: one LCG step, v = v x A + C; its low word left's noise, its high word right's
        move    x:(r7+$03),x0
        move    #>$19660d,y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,b
        add     #>$6ef35f,b
        move    b1,x:(r7+$3b)
        move    b1,x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,b
        add     #>$6ef35f,b
        move    b1,x:(r7+$03)
; softened: each noise word averaged with the last (left to $30, right to $31)
        move    x:(r7+$3b),a
        move    x:(r7+$19),x0
        add     x0,a
        asr     #1,a,a
        move    a1,x:(r7+$30)
        move    x:(r7+$3b),x0
        move    x0,x:(r7+$19)
        move    x:(r7+$03),a
        move    x:(r7+$2f),x0
        add     x0,a
        asr     #1,a,a
        move    a1,x:(r7+$31)
        move    x:(r7+$03),x0
        move    x0,x:(r7+$2f)
; the drive, the dropout gain and MIX step; the click falls
        move    x:(r7+$12),a
        move    x:(r7+$13),x0
        add     x0,a
        move    a,x:(r7+$12)
        move    x:(r7+$14),a
        move    x:(r7+$15),x0
        add     x0,a
        move    a,x:(r7+$14)
        move    x:(r7+$16),a
        move    x:(r7+$17),x0
        add     x0,a
        move    a,x:(r7+$16)
        move    x:(r7+$20),a
        move    x:(r7+$3d),x0
        add     x0,a
        move    a,x:(r7+$20)
        move    x:(r7+$18),x0
        move    #>$4ccccd,y1
        mpy     x0,y1,a
        move    a,x:(r7+$18)
; ---- left: onto the tape at +0; the dry 256 behind; the head at d (Q11.12), read between its two samples
        move    x:(r0),a
        move    #>$000000,n5
        nop
        move    a,y:(r5+n5)
        abs     a
        asr     #1,a,a
        move    x:(r7+$60),x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$60)
        move    #>$ffff00,n5
        nop
        move    y:(r5+n5),a
        move    a,x:(r7+$3c)
        move    x:(r7+$06),a
        move    x:(r7+$08),x0
        add     x0,a
        move    a,x:(r7+$06)
        move    a,b
        asr     #12,b,b
        and     #>$fff,a
        asl     #11,a,a
        move    a1,y1
        move    b1,x0
        move    #>$000000,b
        sub     x0,b
        move    b1,n5
        nop
        move    y:(r5+n5),x1
        sub     #>$1,b
        move    b1,n5
        nop
        move    y:(r5+n5),a
        sub     x1,a
        move    a,x0
        mpy     x0,y1,a
        add     x1,a
        move    a1,x0
; the drive (x 4) and the tape's cubic, a - a^3 / 3
        move    x:(r7+$12),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    a,x1
        move    x0,b
; the even harmonic, k a^2, less its offset (followed at 5 Hz)
        move    x:(r7+$3e),x0
        mpy     x0,y1,a
        move    x:(r7+$2d),y0
        add     a,b
        sub     y0,b
        sub     y0,a
        asr     #11,a,a
        add     y0,a
        move    a1,x:(r7+$2d)
        move    x1,x0
        move    #>$2aaaab,y1
        mpy     x0,y1,a
        sub     a,b
        move    b,x0
; hiss and crackle on the tape
        move    x0,b
        move    x:(r7+$30),x0
        move    x:(r7+$1c),y1
        mpy     x0,y1,a
        add     a,b
        move    x:(r7+$18),a
        add     a,b
        move    b,x0
; playback's top (a one-pole low-pass), then the head bump
        move    x0,a
        move    x:(r7+$0e),x1
        sub     x1,a
        move    a,x0
        move    x:(r7+$1a),y1
        mpy     x0,y1,a
        add     x1,a
        move    a1,x:(r7+$0e)
        move    a1,x1
        move    x1,a
        move    x:(r7+$10),y0
        sub     y0,a
        move    a,x0
        move    #>$01fd8c,y1
        mpy     x0,y1,a
        add     y0,a
        move    a1,x:(r7+$10)
        move    a1,x0
        move    x:(r7+$1b),y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x0
; dropouts, then MIX against the dry
        move    x:(r7+$14),y1
        mpy     x0,y1,a
        move    a,x0
        move    x0,a
        move    x:(r7+$3c),x1
        sub     x1,a
        move    a,x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x:(r0)+
; ---- right: onto the tape at +512; the dry 256 behind; the head at d (Q11.12), read between its two samples
        move    x:(r0),a
        move    #>$000200,n5
        nop
        move    a,y:(r5+n5)
        abs     a
        asr     #1,a,a
        move    x:(r7+$60),x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$60)
        move    #>$000100,n5
        nop
        move    y:(r5+n5),a
        move    a,x:(r7+$3c)
        move    x:(r7+$07),a
        move    x:(r7+$09),x0
        add     x0,a
        move    a,x:(r7+$07)
        move    a,b
        asr     #12,b,b
        and     #>$fff,a
        asl     #11,a,a
        move    a1,y1
        move    b1,x0
        move    #>$000200,b
        sub     x0,b
        move    b1,n5
        nop
        move    y:(r5+n5),x1
        sub     #>$1,b
        move    b1,n5
        nop
        move    y:(r5+n5),a
        sub     x1,a
        move    a,x0
        mpy     x0,y1,a
        add     x1,a
        move    a1,x0
; the drive (x 4) and the tape's cubic, a - a^3 / 3
        move    x:(r7+$12),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    a,x1
        move    x0,b
; the even harmonic, k a^2, less its offset (followed at 5 Hz)
        move    x:(r7+$3e),x0
        mpy     x0,y1,a
        move    x:(r7+$2e),y0
        add     a,b
        sub     y0,b
        sub     y0,a
        asr     #11,a,a
        add     y0,a
        move    a1,x:(r7+$2e)
        move    x1,x0
        move    #>$2aaaab,y1
        mpy     x0,y1,a
        sub     a,b
        move    b,x0
; hiss and crackle on the tape
        move    x0,b
        move    x:(r7+$31),x0
        move    x:(r7+$1c),y1
        mpy     x0,y1,a
        add     a,b
        move    x:(r7+$18),a
        add     a,b
        move    b,x0
; playback's top (a one-pole low-pass), then the head bump
        move    x0,a
        move    x:(r7+$0f),x1
        sub     x1,a
        move    a,x0
        move    x:(r7+$3f),y1
        mpy     x0,y1,a
        add     x1,a
        move    a1,x:(r7+$0f)
        move    a1,x1
        move    x1,a
        move    x:(r7+$11),y0
        sub     y0,a
        move    a,x0
        move    #>$01fd8c,y1
        mpy     x0,y1,a
        add     y0,a
        move    a1,x:(r7+$11)
        move    a1,x0
        move    x:(r7+$1b),y1
        mpy     x0,y1,a
        add     x1,a
        move    a,x0
; dropouts, then MIX against the dry
        move    x:(r7+$20),y1
        mpy     x0,y1,a
        move    a,x0
        move    x0,a
        move    x:(r7+$3c),x1
        sub     x1,a
        move    a,x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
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

; x0 = a sine of the phase a1 (Q23 cycles): the triangle t, then t + t/2 - t^3/2.
cbsn:
        bsr     cbtr
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    a,x1
        move    #>$400000,y1
        mpy     x0,y1,b
        move    x0,a
        add     b,a
        move    x1,x0
        mpy     x0,y1,b
        sub     b,a
        move    a,x0
        rts

; x0 = a triangle of the phase a1 (Q23 cycles), -1 .. 1.
cbtr:
        and     #>$7fffff,a
        move    a1,x0
        move    #>$400000,x1
        cmp     x1,a
        bge     cbt1
        sub     #>$200000,a
        asl     #2,a,a
        move    a,x0
        rts
cbt1:
        move    #>$600000,a
        sub     x0,a
        asl     #2,a,a
        move    a,x0
        rts

; x0 = the next random word (23 bits).
cbrn:
        move    x:(r7+$05),a
        lsr     a
        bcc     cbrc
        move    #>$e10000,x0
        eor     x0,a
cbrc:
        move    a1,x:(r7+$05)
        and     #>$7fffff,a
        move    a1,x0
        rts
