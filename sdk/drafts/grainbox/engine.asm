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
; State (X, offsets from r7; init clears $00..$81):
;   $00 ring base (Y)   $01 live (an FX2-sized slot)   $02 write index
;   $03 the write step (1; 0 while a tail froze the ring)   $04 samples captured   $05 LFSR   $06 playing
;   $07 samples into the slice (after an event: how late it is)   $08 a chunk
;   $09 events left in the chunk   $0a event number   $0b head 0's window (Y)
;   $0d/$0e head 0 position hi/lo   $0f head 0 rate (Q21)
;   $10 the newest window (Y)   $11 its W, the grain less one   $12 head 0's rate before detune   $13 K, the heads' fade slope
;   $14 free   $15 G, the level   $16 the grain (SHAP)   $17 G's rate
;   $18 a tail playing   $19 samples to the next event   $1a/$1b MIX target/run   $1c the dry's gain
;   $1d TYPE   $1e VAR   $1f ACT   $20 G's target   $21 RPT   $22 TIME   $23 tempo24
;   $24-$27 the speeds T0 (Q21)   $28-$2b SPARK A's steps   $2c seeded   $2d head 1's rate before detune   $2e/$2f free
;   $30 free   $32 TAIL's decay   $33 the fade's share (1/2: full a quarter in)   $34 the chunk now   $35 ORBIT's sweep step
;   $36-$3b ORBIT's speeds for A-C   $3c/$3d the side's gains (heads 1 and 2)   $3e head 2's rate before detune   $3f P (1 in a texture)
;   $40 chunks in a slice of TIME   $41 the chunk's place in it   $42 chunks left in the texture
;   $43 D, the grains' gain   $44 K, the dry's ceiling   $45 events in a chunk (1; SPARK RPT)
;   $46 1 while FDBK 127 freezes the ring   $47 the writer's step this call (0 frozen)   $48 BLUR's output   $49 TONE's low-pass state
;   $4a TONE's coefficient   $4b free   $4c/$4d WIDE's ping-pong gains   $4e WIDE   $4f BLUR   $50 FDBK (x 0.45)
;   $51 TONE   $52 scratch   $53 samples of silence in   $54 the call's loudest input
;   $55-$57 the heads' faded reads (scratch)   $58/$59 BLUR's lines' places (Y)   $5a the side's low-pass state   $5b the ring a window needs ahead of the writer (2 or 3 grains)   $5c the side's narrowing (BLUR)   $5d-$5f free;   $60-$62 head 1: position hi/lo, rate   $63 the head detuned next   $64 its gain   $65-$67 head 2: the same   $69 its gain
;   $6b head 0's gain   $6c ORBIT's sweep phase   $6d an event's length   $6e the newest window's ring index
;   $6f-$72 SPARK B's steps   $73-$76 SPARK C's steps   $77 the side   $78 head 1's window (Y)   $7a head 2's window (Y)
;   $7b-$7d the window each head last had   $7e-$80 each head's place (pan)   $81 head 0's side gain
; Nothing above $81 is touched. init and proc keep r2 = r7 + $42, so x:(r2+d) (commented with its offset) reaches
; $40-$81 in one word. Every product is the signed mpy/mac x0,y1
; form. Labels are gb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
; r2 = r7 + $42, as in proc (x:(r2+d) is the state at $42 + d, one word).
        move    #>$ffffff,m2
        lua     (r7+$3f),r2
        do      #$82,>gbi0
        move    a,x:(r5)+
gbi0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        lua     (r2+$3),r2
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,x:(r7+$0b)
        move    x0,x:(r2+$36)           ; $78
        move    x0,x:(r2+$38)           ; $7a
        move    x0,x:(r7+$10)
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
        move    a1,x:(r2+$16)           ; $58
        move    a1,r3
        add     #>512,a
        move    a1,x:(r2+$17)           ; $59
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
        move    #>$080000,x0
        move    x0,x:(r7+$24)
; The speeds and SPARK's steps, from the values they share.
        move    #>$100000,x0
        move    #>$200000,x1
        move    #$40,y0
        move    #>$600000,y1
        move    #>$300000,a
        move    x0,x:(r7+$25)
        move    y0,x:(r7+$26)
        move    y1,x:(r7+$27)
        move    a,x:(r7+$36)
        move    y0,x:(r7+$37)
        move    x0,x:(r7+$38)
        move    y0,x:(r7+$39)
        move    x0,x:(r7+$3a)
        move    #>$180000,b
        move    b,x:(r7+$3b)
        move    x1,x:(r7+$28)
        move    #>$285146,b
        move    b,x:(r7+$29)
        move    #>$2ff222,b
        move    b,x:(r7+$2a)
        move    y0,x:(r7+$2b)
        move    x0,x:(r2+$2d)           ; $6f
        move    x1,x:(r2+$2e)           ; $70
        move    y0,x:(r2+$2f)           ; $71
        move    x1,x:(r2+$30)           ; $72
        move    x1,x:(r2+$31)           ; $73
        move    a,x:(r2+$32)            ; $74
        move    y0,x:(r2+$33)           ; $75
        move    y1,x:(r2+$34)           ; $76
        rts

proc:
        move    x:(r7+$01),a
        tst     a
        beq     gbzz
; r2 = r7 + $42 through the call: x:(r2+d) is the state at $42 + d, one word where x:(r7+$40..) takes two.
        move    #>$ffffff,m2
        lua     (r7+$3f),r2
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        lua     (r2+$3),r2
        move    #>$ffffff,m1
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
        move    #$40,x0
        move    x0,x:(r7+$33)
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
        move    a1,x:(r2+$f)            ; $51
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r2+$c)            ; $4e
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r2+$d)            ; $4f
; FDBK at 127 freezes the ring: nothing new recorded ($46 = 1).
        move    x:(r6+$e),a
        and     #>$00ff00,a
        clr     b
        move    #>$1,y0
        move    #>$7f00,x0
        cmp     x0,a
        teq     y0,b
        move    b1,x:(r2+$4)            ; $46
        asl     #8,a,a
        move    a1,x0
        move    #>$39999a,y1
        mpy     x0,y1,a
        move    a,x:(r2+$e)             ; $50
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
        move    x:(r7+$22),b
        clr     a
        move    #>$791fd0,a0
        cmp     #1,b
        blt     gbtd
        clr     a
        move    #>$f23fa0,a0
        cmp     #2,b
        blt     gbtd
        move    #>$1,a
        move    #>$e47f40,a0
        cmp     #3,b
        blt     gbtd
        move    #>$3,a
        move    #>$c8fe80,a0
        cmp     #4,b
        blt     gbtd
        move    #>$7,a
        move    #>$91fd00,a0
        cmp     #5,b
        blt     gbtd
        move    #>$f,a
        move    #>$23fa00,a0
gbtd:
        move    x:(r7+$23),x0
        bsr     gbdi
        move    x0,b
        move    #>$1,x1
        move    #>7400,x0
; A chunk is at most 7,400 samples: L halved (and the chunks doubled) up to five times while it is longer.
        do      #5,>gbh1
        cmp     x0,b
        brkle
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh1:
        move    b1,x:(r7+$08)
        move    x1,x:(r2-$2)            ; $40
; The first call after init starts MIX on its target and the clock on L.
        move    x:(r7+$2c),a
        tst     a
        bne     gbsd
        move    x:(r7+$1a),x0
        move    x0,x:(r7+$1b)
        move    #>$7fffff,x0
        move    x0,x:(r7+$1c)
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
        clr     b
        move    x:(r7+$10),a
        bsr     gbfw
        move    x:(r2+$29),a            ; $6b
        tst     a
        beq     gbf2
        move    x:(r7+$0b),a
        bsr     gbfw
gbf2:
        move    x:(r2+$22),a            ; $64
        tst     a
        beq     gbf3
        move    x:(r2+$36),a            ; $78
        bsr     gbfw
gbf3:
        move    x:(r2+$27),a            ; $69
        tst     a
        beq     gbf4
        move    x:(r2+$38),a            ; $7a
        bsr     gbfw
gbf4:
        tst     b
        beq     gbt9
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
        move    x:(r2+$4),b             ; $46
        tst     b
        bne     gbz1
        move    x:(r2+$11),a            ; $53
        move    #>176400,x0
        cmp     x0,a
        blt     gbz1
        bsr     gbqr
        move    a,x:(r7+$06)
gbz1:
; SHAP: the grain, 441 + 5292 s samples (10 to 130 ms), W one less, and its fade. A window needs k grains of
; ring ahead of the writer ($5b): 2, or 3 with a head under 15/16 speed, or 5 under 3/8 (last call's rates);
; the grain stops where the spray would keep less than an eighth of the ring (5920, 3946, 2368). It moves toward
; SHAP's value 16 samples a call at most (a turn or a lock never clicks), and to a lower cap at once.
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
        move    x:(r2+$20),b            ; $62
        abs     b
        cmp     b,a
        tgt     b,a
        move    x:(r2+$25),b            ; $67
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
        add     #16,b
        move    x1,a
        cmp     b,a
        bgt     gbg6
        sub     #32,b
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
        move    x1,x:(r2+$19)           ; $5b
        move    b,a
        move    a1,x:(r7+$16)
        sub     #1,a
        move    a1,x:(r7+$11)
        move    a1,x0
        bsr     gbfa
; A slice boundary: the next event, the end of a texture, or the decision.
        move    x:(r7+$07),a
        move    x:(r7+$19),x0
        cmp     x0,a
        blt     gbnv
        bsr     gbev
gbnv:
; The newest window, a call's grain: g + 64 + j behind the writer. The reach is RPT grains (SPARK two), at most
; R - MARGIN - $5b (at least an eighth of the ring); CLOUD and SPARK take j at random within it, ORBIT sweeps it back and forth (and an eighth at random).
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
        move    x:(r2+$19),x0           ; $5b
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
        move    x:(r2+$2a),a            ; $6c
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r2+$2a)           ; $6c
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
        move    a1,x:(r2+$10)           ; $52
        bsr     gbrn
        move    y0,y1
        mpy     x0,y1,a
        move    x:(r2+$10),x0           ; $52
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
        move    a1,x:(r2+$2c)           ; $6e
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,x:(r7+$10)
; One head a call detuned at random around its rate before detune (CLOUD, ORBIT): the grains blur, up to 15 cents.
        move    x:(r7+$1d),a
        cmp     #2,a
        beq     gbj9
        move    x:(r2+$21),a            ; $63
        move    a1,x1
        move    a,b
        add     #1,b
        cmp     #3,b
        blt     gbj1
        clr     b
gbj1:
        move    b1,x:(r2+$21)           ; $63
        bsr     gbrs
        move    #>$011d26,y1
        mpy     x0,y1,a
        move    a1,y1
        move    x1,a
        lua     (r7+$12),r4
        lua     (r7+$0f),r5
        tst     a
        beq     gbj2
        lua     (r7+$2d),r4
        lua     (r2+$20),r5
        cmp     #1,a
        beq     gbj2
        lua     (r7+$3e),r4
        lua     (r2+$25),r5
gbj2:
        move    x:(r4),x0
        mpy     x0,y1,a
        add     x0,a
        move    a1,x:(r5)
gbj9:
; Each head's gain an eighth of the way to its target a call: TYPE's ($55-$57, gbtg), or nothing while the writer
; nears a window the head still plays; close enough, while a loop plays, the head takes the newest window, faded out.
        bsr     gbtg
        lua     (r7+$0b),r4
        lua     (r7+$0d),r5
        lua     (r2+$13),r1
        lua     (r2+$29),r3
        bsr     gbhg
        lua     (r2+$36),r4
        lua     (r2+$1e),r5
        lua     (r2+$22),r3
        bsr     gbhg
        lua     (r2+$38),r4
        lua     (r2+$23),r5
        lua     (r2+$27),r3
        bsr     gbhg
; The side's gains: none for SPARK (its onsets ping-pong); CLOUD and ORBIT give a head a new place within WIDE
; whenever it has taken a new grain, each at its gain now.
        move    x:(r7+$1d),a
        cmp     #2,a
        bne     gbsx
        clr     a
        move    a,x:(r2+$3f)            ; $81
        move    a,x:(r7+$3c)
        move    a,x:(r7+$3d)
        bra     gbsy
gbsx:
        move    x:(r7+$0b),x0
        move    x:(r2+$39),a            ; $7b
        cmp     x0,a
        beq     gbm1
        move    x0,x:(r2+$39)           ; $7b
        bsr     gbrs
        move    x:(r2+$c),y1            ; $4e
        mpy     x0,y1,a
        move    a,x:(r2+$3c)            ; $7e
gbm1:
        move    x:(r2+$36),x0           ; $78
        move    x:(r2+$3a),a            ; $7c
        cmp     x0,a
        beq     gbm2
        move    x0,x:(r2+$3a)           ; $7c
        bsr     gbrs
        move    x:(r2+$c),y1            ; $4e
        mpy     x0,y1,a
        move    a,x:(r2+$3d)            ; $7f
gbm2:
        move    x:(r2+$38),x0           ; $7a
        move    x:(r2+$3b),a            ; $7d
        cmp     x0,a
        beq     gbm3
        move    x0,x:(r2+$3b)           ; $7d
        bsr     gbrs
        move    x:(r2+$c),y1            ; $4e
        mpy     x0,y1,a
        move    a,x:(r2+$3e)            ; $80
gbm3:
; BLUR's diffusion is mono: the side narrows to half at BLUR 127.
        move    x:(r2+$d),a             ; $4f
        asr     #1,a,a
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a1,x:(r2+$1a)           ; $5c
        move    x:(r2+$29),x0           ; $6b
        move    x:(r2+$3c),y1           ; $7e
        mpy     x0,y1,a
        move    a,x0
        move    x:(r2+$1a),y1           ; $5c
        mpy     x0,y1,a
        move    a,x:(r2+$3f)            ; $81
        move    x:(r2+$22),x0           ; $64
        move    x:(r2+$3d),y1           ; $7f
        mpy     x0,y1,a
        move    a,x0
        move    x:(r2+$1a),y1           ; $5c
        mpy     x0,y1,a
        move    a,x:(r7+$3c)
        move    x:(r2+$27),x0           ; $69
        move    x:(r2+$3e),y1           ; $80
        mpy     x0,y1,a
        move    a,x0
        move    x:(r2+$1a),y1           ; $5c
        mpy     x0,y1,a
        move    a,x:(r7+$3d)
gbsy:
; P: 1 while a glitch plays, else 0 (a tail echoes over the whole track).
        move    x:(r7+$06),b
        move    #>$7fffff,x0
        clr     a
        tst     b
        tne     x0,a
        move    a1,x:(r7+$3f)
; TONE: the grains' low-pass coefficient, 0.03 + 0.97 t^2 (about 200 Hz at 0, whole at 127).
        move    x:(r2+$f),x0            ; $51
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$7bffff,y1
        mpy     x0,y1,a
        move    #$04,x0
        add     x0,a
        move    a1,x:(r2+$8)            ; $4a
; The writer's step: none while frozen.
        move    x:(r7+$03),a
        move    x:(r2+$4),b             ; $46
        move    #$0,y0
        tst     b
        tne     y0,a
        move    a1,x:(r2+$5)            ; $47
        move    a1,n4
        move    x:(r7+$00),a
        move    x:(r7+$02),x0
        add     x0,a
        move    a1,r4
        move    #>$39ff,m4
        move    #>$39ff,m5
        move    x:(r7+$58),r1
        move    #>$1d2,m1
        move    x:(r7+$59),r3
        move    #>$166,m3
        move    #$1,n0
; The loop reads W (x:(r6), r6 = r7 + $11), the newest window (x:(r6+n6), $10) and K (x:(r2+n2), $13) in
; parallel moves. r6, the knobs' page, is not read past here (the dispatcher reloads it).
        lua     (r7+$11),r6
        move    #>$ffffff,m6
        move    #>$ffffff,n6
        move    #>$ffffd1,n2
        do      n7,>gbsl
; MIX glides; D = 4/3 MIX (whole at 96), K = 4 (1 - MIX) (the dry's ceiling: whole up to 96, none at 127)
        move    x:(r7+$1a),a
        move    x:(r7+$1b),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a    #>$2aaaab,y1
        move    a1,x:(r7+$1b)
        move    x:(r7+$1b),x0
        mpy     x0,y1,a x:(r0+n0),y0
        add     x0,a
        move    a,x:(r2+$1)             ; $43
        move    #>$7fffff,a
        sub     x0,a    x:(r0),x1
        asl     #2,a,a
        move    a,x:(r2+$2)             ; $44
; The frame (read above, in parallel), and the ring at a quarter of the mono sum.
        move    x1,a
        add     y0,a
        asr     #2,a,a
        move    a,x1
; The input's loudest sample this call, for the silence watch (the track's, not the feedback's).
        move    x1,a
        abs     a
        move    x:(r2+$12),b            ; $54
        cmp     a,b
        tlt     a,b
        move    b1,x:(r2+$12)           ; $54
; The ring: the input plus FDBK's share of the last sample's grains.
        move    x:(r7+$31),x0
        move    x:(r2+$e),y1            ; $50
        mpy     x0,y1,a
        add     x1,a
        move    a,y:(r4)+n4
; Head 0: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the newest
; window, where its fade is nothing; faded by min(p, W - p) x K; an interpolated read, faded, to $55.
        move    x:(r7+$0d),a
        move    x:(r7+$0e),a0
        move    x:(r7+$0f),b
        asr     #21,b,b
        add     b,a     x:(r6),x0
        clr     b
        cmp     x0,a
        tge     x0,b
        sub     b,a
        clr     b       b,x1
        cmp     x0,a
        tge     b,a
        tst     a       x:(r6+n6),y1
        tlt     x0,b
        add     b,a
        add     x1,b    a1,n5
        move    x:(r7+$0b),b
        tne     y1,b
        move    b1,x:(r7+$0b)
        move    b1,r5
        move    a1,x:(r7+$0d)
        move    a0,x:(r7+$0e)
        move    a0,b
        lsr     b
        tfr     x0,b    b1,y0
        sub     a,b
        cmp     b,a     x:(r2+n2),y1
        tgt     b,a
        move    a1,x0
        mpy     x0,y1,a
        asl     #22,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a (r5)+n5
        move    a,x1    y:(r5)+,a
        move    y:(r5),b
        sub     a,b     y0,y1
        move    b,x0
        mac     x0,y1,a x1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a,x:(r2+$13)            ; $55
; Head 1: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the newest
; window, where its fade is nothing; faded by min(p, W - p) x K; an interpolated read, faded, to $56.
        move    x:(r2+$1e),a            ; $60
        move    x:(r2+$1f),a0           ; $61
        move    x:(r2+$20),b            ; $62
        asr     #21,b,b
        add     b,a     x:(r6),x0
        clr     b
        cmp     x0,a
        tge     x0,b
        sub     b,a
        clr     b       b,x1
        cmp     x0,a
        tge     b,a
        tst     a       x:(r6+n6),y1
        tlt     x0,b
        add     b,a
        add     x1,b    a1,n5
        move    x:(r2+$36),b            ; $78
        tne     y1,b
        move    b1,x:(r2+$36)           ; $78
        move    b1,r5
        move    a1,x:(r2+$1e)           ; $60
        move    a0,x:(r2+$1f)           ; $61
        move    a0,b
        lsr     b
        tfr     x0,b    b1,y0
        sub     a,b
        cmp     b,a     x:(r2+n2),y1
        tgt     b,a
        move    a1,x0
        mpy     x0,y1,a
        asl     #22,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a (r5)+n5
        move    a,x1    y:(r5)+,a
        move    y:(r5),b
        sub     a,b     y0,y1
        move    b,x0
        mac     x0,y1,a x1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a,x:(r2+$14)            ; $56
; Head 2: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the newest
; window, where its fade is nothing; faded by min(p, W - p) x K; an interpolated read, faded, to $57.
        move    x:(r2+$23),a            ; $65
        move    x:(r2+$24),a0           ; $66
        move    x:(r2+$25),b            ; $67
        asr     #21,b,b
        add     b,a     x:(r6),x0
        clr     b
        cmp     x0,a
        tge     x0,b
        sub     b,a
        clr     b       b,x1
        cmp     x0,a
        tge     b,a
        tst     a       x:(r6+n6),y1
        tlt     x0,b
        add     b,a
        add     x1,b    a1,n5
        move    x:(r2+$38),b            ; $7a
        tne     y1,b
        move    b1,x:(r2+$38)           ; $7a
        move    b1,r5
        move    a1,x:(r2+$23)           ; $65
        move    a0,x:(r2+$24)           ; $66
        move    a0,b
        lsr     b
        tfr     x0,b    b1,y0
        sub     a,b
        cmp     b,a     x:(r2+n2),y1
        tgt     b,a
        move    a1,x0
        mpy     x0,y1,a
        asl     #22,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a (r5)+n5
        move    a,x1    y:(r5)+,a
        move    y:(r5),b
        sub     a,b     y0,y1
        move    b,x0
        mac     x0,y1,a x1,x0
        move    a1,y1
        mpy     x0,y1,a
; The heads at their gains (a), and the side (b): each head at its place within WIDE, head 2 first (its faded
; read is still in a), then through TONE's low-pass as the grains are ($5a its state; y1 keeps TONE's coefficient).
        move    a,x0
        move    x:(r2+$27),y1           ; $69
        mpy     x0,y1,a
        move    x:(r7+$3d),y1
        mpy     x0,y1,b
        move    x:(r2+$13),x0           ; $55
        move    x:(r2+$29),y1           ; $6b
        mac     x0,y1,a
        move    x:(r2+$3f),y1           ; $81
        mac     x0,y1,b
        move    x:(r2+$14),x0           ; $56
        move    x:(r2+$22),y1           ; $64
        mac     x0,y1,a
        move    x:(r7+$3c),y1
        mac     x0,y1,b
        move    x:(r2+$18),y0           ; $5a
        sub     y0,b
        move    b,x0
        move    x:(r2+$8),y1            ; $4a
        mpy     x0,y1,b
        add     y0,b
        move    b1,x:(r2+$18)           ; $5a
        move    b1,x:(r2+$35)           ; $77
; TONE: a one-pole low-pass on the grains' sum (a), before the feedback point (each pass through FDBK darker);
; t stays in y0 through BLUR.
        move    x:(r2+$7),y0            ; $49
        sub     y0,a
        move    a,x0
        mpy     x0,y1,a
        add     y0,a    #$50,y1
        move    a1,x:(r2+$7)            ; $49
        move    a1,y0
; BLUR: two all-passes in series (w = in + g z, out = z - g w, g 0.625, in y1), on r1 and r3.
        tfr     y0,a    y:(r1),b
        move    b,x0
        mac     x0,y1,a
        move    a,x0
        mpy     x0,y1,a x0,y:(r1)+
        sub     a,b
        tfr     b,a     y:(r3),b
        move    b,x0
        mac     x0,y1,a
        move    a,x0
        mpy     x0,y1,a x0,y:(r3)+
        sub     a,b
; BLUR's share of them: t + BLUR (d - t), to $48.
        move    b,x0
        move    x0,a
        sub     y0,a
        move    a,x0
        move    x:(r2+$d),y1            ; $4f
        mpy     x0,y1,a
        add     y0,a
        move    a1,x:(r2+$6)            ; $48
; The dry ducks under the loop as its level G rises: 1 - D x G x P, at most K, so from MIX 96 to 127 the dry
; fades out everywhere. G stays in y0 to the end of the sample.
        move    x:(r7+$15),y0
        move    y0,y1
        move    x:(r7+$3f),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r2+$1),y1            ; $43
        mpy     x0,y1,a
        move    a,x0
        move    #>$7fffff,a
        sub     x0,a
        move    x:(r2+$2),x0            ; $44
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r7+$1c)
; The grains: BLUR's output x 2, half the mono sum, as loud as the dry track for a mono sample; at G.
        move    x:(r2+$6),a             ; $48
        asl     a       y0,y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x:(r7+$31)
        move    a,x0
        move    x:(r2+$1),y1            ; $43
        mpy     x0,y1,a y0,y1
        move    a,x1
; The side at G (y1) and D, x 2.
        move    x:(r2+$35),x0           ; $77
        mpy     x0,y1,a
        move    a,x0
        move    x:(r2+$1),y1            ; $43
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,b
; G toward its target at its rate: TAIL's, rising as a texture swells in and falling as it fades.
        move    x:(r7+$20),a
        sub     y0,a
        move    a,x0
        move    x:(r7+$17),y1
        mpy     x0,y1,a
        add     y0,a    x1,x0
        move    a1,x:(r7+$15)
; Left and right: the loop at D (x1, and x0) x WIDE's ping-pong + the frame (still at x:(r0), x:(r0+n0)) x the
; dry's gain, plus and minus the side (b).
        move    x:(r2+$a),y1            ; $4c
        mpy     x0,y1,a x:(r0),x0
        move    x:(r7+$1c),y1
        mac     x0,y1,a
        add     b,a     x:(r0+n0),x0
        mpy     x0,y1,a a,x:(r0)+
        move    x1,x0
        move    x:(r2+$b),y1            ; $4d
        mac     x0,y1,a
        sub     b,a
        move    a,x:(r0)+
gbsl:
        nop
        move    r1,x:(r7+$58)
        move    r3,x:(r7+$59)
        move    r4,a
        move    x:(r7+$00),x0
        sub     x0,a
        move    a1,x:(r7+$02)
        move    n7,x0
        move    x:(r7+$07),a
        add     x0,a
        move    a1,x:(r7+$07)
; The silence watch: samples since the input last reached 64 LSB (at most $100000).
        move    x:(r2+$11),b            ; $53
        add     x0,b
        move    #$10,x1
        cmp     x1,b
        tgt     x1,b
        move    x:(r2+$12),a            ; $54
        move    #>64,y1
        cmp     y1,a
        move    #$0,y0
        tge     y0,b
        move    b1,x:(r2+$11)           ; $53
        clr     a
        move    a,x:(r2+$12)            ; $54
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
        move    x:(r2+$0),a             ; $42
        sub     #1,a
        move    a1,x:(r2+$0)            ; $42
        tst     a
        bgt     gbcs
; The glitch is over.
gbst:
        clr     a
        move    a,x:(r7+$06)
        move    a,x:(r7+$20)
        move    a,x:(r2+$21)            ; $63
        move    a,x:(r2+$26)            ; $68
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
        move    x:(r2-$1),a             ; $41
        tst     a
        bne     gbix
        move    x:(r2+$4),b             ; $46
        tst     b
        bne     gbv5
        move    x:(r2+$11),a            ; $53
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
        move    x:(r2+$4),b             ; $46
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
        move    x:(r2-$2),x0            ; $40
        move    x0,x:(r2+$0)            ; $42
; A chunk starts.
gbcs:
; Fresh when nothing sounds (no texture, no tail): then every head takes the newest window at once. $52: scratch.
        move    x:(r7+$06),a
        move    x:(r7+$18),x0
        add     x0,a
        move    a1,x:(r2+$10)           ; $52
        move    #>$1,x0
        move    x0,x:(r7+$06)
        move    x0,x:(r7+$03)
        move    x0,x:(r2+$3)            ; $45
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
        move    x0,x:(r2+$3)            ; $45
gbr1:
        move    x:(r7+$08),a
        move    a1,x:(r7+$34)
        asr     #23,a,a
        move    x:(r2+$3),x0            ; $45
        bsr     gbdi
        move    x0,x:(r2+$2b)           ; $6d
        move    #$20,x0
        move    x0,x:(r7+$0f)
        move    x0,x:(r2+$20)           ; $62
        move    x0,x:(r2+$25)           ; $67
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
        move    x0,x:(r2+$20)           ; $62
        move    x0,x:(r2+$25)           ; $67
        bra     gbc3
gbc2:
        cmp     #2,a
        bne     gbc4
        move    #>$e00000,x0
        move    x0,x:(r2+$20)           ; $62
        bra     gbc3
gbc4:
        cmp     #3,a
        bne     gbc3
        move    #$10,x0
        move    x0,x:(r2+$20)           ; $62
        move    #>$155b81,x0
        move    x0,x:(r2+$25)           ; $67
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
        lua     (r7+$36),r1
        nop
        move    x:(r1+n1),x0
        move    (r1)+
        move    x0,x:(r2+$20)           ; $62
        move    x:(r1+n1),x0
        move    x0,x:(r2+$25)           ; $67
        bra     gbo5
gbo4:
        bsr     gbt0
        move    x0,x:(r2+$20)           ; $62
        bsr     gbt0
        move    x0,x:(r2+$25)           ; $67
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
        move    x:(r2+$20),x0           ; $62
        move    x0,x:(r7+$2d)
        move    x:(r2+$25),x0           ; $67
        move    x0,x:(r7+$3e)
        move    x:(r2+$10),a            ; $52
        tst     a
        bne     gbse
        bsr     gbtg
        move    x:(r2+$13),x0           ; $55
        move    x0,x:(r2+$29)           ; $6b
        move    x:(r2+$14),x0           ; $56
        move    x0,x:(r2+$22)           ; $64
        move    x:(r2+$15),x0           ; $57
        move    x0,x:(r2+$27)           ; $69
        move    x:(r7+$1d),a
        cmp     #2,a
        beq     gbse
; Every head on the newest window: forward from how late the event is (heads 1 and 2 a third and two thirds
; in), or reversed from its end (y0 = W - 1 - late).
        move    x:(r7+$10),x1
        move    x1,x:(r7+$0b)
        move    x1,x:(r2+$36)           ; $78
        move    x1,x:(r2+$38)           ; $7a
        clr     a
        move    a,x:(r7+$0e)
        move    a,x:(r2+$1f)            ; $61
        move    a,x:(r2+$24)            ; $66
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
        move    x:(r2+$20),b            ; $62
        tst     b
        tmi     y0,a
        move    a1,x:(r2+$1e)           ; $60
        move    x:(r7+$11),x0
        move    #>$555555,y1
        mpy     x0,y1,b
        move    x:(r7+$07),a
        move    b1,x0
        add     x0,a
        move    x:(r2+$25),b            ; $67
        tst     b
        tmi     y0,a
        move    a1,x:(r2+$23)           ; $65
gbse:
        move    x:(r2+$3),x0            ; $45
        move    x0,x:(r7+$09)
        bra     gbsr
gbix:
        rts
; The next chunk of TIME's slice.
gbgp:
        move    x:(r2-$1),a             ; $41
        add     #1,a
        move    x:(r2-$2),x0            ; $40
        cmp     x0,a
        move    #$0,y0
        tge     y0,a
        move    a1,x:(r2-$1)            ; $41
        rts

; An event within the chunk: SPARK's next onset, on time (every head on the newest window at its start, at the
; onset's step, the third an octave down; the level whole and decaying at TAIL's rate), its ping-pong; or the chunk's
; one event (CLOUD, ORBIT: no ping-pong, WIDE spreads heads 1 and 2 in the call).
gbsr:
        move    x:(r2+$2b),x0           ; $6d
        move    x0,x:(r7+$19)
        bsr     gbrm
        move    x:(r7+$1d),a
        cmp     #2,a
        beq     gbs1
        clr     a
        move    a,x:(r2+$10)            ; $52
        bra     gbw2
gbs1:
        move    x:(r7+$1e),a
        cmp     #3,a
        bne     gbs2
        bsr     gbt0
        bra     gbs5
gbs2:
        move    #>$28,x1
        tst     a
        beq     gbs3
        move    #>$6f,x1
        cmp     #1,a
        beq     gbs3
        move    #>$73,x1
gbs3:
        move    x:(r7+$0a),a
        and     #>$3,a
        add     x1,a
        move    a1,n1
        move    r7,r1
        nop
        move    x:(r1+n1),x0
gbs5:
        move    x0,x:(r2+$13)           ; $55
        move    x0,x:(r7+$0f)
        move    x0,a
        neg     a
        move    a,x:(r2+$20)            ; $62
        move    x0,a
        asr     #1,a,a
        move    a1,x:(r2+$25)           ; $67
        move    x:(r7+$10),x1
        move    x1,x:(r7+$0b)
        move    x1,x:(r2+$36)           ; $78
        move    x1,x:(r2+$38)           ; $7a
        clr     a
        move    a,x:(r7+$0e)
        move    a,x:(r2+$1f)            ; $61
        move    a,x:(r2+$24)            ; $66
        move    a,x:(r7+$20)
        move    x:(r7+$07),x0
        move    x0,x:(r7+$0d)
        move    x0,x:(r2+$23)           ; $65
        move    x:(r7+$11),a
        sub     #1,a
        sub     x0,a
        move    a1,x:(r2+$1e)           ; $60
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x:(r7+$32),x0
        move    x0,x:(r7+$17)
gbs9:
; WIDE: the repeat's side, + on even repeats and - on odd.
        move    x:(r2+$c),a             ; $4e
        move    x:(r7+$0a),b
        and     #>$1,b
        beq     gbw1
        neg     a
gbw1:
        move    a,x:(r2+$10)            ; $52
gbw2:
        move    x:(r2+$10),x0           ; $52
        move    #>$7fffff,y0
        move    y0,a
        sub     x0,a
        cmp     y0,a
        tge     y0,a
        move    a,x:(r2+$b)             ; $4d
        move    y0,b
        add     x0,b
        cmp     y0,b
        tge     y0,b
        move    b,x:(r2+$a)             ; $4c
        rts

; The next LFSR word; x0 = a random fraction.
; x0 = a random speed from T0.
gbt0:
        bsr     gbsp
        move    x0,n1
        lua     (r7+$24),r1
        nop
        move    x:(r1+n1),x0
        rts

; x0 = a random index into T0, 0-3.
gbsp:
        bsr     gbrn
        move    #>$4,y1
        mpy     x0,y1,a
        move    a1,x0
        rts

; The heads' fade for a window of x0 + 1: F = (x0 + 1) x SHAP's share, at least 64, at most half the window (so a
; short window still reaches full level), never under 5; K = 2^25 / F.
gbfa:
        move    x0,a
        add     #1,a
        move    a1,x1
        move    a1,x0
        move    x:(r7+$33),y1
        mpy     x0,y1,a
        move    a1,x0
        move    x0,a
        move    #>64,y0
        cmp     y0,a
        tlt     y0,a
        move    x1,b
        asr     #1,b,b
        cmp     b,a
        tgt     b,a
        move    #>5,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x0
        move    #>$4,a
        bsr     gbdi
        move    x0,x:(r7+$13)
        rts

; The heads' gains for TYPE into $55-$57: CLOUD a third each; ORBIT and SPARK 1/2, 1/4, 1/4.
gbtg:
        move    x:(r7+$1d),a
        tst     a
        bne     gbu1
        move    #>$2aaaab,x0
        move    x0,x:(r2+$13)           ; $55
        move    x0,x:(r2+$14)           ; $56
        move    x0,x:(r2+$15)           ; $57
        rts
gbu1:
        move    #$40,x0
        move    x0,x:(r2+$13)           ; $55
        move    #$20,x0
        move    x0,x:(r2+$14)           ; $56
        move    x0,x:(r2+$15)           ; $57
        rts

; The chunk's last event ($09 = 1) takes what is left of it: $19 = chunk - (events - 1) x $19.
gbrm:
        move    x:(r7+$09),a
        cmp     #1,a
        bne     gbq1
        move    x:(r2+$3),a             ; $45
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

; One head's gain an eighth of the way to its target (r1, then the next head's), its window r4, its position
; r5 (hi, lo), its gain r3: the target nothing while the writer nears the window; close enough, while a loop
; plays, the head takes the newest window, faded out.
gbhg:
        move    x:(r4),x0
        move    x:(r7+$10),a
        cmp     x0,a
        beq     gbhx
        move    x0,a
        bsr     gbdd
        move    #>1088,x0
        cmp     x0,a
        bgt     gbhy
        clr     b
        move    b,x:(r1)
gbhy:
        move    x:(r7+$06),b
        tst     b
        beq     gbhx
        move    #>64,x0
        cmp     x0,a
        bgt     gbhx
        move    x:(r7+$10),x0
        move    x0,x:(r4)
        clr     b
        move    b,x:(r5)+
        move    b,x:(r5)
gbhx:
        move    x:(r1)+,a
        move    x:(r3),x0
        sub     x0,a
        asr     #3,a,a
        add     x0,a
        move    a1,x:(r3)
        rts

; b = 1 when the writer is within 32 samples of a window starting at a (Y); else b as it was.
gbfw:
        bsr     gbdd
        cmp     #32,a
        bgt     gbfz
        move    #>$1,b
gbfz:
        rts

; a = how far the writer has to go to reach a window starting at a (Y): (a - base) - write, wrapped into [0, R).
gbdd:
        move    x:(r7+$00),x0
        sub     x0,a
        move    x:(r7+$02),x0
        sub     x0,a
        move    #>14848,x0
        tst     a
        bge     gbdz
        add     x0,a
gbdz:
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

; x0 = floor(a / (2 x0)): a the 48-bit dividend (effects.md, Traps).
gbdi:
        andi    #$fe,ccr
        do      #24,>gbdl
        div     x0,a
gbdl:
        move    a0,x0
        rts
