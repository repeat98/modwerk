; TAPEKEYS -- an original tape-replay keyboard effect for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes into a stereo ring in the slot's buffer (1500 frames of L and R,
; the write frame counting down, frame 0 repeated after the ring as a guard;
; 3002 words, which an FX1 slot's 3,072 holds). Each trig of the track (its frame
; word, r6+$18 on FX1 and r6+$12 on FX2: bit 15 in the trig's block, the low
; nibble its sample; a counter of the block's frames places it, as stock splits
; the calls at that sample) starts a note: the read head starts on the input
; and falls behind it by the note's own offset (flat, limited so the head stays
; in the ring for the whole TAPE) plus a decaying get-up (GTUP: up to 4 % flat,
; about 60 ms); the swell (SWEL) brings it in; TAPE seconds later the note is
; cut (5 ms) or faded (250 ms, END), to exact silence. MECH adds the running
; machine under the note (a little hiss and rumble, the motor's hum, capstan
; ticks and wobble, the tape's scrape) and a clunk when the tape runs out;
; CLIK the roller's rounded thunk at the trig. TONE: a one-pole low-pass.
; MIX blends with the dry track. Before the first trig the track passes dry, and once
; the tape ran out the dry comes back at END's pace (CUT 5 ms, FADE 250 ms).
;
; Knobs (value<<16): TAPE r6+0 (0-11: 1-12 s), SWEL r6+1, GTUP r6+2, SPRD r6+3,
; MECH r6+4, MIX r6+5; END slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; CLIK slot 8 (r6+$d bits 16-23).
;
; State (X, offsets from r7; init clears $00..$3d): see reference.py. Every
; product is the signed mpy/mac x0,y1 form; labels are tk and two characters.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$3e,>tki0
        move    a,x:(r5)+
tki0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,a
        move    #>$4000,x0
        sub     x0,a
        clr     b
        move    #>$1,x0
        tst     a
        tlt     x0,b
        move    b1,x:(r7+$01)
        move    x:(r7+$00),r4
        clr     a
        move    #>3002,x0
        do      x0,>tki1
        move    a,y:(r4)+
tki1:
        nop
        rts
proc:
        move    a1,x:(r7+$3a)
        move    n7,b
        tst     b
        bgt     tkp1
        rts
tkp1:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; the knobs, every call
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    #>$0b0000,x0
        cmp     x0,a
        tgt     x0,a
        asr     #16,a,a
        move    a1,x:(r7+$1d)
        move    #>$1,x0
        add     x0,a
        move    a1,x0
        move    #>44100,y1
        mpy     x0,y1,a
        asr     a
        move    a0,x:(r7+$12)
; SWEL: k = slow + u^4 (fast - slow), u = 1 - SWEL
        move    #>$7f0000,a
        move    x:(r6+$1),b
        and     #>$7f0000,b
        move    b1,x0
        sub     x0,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a1,x0
        move    #>$017209,y1
        mpy     x0,y1,a
        move    #>$00017c,x0
        add     x0,a
        move    a1,x:(r7+$13)
        move    x:(r6+$2),a
        and     #>$7f0000,a
        move    a1,x:(r7+$1b)
        move    x:(r6+$3),a
        and     #>$7f0000,a
        move    a1,x:(r7+$1c)
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$00f5c3,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$17)
        move    #>$0ccccd,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$2c)
        move    #>$008312,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$35)
        move    #>$066666,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$36)
        move    #>4800,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$33)
        move    #>$051eb8,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$34)
        move    #>$133333,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$37)
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$19999a,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$18)
; MIX: 127 is the tape alone, else mx + mx / 128
        move    x:(r6+$5),a
        and     #>$7f0000,a
        tfr     a,b
        asr     #7,b,b
        add     a,b
        move    #>$7fffff,y0
        move    #>$7f0000,x0
        cmp     x0,a
        teq     y0,b
        move    b1,x:(r7+$19)
        move    b1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a1,x:(r7+$1a)
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    #>$5a45d2,y1
        mpy     x0,y1,a
        move    #>$18a13c,x0
        add     x0,a
        move    a1,x:(r7+$15)
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a1,x:(r7+$16)
        move    #>$00949c,b
        move    #>$0002f9,y0
        move    x:(r6+$c),a
        and     #>$7f0000,a
        tne     y0,b
        move    b1,x:(r7+$14)
; the trig: the word of this slot; its sample against where this call starts in the block (the a = 0 call
; at 0, the a = 1 call at 16 - n7), so no count runs from call to call
        move    x:(r7+$01),b
        tst     b
        move    x:(r6+$12),a
        beq     tkw1
        move    x:(r6+$18),a
tkw1:
        move    a1,x:(r7+$25)
        and     #>$f,a
        move    x:(r7+$3a),b
        tst     b
        beq     tkw2
        move    #>$10,b
        move    n7,x0
        sub     x0,b
        move    b1,x0
        sub     x0,a
tkw2:
        move    a1,x:(r7+$24)
; a trig fires once: at its sample in this call, at once when past, at the next call's start when later
        move    x:(r7+$25),a
        and     #>$008000,a
        bne     tkb1
        clr     a
        move    a,x:(r7+$3b)
        move    x:(r7+$3c),a
        tst     a
        beq     tkno
        clr     b
        move    b,x:(r7+$3c)
        move    b,x:(r7+$24)
        bra     tkfi
tkb1:
        move    x:(r7+$3b),a
        tst     a
        bne     tkno
        move    x:(r7+$24),a
        clr     b
        tst     a
        tlt     b,a
        move    a1,x:(r7+$24)
        move    n7,x0
        cmp     x0,a
        blt     tkfr
        move    #>$1,x0
        move    x0,x:(r7+$3c)
        bra     tkno
tkfr:
        move    #>$1,x0
        move    x0,x:(r7+$3b)
        clr     b
        move    b,x:(r7+$3c)
tkfi:
        move    x:(r7+$24),a
        tst     a
        beq     tkt0
        move    a1,x:(r7+$1f)
        bsr     tksg
tkt0:
        bsr     tktr
        move    n7,a
        move    x:(r7+$24),x0
        sub     x0,a
        move    a1,x:(r7+$1f)
        bsr     tksg
        rts
tkno:
        move    n7,x0
        move    x0,x:(r7+$1f)
        bsr     tksg
        rts
; a note starts: its offset (flat, at most the TAPE's cap) and level from two noise words
tktr:
        move    x:(r7+$10),x0
        move    #>$01f2d5,y1
        mpy     x0,y1,a
        asr     a
        move    a0,a
        move    #>$0002b5,x0
        add     x0,a
        move    a1,x:(r7+$10)
        move    a1,x:(r7+$2b)
        move    x:(r7+$1d),a
        move    #>129,b
        move    #>1,x0
        cmp     x0,a
        move    #>64,y0
        teq     y0,b
        move    #>2,x0
        cmp     x0,a
        move    #>43,y0
        teq     y0,b
        move    #>3,x0
        cmp     x0,a
        move    #>32,y0
        teq     y0,b
        move    #>4,x0
        cmp     x0,a
        move    #>25,y0
        teq     y0,b
        move    #>5,x0
        cmp     x0,a
        move    #>21,y0
        teq     y0,b
        move    #>6,x0
        cmp     x0,a
        move    #>18,y0
        teq     y0,b
        move    #>7,x0
        cmp     x0,a
        move    #>16,y0
        teq     y0,b
        move    #>8,x0
        cmp     x0,a
        move    #>14,y0
        teq     y0,b
        move    #>9,x0
        cmp     x0,a
        move    #>12,y0
        teq     y0,b
        move    #>10,x0
        cmp     x0,a
        move    #>11,y0
        teq     y0,b
        move    #>11,x0
        cmp     x0,a
        move    #>10,y0
        teq     y0,b
        move    x:(r7+$1c),x0
        move    #>29,y1
        mpy     x0,y1,a
        move    a1,y1
        move    x:(r7+$2b),a
        and     #>$7fffff,a
        move    a1,x0
        mpy     x0,y1,a
        cmp     b,a
        tgt     b,a
        move    a1,x:(r7+$04)
        move    x:(r7+$10),x0
        move    #>$01f2d5,y1
        mpy     x0,y1,a
        asr     a
        move    a0,a
        move    #>$0002b5,x0
        add     x0,a
        move    a1,x:(r7+$10)
        move    x:(r7+$1c),x0
        move    #>$1020c5,y1
        mpy     x0,y1,a
        move    a1,y1
        move    x:(r7+$10),x0
        mpy     x0,y1,a
        move    #>$400000,x0
        add     x0,a
        move    a1,x:(r7+$0f)
        clr     a
        move    a,x:(r7+$03)
        move    a,x:(r7+$06)
        move    a,x:(r7+$09)
        move    x:(r7+$1b),x0
        move    x0,x:(r7+$05)
        move    #>$7fffff,x0
        move    x0,x:(r7+$07)
        move    x0,x:(r7+$0a)
        move    #>$1,x0
        move    x0,x:(r7+$08)
        move    #>$7fffff,x0
        move    x0,x:(r7+$2e)
        move    x:(r7+$18),x0
        move    x0,x:(r7+$38)
        clr     a
        move    a,x:(r7+$30)
        rts
; a run of frames: the tape's end, the envelope's rate, the samples, the count
tksg:
        move    x:(r7+$09),a
        move    x:(r7+$12),x0
        cmp     x0,a
        blt     tkg1
        move    x:(r7+$07),a
        tst     a
        beq     tkg1
        clr     b
        move    b,x:(r7+$07)
        move    #>$7fffff,x0
        move    x0,x:(r7+$0a)
        move    x0,x:(r7+$2e)
        move    x:(r7+$37),x0
        move    x0,x:(r7+$38)
tkg1:
        move    x:(r7+$07),a
        tst     a
        bne     tkg2
        move    x:(r7+$06),a
        move    #>$002000,x0
        cmp     x0,a
        bge     tkg2
        clr     a
        move    a,x:(r7+$06)
tkg2:
        move    x:(r7+$13),b
        move    x:(r7+$07),a
        tst     a
        bne     tkg3
        move    x:(r7+$14),b
tkg3:
        move    b1,x:(r7+$1e)
; the dry: down to DRY within 5 ms while a note plays, back to the whole dry at END's pace once the tape ran out
        move    x:(r7+$07),a
        tst     a
        bne     tku1
        move    x:(r7+$3d),a
        move    #>$002000,x0
        cmp     x0,a
        bge     tku1
        clr     a
        move    a,x:(r7+$3d)
tku1:
        move    x:(r7+$19),b
        move    #>$00949c,y0
        move    x:(r7+$07),a
        tst     a
        bne     tku2
        clr     b
        move    x:(r7+$14),y0
tku2:
        move    b1,x:(r7+$3e)
        move    y0,x:(r7+$3f)
        move    #>$1,n0
        move    x:(r7+$1f),x0
        do      x0,>tksl
; the frame into the ring (frame 0 also into the guard)
        move    x:(r0),x1
        move    x:(r0+n0),y0
        move    x1,x:(r7+$20)
        move    y0,x:(r7+$21)
        move    x:(r7+$02),a
        asl     a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,r4
        nop
        move    x1,y:(r4)+
        move    y0,y:(r4)
        move    x:(r7+$02),a
        tst     a
        bne     tks1
        move    x:(r7+$00),a
        move    #>3000,x0
        add     x0,a
        move    a1,r5
        nop
        move    x1,y:(r5)+
        move    y0,y:(r5)
tks1:
        move    x:(r7+$10),x0
        move    #>$01f2d5,y1
        mpy     x0,y1,a
        asr     a
        move    a0,a
        move    #>$0002b5,x0
        add     x0,a
        move    a1,x:(r7+$10)
; the get-up and the note's offset move the head back; it stops at the ring's end
        move    x:(r7+$05),x0
        move    #>164,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$23)
        move    #>$7ff39e,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$05)
        move    x:(r7+$03),a
        move    x:(r7+$04),x0
        add     x0,a
        move    x:(r7+$23),x0
        add     x0,a
        move    #>$5da000,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$03)
        tfr     a,b
        asr     #12,b,b
        move    b1,b
        move    x:(r7+$02),x0
        add     x0,b
        tfr     b,a
        move    #>1500,x0
        sub     x0,a
        tge     a,b
        move    x:(r7+$03),a
        and     #>$000fff,a
        asl     #11,a,a
        move    a1,x:(r7+$26)
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a1,x:(r7+$27)
        asl     b
        move    x:(r7+$00),x0
        add     x0,b
        move    b1,r4
        nop
; the head: frames i and i + 1, interpolated
        move    y:(r4)+,x0
        move    x:(r7+$27),y1
        mpy     x0,y1,a
        move    y:(r4)+,x0
        mpy     x0,y1,b
        move    x:(r7+$26),y1
        move    y:(r4)+,x0
        mac     x0,y1,a
        move    y:(r4),x0
        mac     x0,y1,b
        move    a,x:(r7+$28)
        move    b,x:(r7+$29)
; TONE
        move    x:(r7+$0d),x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        move    x:(r7+$28),x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    a,x:(r7+$0d)
        move    x:(r7+$0e),x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        move    x:(r7+$29),x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    a,x:(r7+$0e)
; the envelope toward its target; the note's gain
        move    x:(r7+$07),a
        move    x:(r7+$06),x0
        sub     x0,a
        move    a,x0
        move    x:(r7+$1e),y1
        move    x:(r7+$06),a
        mac     x0,y1,a
        move    a,x:(r7+$06)
        move    x:(r7+$06),x0
        move    x:(r7+$0f),y1
        mpy     x0,y1,a
        move    a1,x:(r7+$2a)
; the motor's hum: a 48 Hz sine's shape and a little of its octave
        move    x:(r7+$2f),a
        move    #>$004755,x0
        add     x0,a
        move    a1,x:(r7+$2f)
        move    a1,x0
        move    x0,a
        abs     a
        move    #>$7fffff,b
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x:(r7+$39)
        move    x:(r7+$2f),a
        asl     a
        move    a1,x0
        move    x0,a
        abs     a
        move    #>$7fffff,b
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    #>$333333,y1
        mpy     x0,y1,a
        move    x:(r7+$39),x0
        add     x0,a
        move    a,x:(r7+$39)
; the tape's scrape: a tick of random size when the noise falls under MECH's threshold
        move    x:(r7+$10),b
        and     #>$3fffff,b
        move    b1,y0
        move    x:(r7+$33),x0
        move    x:(r7+$31),b
        move    x:(r7+$10),a
        and     #>$7fffff,a
        move    a1,a
        cmp     x0,a
        tlt     y0,b
        move    b1,x:(r7+$31)
        move    x:(r7+$32),b
        move    x:(r7+$10),a
        and     #>$7fffff,a
        move    a1,a
        cmp     x0,a
        tlt     y0,b
        move    b1,x:(r7+$32)
; the capstan: a tick at each turn
        move    x:(r7+$30),a
        move    #>$0003f0,x0
        add     x0,a
        tfr     a,b
        move    #>$400000,x0
        sub     x0,b
        sub     x0,b
        tge     b,a
        move    a1,x:(r7+$30)
        move    #>$4ccccd,y0
        move    x:(r7+$31),b
        tge     y0,b
        move    b1,x:(r7+$31)
        move    x:(r7+$32),b
        tge     y0,b
        move    b1,x:(r7+$32)
        move    x:(r7+$31),x0
        move    #>$7f6bbb,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$31)
        move    x:(r7+$32),x0
        move    #>$7beb86,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$32)
; and the level's wobble with its turn
        move    x:(r7+$30),a
        asl     a
        move    #>$400000,x0
        sub     x0,a
        sub     x0,a
        move    a1,x0
        move    x0,a
        abs     a
        move    #>$7fffff,b
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    x:(r7+$34),y1
        mpy     x0,y1,a
        move    a1,y1
        move    x:(r7+$2a),x0
        mpy     x0,y1,a
        add     x0,a
        move    a1,x:(r7+$2a)
; mechanics: head noise and the thump's noise, filtered; the thump decays
        move    x:(r7+$0b),x0
        move    #>$4864ec,y1
        mpy     x0,y1,a
        move    x:(r7+$10),x0
        move    #>$379b13,y1
        mac     x0,y1,a
        move    a,x:(r7+$0b)
        move    x:(r7+$0c),x0
        move    #>$7d4b21,y1
        mpy     x0,y1,a
        move    x:(r7+$10),x0
        move    #>$02b4de,y1
        mac     x0,y1,a
        move    a,x:(r7+$0c)
        move    x:(r7+$2d),x0
        move    #>$7d4b21,y1
        mpy     x0,y1,a
        move    x:(r7+$0c),x0
        move    #>$02b4de,y1
        mac     x0,y1,a
        move    a,x:(r7+$2d)
        move    x:(r7+$0a),x0
        move    #>$7fed6e,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$0a)
        move    x:(r7+$2e),x0
        move    #>$7ed821,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$2e)
        move    a1,x0
        move    x:(r7+$0a),a
        sub     x0,a
        move    a1,x0
        move    x:(r7+$38),y1
        mpy     x0,y1,a
        move    a1,y1
        move    x:(r7+$2d),x0
        mpy     x0,y1,a
        asl     #3,a,a
        move    a,x:(r7+$22)
        move    x:(r7+$06),x0
        move    x:(r7+$2c),y1
        mpy     x0,y1,b
        move    b1,x:(r7+$23)
        move    x:(r7+$17),y1
        mpy     x0,y1,a
        move    a1,y1
        move    x:(r7+$0b),x0
        move    x:(r7+$22),a
        mac     x0,y1,a
        move    x:(r7+$23),y1
        move    x:(r7+$0c),x0
        mac     x0,y1,a
        move    x:(r7+$06),x0
        move    x:(r7+$35),y1
        mpy     x0,y1,b
        move    b1,y1
        move    x:(r7+$39),x0
        mac     x0,y1,a
        move    x:(r7+$06),x0
        move    x:(r7+$36),y1
        mpy     x0,y1,b
        move    b1,y1
        move    x:(r7+$31),b
        move    x:(r7+$32),x0
        sub     x0,b
        move    b1,x0
        mpy     x0,y1,b
        move    b1,y1
        move    x:(r7+$0b),x0
        mac     x0,y1,a
        move    a,x:(r7+$22)
; the dry's gain toward its target
        move    x:(r7+$3e),a
        move    x:(r7+$3d),x0
        sub     x0,a
        move    a,x0
        move    x:(r7+$3f),y1
        move    x:(r7+$3d),a
        mac     x0,y1,a
        move    a,x:(r7+$3d)
        move    x:(r7+$3d),x0
        move    #>$7fffff,a
        sub     x0,a
        move    a1,x:(r7+$40)
; out: the note x 2 + the mechanics, blended with the dry; before the first trig, the dry
        move    x:(r7+$0d),x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        asl     a
        move    a,x0
        move    x:(r7+$22),a
        add     x0,a
        move    a,x0
        move    x:(r7+$19),y1
        mpy     x0,y1,a
        move    x:(r7+$20),x0
        move    x:(r7+$40),y1
        mac     x0,y1,a
        move    x:(r7+$20),x1
        move    x:(r7+$08),b
        tst     b
        teq     x1,a
        move    a,x:(r0)+
        move    x:(r7+$0e),x0
        move    x:(r7+$2a),y1
        mpy     x0,y1,a
        asl     a
        move    a,x0
        move    x:(r7+$22),a
        add     x0,a
        move    a,x0
        move    x:(r7+$19),y1
        mpy     x0,y1,a
        move    x:(r7+$21),x0
        move    x:(r7+$40),y1
        mac     x0,y1,a
        move    x:(r7+$21),x1
        move    x:(r7+$08),b
        tst     b
        teq     x1,a
        move    a,x:(r0)+
        move    x:(r7+$02),a
        move    #>$1,x0
        sub     x0,a
        move    #>1499,x0
        tlt     x0,a
        move    a1,x:(r7+$02)
tksl:
        nop
        move    x:(r7+$09),a
        move    x:(r7+$1f),x0
        add     x0,a
        move    #>$400000,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$09)
        rts
