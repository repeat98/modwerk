; GRAINBOX -- an original granular texture effect for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; The track's mono sum, at a quarter of full scale, goes into a ring of
; 14,848 words in the FX2 slot's own buffer; BLUR's two all-pass lines take
; the next 871 of the last 1,022 (it stops at +$3DFD, so Sidechain Compressor's key window
; stays free). On an FX1-sized slot
; (allocator base under $4000) the frames pass dry.
;
; A slice is TIME (1/64 to 1/2) at the project's tempo (tempo24 at r6+$13),
; played as 1-32 chunks of at most 7,400 samples. At each slice boundary ACT is
; the chance that the slice plays as grains. A grain is SHAP's length (441 to
; 5,733 samples, 10 to 130 ms; 3,946 at most with a head under 15/16 speed)
; with a fade in and out (rising over its first quarter, falling over its last, squared); every call a new
; piece of recent audio, a grain and 64 samples or more behind the writer,
; becomes the newest window, and three read heads take it as they wrap:
;   CLOUD  heads at a third each, sprayed at random over RPT eighths of the ring:
;          A plain, B two an octave up, C one reversed, D deep (an octave and a
;          fifth down); one head a call detuned up to 15 cents around its rate
;   ORBIT  heads at 1/2, 1/4, 1/4, the window sweeping back and forth over RPT
;          grain lengths (once in 8, 2, 4 or 16 chunks for A-D), an eighth of
;          it at random; heads 1 and 2 a fifth and an octave up (A), an octave
;          down and up (B), an octave and a fourth down (C), random (D)
;   SPARK  RPT onsets a slice: every head on the newest window at its start, at
;          the onset's step (A a major arpeggio, B octaves, C stacked fifths, D
;          random), head 1 reversed and head 2 an octave down; the level whole
;          at each onset, decaying at TAIL's rate
; From silence, heads 1 and 2 start a third and two thirds into the grain, so
; they wrap apart. Each grain's fade is squared (no corner at its ends); with
; WIDE, each head takes a new random place whenever it takes a new grain
; (CLOUD, ORBIT). FDBK (slot 11) writes up to 0.45 of the last sample's grains (twice the ring's
; level: a loop gain of about 0.9)
; into the ring beside the input; the silence watch hears the input alone.
; Every head wraps at the grain's length and, at a wrap, takes the newest
; window: there its fade, min(p, W - p) x K (K = 2^25 / F, F half the grain),
; is nothing, so heads change grains without a click; a head still past the
; end after a wrap (the grain shrank under it) lands at the start. Each head's
; gain moves an eighth of the way to its target a call: TYPE's, or nothing
; while the writer nears a window it still plays, where it takes the newest
; window once faded out. A chunk's last event takes what is left of it, so
; SPARK keeps the grid. A texture starting from silence sets every head on the
; newest window at once. The level G swells in at TAIL's rate when a texture
; starts (SPARK: whole at each onset, falling at TAIL's rate) and, when
; it ends, falls at TAIL's rate (about 50 ms to -60 dB at 0, 3 s at 127) while
; the heads play on; one starting over a tail picks up from there. WIDE spreads
; heads 1 and 2 left and right (CLOUD, ORBIT) or ping-pongs SPARK's onsets.
; Should the writer come within 32 samples of a window still sounding during a
; tail, the ring freezes. After a second of silence in no texture starts; after
; four, any texture or tail stops and the ring records again. TONE is a one-pole
; low-pass on the grains (0.03 + 0.97 t^2) before the feedback point; FDBK 127
; stops the writer, so the grains circulate over the held ring (freeze).
;
; Knobs (value<<16): page 1 TIME r6+0 (0-5), ACT r6+1, SHAP r6+2, RPT r6+3
; (0-7: 1-8), MIX r6+4, TAIL r6+5; page 2 TYPE slot 6 (r6+$c bits 16-23, 0-2),
; TONE slot 7, VAR slot 8 (r6+$d bits 16-23, 0-3), WIDE slot 9, BLUR slot 10,
; FDBK slot 11. MIX glides per sample and snaps within 64 LSB. Between textures
; the track plays dry (a tail echoes over it at MIX); while one plays the dry
; ducks by D x G (D = 4/3 MIX, whole at 96); from 96 to 127 the dry fades out
; everywhere: 127 is the grains alone.
;
; State (X, offsets from r7; init clears $00..$81). What a call reads most sits at $00-$3f, where a move is one word.
;   $00 ring base (Y)   $01 live (an FX2-sized slot)   $02 write index
;   $03 the write step (1; 0 while a tail froze the ring)   $04 samples captured   $05 LFSR   $06 playing
;   $07 samples into the slice (after an event: how late it is)   $08 a chunk
;   $09 events left in the chunk   $0a event number   $0b the newest window (Y)   $0c chunks in a slice of TIME
;   The heads' records, head 0 $0d, head 1 $24, head 2 $28: position hi/lo, rate (Q21), its window (Y)
;   $11 the newest window's W, the grain less one   $12 head 0's rate before detune   $13 K, the heads' fade slope
;   $14 the last sample's grains, for FDBK   $15 G, the level   $16 the grain (SHAP)   $17 G's rate
;   $18 a tail playing   $19 samples to the next event   $1a/$1b MIX target/run
;   $1c the ring a window needs ahead of the writer (2 to 5 grains)
;   $1d TYPE   $1e VAR   $1f ACT   $20 G's target   $21 RPT   $22 TIME   $23 tempo24
;   $2c seeded   $2d head 1's rate before detune   $2e scratch   $2f WIDE   $30 1 while FDBK 127 freezes the ring
;   $31 events in a chunk (1; SPARK RPT)   $32 TAIL's decay   $33 the head detuned next   $34 the chunk now
;   $35 ORBIT's sweep step   $36-$38 the heads' targets (scratch)   $3a samples of silence in
;   $3b the call's loudest input   $3c chunks left in the texture   $3d the chunk's place in it
;   $3e head 2's rate before detune   $3f P (1 in a texture)
;   $40-$45 ORBIT's speeds for A-C   $47 the writer's step this call (0 frozen)   $49-$4c SPARK C's steps
;   $4d, $7c, $7d the window each head last had   $51 TONE   $52-$55 SPARK B's steps
;   $58/$59 BLUR's lines' places (Y)   $60-$63 the speeds T0 (Q21)   $64-$67 SPARK A's steps
;   $6c ORBIT's sweep phase   $6d an event's length   $6e the newest window's ring index
;   What the sample loop reads, in its order: $6f FDBK (x 0.45), then each head's gain and its side's gain
;   ($70/$71 head 2, $72/$73 head 0, $74/$75 head 1), $76 TONE's coefficient, $77 the side's low-pass state,
;   $78 TONE's, $79 BLUR, $7a/$7b WIDE's ping-pong gains
;   $7e-$80 each head's place (pan)
; Nothing above $81 is touched. Every product is a signed mpy/mac whose operand order assembles as written
; (verify.py). Labels are gb and two characters, so none is another's prefix.
;
; The slot's buffer (Y, from $00): the ring +0..+14847, BLUR's lines +14848 (467) and +15360 (359), and the call's
; seven words a sample +15719..+15830. +15315 is a spare word: a frozen writer rests there, not in the ring.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$82,>gbi0
        move    a,x:(r5)+
gbi0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,x:(r7+$10)
        move    x0,x:(r7+$27)
        move    x0,x:(r7+$2b)
        move    x0,x:(r7+$0b)
        move    x0,a
        sub     #>$4000,a
        clr     b
        move    #>$1,x0
        tst     a
        tpl     x0,b
        move    b,x:(r7+$01)
; BLUR's all-pass lines after the ring (467 at R, 359 at R+512), cleared; an FX2-sized slot only.
        tst     b
        beq     gbi2
        move    x:(r7+$00),a
        add     #>14848,a
        move    a1,x:(r7+$58)
        move    a1,r3
        add     #>512,a
        move    a1,x:(r7+$59)
        move    #>$ffffff,m3
        clr     a
        do      #871,>gbi1
        move    a,y:(r3)+
gbi1:
        nop
gbi2:
        move    #>$1,x0
        move    x0,x:(r7+$03)
        move    #>$123456,x0
        move    x0,x:(r7+$05)
; The speeds (T0, then SPARK A's steps; ORBIT's; SPARK C's and B's).
        lua     (r5-$22),r5
        move    #$10,x0
        move    #$20,x1
        move    #$40,y0
        move    #$60,y1
        move    #$30,a
        move    #$8,b
        move    b,x:(r5)+
        move    x0,x:(r5)+
        move    y0,x:(r5)+
        move    y1,x:(r5)+
        move    x1,x:(r5)+
        move    #>$285146,b
        move    b,x:(r5)+
        move    #>$2ff222,b
        move    b,x:(r5)+
        move    y0,x:(r5)+
        lua     (r5-$28),r5
        move    #$18,b
        nop
        move    a,x:(r5)+
        move    y0,x:(r5)+
        move    x0,x:(r5)+
        move    y0,x:(r5)+
        move    x0,x:(r5)+
        move    b,x:(r5)+
        lua     (r5+$3),r5
        nop
        nop
        move    x1,x:(r5)+
        move    a,x:(r5)+
        move    y0,x:(r5)+
        move    y1,x:(r5)+
        lua     (r5+$5),r5
        nop
        nop
        move    x0,x:(r5)+
        move    x1,x:(r5)+
        move    y0,x:(r5)+
        move    x1,x:(r5)+
        rts

proc:
        move    x:(r7+$01),a
        tst     a
        beq     gbzz
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
; TIME: slot 0, at most 5
        move    x:(r6+$0),a
        and     #>$7f0000,a
        move    #$5,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$10,a,a
        move    a1,x:(r7+$22)
; ACT, tempered: 126 plays about 69 % of the slices, 127 every slice
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$5a0000,y1
        mpy     x0,y1,a
        move    x0,b
        move    #$7f,y0
        cmp     y0,b
        move    #>$7fffff,y1
        tge     y1,a
        move    a,x:(r7+$1f)
; SHAP's grain is set a call below; a grain fades over all of itself: share 1/2.
; RPT: slot 3, 0-7, one more repeat
        move    x:(r6+$3),a
        and     #>$7f0000,a
        move    #$7,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$10,a,a
        add     #1,a
        move    a1,x:(r7+$21)
; TAIL: slot 5; the decay a sample (about 50 ms at 0, 3 s at 127), c_min + (c_max - c_min)(1 - t)^3
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x1
        move    #>$7fffff,a
        sub     x1,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$0064ea,y1
        mpy     x0,y1,a
        move    #>$0001b6,y0
        add     y0,a
        move    a,x:(r7+$32)
; MIX: 127 and above exactly full wet
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #$7f,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$1a)
; TYPE: slot 6, at most 2
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    #$2,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$10,a,a
        move    a1,x:(r7+$1d)
; VAR: slot 8, at most 3
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    #$3,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$10,a,a
        move    a1,x:(r7+$1e)
; TONE slot 7 (r6+$c bits 8-15), WIDE slot 9 (r6+$d bits 8-15), BLUR slot 10 (r6+$e bits 16-23),
; FDBK slot 11 (r6+$e bits 8-15), each as v<<16.
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$51)
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$2f)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r7+$79)
; FDBK at 127 freezes the ring: nothing new recorded ($30 = 1).
        move    x:(r6+$e),a
        and     #>$00ff00,a
        clr     b
        move    #>$1,y0
        move    #>$7f00,x0
        cmp     x0,a
        teq     y0,b
        move    b1,x:(r7+$30)
        asl     #8,a,a
        move    a1,x0
        move    #>$39999a,y1
        mpy     x0,y1,a
        move    a,x:(r7+$6f)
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
        move    b1,x:(r7+$23)
; L = TIME's samples: 2 x samples-per-note x tempo24 over 2 tempo24
        move    x:(r7+$22),y0
        clr     a
        move    #>$791fd0,a0
        asl     y0,a,a
        move    x:(r7+$23),x0
        bsr     gbdi
        move    x0,b
        move    #>$1,x1
        move    #>7400,x0
        cmp     x0,b
        ble     gbh5
        do      #5,>gbh4
        cmp     x0,b
        ble     gbh1
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh1:
        nop
gbh4:
        nop
gbh5:
        move    b1,x:(r7+$08)
        move    x1,x:(r7+$0c)
; The first call after init starts MIX on its target and the clock on L.
        move    x:(r7+$2c),a
        tst     a
        bne     gbsd
        move    x:(r7+$1a),x0
        move    x0,x:(r7+$1b)
        move    x:(r7+$08),x0
        move    x0,x:(r7+$19)
        move    #>$1,x0
        move    x0,x:(r7+$2c)
gbsd:
        move    x:(r7+$1a),a
        move    x:(r7+$1b),b
        move    a1,y0
        sub     b,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        tlt     y0,b
        move    b1,x:(r7+$1b)
; The tail: over below -72 dB; the writer kept off every window still sounding (the newest, each head's with a
; gain) by a freeze.
        move    x:(r7+$18),a
        tst     a
        beq     gbt9
        move    x:(r7+$15),a
        move    #>$002000,x0
        cmp     x0,a
        bge     gbt5
        bsr     gbqt
        bra     gbt9
gbt5:
        move    x:(r7+$03),a
        tst     a
        beq     gbt9
        move    x:(r7+$00),a
        move    x:(r7+$02),x0
        add     x0,a
        move    #>14848,x1
        move    a1,y1
        move    x:(r7+$0b),a
        sub     y1,a
        bge     gbf1
        add     x1,a
gbf1:
        cmp     #32,a
        ble     gbf8
        move    x:(r7+$72),b
        tst     b
        beq     gbf3
        move    x:(r7+$10),a
        sub     y1,a
        bge     gbf2
        add     x1,a
gbf2:
        cmp     #32,a
        ble     gbf8
gbf3:
        move    x:(r7+$74),b
        tst     b
        beq     gbf5
        move    x:(r7+$27),a
        sub     y1,a
        bge     gbf4
        add     x1,a
gbf4:
        cmp     #32,a
        ble     gbf8
gbf5:
        move    x:(r7+$70),b
        tst     b
        beq     gbf7
        move    x:(r7+$2b),a
        sub     y1,a
        bge     gbf6
        add     x1,a
gbf6:
        cmp     #32,a
        ble     gbf8
gbf7:
        bra     gbt9
gbf8:
        clr     a
        move    a,x:(r7+$03)
gbt9:
; Neither a glitch nor a tail, and frozen: record again, from nothing captured.
        move    x:(r7+$03),a
        tst     a
        bne     gbt8
        move    x:(r7+$06),a
        tst     a
        bne     gbt8
        move    x:(r7+$18),a
        tst     a
        bne     gbt8
        move    #>$1,x0
        move    x0,x:(r7+$03)
        clr     a
        move    a,x:(r7+$04)
gbt8:
; Four seconds of silence in (the transport stopped): no loop, no tail, and the ring records again. Not while
; FDBK 127 freezes the ring: the held moment plays on.
        move    x:(r7+$30),b
        tst     b
        bne     gbz1
        move    x:(r7+$3a),a
        move    #>176400,x0
        cmp     x0,a
        blt     gbz1
        bsr     gbqr
        move    a,x:(r7+$06)
gbz1:
; SHAP: the grain, 441 + 5292 s samples (10 to 130 ms), W one less, and its fade. A window needs k grains of
; ring ahead of the writer ($1c): 2, or 3 with a head under 15/16 speed, or 5 under 3/8 (last call's rates);
; the grain stops where the spray would keep less than an eighth of the ring (5920, 3946, 2368). It moves toward
; SHAP's value by the call's samples at most, 16 a block however a trig splits it (the grain never grows faster than
; the writer moves, so a turn or a lock never clicks), and to a lower cap at once.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>5292,y1
        mpy     x0,y1,a
        move    #>441,x0
        add     x0,a
        move    a1,x1
        move    x:(r7+$0f),a
        abs     a
        move    x:(r7+$26),b
        abs     b
        cmp     b,a
        tgt     b,a
        move    x:(r7+$2a),b
        abs     b
        cmp     b,a
        tgt     b,a
        move    #>5920,x0
        move    #>2,y1
        move    #$1e,b
        cmp     b,a
        bge     gbg3
        move    #>3946,x0
        move    #>3,y1
        move    #$0c,b
        cmp     b,a
        bge     gbg3
        move    #>2368,x0
        move    #>5,y1
gbg3:
        move    x1,a
        cmp     x0,a
        tgt     x0,a
        move    a1,x1
        move    x:(r7+$16),b
        tst     b
        beq     gbg5
        move    n7,y0
        add     y0,b
        move    x1,a
        cmp     b,a
        bgt     gbg6
        sub     y0,b
        sub     y0,b
        cmp     b,a
        blt     gbg6
gbg5:
        move    x1,b
gbg6:
        cmp     x0,b
        tgt     x0,b
        move    b1,x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x1
        move    x1,x:(r7+$1c)
        move    b,a
        move    a1,x:(r7+$16)
        sub     #1,a
        move    a1,x:(r7+$11)
        move    b,a
        asr     #1,a,a
        move    a1,x0
        move    #>$4,a
        bsr     gbdi
        move    x0,x:(r7+$13)
; A slice boundary: the next event, the end of a texture, or the decision.
        move    x:(r7+$07),a
        move    x:(r7+$19),x0
        cmp     x0,a
        blt     gbnv
        bsr     gbev
gbnv:
; The newest window, a call's grain: g + 64 + j behind the writer. The reach is RPT grains (SPARK two), at most
; R - MARGIN - $1c (at least an eighth of the ring); CLOUD and SPARK take j at random within it, ORBIT sweeps it back and forth (and an eighth at random).
        move    x:(r7+$16),y1
        move    x:(r7+$1d),b
        cmp     #2,b
        bne     gbk1
        move    y1,a
        asl     #1,a,a
        bra     gbk2
gbk1:
        tst     b
        bne     gbk7
        move    #>1856,y1
gbk7:
        move    x:(r7+$21),x0
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x0,a
gbk2:
        move    x:(r7+$1c),x0
        move    #>13696,b
        sub     x0,b
        cmp     b,a
        tgt     b,a
        move    a1,x1
        move    x:(r7+$1d),b
        cmp     #1,b
        bne     gbk3
        move    n7,x0
        move    x:(r7+$35),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$6c),a
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$6c)
        move    #$40,x0
        cmp     x0,a
        blt     gbk4
        move    #>$7fffff,b
        sub     a,b
        tfr     b,a
gbk4:
        asl     #1,a,a
        move    a1,x0
        move    x1,a
        asr     #3,a,a
        move    a1,y0
        move    x1,a
        sub     y0,a
        move    a1,y1
        mpy     x0,y1,a
        move    a1,x:(r7+$2e)
        bsr     gbrn
        move    y0,y1
        mpy     x0,y1,a
        move    x:(r7+$2e),x0
        add     x0,a
        move    a1,x0
        bra     gbk5
gbk3:
        bsr     gbrn
        move    x1,y1
        mpy     x0,y1,a
        move    a1,x0
gbk5:
        move    x:(r7+$16),a
        add     x0,a
        add     #>64,a
        move    a1,x0
        move    x:(r7+$02),a
        sub     x0,a
        move    #>14848,x0
        tst     a
        bge     gbk6
        add     x0,a
gbk6:
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,x:(r7+$0b)
; One head a call detuned at random around its rate before detune (CLOUD, ORBIT): the grains blur, up to 15 cents.
        move    x:(r7+$1d),a
        cmp     #2,a
        beq     gbj9
        move    x:(r7+$33),a
        move    a1,x1
        move    a,b
        add     #1,b
        cmp     #3,b
        blt     gbj1
        clr     b
gbj1:
        move    b1,x:(r7+$33)
        bsr     gbrs
        move    #>$011d26,y1
        mpy     x0,y1,a
        move    a1,y1
        move    x1,a
        tst     a
        bne     gbj2
        move    x:(r7+$12),x0
        mpy     x0,y1,a
        add     x0,a
        move    a1,x:(r7+$0f)
        bra     gbj9
gbj2:
        cmp     #1,a
        bne     gbj3
        move    x:(r7+$2d),x0
        mpy     x0,y1,a
        add     x0,a
        move    a1,x:(r7+$26)
        bra     gbj9
gbj3:
        move    x:(r7+$3e),x0
        mpy     x0,y1,a
        add     x0,a
        move    a1,x:(r7+$2a)
gbj9:
; Each head's gain an eighth of the way to its target a call: TYPE's (CLOUD a third each; ORBIT and SPARK 1/2, 1/4,
; 1/4), or nothing while the writer nears a window the head still plays; close enough, while a loop plays, the head takes
; the newest window, faded out. Heads 2, 0 and 1, their gains at $70, $72 and $74; y1 the writer's place (Y).
        move    x:(r7+$1d),a
        move    #>$2aaaab,x0
        move    #$40,b
        tst     a
        teq     x0,b
        move    #$20,a
        teq     x0,a
        move    b1,n2
        move    a1,n3
        move    #$70,n1
        move    r7,r1
        move    x:(r7+$0b),y0
        move    x:(r7+$00),a
        move    x:(r7+$02),x0
        add     x0,a    (r1)+n1
        move    #>14848,x1
        move    a1,y1
        move    #$2,n1
        move    x:(r7+$2b),a
        move    n3,b
        cmp     y0,a
        beq     gbn2
        sub     y1,a
        bge     gbn1
        add     x1,a
gbn1:
        move    #>1088,x0
        cmp     x0,a
        bgt     gbn2
        move    x:(r7+$06),b
        tst     b
        move    #$0,b
        beq     gbn2
        cmp     #>64,a
        bgt     gbn2
        move    y0,x:(r7+$2b)
        move    b,x:(r7+$28)
        move    b,x:(r7+$29)
gbn2:
        move    x:(r1),x0
        sub     x0,b
        asr     #3,b,b
        add     x0,b
        nop
        move    b,x:(r1)+n1
        move    x:(r7+$10),a
        move    n2,b
        cmp     y0,a
        beq     gbo2
        sub     y1,a
        bge     gbo1
        add     x1,a
gbo1:
        move    #>1088,x0
        cmp     x0,a
        bgt     gbo2
        move    x:(r7+$06),b
        tst     b
        move    #$0,b
        beq     gbo2
        cmp     #>64,a
        bgt     gbo2
        move    y0,x:(r7+$10)
        move    b,x:(r7+$0d)
        move    b,x:(r7+$0e)
gbo2:
        move    x:(r1),x0
        sub     x0,b
        asr     #3,b,b
        add     x0,b
        nop
        move    b,x:(r1)+n1
        move    x:(r7+$27),a
        move    n3,b
        cmp     y0,a
        beq     gbp2
        sub     y1,a
        bge     gbp1
        add     x1,a
gbp1:
        move    #>1088,x0
        cmp     x0,a
        bgt     gbp2
        move    x:(r7+$06),b
        tst     b
        move    #$0,b
        beq     gbp2
        cmp     #>64,a
        bgt     gbp2
        move    y0,x:(r7+$27)
        move    b,x:(r7+$24)
        move    b,x:(r7+$25)
gbp2:
        move    x:(r1),x0
        sub     x0,b
        asr     #3,b,b
        add     x0,b
        nop
        move    b,x:(r1)+n1
; The side's gains: none for SPARK (its onsets ping-pong); CLOUD and ORBIT give a head a new place within WIDE
; whenever it has taken a new grain, each at its gain now.
        move    x:(r7+$1d),a
        cmp     #2,a
        bne     gbsx
        clr     a
        move    a,x:(r7+$73)
        move    a,x:(r7+$75)
        move    a,x:(r7+$71)
        bra     gbsy
gbsx:
        move    x:(r7+$10),x0
        move    x:(r7+$4d),a
        cmp     x0,a
        beq     gbm1
        move    x0,x:(r7+$4d)
        bsr     gbrs
        move    x:(r7+$2f),y1
        mpy     x0,y1,a
        move    a,x:(r7+$7e)
gbm1:
        move    x:(r7+$27),x0
        move    x:(r7+$7c),a
        cmp     x0,a
        beq     gbm2
        move    x0,x:(r7+$7c)
        bsr     gbrs
        move    x:(r7+$2f),y1
        mpy     x0,y1,a
        move    a,x:(r7+$7f)
gbm2:
        move    x:(r7+$2b),x0
        move    x:(r7+$7d),a
        cmp     x0,a
        beq     gbm3
        move    x0,x:(r7+$7d)
        bsr     gbrs
        move    x:(r7+$2f),y1
        mpy     x0,y1,a
        move    a,x:(r7+$80)
gbm3:
; BLUR's diffusion is mono: the side narrows to half at BLUR 127.
        move    x:(r7+$79),b
        asr     #1,b,b
        move    #>$7fffff,a
        move    b1,x0
        sub     x0,a    (r1)-n1
        move    (r1)-n1
        move    a1,y0
        move    (r1)-n1
        move    x:(r7+$80),y1
        move    x:(r1)+,x0
        mpy     x0,y1,a
        nop
        move    a,x0
        mpy     y0,x0,a
        nop
        move    a,x:(r1)+
        move    x:(r7+$7e),y1
        move    x:(r1)+,x0
        mpy     x0,y1,a
        nop
        move    a,x0
        mpy     y0,x0,a
        nop
        move    a,x:(r1)+
        move    x:(r7+$7f),y1
        move    x:(r1)+,x0
        mpy     x0,y1,a
        nop
        move    a,x0
        mpy     y0,x0,a
        nop
        move    a,x:(r1)+
gbsy:
; P: 1 while a glitch plays, else 0 (a tail echoes over the whole track).
        move    x:(r7+$06),b
        move    #>$7fffff,x0
        clr     a
        tst     b
        tne     x0,a
        move    a1,x:(r7+$3f)
; TONE: the grains' low-pass coefficient, 0.03 + 0.97 t^2 (about 200 Hz at 0, whole at 127).
        move    x:(r7+$51),x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$7bffff,y1
        mpy     x0,y1,a
        move    #$04,x0
        add     x0,a
        move    a1,x:(r7+$76)
; The writer's step: none while frozen.
        move    x:(r7+$03),a
        move    x:(r7+$30),b
        move    #$0,y0
        tst     b
        tne     y0,a
        move    a1,x:(r7+$47)
; The block in passes, each with its values in registers. Seven words a sample in Y, after BLUR's lines:
; the input, heads 2, 0 and 1 faded, G, D and the dry's gain.
; The input: a quarter of the stereo sum; b its loudest this call, for the silence watch (the track's, not the
; feedback's).
        move    x:(r7+$00),a
        add     #>15719,a
        move    a1,r2
        move    a1,r5
        move    r0,r1
        move    #$7,n5
        clr     b
        move    x:(r0)+,x0
        do      n7,>gbil
        move    x:(r0)+,a
        add     x0,a    x:(r0)+,x0
        asr     #2,a,a
        nop
        move    a,x1
        tfr     x1,a    x1,y:(r5)+n5
        abs     a
        cmp     a,b
        tlt     a,b
gbil:
        nop
        move    b1,x:(r7+$3b)
        move    r1,r0
; The heads (gbhl), faded, the last sample's grains not needed: a window is 32 samples or more off the writer.
        move    #$7,n4
        move    x:(r7+$11),n1
        move    x:(r7+$13),n2
        move    #>$39ff,m5
        lua     (r2+$2),r4
        move    r2,n0
        lua     (r7+$0d),r2
        bsr     gbhl
        move    n0,r4
        lua     (r7+$24),r2
        lua     (r4+$3),r4
        bsr     gbhl
        move    n0,r4
        lua     (r7+$28),r2
        move    (r4)+
        bsr     gbhl
; The levels: MIX glides; D = 4/3 MIX (whole at 96), K = 4 (1 - MIX) (the dry's ceiling: whole up to 96, none at
; 127). The dry ducks under the loop as its level G rises: 1 - D x G x P, at most K. G moves toward its target at
; its rate: TAIL's, rising as a texture swells in and falling as it fades.
        move    n0,r5
        move    #>$ffffff,m5
        move    #$5,n5
        lua     (r5+$4),r5
        move    x:(r7+$1a),r1
        move    #>$2aaaab,n2
        move    #>$7fffff,n3
        move    x:(r7+$3f),n1
        move    x:(r7+$20),r3
        move    x:(r7+$17),n4
        move    x:(r7+$1b),x0
        move    x:(r7+$15),y0
        move    r1,a
        do      n7,>gbel
        sub     x0,a    n1,y1
        mpy     y1,y0,b
        asr     #6,a,a
        add     x0,a    n2,y1
        move    b,x1
        move    a1,x0
        mpy     x0,y1,a
        add     x0,a    n3,b
        move    y0,y:(r5)+
        move    a,y1
        mpy     y1,x1,a y1,y:(r5)+
        sub     x0,b
        asl     #2,b,b
        move    a,x1
        move    n3,a
        sub     x1,a    b,x1
        cmp     x1,a    r3,b
        tgt     x1,a
        sub     y0,b    n4,y1
        move    a,y:(r5)+n5
        move    b,x1
        mpy     y1,x1,b
        add     y0,b
        move    r1,a
        move    b1,y0
gbel:
        nop
        move    x0,x:(r7+$1b)
        move    y0,x:(r7+$15)
; The sample loop: the ring takes the input plus FDBK's share of the last sample's grains; the heads at their gains
; (a) and the side (b), each head at its place within WIDE; TONE's one-pole low-pass on both, before the feedback
; point; BLUR's two all-passes in series (w = in + g z, out = z - g w, g 0.625, in y1) and its share; the grains x 2
; at G (the feedback's sample, y1 to the next) and D, the side at G and D x 2; and left and right: the loop x WIDE's
; ping-pong + dry x its gain, plus and minus the side.
        move    n0,r5
        move    x:(r7+$47),n4
        move    x:(r7+$00),a
        move    x:(r7+$02),x0
        add     x0,a    #$2,n2
        move    a1,r4
        move    #>$39ff,m4
        move    n4,b
        tst     b
        bne     gbwf
        move    x:(r7+$00),a
        add     #>15315,a
        move    a1,r4
        move    #>$ffffff,m4            ; outside the ring's modulus, where the chip defines no modulo update, not even by 0
gbwf:
        move    x:(r7+$58),r1
        move    #>$1d2,m1
        move    x:(r7+$59),r3
        move    #>$166,m3
        lua     (r7+$3f),r2
        move    x:(r7+$14),y1
        lua     (r2+$30),r2
        nop
        move    r2,n3
        do      n7,>gbsl
        move    x:(r2)+,x0      y:(r5)+,b
        mac     x0,y1,b x:(r2)+,x0      y:(r5)+,y1
        mpy     x0,y1,a x:(r2)+,x0
        mpy     x0,y1,b x:(r2)+,x0      b,y:(r4)+n4
        move    y:(r5)+,y1
        mac     x0,y1,a x:(r2)+,x0
        mac     x0,y1,b x:(r2)+,x0      y:(r5)+,y1
        mac     x0,y1,a x:(r2)+,x0
        mac     x0,y1,b x:(r2)+,y1
        move    x:(r2)+,x1
        sub     x1,b    x:(r2),y0
        sub     y0,a
        move    b,x0
        mpy     x0,y1,b
        add     x1,b    a,x0
        mpy     x0,y1,a y:(r1),x0
        add     y0,a    b1,x1
        tfr     x0,b    x1,n1
        move    a1,y0
        tfr     y0,a    #$50,y1
        mac     x0,y1,a y0,x:(r2)-
        move    y:(r3),x0
        move    x1,x:(r2)+n2
        move    a,x1
        mac     -y1,x1,b        x1,y:(r1)+
        mac     x0,y1,b
        tfr     x0,a
        move    b,x1
        mac     -y1,x1,a        x1,y:(r3)+
        move    x:(r2)+,y1
        move    a,x0
        tfr     x0,a
        sub     y0,a
        nop
        move    a,x0
        mpy     x0,y1,a
        add     y0,a    y:(r5)+,y1
        move    n1,x1
        move    a1,x0
        tfr     x0,a    y:(r5)+,y0
        asl     a
        mpy     y1,x1,b
        move    a,x0
        mpy     x0,y1,a b,x1
        mpy     x1,y0,b
        move    a,y1
        mpy     y1,y0,a y:(r5)+,y0
        asl     b
        move    a,x1
        move    b,x0
        tfr     x0,b    x:(r2)+,x0
        mpy     x1,x0,a x:(r0),x0
        mac     y0,x0,a x:(r2),x0
        add     b,a
        neg     b       n3,r2
        mac     x1,x0,b a,x:(r0)+
        move    x:(r0),x0
        mac     y0,x0,b
        nop
        move    b,x:(r0)+
gbsl:
        nop
        move    y1,x:(r7+$14)
        move    r1,x:(r7+$58)
        move    r3,x:(r7+$59)
        move    n4,b
        tst     b
        beq     gbwg
        move    r4,a
        move    x:(r7+$00),x0
        sub     x0,a
        move    a1,x:(r7+$02)
gbwg:
        move    n7,x0
        move    x:(r7+$07),a
        add     x0,a
        move    a1,x:(r7+$07)
; The silence watch: samples since the input last reached 64 LSB (at most $100000).
        move    x:(r7+$3a),b
        add     x0,b
        move    #$10,x1
        cmp     x1,b
        tgt     x1,b
        move    x:(r7+$3b),a
        move    #>64,y1
        cmp     y1,a
        move    #$0,y0
        tge     y0,b
        move    b1,x:(r7+$3a)
        clr     a
        move    a,x:(r7+$3b)
        move    x:(r7+$03),b
        tst     b
        beq     gbzz
        move    x:(r7+$04),a
        add     x0,a
        move    #>14832,y0
        cmp     y0,a
        tgt     y0,a
        move    a1,x:(r7+$04)
; Back to linear addressing, as the code after us expects: m4 and m5 held the ring's modulus, m1 and m3
; BLUR's lines.
gbzz:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m1
        move    #>$ffffff,m3
        rts

; A slice boundary.
gbev:
        move    x:(r7+$07),a
        move    x:(r7+$19),x0
        sub     x0,a
        cmp     x0,a
        move    #$0,y0
        tge     y0,a
        move    a1,x:(r7+$07)
        move    x:(r7+$06),a
        tst     a
        beq     gbiw
        move    x:(r7+$09),a
        sub     #1,a
        move    a1,x:(r7+$09)
        tst     a
        beq     gbce
        move    x:(r7+$0a),a
        add     #1,a
        move    a1,x:(r7+$0a)
        bra     gbsr
; A chunk is over: the glitch goes on through its slice of TIME, or ends.
gbce:
        bsr     gbgp
        move    x:(r7+$3c),a
        sub     #1,a
        move    a1,x:(r7+$3c)
        tst     a
        bgt     gbcs
; The glitch is over.
gbst:
        clr     a
        move    a,x:(r7+$06)
        move    a,x:(r7+$20)
        move    a,x:(r7+$33)
        move    #>$1,x0
        move    x0,x:(r7+$18)
        move    x:(r7+$32),x0
        move    x0,x:(r7+$17)
        bra     gbid
; Idle at a chunk's end.
gbiw:
        bsr     gbgp
gbid:
        move    x:(r7+$08),x0
        move    x0,x:(r7+$19)
; Decided only on TIME's grid, and not after a second of silence in; while FDBK 127 freezes the ring, every
; slice plays, silence or not (an endless pad).
        move    x:(r7+$3d),a
        tst     a
        bne     gbix
        move    x:(r7+$30),b
        tst     b
        bne     gbv5
        move    x:(r7+$3a),a
        move    #>44100,y0
        cmp     y0,a
        bge     gbix
gbv5:
        move    x:(r7+$04),a
        cmp     x0,a
        blt     gbix
        bsr     gbrn
        move    x:(r7+$1f),a
        cmp     x0,a
        bgt     gbv6
        move    x:(r7+$30),b
        tst     b
        beq     gbix
gbv6:
; A tail froze the ring: end it, record again, and wait for a fresh chunk.
        move    x:(r7+$03),a
        tst     a
        bne     gbfr
        bsr     gbqr
        bra     gbix
gbfr:
        move    x:(r7+$0c),x0
        move    x0,x:(r7+$3c)
; A chunk starts.
gbcs:
; Fresh when nothing sounds (no texture, no tail): then every head takes the newest window at once. $2e: scratch.
        move    x:(r7+$06),a
        move    x:(r7+$18),x0
        add     x0,a
        move    a1,x:(r7+$2e)
        move    #>$1,x0
        move    x0,x:(r7+$06)
        move    x0,x:(r7+$03)
        move    x0,x:(r7+$31)
        clr     a
        move    a,x:(r7+$0a)
        move    a,x:(r7+$18)
        move    #>$7fffff,x0
        move    x0,x:(r7+$20)
        move    x:(r7+$32),x0
        move    x0,x:(r7+$17)
; Events in the chunk: one (above); SPARK RPT onsets; the event's length a chunk / that.
        move    x:(r7+$1d),a
        cmp     #2,a
        bne     gbr1
        move    x:(r7+$21),x0
        move    x0,x:(r7+$31)
gbr1:
        move    x:(r7+$08),a
        move    a1,x:(r7+$34)
        asr     #23,a,a
        move    x:(r7+$31),x0
        bsr     gbdi
        move    x0,x:(r7+$6d)
        move    #$20,x0
        move    x0,x:(r7+$0f)
        move    x0,x:(r7+$26)
        move    x0,x:(r7+$2a)
        move    x:(r7+$1d),a
        tst     a
        beq     gbcl
        cmp     #1,a
        beq     gbor
        bra     gbf0
; CLOUD: B two heads an octave up; C one head reversed; D deep.
gbcl:
        move    x:(r7+$1e),a
        cmp     #1,a
        bne     gbc2
        move    #$40,x0
        move    x0,x:(r7+$26)
        move    x0,x:(r7+$2a)
        bra     gbc3
gbc2:
        cmp     #2,a
        bne     gbc4
        move    #>$e00000,x0
        move    x0,x:(r7+$26)
        bra     gbc3
gbc4:
        cmp     #3,a
        bne     gbc3
        move    #$10,x0
        move    x0,x:(r7+$26)
        move    #>$155b81,x0
        move    x0,x:(r7+$2a)
gbc3:
        bra     gbf0
; ORBIT: heads 1 and 2 at VAR's speeds (D random); the sweep's step,
; back and forth once in 2^(3, 1, 2, 4) chunks.
gbor:
        move    x:(r7+$1e),a
        cmp     #3,a
        beq     gbo4
        asl     #1,a,a
        move    a1,n1
        lua     (r7+$3f),r1
        move    (r1)+
        move    x:(r1+n1),x0
        move    (r1)+
        move    x0,x:(r7+$26)
        move    x:(r1+n1),x0
        move    x0,x:(r7+$2a)
        bra     gbo5
gbo4:
        bsr     gbt0
        move    x0,x:(r7+$26)
        bsr     gbt0
        move    x0,x:(r7+$2a)
gbo5:
gbo6:
        move    x:(r7+$1e),b
        move    x:(r7+$34),a
        cmp     #0,b
        bne     gbw5
        asl     #3,a,a
gbw5:
        cmp     #1,b
        bne     gbw6
        asl     #1,a,a
gbw6:
        cmp     #2,b
        bne     gbw7
        asl     #2,a,a
gbw7:
        cmp     #3,b
        bne     gbw8
        asl     #4,a,a
gbw8:
        move    a1,x0
        move    #>$1,a
        bsr     gbdi
        move    x0,x:(r7+$35)
; From silence: every gain at TYPE's at once; every head but SPARK's on the newest window, on time.
gbf0:
        move    x:(r7+$0f),x0
        move    x0,x:(r7+$12)
        move    x:(r7+$26),x0
        move    x0,x:(r7+$2d)
        move    x:(r7+$2a),x0
        move    x0,x:(r7+$3e)
        move    x:(r7+$2e),a
        tst     a
        bne     gbse
        bsr     gbtg
        move    x:(r7+$36),x0
        move    x0,x:(r7+$72)
        move    x:(r7+$37),x0
        move    x0,x:(r7+$74)
        move    x:(r7+$38),x0
        move    x0,x:(r7+$70)
        move    x:(r7+$1d),a
        cmp     #2,a
        beq     gbse
; Every head on the newest window: forward from how late the event is (heads 1 and 2 a third and two thirds
; in), or reversed from its end (y0 = W - 1 - late).
        move    x:(r7+$0b),x1
        move    x1,x:(r7+$10)
        move    x1,x:(r7+$27)
        move    x1,x:(r7+$2b)
        clr     a
        move    a,x:(r7+$0e)
        move    a,x:(r7+$25)
        move    a,x:(r7+$29)
        move    x:(r7+$11),a
        sub     #1,a
        move    x:(r7+$07),x0
        sub     x0,a
        move    a1,y0
        move    x:(r7+$07),a
        move    x:(r7+$0f),b
        tst     b
        tmi     y0,a
        move    a1,x:(r7+$0d)
        move    x:(r7+$11),x0
        move    #>$2aaaab,y1
        mpy     x0,y1,b
        move    x:(r7+$07),a
        move    b1,x0
        add     x0,a
        move    x:(r7+$26),b
        tst     b
        tmi     y0,a
        move    a1,x:(r7+$24)
        move    x:(r7+$11),x0
        move    #>$555555,y1
        mpy     x0,y1,b
        move    x:(r7+$07),a
        move    b1,x0
        add     x0,a
        move    x:(r7+$2a),b
        tst     b
        tmi     y0,a
        move    a1,x:(r7+$28)
gbse:
        move    x:(r7+$31),x0
        move    x0,x:(r7+$09)
        bra     gbsr
gbix:
        rts
; The next chunk of TIME's slice.
gbgp:
        move    x:(r7+$3d),a
        add     #1,a
        move    x:(r7+$0c),x0
        cmp     x0,a
        move    #$0,y0
        tge     y0,a
        move    a1,x:(r7+$3d)
        rts

; An event within the chunk: SPARK's next onset, on time (every head on the newest window at its start, at the
; onset's step, the third an octave down; the level whole and decaying at TAIL's rate), its ping-pong; or the chunk's
; one event (CLOUD, ORBIT: no ping-pong, WIDE spreads heads 1 and 2 in the call).
gbsr:
        move    x:(r7+$6d),x0
        move    x0,x:(r7+$19)
        bsr     gbrm
        move    x:(r7+$1d),a
        cmp     #2,a
        beq     gbs1
        clr     a
        move    a,x:(r7+$2e)
        bra     gbw2
gbs1:
        move    x:(r7+$1e),a
        cmp     #3,a
        bne     gbs2
        bsr     gbt0
        bra     gbs5
gbs2:
        move    #>$64,x1
        tst     a
        beq     gbs3
        move    #>$52,x1
        cmp     #1,a
        beq     gbs3
        move    #>$49,x1
gbs3:
        move    x:(r7+$0a),a
        and     #>$3,a
        add     x1,a
        move    a1,n1
        move    r7,r1
        nop
        move    x:(r1+n1),x0
gbs5:
        move    x0,x:(r7+$0f)
        move    x0,a
        neg     a
        move    a,x:(r7+$26)
        move    x0,a
        asr     #1,a,a
        move    a1,x:(r7+$2a)
        move    x:(r7+$0b),x1
        move    x1,x:(r7+$10)
        move    x1,x:(r7+$27)
        move    x1,x:(r7+$2b)
        clr     a
        move    a,x:(r7+$0e)
        move    a,x:(r7+$25)
        move    a,x:(r7+$29)
        move    a,x:(r7+$20)
        move    x:(r7+$07),x0
        move    x0,x:(r7+$0d)
        move    x0,x:(r7+$28)
        move    x:(r7+$11),a
        sub     #1,a
        sub     x0,a
        move    a1,x:(r7+$24)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x:(r7+$32),x0
        move    x0,x:(r7+$17)
gbs9:
; WIDE: the repeat's side, + on even repeats and - on odd.
        move    x:(r7+$2f),a
        move    x:(r7+$0a),b
        and     #>$1,b
        beq     gbw1
        neg     a
gbw1:
        move    a,x:(r7+$2e)
gbw2:
        move    x:(r7+$2e),x0
        move    #>$7fffff,y0
        move    y0,a
        sub     x0,a
        cmp     y0,a
        tge     y0,a
        move    a,x:(r7+$7b)
        move    y0,b
        add     x0,b
        cmp     y0,b
        tge     y0,b
        move    b,x:(r7+$7a)
        rts

; The next LFSR word; x0 = a random fraction.
; x0 = a random speed from T0.
gbt0:
        bsr     gbsp
        move    x0,n1
        lua     (r7+$3f),r1
        lua     (r1+$21),r1
        move    x:(r1+n1),x0
        rts

; x0 = a random index into T0, 0-3.
gbsp:
        bsr     gbrn
        move    #>$4,y1
        mpy     x0,y1,a
        move    a1,x0
        rts

; The heads' gains for TYPE into $36-$38: CLOUD a third each; ORBIT and SPARK 1/2, 1/4, 1/4.
gbtg:
        move    x:(r7+$1d),a
        tst     a
        bne     gbu1
        move    #>$2aaaab,x0
        move    x0,x:(r7+$36)
        move    x0,x:(r7+$37)
        move    x0,x:(r7+$38)
        rts
gbu1:
        move    #$40,x0
        move    x0,x:(r7+$36)
        move    #$20,x0
        move    x0,x:(r7+$37)
        move    x0,x:(r7+$38)
        rts

; The chunk's last event ($09 = 1) takes what is left of it: $19 = chunk - (events - 1) x $19.
gbrm:
        move    x:(r7+$09),a
        cmp     #1,a
        bne     gbq1
        move    x:(r7+$31),a
        sub     #1,a
        move    a1,x0
        move    x:(r7+$19),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$34),a
        sub     x0,a
        move    a1,x:(r7+$19)
gbq1:
        rts

; Nothing sounding (gbqt, below), and the ring records again from nothing captured; a = 0 after.
gbqr:
        clr     a
        move    a,x:(r7+$04)
        move    #>$1,x0
        move    x0,x:(r7+$03)
; Nothing sounding: the level, its target and rate, and the tail's flag at rest.
gbqt:
        clr     a
        move    a,x:(r7+$18)
        move    a,x:(r7+$15)
        move    a,x:(r7+$20)
        move    a,x:(r7+$17)
        rts

; x0 = a random value, -1 to 1.
gbrs:
        bsr     gbrn
        move    x0,a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        rts

gbrn:
        move    x:(r7+$05),a
        lsr     a
        bcc     gbrc
        move    #>$e10000,x0
        eor     x0,a
gbrc:
        move    a1,x:(r7+$05)
        and     #>$7fffff,a
        move    a1,x0
        rts

; One head's faded reads for the call, to y:(r4)+n4: r2 = its place (hi, lo), its rate (Q21) and its window (Y);
; n1 W, n2 K. Each sample: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the
; newest window, where its fade is nothing. The samples up to a wrap run without a test each. r2 is left on its place.
gbhl:
        move    x:(r2)+,a
        move    x:(r2)+,a0
        move    x:(r2)+,y1
        tfr     y1,b    n7,y0
        asr     #21,b,b
        move    x:(r2),r1
        move    b1,x1
        move    b0,x0
        mpy     y1,y0,b n7,n3
        asl     #2,b,b
        add     a,b     n1,y1
        add     x,a     r1,r5
        cmp     y1,b
        bge     gbh6
        cmp     y1,a
        bge     gbh6
        tst     b
        bmi     gbh6
        bsr     gbhb
        bra     gbh7
; A wrap in this call ($2e: the samples left): what comes before it, after it, and after a second one (a reversed
; head in a grain that shrank under it).
gbh6:
        move    n7,x:(r7+$2e)
        bsr     gbct
        bsr     gbct
        bsr     gbct
gbh7:
        sub     x,a
        move    r1,x:(r2)-
        move    (r2)-
        move    a0,x:(r2)-
        move    a1,x:(r2)
        rts
; The wrap if a is past the end or before the start (a head still past the end, the grain shrank under it, goes to
; the start), then the samples up to the next: r5 the last i for which a + (i - 1) x rate is in [0, W).
gbct:
        move    x:(r7+$2e),b
        tst     b       n1,y1
        beq     gbd9
        move    b1,n3
        cmp     y1,a
        blt     gbd4
        sub     y1,a
        clr     b
        cmp     y1,a
        tge     b,a
        bra     gbd5
gbd4:
        tst     a
        bpl     gbd6
        add     y1,a
gbd5:
        move    x:(r7+$0b),r1
gbd6:
        move    #$0,r3
        move    x1,b
        tst     b
        bmi     gbh9
        tfr     y1,b
        sub     a,b
        add     x,b
        do      n3,>gbd1
        sub     x,b     (r3)+
        tgt     r3,r5
gbd1:
        bra     gbh8
gbh9:
        tfr     a,b
        sub     x,b
        do      n3,>gbd2
        add     x,b     (r3)+
        tge     r3,r5
gbd2:
        nop
gbh8:
        move    r5,y0
        move    x:(r7+$2e),b
        sub     y0,b    r5,n3
        move    r1,r5
        move    b1,x:(r7+$2e)
        bra     gbhb
gbd9:
        rts
; n3 samples of a head whose place is a: faded by min(p, W - p) x K, squared; an interpolated read.
gbhb:
        do      n3,>gbhe
        move    a0,b
        lsr     b       a1,n5
        move    n1,y1
        tfr     y1,b    b1,n3
        sub     a,b     n2,y1
        cmp     a,b     (r5)+n5
        tge     a,b
        add     x,a
        move    b1,y0
        mpy     y1,y0,b y:(r5)+,y1
        asl     #22,b,b
        nop
        move    b,y0
        mpy     y0,y0,b n3,y0
        nop
        move    b,r3
        move    y:(r5)+,b
        sub     y1,b
        move    r1,r5
        tfr     y1,b    b,y1
        mac     y1,y0,b r3,y0
        nop
        move    b1,y1
        mpy     y1,y0,b
        nop
        move    b,y:(r4)+n4
gbhe:
        nop
        rts

; x0 = floor(a / (2 x0)): a the 48-bit dividend (effects.md, Traps).
gbdi:
        andi    #$fe,ccr
        do      #24,>gbdl
        div     x0,a
gbdl:
        move    a0,x0
        rts
