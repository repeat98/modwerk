; LOOPBOX -- an original micro-loop effect for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; The track's mono sum, at a quarter of full scale, goes into a ring of
; 15,870 words in the FX2 slot's own buffer (it stops at +$3DFD, so
; Sidechain Compressor's key window stays free). On an FX1-sized slot
; (allocator base under $4000) the frames pass dry.
;
; A slice is TIME (1/64 to 1/2) at the project's tempo (tempo24 at r6+$13).
; It plays as 1, 2, 4, 8, 16 or 32 chunks of at most 7,900 samples. At each
; slice boundary, judged at the start of a call (a block of 16 frames at most)
; and with a chunk captured, ACT is the chance that the slice loops. Each chunk
; of a loop makes the latest chunk / RPT of the ring the newest window, played
; by three read heads:
;   LAYER  heads at 1/2, 1/4 and 1/4: the loop at its speed, and A an octave
;          up and down, B a fifth up and a fourth down, C reversed and an
;          octave down, D two random speeds
;   DUB    head 0 loops the window and writes it back as it plays: the old
;          sample x (1 - IN) + the live track x IN (A 0.5, B 0.3, C 0.15,
;          D 0.06), sound-on-sound; the writer stops and the window is kept
;          through the whole slice, and records again when the loop ends
;   SLIDE  heads 1 and 2, half a window apart, gliding over the chunk by
;          x (1 + c x frames / 16) a call, even in semitones: A up an octave, B down an
;          octave, C one up and one down, D to a random speed
; Every head wraps at the newest window's length and, at a wrap, takes the
; newest window: there its fade, min(p, W - p) x K (K = 2^25 / F, F the
; window x SHAP's share, at least 64 samples, at most half the window, never
; under 5), is nothing, so the heads change over one by one and old and new
; loops overlap without a click; a head still past the end after a wrap (the
; window shrank under it) lands at the start. Each head's gain moves an eighth
; of the way to its target a call: TYPE's, or nothing while the writer nears a
; window it still plays, where it takes the newest window once faded out.
; A chunk's last event takes what is left of it, so loops keep the grid; a
; DUB loop keeps its window for every chunk of its slice. A loop that
; starts from silence sets every head on its window at once. The loop's level
; G rises to whole in about 5 ms when a loop starts and, when it ends, falls at
; TAIL's rate (about 50 ms to -60 dB at 0, 3 s at 127) while the heads loop on,
; steady in pitch; a loop starting over a tail picks up from there. WIDE spreads
; heads 1 and 2 left and right (LAYER, SLIDE) or ping-pongs DUB's passes.
; Should the writer come within 32 samples of a window still sounding during a
; tail, the ring freezes. After a second of silence in no loop starts; after
; four, any loop or tail stops and the ring records again.
;
; Knobs (value<<16): page 1 TIME r6+0 (0-5), ACT r6+1, SHAP r6+2, RPT r6+3
; (0-7: 1-8 cycles), MIX r6+4, TAIL r6+5; page 2 TYPE slot 6 (r6+$c bits 16-23,
; 0-2), DIRT slot 7, VAR slot 8 (r6+$d bits 16-23, 0-3), WIDE slot 9, RAND
; slot 10, DGRD slot 11. MIX glides per sample and snaps within 64 LSB. Between
; loops the track plays dry (a tail echoes over it at MIX); while a loop plays
; the dry ducks by D x G (D = 4/3 MIX, whole at 96); from 96 to 127 the dry
; fades out everywhere: 127 is the loops alone.
;
; State (X, offsets from r7; init clears $00..$7a). What the sample loop or most calls read sits at $00-$3f,
; where a displaced move is one word.
;   $00 ring base (Y)
;   The heads' records, head 0 $01, head 1 $08, head 2 $0f: +0 its window (Y), +1/+2 position hi/lo, +3 rate (Q21),
;   +4 SLIDE's glide (head 0: $05, a DUB going on keeps its window), +5 gain, +6 its target, then its faded read
;   (scratch; SLIDE's setup also parks two speed indexes in head 0's and head 1's)
;   $16 the newest window (Y)   $17 its W, the length less one   $18/$23 DUB's write back: -IN and IN
;   $19 K, the heads' fade slope   $1a G, the loop's level   $1b G's rate   $1c/$1d MIX target/run
;   $1e the dry's gain   $1f G's target   $20/$21 the frame's L/R   $22 the heads' sum   $24/$25 the side's gains
;   (heads 1 and 2)   $26 the input word (a sample)   $27 P (1 in a loop)   $28 D, the loop's gain
;   $29 K, the dry's ceiling   $2a the crush mask (DIRT's)   $2b DIRT's hold N   $2c its countdown
;   $2d the held sample   $2e/$2f DIRT's drive and level   $30/$31 WIDE's ping-pong gains
;   $32 the call's loudest input   $33 the side   $34 playing   $35 samples into the slice (after an event: how
;   late it is)   $36 the write step (1)   $37 TYPE   $38 samples to the next event   $39 a tail playing
;   $3a scratch   $3b events in a chunk (RPT)   $3c VAR   $3d WIDE   $3e a chunk   $3f samples of silence in
;   $40 live (an FX2-sized slot)   $41 write index   $42 samples captured   $43 LFSR   $44 events left in the
;   chunk   $45 event number   $46 the loop (chunk / RPT)   $47 ACT   $48 RPT   $49 TIME   $4a tempo24
;   ($49/$4a the last call's: L is worked out again only when one changes)   $4b seeded   $4c TAIL's decay
;   $4d SHAP's share of a window   $4e the chunk now   $4f chunks in a slice of TIME   $50 the chunk's place in it
;   $51 chunks left in the loop   $52 RAND   $53 DGRD   $54 DIRT
;   $65-$68 the speeds T0 (Q21)   $69-$6c |ln T0| / 2 (Q23)   $6d-$72 LAYER's speeds for A-C
;   $73-$7a DIRT's crush masks
; Nothing above $7a is touched. Every product is the signed mpy/mac x0,y1
; form. Labels are gb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$7b,>gbi0
        move    a,x:(r5)+
gbi0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,x:(r7+$01)
        move    x0,x:(r7+$08)
        move    x0,x:(r7+$0f)
        move    x0,x:(r7+$16)
        move    x0,a
        move    #>$4000,x0
        sub     x0,a
        clr     b
        move    #>$1,x0
        tst     a
        tpl     x0,b
        move    b,x:(r7+$40)
        move    x0,x:(r7+$36)
        move    #>$123456,x0
        move    x0,x:(r7+$43)
; The tables, downward from $7a (r5 = r7 + $7b after the clear): DIRT's crush masks $73-$7a, LAYER's speeds for A-C
; $6d-$72, |ln T0| / 2 $69-$6c, the speeds T0 $65-$68.
        move    #>$f80000,x0
        move    x0,x:-(r5)
        move    #>$fc0000,x0
        move    x0,x:-(r5)
        move    #>$fe0000,x0
        move    x0,x:-(r5)
        move    #>$ff0000,x0
        move    x0,x:-(r5)
        move    #>$ff8000,x0
        move    x0,x:-(r5)
        move    #>$ffc000,x0
        move    x0,x:-(r5)
        move    #>$fff000,x0
        move    x0,x:-(r5)
        move    #>$ffffff,x0
        move    x0,x:-(r5)
        move    #>$100000,x0
        move    x0,x:-(r5)
        move    #>$e00000,x0
        move    x0,x:-(r5)
        move    #>$17f911,x0
        move    x0,x:-(r5)
        move    #>$2ff222,x0
        move    x0,x:-(r5)
        move    #>$100000,x0
        move    x0,x:-(r5)
        move    #$40,x0
        move    x0,x:-(r5)
        move    #>$464faa,x0
        move    x0,x:-(r5)
        move    #>$2c5c86,x0
        move    x0,x:-(r5)
        move    x0,x:-(r5)
        move    #>$58b90c,x0
        move    x0,x:-(r5)
        move    #>$600000,x0
        move    x0,x:-(r5)
        move    #$40,x0
        move    x0,x:-(r5)
        move    #>$100000,x0
        move    x0,x:-(r5)
        move    #>$080000,x0
        move    x0,x:-(r5)
        rts

proc:
        move    x:(r7+$40),a
        tst     a
        beq     gbzz
        move    #>$ffffff,m1
; ACT, tempered: 127 glitches about 70 % of the slices
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$5a0000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$47)
; SHAP: the fade is 1/64 of a repeat at 0, rising evenly to 1/2:
; Am = 1 / (1 + 31 s), as (2^41 - 2) over 2 x 2^17 (1 + 31 s)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #$3e,y1
        mpy     x0,y1,b
        move    b1,x0
        move    #$02,b
        add     x0,b
        move    b1,x:(r7+$4d)
; RPT: slot 3, 0-7, one more repeat
        move    x:(r6+$3),a
        move    #$07,x0
        bsr     gbkn
        add     #1,a
        move    a1,x:(r7+$48)
; TAIL: slot 5; 0 no tail, else the decay a sample, c_min + (c_max - c_min)(1 - t)^3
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
        move    a,x:(r7+$4c)
; MIX: 127 and above exactly full wet
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #$7f,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$1c)
; TYPE: slot 6, at most 2
        move    x:(r6+$c),a
        move    #$02,x0
        bsr     gbkn
        move    a1,x:(r7+$37)
; VAR: slot 8, at most 3
        move    x:(r6+$d),a
        move    #$03,x0
        bsr     gbkn
        move    a1,x:(r7+$3c)
; DIRT slot 7 (r6+$c bits 8-15), WIDE slot 9 (r6+$d bits 8-15), RAND slot 10 (r6+$e bits 16-23),
; DGRD slot 11 (r6+$e bits 8-15), each as v<<16.
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$54)
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$3d)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r7+$52)
        move    x:(r6+$e),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$53)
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
; TIME: slot 0, at most 5. L only when TIME or the tempo changed ($49, $4a the last call's; never at init: the tempo
; is never 0).
        move    x:(r6+$0),a
        move    #$05,x0
        bsr     gbkn
        move    x:(r7+$49),x0
        move    a1,x:(r7+$49)
        cmp     x0,a
        move    x:(r7+$4a),x0
        move    b1,x:(r7+$4a)
        bne     gbtc
        cmp     x0,b
        beq     gbtk
gbtc:
; L = TIME's samples: 2 x samples-per-note x tempo24 over 2 tempo24; halved, chunks doubled, while over 7,900, five
; times at most.
        move    b1,x0
        move    a1,b
        clr     a
        move    #>$791fd0,a0
        tst     b
        beq     gbtd
        move    #>$f23fa0,a0
        cmp     #1,b
        beq     gbtd
        move    #>$1,a
        move    #>$e47f40,a0
        cmp     #2,b
        beq     gbtd
        move    #>$3,a
        move    #>$c8fe80,a0
        cmp     #3,b
        beq     gbtd
        move    #>$7,a
        move    #>$91fd00,a0
        cmp     #4,b
        beq     gbtd
        move    #>$f,a
        move    #>$23fa00,a0
gbtd:
        bsr     gbdi
        move    x0,b
        clr     a
        add     #1,a
        move    #>7900,x0
        bsr     gbhv
        bsr     gbhv
        bsr     gbhv
        bsr     gbhv
        bsr     gbhv
        move    b1,x:(r7+$3e)
        move    a1,x:(r7+$4f)
gbtk:
; The first call after init starts MIX on its target and the clock on L.
        move    x:(r7+$4b),a
        tst     a
        bne     gbsd
        move    x:(r7+$1c),x0
        move    x0,x:(r7+$1d)
        move    #>$7fffff,x0
        move    x0,x:(r7+$1e)
        move    x0,x:(r7+$4b)
        move    x:(r7+$3e),x0
        move    x0,x:(r7+$38)
gbsd:
        move    x:(r7+$1c),y0
        move    y0,a
        move    x:(r7+$1d),b
        sub     b,a
        abs     a
        cmp     #63,a
        tle     y0,b
        move    b1,x:(r7+$1d)
; The tail: over below -72 dB; the writer kept off every window still sounding (the newest, each head's with a
; gain) by a freeze.
        move    x:(r7+$39),a
        tst     a
        beq     gbt9
        move    x:(r7+$1a),a
        move    #>$002000,x0
        cmp     x0,a
        bge     gbt5
        bsr     gbqt
        bra     gbt9
gbt5:
        move    x:(r7+$36),a
        tst     a
        beq     gbt9
        clr     b
        move    x:(r7+$16),x1
        bsr     gbfc
        move    x:(r7+$06),a
        move    x:(r7+$01),x1
        bsr     gbfc
        move    x:(r7+$0d),a
        move    x:(r7+$08),x1
        bsr     gbfc
        move    x:(r7+$14),a
        move    x:(r7+$0f),x1
        bsr     gbfc
gbf4:
        tst     b
        beq     gbt9
        clr     a
        move    a,x:(r7+$36)
gbt9:
; Neither a glitch nor a tail, and frozen: record again, from nothing captured.
        move    x:(r7+$36),a
        move    x:(r7+$34),x0
        or      x0,a
        move    x:(r7+$39),x0
        or      x0,a
        bne     gbt8
        bsr     gbre
gbt8:
; Four seconds of silence in (the transport stopped): no loop, no tail, and the ring records again.
        move    x:(r7+$3f),a
        move    #>176400,x0
        cmp     x0,a
        blt     gbz1
        bsr     gbqt
        move    a,x:(r7+$34)
        bsr     gbre
gbz1:
; A slice boundary: the next repeat, the end of a glitch, or the decision.
        move    x:(r7+$35),a
        move    x:(r7+$38),x0
        cmp     x0,a
        blt     gbnv
        bsr     gbev
gbnv:
; Each head's gain an eighth of the way to its target a call: TYPE's (+6, gbtg), or nothing while the writer
; nears a window the head still plays; close enough, while a loop plays, the head takes the newest window, faded out.
        bsr     gbtg
        move    n7,a
        asl     #18,a,a
        move    a1,y0
        lua     (r7+$01),r1
        bsr     gbhg
        lua     (r7+$08),r1
        bsr     gbhs
        lua     (r7+$0f),r1
        bsr     gbhs
; The side's gains: WIDE spreads heads 1 and 2 at their gains now (LAYER, SLIDE); none for DUB.
        move    x:(r7+$37),a
        cmp     #1,a
        bne     gbsx
        clr     a
        move    a,x:(r7+$24)
        move    a,x:(r7+$25)
        bra     gbsy
gbsx:
        move    x:(r7+$3d),y1
        move    x:(r7+$0d),x0
        mpy     x0,y1,a
        move    a,x:(r7+$24)
        move    x:(r7+$14),x0
        mpy     x0,y1,a
        neg     a
        move    a,x:(r7+$25)
gbsy:
; P: 1 while a glitch plays, else 0 (a tail echoes over the whole track).
        move    x:(r7+$34),b
        move    #>$7fffff,x0
        clr     a
        tst     b
        tne     x0,a
        move    a1,x:(r7+$27)
; DUB: while a DUB loop plays, head 0 writes back s0 x (1 - IN) + the input x IN ($18 = -IN, $23 = IN, VAR's
; IN: A 0.5, B 0.3, C 0.15, D 0.06); else nothing.
        clr     a
        move    a,x:(r7+$18)
        move    a,x:(r7+$23)
        move    x:(r7+$34),a
        tst     a
        beq     gbv5
        move    x:(r7+$37),a
        cmp     #1,a
        bne     gbv5
        move    x:(r7+$3c),b
        move    #$40,x0
        cmp     #1,b
        blt     gbv4
        move    #>$266666,x0
        cmp     #2,b
        blt     gbv4
        move    #>$133333,x0
        cmp     #3,b
        blt     gbv4
        move    #>$07ae14,x0
gbv4:
        move    x0,x:(r7+$23)
        move    x0,a
        neg     a
        move    a,x:(r7+$18)
gbv5:
; d = DIRT, and in a tail DGRD x how far it has faded: the crush (MASKS[d/16] with VAR's), the hold
; (a new sample every 1 + d/8), the drive (x (1/4 + 3/4 d) x 4, clipped, then x (1 - d/2)).
        move    x:(r7+$54),a
        move    x:(r7+$39),b
        tst     b
        beq     gbd1
        move    x:(r7+$1a),x0
        move    #>$7fffff,b
        sub     x0,b
        move    b,x0
        move    x:(r7+$53),y1
        mpy     x0,y1,b
        add     b,a
gbd1:
        move    a,x0
        move    x0,a
        asr     #20,a,a
        add     #>$73,a
        move    a1,n1
        move    r7,r1
        nop
        move    x:(r1+n1),y0
        move    y0,x:(r7+$2a)
        move    x0,a
        asr     #19,a,a
        add     #1,a
        move    a1,x:(r7+$2b)
        move    #>$600000,y1
        mpy     x0,y1,a
        add     #>$200000,a
        move    a,x:(r7+$2e)
        move    x0,a
        asr     #1,a,a
        move    a1,y0
        move    #>$7fffff,b
        sub     y0,b
        move    b,x:(r7+$2f)
        move    x:(r7+$00),a
        move    x:(r7+$41),x0
        add     x0,a
        move    a1,r4
        move    #>$3dfd,m4
        move    x:(r7+$36),n4
        move    #>$3dfd,m5
        move    #$1,n0
        do      n7,>gbsl
; MIX glides; D = 4/3 MIX (whole at 96), K = 4 (1 - MIX) (the dry's ceiling: whole up to 96, none at 127)
        move    x:(r7+$1c),a
        move    x:(r7+$1d),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$1d)
        move    x:(r7+$1d),x0
        move    #>$2aaaab,y1
; The frame, and the ring at a quarter of the mono sum.
        mpy     x0,y1,a
        add     x0,a    x:(r0+n0),y0
        move    a,x:(r7+$28)
        move    #>$7fffff,a
        sub     x0,a    x:(r0),x1
        asl     #2,a,a
        move    a,x:(r7+$29)
        move    x1,x:(r7+$20)
        move    y0,x:(r7+$21)
        move    x1,a
        add     y0,a
        asr     #2,a,a
; The input's loudest sample this call, for the silence watch (the mono ring word: what a glitch can replay).
        move    a,x:(r7+$26)
        move    a,x0    a,y:(r4)+n4
        move    x0,a
        abs     a
        move    x:(r7+$32),b
        cmp     a,b
        tlt     a,b
        move    b1,x:(r7+$32)
; Head 0: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the newest
; window, where its fade is nothing; faded by min(p, W - p) x K; an interpolated read, faded, to $07.
        move    x:(r7+$02),a
        move    x:(r7+$03),a0
        move    x:(r7+$04),b
        asr     #21,b,b
        add     b,a
        move    x:(r7+$17),x0
        clr     b
        cmp     x0,a
        tge     x0,b
        sub     b,a     b,x1
        clr     b
        cmp     x0,a
        tge     b,a
        tst     a
        tlt     x0,b
        add     b,a
        add     x1,b
        move    x:(r7+$01),b
        move    x:(r7+$16),y1
        tne     y1,b
        move    b1,x:(r7+$01)
        move    b1,r5
        move    a1,x:(r7+$02)
        move    a0,x:(r7+$03)
        move    a1,n5
        move    a0,b
        lsr     b
        tfr     x0,b    b1,y0
        sub     a,b
        cmp     b,a
        tgt     b,a
        move    a1,x0
        move    x:(r7+$19),y1
        mpy     x0,y1,a (r5)+n5
        asl     #22,a,a
        move    a,x1    y:(r5)+,a
; DUB's write back: s0 + s0 x -IN + the input x IN (with IN 0, s0 itself: the ring as it was)
        move    x:(r7+$18),y1
        tfr     a,b     a,x0
        mac     x0,y1,b
        move    x:(r7+$26),x0
        move    x:(r7+$23),y1
        mac     x0,y1,b (r5)-
        move    b,y:(r5)+
        move    y:(r5),b
        sub     a,b     y0,y1
        move    b,x0
        mac     x0,y1,a x1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$07)
; Head 1: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the newest
; window, where its fade is nothing; faded by min(p, W - p) x K; an interpolated read, faded, to $0e.
        move    x:(r7+$09),a
        move    x:(r7+$0a),a0
        move    x:(r7+$0b),b
        asr     #21,b,b
        add     b,a
        move    x:(r7+$17),x0
        clr     b
        cmp     x0,a
        tge     x0,b
        sub     b,a     b,x1
        clr     b
        cmp     x0,a
        tge     b,a
        tst     a
        tlt     x0,b
        add     b,a
        add     x1,b
        move    x:(r7+$08),b
        move    x:(r7+$16),y1
        tne     y1,b
        move    b1,x:(r7+$08)
        move    b1,r5
        move    a1,x:(r7+$09)
        move    a0,x:(r7+$0a)
        move    a1,n5
        move    a0,b
        lsr     b
        tfr     x0,b    b1,y0
        sub     a,b
        cmp     b,a
        tgt     b,a
        move    a1,x0
        move    x:(r7+$19),y1
        mpy     x0,y1,a (r5)+n5
        asl     #22,a,a
        move    a,x1    y:(r5)+,a
        move    y:(r5),b
        sub     a,b     y0,y1
        move    b,x0
        mac     x0,y1,a x1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$0e)
; Head 2: position += rate, wrapped into [0, W) (W the newest window's); at a wrap it takes the newest
; window, where its fade is nothing; faded by min(p, W - p) x K; an interpolated read, faded, to $15.
        move    x:(r7+$10),a
        move    x:(r7+$11),a0
        move    x:(r7+$12),b
        asr     #21,b,b
        add     b,a
        move    x:(r7+$17),x0
        clr     b
        cmp     x0,a
        tge     x0,b
        sub     b,a     b,x1
        clr     b
        cmp     x0,a
        tge     b,a
        tst     a
        tlt     x0,b
        add     b,a
        add     x1,b
        move    x:(r7+$0f),b
        move    x:(r7+$16),y1
        tne     y1,b
        move    b1,x:(r7+$0f)
        move    b1,r5
        move    a1,x:(r7+$10)
        move    a0,x:(r7+$11)
        move    a1,n5
        move    a0,b
        lsr     b
        tfr     x0,b    b1,y0
        sub     a,b
        cmp     b,a
        tgt     b,a
        move    a1,x0
        move    x:(r7+$19),y1
        mpy     x0,y1,a (r5)+n5
        asl     #22,a,a
        move    a,x1    y:(r5)+,a
        move    y:(r5),b
        sub     a,b     y0,y1
        move    b,x0
        mac     x0,y1,a x1,x0
        move    a1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$15)
; The heads at their gains, then the crush mask (DIRT's); and the side: heads 1 and 2 apart, at WIDE.
        move    x:(r7+$07),x0
        move    x:(r7+$06),y1
        mpy     x0,y1,a
        move    x:(r7+$0e),x0
        move    x:(r7+$0d),y1
        mac     x0,y1,a
        move    x:(r7+$15),x0
        move    x:(r7+$14),y1
        mac     x0,y1,a
        move    x:(r7+$2a),x0
        and     x0,a
        move    a1,x:(r7+$22)
        move    x:(r7+$0e),x0
        move    x:(r7+$24),y1
        mpy     x0,y1,a
        move    x:(r7+$15),x0
        move    x:(r7+$25),y1
        mac     x0,y1,a
        move    a,x:(r7+$33)
; DIRT's hold: a new sample every N.
        move    x:(r7+$2c),a
        sub     #>$1,a
        move    x:(r7+$2d),b
        move    x:(r7+$22),x1
        move    x:(r7+$2b),x0
        tle     x1,b
        tle     x0,a
        move    a1,x:(r7+$2c)
        move    b,x:(r7+$2d)
; The dry ducks under the loop as its level G rises: 1 - D x G x P, at most K, so from MIX 96 to 127 the dry
; fades out everywhere. G stays in y0 to the end of the sample.
        move    x:(r7+$1a),y0
        move    y0,y1
        move    x:(r7+$27),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$28),y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$7fffff,a
        sub     x0,a
        move    x:(r7+$29),x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r7+$1e)
; The loop: the held sum x 2, half the mono sum, as loud as the dry track for a mono sample; DIRT's drive,
; clipped at full scale, and its level; at G.
        move    x:(r7+$2d),a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$2e),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    x:(r7+$2f),y1
        mpy     x0,y1,a y0,y1
        move    a,x0
        mpy     x0,y1,a
        move    a,x0
; The side at G and D, x 2.
        move    x:(r7+$28),y1
        mpy     x0,y1,a y0,y1
        move    a,x1
        move    x:(r7+$33),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$28),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x:(r7+$33)
; G toward its target at its rate: the 5 ms rise of a loop, or the tail's decay.
        move    x:(r7+$1f),a
        sub     y0,a
        move    a,x0
        move    x:(r7+$1b),y1
        mpy     x0,y1,a
        add     y0,a
        move    a1,x:(r7+$1a)
; Left and right: the loop at D (x1) x WIDE's ping-pong + dry x its gain, plus and minus the side.
        move    x1,x0
        move    x:(r7+$30),y1
        mpy     x0,y1,a
        move    x:(r7+$20),x0
        move    x:(r7+$1e),y1
        mac     x0,y1,a
        move    x:(r7+$33),x0
        add     x0,a    x1,x0
        move    x:(r7+$31),y1
        mpy     x0,y1,a a,x:(r0)+
        move    x:(r7+$21),x0
        move    x:(r7+$1e),y1
        mac     x0,y1,a
        move    x:(r7+$33),x0
        sub     x0,a
        move    a,x:(r0)+
gbsl:
        nop
        move    r4,a
        move    x:(r7+$00),x0
        sub     x0,a
        move    a1,x:(r7+$41)
        move    n7,x0
        move    x:(r7+$35),a
        add     x0,a
        move    a1,x:(r7+$35)
; The silence watch: samples since the input last reached 64 LSB (at most $100000).
        move    x:(r7+$3f),b
        add     x0,b
        move    #$10,x1
        cmp     x1,b
        tgt     x1,b
        move    x:(r7+$32),a
        cmp     #63,a
        move    #$00,y0
        tgt     y0,b
        move    b1,x:(r7+$3f)
        clr     a
        move    a,x:(r7+$32)
        move    x:(r7+$36),b
        tst     b
        beq     gbzz
        move    x:(r7+$42),a
        add     x0,a
        move    #>15854,y0
        cmp     y0,a
        tgt     y0,a
        move    a1,x:(r7+$42)
; Back to linear addressing, as the code after us expects: m4 and m5 held the ring's modulus.
gbzz:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        rts

; A slice boundary.
gbev:
        move    x:(r7+$35),a
        move    x:(r7+$38),x0
        sub     x0,a
        cmp     x0,a
        move    #$00,y0
        tge     y0,a
        move    a1,x:(r7+$35)
        move    x:(r7+$34),a
        tst     a
        beq     gbiw
        move    x:(r7+$44),a
        sub     #1,a
        move    a1,x:(r7+$44)
        tst     a
        beq     gbce
        move    x:(r7+$45),a
        add     #1,a
        move    a1,x:(r7+$45)
        bra     gbsr
; A chunk is over: the glitch goes on through its slice of TIME, or ends.
gbce:
        bsr     gbgp
        move    x:(r7+$51),a
        sub     #1,a
        move    a1,x:(r7+$51)
        tst     a
        bgt     gbcs
; The glitch is over.
gbst:
        clr     a
        move    a,x:(r7+$34)
        move    a,x:(r7+$1f)
        move    a,x:(r7+$0c)
        move    a,x:(r7+$13)
; A DUB froze the writer: record again, from nothing captured.
        move    x:(r7+$36),b
        tst     b
        bne     gbv6
        bsr     gbre
gbv6:
        move    #>$1,x0
        move    x0,x:(r7+$39)
        move    x:(r7+$4c),x0
        move    x0,x:(r7+$1b)
        bra     gbid
; Idle at a chunk's end.
gbiw:
        bsr     gbgp
gbid:
        move    x:(r7+$3e),x0
        move    x0,x:(r7+$38)
; Decided only on TIME's grid, and not after a second of silence in.
        move    x:(r7+$50),a
        tst     a
        bne     gbix
        move    x:(r7+$3f),a
        move    #>44100,y0
        cmp     y0,a
        bge     gbix
        move    x:(r7+$42),a
        cmp     x0,a
        blt     gbix
        bsr     gbrn
        move    x:(r7+$47),a
        cmp     x0,a
        ble     gbix
; A tail froze the ring: end it, record again, and wait for a fresh chunk.
        move    x:(r7+$36),a
        tst     a
        bne     gbfr
        bsr     gbqt
        bsr     gbre
        bra     gbix
gbfr:
        move    x:(r7+$4f),x0
        move    x0,x:(r7+$51)
; A chunk starts.
gbcs:
; RAND: a random number of repeats, 1-8.
        move    x:(r7+$48),x0
        move    x0,x:(r7+$3b)
        bsr     gbrd
        ble     gbr9
        bsr     gbrn
        move    #>$8,y1
        mpy     x0,y1,a
        add     #1,a
        move    a1,x:(r7+$3b)
gbr9:
; Fresh when nothing sounds (no loop, no tail): then every head takes the newest window at once. $3a: scratch.
        move    x:(r7+$34),a
        move    x:(r7+$39),x0
        add     x0,a
        move    a1,x:(r7+$3a)
; A DUB going on (TYPE DUB, a loop playing) keeps its window ($05); DUB stops the writer.
        clr     b
        move    b,x:(r7+$05)
        move    #>$1,x0
        move    x0,x:(r7+$36)
        move    x:(r7+$37),a
        cmp     x0,a
        bne     gbv2
        move    b,x:(r7+$36)
        move    x:(r7+$34),a
        tst     a
        beq     gbv2
        move    x0,x:(r7+$05)
gbv2:
        move    x0,x:(r7+$34)
        clr     a
        move    a,x:(r7+$45)
        move    a,x:(r7+$39)
        move    #>$7fffff,x0
        move    x0,x:(r7+$1f)
        move    #>$009445,x0
        move    x0,x:(r7+$1b)
; The loop: a chunk / RPT, the latest audio behind the writer: the newest window.
        move    x:(r7+$3e),a
        move    a1,x:(r7+$4e)
        asr     #23,a,a
        move    x:(r7+$3b),x0
        bsr     gbdi
        move    x0,x:(r7+$46)
        move    x:(r7+$05),a
        tst     a
        bne     gbv3
        move    x:(r7+$41),a
        sub     x0,a
        move    #$00,y0
        tst     a
        move    #>15870,b
        tge     y0,b
        add     b,a
        move    x:(r7+$00),x1
        add     x1,a
        move    a1,x:(r7+$16)
        move    x0,a
        sub     #1,a
        move    a1,x:(r7+$17)
gbv3:
        clr     a
        move    a,x:(r7+$0c)
        move    a,x:(r7+$13)
        move    #$20,x0
        move    x0,x:(r7+$04)
        move    x0,x:(r7+$0b)
        move    x0,x:(r7+$12)
        move    x:(r7+$37),a
        tst     a
        beq     gbla
        cmp     #2,a
        beq     gbgl
; DUB: head 0 loops the window, the live track recorded into it as it plays (sound-on-sound).
        bra     gbfs
; LAYER: three heads on the loop at different speeds, at 1/2, 1/4 and 1/4.
gbla:
        move    x:(r7+$3c),a
        cmp     #3,a
        beq     gbl3
        asl     #1,a,a
        add     #>$6d,a
        move    a1,n1
        move    r7,r1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$0b)
        lua     (r1+$1),r1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$12)
        bra     gbl4
gbl3:
        bsr     gbt0
        move    x0,x:(r7+$0b)
        bsr     gbt0
        move    x0,x:(r7+$12)
gbl4:
        bsr     gbrd
        ble     gbl5
        bsr     gbt0
        move    x0,x:(r7+$0b)
gbl5:
        bra     gbfs
; SLIDE: heads 1 and 2, half a window apart, gliding over the chunk (A up an octave, B down, C apart, D to a random speed).
gbgl:
        move    #>$2,x0
        move    #>$1,x1
        move    x:(r7+$3c),a
        tst     a
        bne     gbg2
        move    x0,x1
        bra     gbg4
gbg2:
        cmp     #1,a
        bne     gbg3
        move    x1,x0
        bra     gbg4
gbg3:
        cmp     #3,a
        bne     gbg4
        bsr     gbsp
        move    x0,x1
gbg4:
        move    x0,x:(r7+$07)
        move    x1,x:(r7+$0e)
        bsr     gbrd
        ble     gbg5
        bsr     gbsp
        move    x0,x:(r7+$07)
gbg5:
        move    x:(r7+$07),x0
        bsr     gbgo
        move    x0,x:(r7+$0c)
        move    x:(r7+$0e),x0
        bsr     gbgo
        move    x0,x:(r7+$13)
; Every TYPE: the heads' fade for the window. From silence: every head on the newest window now, as far in as the start is late (reversed: from the end).
gbfs:
        move    x:(r7+$17),x0
        bsr     gbfa
        move    x:(r7+$3a),a
        tst     a
        bne     gbse
        bsr     gbtg
        lua     (r7+$01),r1
        bsr     gbhf
        lua     (r7+$08),r1
        bsr     gbhf
        lua     (r7+$0f),r1
        bsr     gbhf
        move    x:(r7+$37),a
        cmp     #2,a
        bne     gbse
        move    x:(r7+$17),a
        asr     #1,a,a
        move    x:(r7+$35),x0
        add     x0,a
        move    a1,x:(r7+$10)
gbse:
        move    x:(r7+$3b),x0
        move    x0,x:(r7+$44)
        bsr     gbsr
gbix:
        rts
; A head (r1 its record: +0 window, +1/+2 position hi/lo, +3 rate, +4 glide, +5 gain, +6 its target) from
; silence: on the newest window now, as far in as the start is late (reversed: from the end), its gain at its target.
gbhf:
        move    x:(r7+$16),x0
        move    x0,x:(r1)
        clr     a
        move    a,x:(r1+$2)
        move    x:(r7+$35),a
        move    x:(r1+$3),b
        tst     b
        bpl     gbhj
        move    x:(r7+$17),a
        sub     #1,a
        move    x:(r7+$35),x0
        sub     x0,a
gbhj:
        move    a1,x:(r1+$1)
        move    x:(r1+$6),x0
        move    x0,x:(r1+$5)
        rts

; The next chunk of TIME's slice.
gbgp:
        move    x:(r7+$50),a
        add     #1,a
        move    x:(r7+$4f),x0
        cmp     x0,a
        move    #$00,y0
        tge     y0,a
        move    a1,x:(r7+$50)
        rts

; An event within the chunk: WIDE's spread (LAYER, SLIDE) or ping-pong (DUB).
gbsr:
        move    x:(r7+$46),x0
        move    x0,x:(r7+$38)
        bsr     gbrm
        move    x:(r7+$37),a
        cmp     #1,a
        beq     gbs9
        clr     a
        move    a,x:(r7+$3a)
        bra     gbw2
; DUB: each pass the loop's length, then WIDE's ping-pong.
gbs9:
; WIDE: the repeat's side, + on even repeats and - on odd; with RAND anywhere within it.
        move    x:(r7+$3d),a
        move    x:(r7+$45),b
        and     #1,b
        tst     b
        beq     gbw1
        neg     a
gbw1:
        move    a,x:(r7+$3a)
        bsr     gbrd
        ble     gbw2
        bsr     gbrn
        move    x0,a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$3d),y1
        mpy     x0,y1,a
        move    a,x:(r7+$3a)
gbw2:
        move    x:(r7+$3a),x0
        move    #>$7fffff,y0
        move    y0,a
        sub     x0,a
        cmp     y0,a
        tge     y0,a
        move    a,x:(r7+$31)
        move    y0,b
        add     x0,b
        cmp     y0,b
        tge     y0,b
        move    b,x:(r7+$30)
        rts

; RAND's chance: le (the flags of tst or cmp, which rts keeps) when RAND is 0 or the next random fraction is not
; under it.
gbrd:
        move    x:(r7+$52),a
        tst     a
        beq     gbrx
        bsr     gbrn
        move    x:(r7+$52),a
        cmp     x0,a
gbrx:
        rts

; x0 = a random speed from T0.
gbt0:
        bsr     gbsp
        add     #>$65,a
        move    a1,n1
        move    r7,r1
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

; x0 = the change a block taking a rate of 1 to T0[x0] over the chunk, evenly in semitones: ln(T) x 16 / chunk
; (Q23), as |ln T| / 2 x 2^6 / (2 x chunk); negative for the slower speeds (indexes 0 and 1).
gbgo:
        move    x0,x1
        move    x0,a
        add     #>$69,a
        move    a1,n1
        move    r7,r1
        nop
        move    x:(r1+n1),a
        asr     #18,a,a
        move    x:(r7+$4e),x0
        bsr     gbdi
        move    x0,a
        move    x1,b
        cmp     #2,b
        bge     gbo1
        neg     a
gbo1:
        move    a1,x0
        rts

; A head's call (r1 its record, as gbhf): SLIDE's glide, its rate x (1 + c x frames / 16) a call (y0 = frames << 18),
; even in semitones whatever the splits (gbhs); then (gbhg) its gain an eighth of the way to its target: TYPE's, or
; nothing while the writer nears a window the head still plays; close enough, while a loop plays, the head takes
; the newest window, faded out.
gbhs:
        move    x:(r1+$4),x0
        move    y0,y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,x0
        move    x:(r1+$3),y1
        mpy     x0,y1,a
        move    x:(r1+$3),x0
        add     x0,a
        move    a1,x:(r1+$3)
gbhg:
        move    x:(r1),x0
        move    x:(r7+$16),a
        cmp     x0,a
        beq     gbhh
        move    x0,a
        bsr     gbdd
        move    #>1088,x0
        cmp     x0,a
        bgt     gbhi
        clr     b
        move    b,x:(r1+$6)
gbhi:
        move    x:(r7+$34),b
        tst     b
        beq     gbhh
        move    #>64,x0
        cmp     x0,a
        bgt     gbhh
        move    x:(r7+$16),x0
        move    x0,x:(r1)
        clr     b
        move    b,x:(r1+$1)
        move    b,x:(r1+$2)
gbhh:
        move    x:(r1+$6),a
        move    x:(r1+$5),x0
        sub     x0,a
        asr     #3,a,a
        add     x0,a
        move    a1,x:(r1+$5)
        rts

; The heads' fade for a window of x0 + 1: F = (x0 + 1) x SHAP's share, at least 64, at most half the window (so a
; short window still reaches full level), never under 5; K = 2^25 / F.
gbfa:
        move    x0,a
        add     #1,a
        move    a1,x1
        move    a1,x0
        move    x:(r7+$4d),y1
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
        move    x0,x:(r7+$19)
        rts

; The heads' gains for TYPE into the heads' targets ($07, $0e, $15): LAYER 1/2, 1/4, 1/4; SLIDE 0, 1/2, 1/2; DUB head 0 whole.
gbtg:
        move    x:(r7+$37),a
        move    #$40,x0
        move    #$20,y0
        tst     a
        beq     gbu3
        move    #$00,x0
        move    #$40,y0
        cmp     #2,a
        beq     gbu3
        move    #>$7fffff,x0
        move    #$00,y0
gbu3:
        move    x0,x:(r7+$07)
        move    y0,x:(r7+$0e)
        move    y0,x:(r7+$15)
        rts

; The chunk's last event ($44 = 1) takes what is left of it: $38 = chunk - (events - 1) x $38.
gbrm:
        move    x:(r7+$44),a
        cmp     #1,a
        bne     gbq1
        move    x:(r7+$3b),a
        sub     #1,a
        move    a1,x0
        move    x:(r7+$38),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$4e),a
        sub     x0,a
        move    a1,x:(r7+$38)
gbq1:
        rts

; Record again, from nothing captured.
gbre:
        clr     a
        move    a,x:(r7+$42)
        move    #>$1,x0
        move    x0,x:(r7+$36)
        rts

; Nothing sounding: the level, its target and rate, and the tail's flag at rest.
gbqt:
        clr     a
        move    a,x:(r7+$39)
        move    a,x:(r7+$1a)
        move    a,x:(r7+$1f)
        move    a,x:(r7+$1b)
        rts

; With a (a head's gain) not 0: b = 1 when the writer is within 32 samples of the window at x1 (Y).
gbfc:
        tst     a
        beq     gbfx
        move    x1,a
        bsr     gbdd
        cmp     #32,a
        bgt     gbfx
        move    #$01,b
gbfx:
        rts

; a = how far the writer has to go to reach a window starting at a (Y): (a - base) - write, wrapped into [0, R).
gbdd:
        move    x:(r7+$00),x0
        sub     x0,a
        move    x:(r7+$41),x0
        sub     x0,a
        move    #>15870,x0
        tst     a
        bge     gbdz
        add     x0,a
gbdz:
        rts

; The next LFSR word; x0 = a random fraction.
gbrn:
        move    x:(r7+$43),a
        lsr     a
        bcc     gbrc
        move    #>$e10000,x0
        eor     x0,a
gbrc:
        move    a1,x:(r7+$43)
        and     #>$7fffff,a
        move    a1,x0
        rts

; Over 7,900 samples (x0): b halved (b0 clean), a (the chunks) doubled.
gbhv:
        cmp     x0,b
        ble     gbhw
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        asl     a
gbhw:
        rts

; A knob's step: a the knob word, x0 its last step << 16 (a short immediate: bits 23-16); a1 = the step, at most that.
gbkn:
        and     #>$7f0000,a
        cmp     x0,a
        tgt     x0,a
        asr     #$10,a,a
        rts

; x0 = floor(a / (2 x0)): a the 48-bit dividend (effects.md, Traps).
gbdi:
        andi    #$fe,ccr
        do      #24,>gbdl
        div     x0,a
gbdl:
        move    a0,x0
        rts
