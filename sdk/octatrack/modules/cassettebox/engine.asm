; CASSETTEBOX -- an original '80s cassette effect for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; The track goes onto a short tape, a ring of 1024 Y words 1024 above the slot's
; base (+$400..+$7ff: every FX1 base is 1024-aligned, FX2 bases are 16K-aligned,
; and stock keeps words of its own at the head of one FX2 block); the words below
; the ring stay untouched. Left and right are written 512 apart. The channels run
; one after the other: r5 writes, then reads the head, r2 reads the dry 256
; behind, both stepping back once a sample (m = $3ff), so what is behind the
; writer lies above it. The head reads d behind the writer (Q11.12, kept with
; 4096 added), between two samples: d walks to a
; target each call, D0 (256) plus a slow sine drift, a wandering random,
; flutter and a decaying hiccup (WIDE parts the right channel's phases, its
; wander and its azimuth). The dry is read 256 behind, so MIX never combs.
; Each channel: the drive (x 4) and a cubic a - a^3/3, hiss on the tape
; (a 24-bit LCG, one sequence dealt to left and right in turn, each channel two steps at once; seeded by the base),
; playback's top (a one-pole low-pass, DECK x TONE x wear x a dropout's dip), a head bump (110 Hz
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
; State (X, offsets from r7; init clears $00..$71 and writes $72..$76):
;   $00 the slot's base (Y)   $01 g, the artifacts' share (Q22)   $02 the writer r5   $03 a dropout's frames left
;   The sample loop reads a channel's words in order with r3 and writes its states behind it with r1:
;   $04-$12 left: the hiss LCG (its last noise word), the click, the hiss level, the head d and its step, the drive and
;   its step, the low-pass, the top's coefficient, the bump, the bump's level, the dropout gain and its step, MIX and
;   its step   $13-$21 right: the same
;   $22-$2d DRFT FLUT DRIV HISS GAPS MIX DECK WIDE DUST GLCH TONE AGE   $2e seeded   $2f wear's low word
;   $30/$31 drift's and flutter's swings (a call)   $32-$3b ten random words (a call)
;   $3c the speed bump, then the heads' centre (a call)   $3d WIDE's phase offset   $3e the call's loudest input
;   $3f-$5e DECK's tables, four words each: drive, hiss, top, drift, flutter, their rates, bump   $5f wear (Q23)
;   $60 half the drift's swing   $61 the level follower (loud highs dull, the hiss breathes)
;   $62 the pinch roller's phase   $63 the level (the roller's dip and wear's sag; it scales the dropout gain)
;   $64 right's wander, WIDE'd   $65 the drive's target   $66 drift's phase   $67 the hiccup's target   $68 flutter's phase
;   $69 the right head's wear phase   $6a a crease's frames left   $6b/$6c each channel's wander   $6d the dropout gain
;   $6e the hiccup (Q11.12)   $6f what the right head's level loses   $70 LFSR
;   $71 the address of the loop's constants, $72-$76: the LCG's multiplier x 2 and its step for two steps, the click's
;   decay, 1/3 (the cubic), the bump's coefficient   $77 the call's frames << 18 (it steps the phases)
; Nothing above $77 is touched. Every product is written in an operand order dsp_asm encodes as signed.
; Labels are cb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$72,>cbi0
        move    a,x:(r5)+
cbi0:
        move    r5,x:(r7+$71)
        move    #>$385ca9,x0
        move    x0,x:(r5)+
        move    #>$502932,x0
        move    x0,x:(r5)+
        move    #>$4ccccd,x0
        move    x0,x:(r5)+
        move    #>$2aaaab,x0
        move    x0,x:(r5)+
        move    #>$01fd8c,x0
        move    x0,x:(r5)+
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,a
        add     #>$400,a
        move    #>$ffffff,m3
        move    a1,r3
        clr     a
        move    r3,x:(r7+$02)
        do      #1024,>cbi1
        move    a,y:(r3)+
cbi1:
        move    x:(r7+$00),a
        move    #>$5a3c1f,x0
        eor     x0,a
        move    a1,x:(r7+$13)
        sub     #>$6ef35f,a
        move    #>$e058c5,y1
        move    a1,x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x:(r7+$04)
        move    x:(r7+$00),a
        move    #>$2b1d5f,x0
        eor     x0,a
        move    a1,x:(r7+$70)
        move    #>$101000,x0
        move    x0,x:(r7+$07)
        move    x0,x:(r7+$16)
        move    #>$7fffff,x0
        move    x0,x:(r7+$0f)
        move    x0,x:(r7+$6d)
        move    x0,x:(r7+$1e)
        move    #$01,x0
        move    x0,x:(r7+$4b)
        move    #>$028000,x0
        move    x0,x:(r7+$4c)
        move    #$03,x0
        move    x0,x:(r7+$4d)
        move    #>$02c000,x0
        move    x0,x:(r7+$4e)
        move    #>$003000,x0
        move    x0,x:(r7+$4f)
        move    #>$006000,x0
        move    x0,x:(r7+$50)
        move    #>$00c000,x0
        move    x0,x:(r7+$51)
        move    #>$005000,x0
        move    x0,x:(r7+$52)
        move    #>$000d14,x0
        move    x0,x:(r7+$53)
        move    #>$000e44,x0
        move    x0,x:(r7+$54)
        move    #>$001eea,x0
        move    x0,x:(r7+$55)
        move    #>$000852,x0
        move    x0,x:(r7+$56)
        move    #>$00d5fe,x0
        move    x0,x:(r7+$57)
        move    #>$00a670,x0
        move    x0,x:(r7+$58)
        move    #>$01058c,x0
        move    x0,x:(r7+$59)
        move    #>$006b00,x0
        move    x0,x:(r7+$5a)
        move    #$20,x0
        move    x0,x:(r7+$3f)
        move    #$2a,x0
        move    x0,x:(r7+$40)
        move    #$3a,x0
        move    x0,x:(r7+$41)
        move    #$2c,x0
        move    x0,x:(r7+$42)
        move    #>$040c37,x0
        move    x0,x:(r7+$43)
        move    #>$0a2adb,x0
        move    x0,x:(r7+$44)
        move    #>$144961,x0
        move    x0,x:(r7+$45)
        move    #>$0e5ca1,x0
        move    x0,x:(r7+$46)
        move    #>$70e5a3,x0
        move    x0,x:(r7+$47)
        move    #>$61351e,x0
        move    x0,x:(r7+$48)
        move    #>$39a3b8,x0
        move    x0,x:(r7+$49)
        move    #>$498e4d,x0
        move    x0,x:(r7+$4a)
        move    #>$2ccccd,x0
        move    x0,x:(r7+$5b)
        move    #>$2ccccd,x0
        move    x0,x:(r7+$5c)
        move    #$00,x0
        move    x0,x:(r7+$5d)
        move    #>$a33333,x0
        move    x0,x:(r7+$5e)
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m3
        move    #>$ffffff,m6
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
        move    a1,n2
        lua     (r7+$3f),r2
        nop
        move    (r2)+n2
        move    #$04,n2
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
        move    x:(r7+$70),a
        move    #>$e10000,x0
        move    #>$7fffff,x1
        lua     (r7+$32),r3
        do      #10,>cbry
        lsr     a
        bcc     cbrc
        eor     x0,a
cbrc:
        move    a1,b
        and     x1,b
        move    b1,x:(r3)+
cbry:
        move    a1,x:(r7+$70)
; ---- wear: AGE 0 keeps the tape fresh; AGE 1-10 hold it; above, (AGE + 16) << 6 a call into wear's 48 bits, at most whole
        move    x:(r7+$2d),b
        tst     b
        bne     cbw1
        clr     a
        move    a,x:(r7+$5f)
        move    a,x:(r7+$2f)
        bra     cbw2
cbw1:
        move    #$0a,x0
        cmp     x0,b
        ble     cbw2
        move    x:(r7+$5f),a
        move    x:(r7+$2f),a0
        add     #>$100000,b
        asr     #18,b,b
        add     b,a
        move    #>$7fffff,b
        cmp     b,a
        tgt     b,a
        move    a1,x:(r7+$5f)
        move    a0,x:(r7+$2f)
cbw2:
; ---- wear's own share of the artifacts: HISS, GAPS, DUST and GLCH each gain wear x a base (a worn tape hisses,
; drops out, crackles and glitches even from 0)
        move    x:(r7+$5f),x0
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
        move    a1,y0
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
; ---- the pinch roller: its phase (by the call's length); a pulse an eighth of a turn wide ($3c); the level ($63:
; 1 less the bump's dip and wear's sag), then the speed bump ($3c, from FLUT x g and wear)
        move    #>$001566,y1
        move    n7,a
        asl     #18,a,a
        move    a1,x0
        move    a1,x:(r7+$77)
        move    x:(r7+$62),a
        mac     x0,y1,a
        and     #>$7fffff,a
        move    a1,x:(r7+$62)
        move    a1,a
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
        mpy     y0,x0,a
        asl     #1,a,a
        move    a,x0
        tfr     x0,b            #>$0a3d71,y1
        move    x:(r7+$5f),x0
        mac     x0,y1,b
        move    #>$7fffff,a
        move    b,y1
        move    x:(r7+$3c),x0
        mac     -x0,y1,a
        move    x:(r7+$5f),x0
        move    #>$266666,y1
        mac     -x0,y1,a
        move    a,x:(r7+$63)
        move    x:(r7+$23),x0
        move    #>$00c000,y1
        mpy     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #1,a,a
        move    a,x0
        tfr     x0,b            #>$008000,y1
        move    x:(r7+$5f),x0
        mac     x0,y1,b
        move    b,y1
        move    x:(r7+$3c),x0
        mpy     x0,y1,a
        move    a,x:(r7+$3c)
; ---- the deck's figures (x:(r1+n1), r1 = r7, n1 = DECK + $40 drift, $44 flutter, $48/$4c their rates, $50 drive,
; $54 hiss, $58 top, $5c bump): the drive's target ($65), the hiss, the top, the bump, the swings
        move    x:(r7+$24),x0
        move    #$3c,y1
        move    x:(r2)+n2,a
        mac     x0,y1,a         #>$140000,y1
        move    x:(r7+$5f),x0
        mac     x0,y1,a
        move    a,x:(r7+$65)
        move    x:(r2)+n2,y1
        move    x:(r7+$25),x0
        mpy     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #1,a,a
        move    a,x:(r7+$06)
; the top: DECK x TONE (1 - TONE x g x TONE_K, to x1) x wear (1 - wear x WEAR_HF, to y1)
        move    x:(r7+$2c),x0
        mpy     y0,x0,a
        asl     #1,a,a
        move    a,x0
        move    #$60,y1
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,x1
        move    x:(r7+$5f),x0
        move    #>$4ccccd,y1
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,y1
        move    x:(r2)+n2,x0
        mpy     x1,x0,a
        move    a,x0
        mpy     x0,y1,a
        move    a,x0
; a dropout muffles before it dips: x f twice, f = the dropout gain without the level's sag
        move    x:(r7+$0f),b
        add     #>$7fffff,b
        move    x:(r7+$63),y1
        sub     y1,b
        move    b,y1
        mpy     x0,y1,a
        move    a,x0
        mpy     x0,y1,a         #$60,y1
        move    a,x1
; loud highs dull out: the top x (1 - level x DRIV x HFSAT)
        move    x:(r7+$24),x0
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$61),x0
        move    #>$7fffff,a
        mac     -x0,y1,a
        move    a,y1
        move    x1,x0
        mpy     x0,y1,a
        move    a,x:(r7+$0c)
; uneven heads: the right head's wear wanders ($69); its top less top x dull to $3f, its level's loss dull x LVL_IMB to $6f
        move    #>$000130,y1
        move    x:(r7+$77),x0
        move    x:(r7+$69),a
        mac     x0,y1,a
        and     #>$7fffff,a
        move    a1,x:(r7+$69)
        move    a1,a
        bsr     cbtq
        move    #>$19999a,y1
        mpy     x0,y1,a
        add     #>$200000,a
        move    a,x0
        move    x:(r7+$5f),y1
        mpy     x0,y1,b
        move    b,y1
        move    x:(r7+$0c),x0
        tfr     x0,a
        mac     -x0,y1,a
        move    a,x:(r7+$1b)
        move    y1,x0
        move    #>$266666,y1
        mpy     x0,y1,a         #>$266666,y1
        move    a,x:(r7+$6f)
; the hiss breathes a little: x (BREATH + level x BREATH_R)
        move    x:(r7+$61),x0
        mpy     x0,y1,a
        add     #>$59999a,a
        move    a,y1
        move    x:(r7+$06),x0
        mpy     x0,y1,a
        move    a,x:(r7+$06)
        move    a,x:(r7+$15)
; the swings: drift's ($30, and half of it at $60) and flutter's ($31), each x g
        move    x:(r2)+n2,y1
        move    x:(r7+$22),x0
        mpy     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #1,a,a
        move    a,x:(r7+$30)
        asr     #1,a,a
        move    a,x:(r7+$60)
        move    x:(r2)+n2,y1
        move    x:(r7+$23),x0
        mpy     x0,y1,a
        move    a,x0
        mpy     y0,x0,a
        asl     #1,a,a
        move    a,x:(r7+$31)
; ---- drift's and flutter's phases (by the call's length); each channel's wander a 256th of the way to a new random word
        move    x:(r2)+n2,y1
        move    x:(r7+$77),x0
        move    x:(r7+$66),a
        mac     x0,y1,a
        and     #>$7fffff,a
        move    a1,x:(r7+$66)
        move    x:(r2)+n2,y1
        move    x:(r7+$68),a
        mac     x0,y1,a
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
        add     #>$101000,a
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
        move    x:(r7+$0c),x0
        mpy     x0,y1,a
        move    a,x:(r7+$0c)
        move    x:(r7+$1b),x0
        mpy     x0,y1,a
        move    a,x:(r7+$1b)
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
        move    x:(r7+$07),y0
        bsr     cbcl
        move    b,x:(r7+$08)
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
        move    x:(r7+$16),y0
        bsr     cbcl
        move    b,x:(r7+$17)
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
        move    a,x:(r7+$05)
        move    a,x:(r7+$14)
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
        move    x:(r2)+n2,a
        move    x:(r7+$5f),x0
        move    #>$266666,y1
        mac     -x0,y1,a
        move    a,x:(r7+$0e)
        move    a,x:(r7+$1d)
; ---- the runs: the first call snaps them; then the drive and MIX walk a 16th of the way a call, the dropout gain
; (x the level) a 512th, a lost contact a 64th; the right head's gain its own level's
        move    x:(r7+$2e),a
        tst     a
        bne     cbf1
        move    x:(r7+$65),x0
        move    x0,x:(r7+$09)
        move    x0,x:(r7+$18)
        move    x:(r7+$27),x0
        move    x0,x:(r7+$11)
        move    x0,x:(r7+$20)
        move    #>$1,x0
        move    x0,x:(r7+$2e)
cbf1:
        move    x:(r7+$65),a
        move    x:(r7+$09),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$0a)
        move    a,x:(r7+$19)
        move    x:(r7+$6d),x0
        move    x:(r7+$63),y1
        mpy     x0,y1,a
        move    a,x1
        move    x:(r7+$0f),x0
        sub     x0,a
        move    x:(r7+$6d),b
        move    #>$0ccccd,y0
        cmp     y0,b
        beq     cbf2
        asr     #3,a,a
cbf2:
        asr     #6,a,a
        move    a,x:(r7+$10)
        move    x:(r7+$6f),y1
        move    x1,x0
        tfr     x1,a
        mac     -x0,y1,a
        move    x:(r7+$1e),x0
        sub     x0,a
        cmp     y0,b
        beq     cbf3
        asr     #3,a,a
cbf3:
        asr     #6,a,a
        move    a,x:(r7+$1f)
        move    x:(r7+$27),a
        move    x:(r7+$11),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$12)
        move    a,x:(r7+$21)
; ---- a filter state or click within SNAP of zero is zero (truncation would hold it a few LSB off)
        move    #>64,y0
        move    #0,x0
        move    x:(r7+$0b),b
        cmpm    y0,b
        bgt     cbn0
        move    x0,x:(r7+$0b)
cbn0:
        move    x:(r7+$1a),b
        cmpm    y0,b
        bgt     cbn1
        move    x0,x:(r7+$1a)
cbn1:
        move    x:(r7+$0d),b
        cmpm    y0,b
        bgt     cbn2
        move    x0,x:(r7+$0d)
cbn2:
        move    x:(r7+$1c),b
        cmpm    y0,b
        bgt     cbn3
        move    x0,x:(r7+$1c)
cbn3:
        move    x:(r7+$05),b
        cmpm    y0,b
        bgt     cbn4
        move    x0,x:(r7+$05)
        move    x0,x:(r7+$14)
cbn4:
; ---- the loudest input of the call ($3e), either channel: the larger by size, its sign dropped at the end
        move    r0,r1
        clr     b
        do      n7,>cbpk
        move    x:(r1)+,a
        maxm    a,b
        move    x:(r1)+,a
        maxm    a,b
cbpk:
        abs     b
        move    b,x:(r7+$3e)
; ---- the samples, a channel at a time: r0 the audio, r5 the tape at the writer (it runs backwards, so what is behind
; it lies above), r2 the dry 256 behind, r3 reads the channel's words in order, r1 writes its states, r6 reads the constants
        move    #>$3ff,m5
        move    #>$3ff,m2
        move    x:(r7+$02),r5
        move    #$02,n0
        lua     (r7+$4),r3
        move    r0,r4
        move    n0,n1
        move    #>$fffff2,n3
        move    #>$fffffc,n6
        move    #>$100,n2
        bsr     cbch
        move    x:(r7+$02),r5
        move    #>512,n5
        lua     (r7+$13),r3
        move    r4,r0
        move    (r5)+n5
        move    (r0)+
        bsr     cbch
        move    #>512,n5
        move    (r0)-
        move    (r5)+n5
        move    r5,x:(r7+$02)
; Back to linear addressing, as the code after us expects: m5 held the ring's modulus.
cbzz:
        move    #>$ffffff,m5
        move    #>$ffffff,m2
        rts

; b = a head's step a sample from its target b and its d y0: the target clamped to DMIN..DMAX, a 16th of the way,
; at most STEPMAX either way.
cbcl:
        move    #>$1f0000,x0
        cmp     x0,b
        tgt     x0,b
        move    #>$003000,x0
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

; one channel's samples (r3 its words, r5 the writer, r0 its audio, two apart). A sample, its steps overlapping:
;   the hiss: two steps of the generator at once (its own words of one sequence), less half the last, x the level, plus
;   the click; the head at d (Q11.12) behind the writer, read between its two samples; the drive (x 4), the tape's cubic,
;   the hiss; playback's top, the bump, the dropout's gain; MIX against the dry
cbch:
        move    x:(r7+$71),r6
        move    r5,r2
        move    r3,r1
        nop
        move    (r2)+n2
        do      n7,>cbcx
        move    x:(r3)+,a
        move    x:(r6)+,x0 a,y1
        tfr     a,b             x:(r6)+,y0
        mpy     x0,y1,a         x:(r3)+,y1
        asr     a
        add     y,a
        asr     b               x:(r6)+,x0
        move    a0,x1
        mpy     x0,y1,a         x:(r3)+,x0
        move    x1,x:(r1)+
        tfr     x1,a            a,x:(r1)+n1 a,y1
        tfr     y1,b            b,y0
        sub     y0,a            x:(r3)+,y1
        move    x:(r3)+,a a,y0
        add     y1,a
        mac     y0,x0,b         x:(r0),x1
        move    a,x:(r1)+n1
        asr     #12,a,a
        move    b,y1
        move    a1,n5
        move    #$00,a1
        asr     a               x:(r3)+,b
        move    x1,y:(r5)+n5
        move    y:(r5)-,y0
        move    a0,x1
        move    y:(r5)-n5,a
        tfr     y0,a            a,x0
        sub     x0,a            x:(r3)+,y0
        add     y0,b
        tfr     x0,a            a,y0
        mac     x1,y0,a
        move    b,x1
        move    a,y0
        mpy     x1,y0,a
        asl     #2,a,a
        move    x:(r3)+,x1 a,y0
        mpy     y0,y0,a
        tfr     y0,b            b,x:(r1)+n1
        add     y1,b            a,x0
        mpy     y0,x0,a         x:(r6)+,x0
        sub     x1,b            a,y0
        mac     -y0,x0,b        x:(r3)+,x0
        tfr     x1,a            b,y1
        mac     x0,y1,a         x:(r3)+,b
        move    x:(r6)+n6,y1
        sub     b,a             a,x1
        move    x1,x:(r1)+n1
        tfr     x1,a            a,y0
        mac     y1,y0,b         x:(r3)+,x0
        move    x:(r3)+,x1
        tfr     x1,b            b,x:(r1)+n1 b,y1
        mac     x0,y1,a         x:(r3)+,y1
        add     y1,b            y:(r2)-,y0
        tfr     y0,a            a,x0
        tfr     x1,b            b,x:(r1)+n1 b,y1
        mpy     x0,y1,a         x:(r3)+,b
        sub     y0,a            x:(r3)+n3,x1
        add     x1,b
        tfr     y0,a            a,y1
        move    b,x1
        mac     y1,x1,a         b,x:(r1)
        move    r3,r1
        move    a,x:(r0)+n0
cbcx:
        rts
