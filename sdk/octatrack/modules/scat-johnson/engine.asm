; SCAT JOHNSON -- an original seeded beat-repeat / scatter effect for FX2 of any track.
; Copyright (c) 2026 Jannik Assfalg, MIT (LICENSE).
;
; The track's mono sum goes into a ring of 15,870 words in the FX2 slot's own
; buffer (it stops at +$3DFD, so Sidechain Compressor's key window stays free).
; On an FX1-sized slot (allocator base under $4000) the frames pass dry.
;
; A step is a 1/16 at the project's tempo (tempo24 at r6+$13), re-anchored by
; the track's own trigs (the frame record's trig word at r6+$12: bit 15 set in a
; trig's frame, which the dispatcher's split starts this call at), so the grid
; follows the track's swing wherever it trigs. Steps count a 16-step cycle or the STPS value in the three optional modes.
; At every step, when no event plays, a seeded decision (SEED, DENS and MODE:
; EVEN spreads DENS of 16 steps, RAND draws each, FILL grows toward the cycle's
; end) starts an event: the step that starts it plays dry while the ring
; captures it (a unit of SIZE), then that capture repeats LEN steps long, a
; unit at a time. Every unit draws its cards from the seed: pitched (a fifth or a fourth) or
; an octave (PTCH, left down, right up), reversed (REV), low- or high-passed
; a few rungs more each repeat (FILT), gated short (GATE), or swapped for an
; earlier unit of the ring (SWAP). The writer freezes while repeats play, so
; the material stands still, and records again when the event ends. MIX sets
; how far the repeats replace the dry. The dry ducks once per event, in a
; 32-sample fade, and each unit fades in over 32 samples and out over 64.
; After a second of silence in no event starts; after four the cycle restarts
; at the next hit. On a base with the stream channel the transport counts too:
; STOP ends the event, and the cycle starts at step 0 on the first hit after
; PLAY, or as the transport runs. The same knobs give the same events every cycle.
;
; Knobs (value<<16): page 1 SEED r6+0, DENS r6+1, SIZE r6+2 (0-5), LEN r6+3
; (0-7), GATE r6+4, MIX r6+5; page 2 MODE slot 6 (r6+$c bits 16-23, 0-5),
; VARY slot 7 (bits 8-15), PTCH slot 8 (r6+$d), REV slot 9, FILT slot 10
; (r6+$e), SWAP slot 11.
;
; State (X, offsets from r7; init clears $00..$5f):
;   $00 ring base (Y)   $01 live   $02 write index   $03 the write step (1, 0 frozen)
;   $04 the call's flag   $05 tempo24 x ticks a step   $06 samples into the tick   $07 ticks a step
;   $08 the tick   $09 the step in the cycle   $0a samples a tick   $0b tempo24
;   $0c samples of silence in   $0d the call's loudest input   $0e carry ticks << 8 for LCD   $0f an event plays
;   $10 the unit   $11 units in the event   $12 a unit (samples)   $13 samples into the unit
;   $14 capture start   $15 source length   $16 rate (Q21)   $17/$18 position hi/lo
;   $19 the gate's release sample   $1a g   $1b cA   $1c cB   $1d lp
;   $1e gate env   $1f its step   $20 event env   $21 its step   $22 a unit waits for the gate   $23 the event's hash
;   $24 ticks a unit   $25 ticks into the unit   $26/$27 the frame's L/R   $28 w   $29 y
;   $2a-$35 SEED DENS SIZE LEN GATE MIX MODE VARY PTCH REV FILT SWAP   $36 stopped last call   $37 armed for step 0   $38 calls a hit under the flag still counts as PLAY's
;   $39 fraction carried   $3a fraction per tick (both in units of 1/$05 sample)
;   $3b the read anchor (Y)
;   $3c-$43 marks (ring index at the last eight ticks)   $44 marks held   $45 next mark
;   $46-$55 one-pole g, 120 Hz to 16 kHz   $56 the live unit   $57 half a step
;   $58-$5f scratch of the per-boundary routines
; Every product is the signed mpy/mac x0,y1 form. Labels are sj and two
; characters, so none is another's prefix.
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$60,>sji0
        move    a,x:(r5)+
sji0:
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
        tpl     x0,b
        move    b,x:(r7+$01)
        move    #>$1,x0
        move    x0,x:(r7+$03)
        move    x0,x:(r7+$07)
        move    x0,x:(r7+$24)
        move    #>$b40,x0
        move    x0,x:(r7+$0b)
        move    #>$7fffff,x0
        move    x0,x:(r7+$1b)
        move    #>$022b7a,x0
        move    x0,x:(r7+$46)
        move    #>$02ff30,x0
        move    x0,x:(r7+$47)
        move    #>$042240,x0
        move    x0,x:(r7+$48)
        move    #>$05b134,x0
        move    x0,x:(r7+$49)
        move    #>$07d1bd,x0
        move    x0,x:(r7+$4a)
        move    #>$0ab4ac,x0
        move    x0,x:(r7+$4b)
        move    #>$0e975a,x0
        move    x0,x:(r7+$4c)
        move    #>$13c36e,x0
        move    x0,x:(r7+$4d)
        move    #>$1a8af4,x0
        move    x0,x:(r7+$4e)
        move    #>$233d9e,x0
        move    x0,x:(r7+$4f)
        move    #>$2e130f,x0
        move    x0,x:(r7+$50)
        move    #>$3b06f0,x0
        move    x0,x:(r7+$51)
        move    #>$49a938,x0
        move    x0,x:(r7+$52)
        move    #>$58f3a9,x0
        move    x0,x:(r7+$53)
        move    #>$674c26,x0
        move    x0,x:(r7+$54)
        move    #>$72e70e,x0
        move    x0,x:(r7+$55)
        rts

proc:
        move    a1,y0
        move    y0,x:(r7+$04)
        move    x:(r7+$01),a
        tst     a
        beq     sjzz
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; SEED, DENS, GATE: 0-127
        move    x:(r6+$0),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    a1,x:(r7+$2a)
        move    x:(r6+$1),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    a1,x:(r7+$2b)
        move    x:(r6+$4),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    a1,x:(r7+$2e)
; SIZE: at most 5
        move    x:(r6+$2),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$5,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$2c)
; LEN: at most 7
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$7,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$2d)
; MIX: 127 and above exactly full wet
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$2f)
; MODE slot 6 (at most 5), VARY slot 7
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$5,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$30)
        move    x:(r6+$c),a
        and     #>$007f00,a
        asr     #$8,a,a
        move    a1,x:(r7+$31)
; PTCH slot 8, REV slot 9
        move    x:(r6+$d),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    a1,x:(r7+$32)
        move    x:(r6+$d),a
        and     #>$007f00,a
        asr     #$8,a,a
        move    a1,x:(r7+$33)
; FILT slot 10, SWAP slot 11
        move    x:(r6+$e),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    a1,x:(r7+$34)
        move    x:(r6+$e),a
        and     #>$007f00,a
        asr     #$8,a,a
        move    a1,x:(r7+$35)
; tempo24, clean; none or under 30 BPM is 120, over 300 is 300
        move    x:(r6+$13),b
        asr     #$8,b,b
        move    b1,x0
        move    x0,b
        move    #>$2d0,x0
        cmp     x0,b
        move    #>$b40,x0
        tlt     x0,b
        move    #>$1c20,x0
        cmp     x0,b
        tgt     x0,b
        move    b1,x:(r7+$5c)
; d (ticks a step) and m (ticks a unit) from SIZE: 1/64 (4,1) 1/32 (4,2) 1/24 (3,2) 1/16 (1,1) 1/8 (1,2) 1/4 (1,4)
        move    x:(r7+$2c),a
        move    #>$4,b
        move    #>$2,x0
        cmp     x0,a
        move    #>$3,y0
        teq     y0,b
        move    #>$1,y0
        tgt     y0,b
        move    b1,x:(r7+$5d)
        move    #>$2,b
        move    #>$0,x0
        cmp     x0,a
        move    #>$1,y0
        teq     y0,b
        move    #>$3,x0
        cmp     x0,a
        teq     y0,b
        move    #>$5,x0
        cmp     x0,a
        move    #>$4,y0
        teq     y0,b
        move    b1,x:(r7+$24)
; Recalculate the rational tick length only on tempo or subdivision changes.
        move    x:(r7+$5c),b
        move    x:(r7+$0b),x0
        cmp     x0,b
        bne     sjrc
        move    x:(r7+$5d),a
        move    x:(r7+$07),x0
        cmp     x0,a
        bne     sjrc
        move    x:(r7+$05),a
        tst     a
        bne     sjrn
sjrc:
        move    x:(r7+$5c),x0
        move    x0,x:(r7+$0b)
        move    x:(r7+$5d),x0
        move    x0,x:(r7+$07)
        move    #>$1,a
        move    #>$e47f40,a0
        move    x:(r7+$0b),x0
        bsr     sjdv
        move    x0,a
        asr     #1,a,a
        move    a1,x:(r7+$57)
; One tick = 15,876,000 / (tempo24 * d) samples. Divide once and keep
; the remainder. Both numerator and whole * divisor fit in 24 unsigned
; bits, so their low-word difference is exact (less than 28,800).
        move    x:(r7+$0b),x0
        move    x:(r7+$07),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,x:(r7+$05)
        move    #>$1,a
        move    #>$e47f40,a0
        bsr     sjdv
        move    x0,x:(r7+$0a)
        move    x:(r7+$05),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    #>$f23fa0,a
        sub     x0,a
        move    a1,x:(r7+$3a)
        clr     a
        move    a,x:(r7+$39)
sjrn:
; The subdivision scratch is dead now. Keep the last step index there.
; Original modes have 16 positions and SWAP. In E.STP/R.STP/F.STP the
; same knob selects the period (0 recalls 16) and the slice is always fresh.
        move    #>15,x0
        move    x0,x:(r7+$5d)
        move    x:(r7+$30),a
        sub     #>$3,a
        bmi     sjcy
        move    a1,x:(r7+$30)
        move    x:(r7+$35),a
        clr     b
        move    b,x:(r7+$35)
        tst     a
        beq     sjcy
        sub     #>$1,a
        move    a1,x:(r7+$5d)
sjcy:
; a capture that reached its limit freezes the writer
        move    x:(r7+$0f),a
        tst     a
        beq     sjfz
        move    x:(r7+$56),a
        tst     a
        beq     sjfz
        move    x:(r7+$03),a
        tst     a
        beq     sjfz
        move    x:(r7+$02),a
        move    x:(r7+$14),x0
        sub     x0,a
        move    a,b
        move    #>15870,x0
        add     x0,b
        tst     a
        tmi     b,a
        move    #>15822,x0
        cmp     x0,a
        blt     sjfz
        clr     a
        move    a,x:(r7+$03)
; the capture is the whole limit: the repeats' source length (a repeat finds the writer frozen and keeps it)
        move    x:(r7+$12),x0
        move    x0,x:(r7+$15)
sjfz:
; four seconds of silence in: no event, and the cycle starts again at the next hit
        move    x:(r7+$0c),a
        move    #>176400,x0
        cmp     x0,a
        blt     sjss
        move    x:(r7+$0f),a
        tst     a
        beq     sjs1
        bsr     sjee
sjs1:
        move    x:(r7+$5d),x0
        move    x0,x:(r7+$09)
sjss:
; the transport, from the base's stream (ot_dsp_effects, stream.s): word 1 of the slot's record at
; X:$7fb0 + 4 * ((r7 >> 8) & 15) is its in-block's offset in the frame's host bank (X:$207), 0 without a
; lane (read as running); bit 0 of the block's first halfword is 1 while the transport is stopped
        clr     b
        move    r7,a
        lsr     #8,a
        and     #>$f,a
        lsl     #2,a
        add     #>$7fb1,a
        move    a1,r4
        nop
; Word 2, when set, is our own out-block. Publish the last completed
; position (1-based) and the ticks held over the wrap in the high byte.
        move    x:(r4+1),a
        tst     a
        beq     sjon
        move    x:>$207,x0
        add     x0,a
        move    a1,r5
        move    x:(r7+$09),a
        add     #>$1,a
        move    x:(r7+$0e),x0
        add     x0,a
        move    a1,x:(r5)
sjon:
        move    x:(r4),a
        tst     a
        beq     sjx0
        move    x:>$207,x0
        add     x0,a
        move    a1,r4
        nop
        move    x:(r4),a
        and     #>$1,a
        move    a1,b
sjx0:
; a stop ends the event; stopped with no event, the clock waits at the cycle's end, armed for step 0
        move    x:(r7+$36),a
        move    b1,x:(r7+$36)
        tst     b
        bne     sjxa
; running: the flag falling long after a hit under it (a hit played while stopped) is PLAY all the same
        tst     a
        beq     sjxc
        move    x:(r7+$38),a
        tst     a
        bne     sjxc
        move    x:(r7+$0f),a
        tst     a
        beq     sjxb
        bsr     sjee
sjxb:
        move    x:(r7+$5d),x0
        move    x0,x:(r7+$09)
        move    #>$1,x0
        move    x0,x:(r7+$37)
sjxc:
        clr     a
        move    a,x:(r7+$38)
        bra     sjx2
sjxa:
        tst     a
        bne     sjx1
        move    x:(r7+$0f),a
        tst     a
        beq     sjx1
        bsr     sjee
sjx1:
; a hit under the flag counts as PLAY's for 8 calls
        move    x:(r7+$38),a
        tst     a
        beq     sjxd
        sub     #>$1,a
        move    a1,x:(r7+$38)
sjxd:
        move    x:(r7+$0f),a
        tst     a
        bne     sjx2
        move    x:(r7+$38),a
        tst     a
        bne     sjx2
        clr     a
        move    a,x:(r7+$06)
        move    a,x:(r7+$39)
        move    a,x:(r7+$08)
        move    x:(r7+$5d),x0
        move    x0,x:(r7+$09)
        move    #>$1,x0
        move    x0,x:(r7+$37)
sjx2:
; the trig (the call that carries it): snap the grid to it, a step boundary if half a step has passed,
; or always as the first hit after a stop or four seconds of silence, so the cycle restarts at step 0 on it
        clr     b
        move    b,x:(r7+$5e)
        move    x:(r7+$04),a
        tst     a
        beq     sjnt
        move    x:(r6+$12),a
        and     #>$008000,a
        beq     sjnt
        move    x:(r7+$08),x0
        move    x:(r7+$0a),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$06),a
        add     x0,a
        clr     b
        move    b,x:(r7+$06)
        move    b,x:(r7+$39)
        move    b,x:(r7+$08)
        move    x:(r7+$0c),b
        move    #>176400,x0
        cmp     x0,b
        bge     sjtr
        move    x:(r7+$37),b
        tst     b
        bne     sjtr
        move    x:(r7+$57),x0
        cmp     x0,a
        blt     sjtb
sjtr:
; PLAY (armed): the same start however long the stop or its silence, and no SWAP from before it; a hit ahead
; of the stream's flag runs the clock ($38), so the flag's fall is no second step 0
        move    x:(r7+$37),b
        tst     b
        beq     sjtp
        clr     b
        move    b,x:(r7+$0c)
        move    b,x:(r7+$44)
        move    x:(r7+$36),b
        lsl     #3,b
        move    b1,x:(r7+$38)
sjtp:
        clr     b
        move    b,x:(r7+$37)
        move    #>$1,x0
        move    x0,x:(r7+$5e)
        bra     sjtb
; else the transport running again before any hit (step 0 now), or the tempo's tick
sjnt:
        move    x:(r7+$37),a
        tst     a
        beq     sjnu
        move    x:(r7+$36),a
        tst     a
        bne     sjnu
        clr     a
        move    a,x:(r7+$37)
        move    a,x:(r7+$06)
        move    a,x:(r7+$39)
        move    a,x:(r7+$08)
        move    a,x:(r7+$0c)
        move    a,x:(r7+$44)
        move    #>$1,x0
        move    x0,x:(r7+$5e)
        bra     sjtb
sjnu:
        move    x:(r7+$06),a
        move    x:(r7+$0a),x0
        cmp     x0,a
        blt     sjtb
; Carry across ticks, including the subdivisions. If the extra sample
; has not arrived yet, leave both counters untouched until the next call.
        move    x:(r7+$39),b
        move    x:(r7+$3a),y0
        add     y0,b
        move    x:(r7+$05),y0
        cmp     y0,b
        blt     sjfc
        sub     y0,b
        sub     #>$1,a
        cmp     x0,a
        blt     sjtb
sjfc:
        move    b1,x:(r7+$39)
        sub     x0,a
        cmp     x0,a
        move    #>$0,y0
        tge     y0,a
        move    a1,x:(r7+$06)
        move    x:(r7+$08),a
        add     #>$1,a
        move    a1,x:(r7+$08)
        move    x:(r7+$07),x0
        cmp     x0,a
        blt     sjtt
        clr     a
        move    a,x:(r7+$08)
        move    #>$1,x0
        move    x0,x:(r7+$5e)
        bra     sjtb
sjtt:
        clr     a
        move    a,x:(r7+$5f)
        bsr     sjtk
sjtb:
        move    x:(r7+$5e),a
        tst     a
        beq     sjgt
        move    x:(r7+$09),a
        add     #>$1,a
        move    x:(r7+$5d),x0
        cmp     x0,a
        move    #>$0,x0
        tgt     x0,a
        move    a1,x:(r7+$09)
        move    #>$1,x0
        move    x0,x:(r7+$5f)
        bsr     sjtk
sjgt:
; a unit held back until the gate closed starts now
        move    x:(r7+$22),a
        tst     a
        beq     sjgp
        move    x:(r7+$1e),a
        tst     a
        bne     sjgp
        move    a,x:(r7+$22)
        bsr     sjsu
sjgp:
; the gate: release once the unit has played its share
        move    x:(r7+$0f),a
        tst     a
        beq     sjga
        move    x:(r7+$56),a
        tst     a
        bne     sjga
        move    x:(r7+$13),a
        move    x:(r7+$19),x0
        cmp     x0,a
        blt     sjga
        move    #>$fe0000,x0
        move    x0,x:(r7+$1f)
sjga:
; the read head stays within one ring length of its anchor. A unit outlasts its source (SIZE 1/4 under about
; 167 BPM, any pitched or slow one), and the head runs on with the gate closed; past +-15,870 the modulo
; addressing wraps only once and reads outside the ring (#2756). Moving the head by one ring length reads the
; same word, so the sound is unchanged; 128 words of margin cover a 16-frame call at twice the speed.
        move    x:(r7+$17),a
        move    #>15742,x0
        cmp     x0,a
        blt     sjw1
        move    #>15870,x0
        sub     x0,a
        move    a1,x:(r7+$17)
        bra     sjw2
sjw1:
        move    #>$ffc282,x0
        cmp     x0,a
        bge     sjw2
        move    #>15870,x0
        add     x0,a
        move    a1,x:(r7+$17)
sjw2:
; the ring's registers, then the arm: LISTEN while nothing plays, else PLAY
        move    x:(r7+$00),a
        move    x:(r7+$02),x0
        add     x0,a
        move    a1,r4
        move    #>$3dfd,m4
        move    x:(r7+$03),n4
        move    #>$3dfd,m5
        move    #>$1,n0
        move    x:(r7+$0f),a
        move    x:(r7+$20),x0
        or      x0,a
        move    x:(r7+$1e),x0
        or      x0,a
        move    a1,x0
        move    x0,a
        tst     a
        beq     sjli
        do      n7,>sjpl
; the frame, and the ring at half the mono sum (a frozen writer rewrites its own next word)
        move    x:(r0),x1
        move    x:(r0+n0),y0
        move    x1,x:(r7+$26)
        move    y0,x:(r7+$27)
        move    x1,a
        add     y0,a
        asr     #1,a,a
        move    a,y:(r4)
        move    (r4)+n4
; the input's loudest sample this call, for the silence watch
        move    a,x0
        move    x0,a
        abs     a
        move    x:(r7+$0d),b
        cmp     a,b
        tlt     a,b
        move    b1,x:(r7+$0d)
; the read head: position += rate, from the anchor
        move    x:(r7+$17),a
        move    x:(r7+$18),a0
        move    x:(r7+$16),b
        asr     #21,b,b
        add     b,a
        move    a1,x:(r7+$17)
        move    a0,x:(r7+$18)
        move    a1,n5
        move    a0,b
        lsr     b
        move    b1,y1
        move    x:(r7+$3b),r5
        nop
        move    (r5)+n5
        nop
        move    y:(r5)+,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,x:(r7+$28)
; the one-pole, and its blend: y = cA w + cB lp
        move    x:(r7+$28),x0
        move    x:(r7+$1d),a
        move    x0,b
        sub     a,b
        move    b,x0
        move    x:(r7+$1a),y1
        mac     x0,y1,a
        move    a,x:(r7+$1d)
        move    a,x1
        move    x:(r7+$28),x0
        move    x:(r7+$1b),y1
        mpy     x0,y1,a
        move    x1,x0
        move    x:(r7+$1c),y1
        mac     x0,y1,a
        move    a,x:(r7+$29)
; the gate's envelope and the event's, each held inside 0..1
        move    x:(r7+$1e),a
        move    x:(r7+$1f),x0
        add     x0,a
        move    #>$7fffff,x0
        cmp     x0,a
        tgt     x0,a
        tst     a
        move    #>$0,y0
        tmi     y0,a
        move    a1,x:(r7+$1e)
        move    x:(r7+$20),a
        move    x:(r7+$21),x0
        add     x0,a
        move    #>$7fffff,x0
        cmp     x0,a
        tgt     x0,a
        tst     a
        move    #>$0,y0
        tmi     y0,a
        move    a1,x:(r7+$20)
; out = in + (event env x MIX) x (y x gate env - in), both sides
        move    x:(r7+$29),x0
        move    x:(r7+$1e),y1
        mpy     x0,y1,a
        move    a,x1
        move    x:(r7+$20),x0
        move    x:(r7+$2f),y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$26),a
        move    x1,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,x:(r0)+
        move    x:(r7+$27),a
        move    x1,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,x:(r0)+
sjpl:
        nop
        bra     sjpd
sjli:
        do      n7,>sjll
        move    x:(r0),x1
        move    x:(r0+n0),y0
        move    x1,a
        add     y0,a
        asr     #1,a,a
        move    a,y:(r4)
        move    (r4)+n4
        move    a,x0
        move    x0,a
        abs     a
        move    x:(r7+$0d),b
        cmp     a,b
        tlt     a,b
        move    b1,x:(r7+$0d)
        move    (r0)+
        move    (r0)+
sjll:
        nop
sjpd:
        move    r4,a
        move    x:(r7+$00),x0
        sub     x0,a
        move    a1,x:(r7+$02)
        move    n7,x0
        move    x:(r7+$06),a
        add     x0,a
        move    a1,x:(r7+$06)
        move    x:(r7+$13),a
        add     x0,a
        move    a1,x:(r7+$13)
; the silence watch: samples since the input last reached 64 LSB (at most $100000)
        move    x:(r7+$0c),b
        add     x0,b
        move    #>$100000,x1
        cmp     x1,b
        tgt     x1,b
        move    x:(r7+$0d),a
        move    #>64,y1
        cmp     y1,a
        move    #>$0,y0
        tge     y0,b
        move    b1,x:(r7+$0c)
        clr     a
        move    a,x:(r7+$0d)
; Back to linear addressing, as the code after us expects.
sjzz:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        rts

; A tick (x:$5f: 1 at a step boundary): a mark, the unit's ticks, and at a step the decision.
sjtk:
        move    x:(r7+$03),a
        tst     a
        beq     sjtm
        move    r7,a
        add     #>$3c,a
        move    x:(r7+$45),x0
        add     x0,a
        move    a1,r5
        move    x:(r7+$02),x0
        nop
        move    x0,x:(r5)
        move    x:(r7+$45),a
        add     #>$1,a
        and     #>$7,a
        move    a1,x:(r7+$45)
        move    x:(r7+$44),a
        move    #>$8,x0
        cmp     x0,a
        bge     sjtm
        add     #>$1,a
        move    a1,x:(r7+$44)
sjtm:
        move    x:(r7+$0f),a
        tst     a
        beq     sjtq
        move    x:(r7+$25),a
        add     #>$1,a
        move    a1,x:(r7+$25)
        move    x:(r7+$24),x0
        cmp     x0,a
        blt     sjtq
        clr     a
        move    a,x:(r7+$25)
        move    x:(r7+$10),a
        add     #>$1,a
        move    a1,x:(r7+$10)
        move    x:(r7+$11),x0
        cmp     x0,a
        blt     sjtu
        bsr     sjee
        bra     sjtq
sjtu:
; the gate still open: close it, and the unit waits for it (x:$22) so the head never jumps mid-sound
        move    x:(r7+$1e),a
        tst     a
        beq     sjtv
        move    #>$fe0000,x0
        move    x0,x:(r7+$1f)
        move    #>$1,x0
        move    x0,x:(r7+$22)
        bra     sjtq
sjtv:
        bsr     sjsu
sjtq:
        move    x:(r7+$5f),a
        tst     a
        beq     sjtx
; Only once per cycle, after advancing the old event but before deciding
; the first hit. A repeat crossing step zero blocks the next onset for
; (units left * ticks per unit) - ticks already played in this unit.
        move    x:(r7+$09),a
        tst     a
        bne     sjmx
        move    a,x:(r7+$0e)
        move    x:(r7+$0f),a
        tst     a
        beq     sjmx
        move    x:(r7+$11),a
        move    x:(r7+$10),x0
        sub     x0,a
        move    a1,x0
        move    x:(r7+$24),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        move    x:(r7+$25),x0
        sub     x0,a
        move    #>$ff,x0
        cmp     x0,a
        tgt     x0,a
        asl     #8,a,a
        move    a1,x:(r7+$0e)
sjmx:
        move    x:(r7+$0f),a
        tst     a
        bne     sjtx
        move    x:(r7+$0c),a
        move    #>44100,x0
        cmp     x0,a
        bge     sjtx
        bsr     sjde
sjtx:
        rts

; The decision at a step: does an event start here?
sjde:
        move    x:(r7+$2a),a
        asl     #16,a,a
        move    x:(r7+$09),b
        asl     #8,b,b
        move    b1,x0
        or      x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,x:(r7+$58)
        move    x:(r7+$30),a
        move    #>$1,x0
        cmp     x0,a
        beq     sjd1
        bgt     sjd2
; EVEN: k = (DENS + 4) / 8 of 16 steps, spread, rotated by the seed
        move    x:(r7+$2b),a
        add     #>$4,a
        asr     #3,a,a
        move    a1,x:(r7+$59)
        move    x:(r7+$2a),a
        asl     #16,a,a
        move    #>$ff00,x0
        or      x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,a
        and     #>$f,a
        move    x:(r7+$09),x0
        add     x0,a
        and     #>$f,a
        move    a1,x0
        move    x:(r7+$59),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        and     #>$f,a
        move    x:(r7+$59),x0
        cmp     x0,a
        bge     sjdx
        bra     sjdo
; RAND: each step its own chance
sjd1:
        move    x:(r7+$58),a
        and     #>$7f,a
        move    x:(r7+$2b),x0
        cmp     x0,a
        bge     sjdx
        bra     sjdo
; FILL: h < min(127, floor(2*density*(position+1)/steps)).
; Compare integer products so a different cycle length costs no division.
sjd2:
        move    x:(r7+$58),a
        and     #>$7f,a
        move    #>127,x0
        cmp     x0,a
        bge     sjdx
        add     #>$1,a
        move    a1,x0
        move    x:(r7+$5d),b
        add     #>$1,b
        move    b1,y1
        mpy     x0,y1,b
        move    x:(r7+$09),a
        add     #>$1,a
        move    a1,x0
        move    x:(r7+$2b),y1
        mpy     x0,y1,a
        asl     #1,a,a
        cmp     b,a
        blt     sjdx
; the event: LEN steps of units
sjdo:
        move    x:(r7+$58),x0
        move    x0,x:(r7+$23)
        move    x:(r7+$2d),a
        move    a,b
        add     #>$1,b
        move    #>$4,x0
        cmp     x0,a
        move    #>$6,y0
        teq     y0,b
        move    #>$5,x0
        cmp     x0,a
        move    #>$8,y0
        teq     y0,b
        move    #>$6,x0
        cmp     x0,a
        move    #>$c,y0
        teq     y0,b
        move    #>$7,x0
        cmp     x0,a
        move    #>$10,y0
        teq     y0,b
        move    b1,x0
        move    x:(r7+$07),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        move    x:(r7+$24),b
        move    #>$2,x0
        cmp     x0,b
        bne     sjdm
        asr     #1,a,a
sjdm:
        move    #>$4,x0
        cmp     x0,b
        bne     sjdn
        asr     #2,a,a
sjdn:
        move    a1,x:(r7+$11)
; VARY: twice the units, as often as it says
        move    #>$ff0000,x0
        move    x:(r7+$23),a
        eor     x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,a
        and     #>$7f,a
        move    x:(r7+$31),x0
        cmp     x0,a
        bge     sjdw
        move    x:(r7+$11),a
        move    #>$40,x0
        cmp     x0,a
        bgt     sjdw
        asl     #1,a,a
        move    a1,x:(r7+$11)
sjdw:
        move    x:(r7+$11),a
        move    #>$2,x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$11)
        move    #>$1,x0
        move    x0,x:(r7+$0f)
        move    x0,x:(r7+$03)
        clr     a
        move    a,x:(r7+$10)
        move    a,x:(r7+$25)
        move    x:(r7+$02),x0
        move    x0,x:(r7+$14)
        move    x:(r7+$0a),x0
        move    x:(r7+$24),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        move    #>15822,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$12)
        bsr     sjsu
sjdx:
        rts

; A unit starts: its source, then its cards.
sjsu:
        clr     a
        move    a,x:(r7+$13)
        move    a,x:(r7+$5a)
        move    x:(r7+$10),a
        asl     #16,a,a
        move    #>$100,x0
        or      x0,a
        move    a1,x0
        move    x:(r7+$23),a
        eor     x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,x:(r7+$58)
; SWAP: an earlier unit of the ring, 1-4 units back, if the ring still holds it
        move    x0,a
        and     #>$7f,a
        move    x:(r7+$35),x0
        cmp     x0,a
        bge     sjsn
        move    x:(r7+$44),a
        move    #>$8,x0
        cmp     x0,a
        bne     sjsn
        move    x:(r7+$58),a
        lsr     #7,a
        and     #>$3,a
        add     #>$1,a
        move    a1,x0
        move    x:(r7+$24),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        move    #>$8,x0
        cmp     x0,a
        bge     sjsn
        move    a1,x:(r7+$59)
        move    x:(r7+$45),a
        sub     #>$1,a
        move    x:(r7+$59),x0
        sub     x0,a
        and     #>$7,a
        move    a1,x0
        move    r7,a
        add     #>$3c,a
        add     x0,a
        move    a1,r5
        nop
        move    x:(r5),x0
        move    x0,x:(r7+$5b)
        move    x:(r7+$02),a
        sub     x0,a
        move    a,b
        move    #>15870,x0
        add     x0,b
        tst     a
        tmi     b,a
        move    x:(r7+$12),x0
        cmp     x0,a
        blt     sjsn
        add     x0,a
        move    #>15822,x0
        cmp     x0,a
        bgt     sjsn
        move    #>$1,x0
        move    x0,x:(r7+$5a)
        move    x:(r7+$5b),x0
        move    x0,x:(r7+$3b)
sjsn:
; the live unit: the dry plays while the ring captures it
        move    x:(r7+$10),a
        tst     a
        bne     sjs2
        move    x:(r7+$5a),a
        tst     a
        bne     sjs2
        move    #>$1,x0
        move    x0,x:(r7+$56)
        move    x0,x:(r7+$03)
        move    #>$fe0000,x0
        move    x0,x:(r7+$1f)
        rts
sjs2:
        clr     a
        move    a,x:(r7+$56)
        move    x:(r7+$10),a
        tst     a
        beq     sjs0
; a repeat: the source is what the writer recorded since the capture started; frozen from here on
        move    x:(r7+$03),a
        tst     a
        beq     sjsf
        move    x:(r7+$02),a
        move    x:(r7+$14),x0
        sub     x0,a
        move    a,b
        move    #>15870,x0
        add     x0,b
        tst     a
        tmi     b,a
        move    x:(r7+$12),x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$15)
sjsf:
        clr     a
        move    a,x:(r7+$03)
        bra     sjsr
sjs0:
        move    x:(r7+$12),x0
        move    x0,x:(r7+$15)
sjsr:
        move    x:(r7+$14),x0
        move    x:(r7+$5a),a
        tst     a
        beq     sjsa
        move    x:(r7+$3b),x0
sjsa:
        move    x:(r7+$00),a
        add     x0,a
        move    a1,x:(r7+$3b)
; PTCH: a fifth or an octave up on the right, a fourth or an octave down on the left, as often as it says
        move    x:(r7+$10),a
        asl     #16,a,a
        move    #>$200,x0
        or      x0,a
        move    a1,x0
        move    x:(r7+$23),a
        eor     x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,x:(r7+$58)
        move    x:(r7+$32),a
        move    #>$40,x0
        sub     x0,a
        abs     a
        asl     #1,a,a
        move    a1,x1
        move    #>$200000,b
        move    x:(r7+$10),a
        tst     a
        beq     sjsp
        move    x:(r7+$58),a
        and     #>$7f,a
        cmp     x1,a
        bge     sjsp
        move    x:(r7+$58),a
        lsr     #7,a
        and     #>$1,a
        move    a1,y0
        move    x:(r7+$32),a
        move    #>$40,x0
        cmp     x0,a
        bgt     sjsq
        move    #>$180000,b
        move    y0,a
        tst     a
        move    #>$100000,x0
        tne     x0,b
        bra     sjsp
sjsq:
        move    #>$300000,b
        move    y0,a
        tst     a
        move    #>$400000,x0
        tne     x0,b
sjsp:
        move    b1,x:(r7+$16)
; REV: backwards from the source's end
        clr     a
        move    a,x:(r7+$17)
        move    a,x:(r7+$18)
        move    x:(r7+$10),a
        tst     a
        beq     sjsv
        move    x:(r7+$10),a
        asl     #16,a,a
        move    #>$300,x0
        or      x0,a
        move    a1,x0
        move    x:(r7+$23),a
        eor     x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,a
        and     #>$7f,a
        move    x:(r7+$33),x0
        cmp     x0,a
        bge     sjsv
        move    x:(r7+$16),a
        neg     a
        move    a1,x:(r7+$16)
        move    x:(r7+$15),a
        sub     #>$1,a
        move    a1,x:(r7+$17)
sjsv:
; FILT: a low-pass closing, or a high-pass rising, (|FILT - 64| / 8) rungs a repeat
        move    x:(r7+$34),a
        move    #>$40,x0
        sub     x0,a
        abs     a
        asr     #3,a,a
        move    a1,x0
        move    x:(r7+$10),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
        move    #>$f,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$59)
        move    x:(r7+$34),a
        move    #>$40,x0
        cmp     x0,a
        beq     sjff
        bgt     sjfh
        move    #>$f,a
        move    x:(r7+$59),x0
        sub     x0,a
        move    a1,x0
        move    r7,a
        add     #>$46,a
        add     x0,a
        move    a1,r5
        clr     a
        move    a,x:(r7+$1b)
        move    #>$7fffff,x0
        move    x0,x:(r7+$1c)
        move    x:(r5),x0
        move    x0,x:(r7+$1a)
        bra     sjfd
sjfh:
        move    r7,a
        add     #>$46,a
        move    x:(r7+$59),x0
        add     x0,a
        move    a1,r5
        move    #>$7fffff,x0
        move    x0,x:(r7+$1b)
        move    #>$800001,x0
        move    x0,x:(r7+$1c)
        move    x:(r5),x0
        move    x0,x:(r7+$1a)
        bra     sjfd
sjff:
        move    #>$7fffff,x0
        move    x0,x:(r7+$1a)
        move    x0,x:(r7+$1b)
        clr     a
        move    a,x:(r7+$1c)
sjfd:
; the filter starts at the source's first sample, so a closed low-pass does not thump
        move    x:(r7+$3b),r5
        move    x:(r7+$17),n5
        move    #>$3dfd,m5
        nop
        move    (r5)+n5
        nop
        move    y:(r5),x0
        move    x0,x:(r7+$1d)
        move    #>$ffffff,m5
; GATE: its share of the unit, or the source at its rate, less the release; VARY halves it as often as it says
        move    x:(r7+$10),a
        asl     #16,a,a
        move    #>$400,x0
        or      x0,a
        move    a1,x0
        move    x:(r7+$23),a
        eor     x0,a
        move    a1,x0
        bsr     sjhs
        move    x0,a
        and     #>$7f,a
        move    x:(r7+$31),b
        asr     #1,b,b
        move    b1,x0
        move    x:(r7+$2e),b
        cmp     x0,a
        bge     sjgg
        asr     #1,b,b
sjgg:
        move    b1,a
        add     #>$1,a
        asl     #16,a,a
        move    #>$7fffff,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,y1
        move    x:(r7+$12),x0
        mpy     x0,y1,a
        move    a1,x:(r7+$59)
        move    x:(r7+$15),x0
        clr     a
        move    x0,a0
        asl     #22,a,a
        move    x:(r7+$16),b
        abs     b
        move    b1,x0
        bsr     sjdv
        move    x:(r7+$59),a
        cmp     x0,a
        tgt     x0,a
        sub     #>64,a
        move    #>32,x0
        cmp     x0,a
        tlt     x0,a
        move    a1,x:(r7+$19)
        move    #>$40000,x0
        move    x0,x:(r7+$1f)
        move    x0,x:(r7+$21)
        rts

; The event ends: both envelopes release, the writer records again.
sjee:
        clr     a
        move    a,x:(r7+$0f)
        move    a,x:(r7+$22)
        move    a,x:(r7+$56)
        move    #>$fe0000,x0
        move    x0,x:(r7+$1f)
        move    x0,x:(r7+$21)
        move    #>$1,x0
        move    x0,x:(r7+$03)
        rts

; x0 = hash(x0): two multiply-xor rounds; the low byte spreads evenly.
sjhs:
        move    #>$6b2a4d,y1
        mpy     x0,y1,a
        eor     x0,a
        move    a1,x0
        move    x0,b
        lsr     #9,b
        move    #>$3f1c7b,y1
        mpy     x0,y1,a
        move    b1,x1
        eor     x1,a
        move    a1,x0
        rts

; x0 = floor(a / (2 x0)): a the 48-bit dividend (effects.md, Traps).
sjdv:
        andi    #$fe,ccr
        do      #24,>sjdl
        div     x0,a
sjdl:
        move    a0,x0
        rts
