; GLITCHBOX -- an original glitch effect for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; The track's mono sum, at a quarter of full scale, goes into a ring of
; 15,870 words in the FX2 slot's own buffer (it stops at +$3DFD, so
; Sidechain Compressor's key window stays free). On an FX1-sized slot
; (allocator base under $4000) the frames pass dry.
;
; A slice is TIME (1/64 to 1/2) at the project's tempo (tempo24 at r6+$13).
; It plays as 1, 2, 4, 8, 16 or 32 chunks of at most 7,900 samples (what the ring
; holds). At each slice boundary, judged at the start of a call (a block of 16
; frames at most) and with a chunk captured, ACT is the chance that the slice
; glitches. A glitch fills each chunk of its slice with RPT repeats, each
; 1/RPT of the chunk, read from the ring while it keeps recording:
;   CHOP  each repeat (1/RPT of the chunk) one of the last 1-4 repeat lengths
;         back (A plain, B pitched 0.25/0.5/2/3x, C reversed an octave down
;         with fades twice as long, D pitched and crushed to 7 bits)
;   STUT  a ratchet from the start of the chunk before: each repeat half
;         what is left (A plain, B all but each repeat's first eighth silent,
;         C reversed, D five semitones lower each repeat, crushed)
;   ARPG  the start of the chunk before, stepped through pitches (A a major
;         arpeggio up, B a minor one down, C leaps over two octaves, D random
;         major steps, crushed)
; The window always lies at least a repeat behind the write position and the
; glitch lasts a chunk at a time, so the writer never reaches it. TAIL (slot 5): when a
; glitch ends its last repeat keeps looping, the envelope restarting each
; loop, under a gain that decays a sample at c (about 3 s to -60 dB at 127,
; about 50 ms near 0; 0 no tail) until -72 dB or the next glitch. Should the
; writer come within 32 samples of the looped window, the ring freezes, and
; records again (from nothing captured) once neither a glitch nor a tail plays,
; or at once when the next glitch starts (its window lies behind the writer).
; After a second of silence in no glitch starts; after four, any glitch or tail
; stops and the ring records again, so a stopped track falls silent.
; Per sample: an interpolated read head wrapping inside the window at the
; repeat's rate (Q21), a trapezoid envelope over the repeat (SHAP: the fade
; from 1/64 of it, rising evenly, to half of it each side) and the crush; the glitch is the replay under
; the envelope (+3 dB), silent between glitches, and MIX blends it with the dry track.
;
; Knobs (value<<16): page 1 TIME r6+0 (0-4), ACT r6+1, SHAP r6+2, RPT r6+3
; (0-7: 1-8 repeats), MIX r6+4, TAIL r6+5; page 2 TYPE slot 6 (r6+$c bits 16-23, 0-2),
; VAR slot 8 (r6+$d bits 16-23, 0-3). MIX glides per sample and snaps
; within 64 LSB. Between glitches the track plays dry (a tail echoes over it at
; MIX); while a glitch plays the dry ducks by D x the repeat's envelope (D = 4/3
; MIX, whole at 96), so it fills each fade and at 96 the repeat replaces it at its
; peak. From 96 to 127 the dry fades out everywhere: 127 is the glitches alone.
;
; State (X, offsets from r7; init clears $00..$5f):
;   $00 ring base (Y)   $01 live (an FX2-sized slot)   $02 write index
;   $03 the write step (1)   $04 samples captured
;   $05 LFSR   $06 playing   $07 samples into the slice   $08 L (TIME now)
;   $09 repeats left   $0a repeat number   $0b window start (Y)
;   $0c W, the window (its slice less one)   $0d/$0e position hi/lo
;   $0f rate (Q21)   $10 phase u (half: 1/2 is one repeat)   $11 its step
;   $12 fade slope Am   $13 G/2 (1/2, or 1/4 for STUT B)   $14 crush mask
;   $15 the tail's gain   $16 a repeat (the slice / RPT)   $17 its decay
;   $18 a tail playing
;   $19 the slice now in use   $1a/$1b MIX target/run
;   $1c the dry's gain   $2d the phase's wrap (1/2 in a tail, else never)   $32 TAIL's decay   $3f P (1 in a glitch)
;   $40 chunks in a slice of TIME   $41 the chunk's place in it   $42 chunks left in the glitch
;   $43 D, the glitch's gain (4/3 MIX, whole at 96)   $44 K, the dry's ceiling (4 (1 - MIX))
;   $45 the glitch's repeats (RPT, or RAND's)   $46 the crush mask (VAR's and DIRT's)   $47 DIRT's hold N
;   $48 its countdown   $49 the held sample   $4a/$4b DIRT's drive and level   $4c/$4d WIDE's left/right gain
;   $4e WIDE   $4f RAND   $50 DGRD   $51 DIRT   $52 scratch   $53 samples of silence in   $54 the call's loudest input
;   $58-$5f DIRT's crush masks
;   $40 chunks in a slice of TIME   $41 the chunk's place in it   $42 chunks left in the glitch   $1d TYPE   $1e VAR   $1f ACT   $20 Am from SHAP
;   $21 RPT   $22 TIME   $23 tempo24   $24-$27 random pitches (Q21)
;   $28-$2b major arpeggio (Q21)   $2c seeded   $2e/$2f the frame's L/R
;   $30 replay   $31 the glitch   $33 jmax   $34 the glitch's slice
;   $35 the write index when the glitch started   $36-$39 minor arpeggio
;   $3a-$3d octave leaps   $3e what is left of the slice (STUT)
; Nothing above $5f is touched. Every product is the signed mpy/mac x0,y1
; form. Labels are gb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$60,>gbi0
        move    a,x:(r5)+
gbi0:
        nop
        move    x:>$213,r4
        move    #>$ffffff,m4
        nop
        move    x:(r4),x0
        move    x0,x:(r7+$00)
        move    x0,x:(r7+$0b)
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
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
        move    #>$123456,x0
        move    x0,x:(r7+$05)
        move    #>$080000,x0
        move    x0,x:(r7+$24)
        move    #>$100000,x0
        move    x0,x:(r7+$25)
        move    #>$400000,x0
        move    x0,x:(r7+$26)
        move    #>$600000,x0
        move    x0,x:(r7+$27)
        move    #>$200000,x0
        move    x0,x:(r7+$28)
        move    #>$285146,x0
        move    x0,x:(r7+$29)
        move    #>$2ff222,x0
        move    x0,x:(r7+$2a)
        move    #>$400000,x0
        move    x0,x:(r7+$2b)
        move    #>$200000,x0
        move    x0,x:(r7+$36)
        move    #>$260dfc,x0
        move    x0,x:(r7+$37)
        move    #>$2ff222,x0
        move    x0,x:(r7+$38)
        move    #>$400000,x0
        move    x0,x:(r7+$39)
        move    #>$400000,x0
        move    x0,x:(r7+$3a)
        move    #>$100000,x0
        move    x0,x:(r7+$3b)
        move    #>$400000,x0
        move    x0,x:(r7+$3c)
        move    #>$080000,x0
        move    x0,x:(r7+$3d)
        move    #>$ffffff,x0
        move    x0,x:(r7+$58)
        move    #>$fff000,x0
        move    x0,x:(r7+$59)
        move    #>$ffc000,x0
        move    x0,x:(r7+$5a)
        move    #>$ff8000,x0
        move    x0,x:(r7+$5b)
        move    #>$ff0000,x0
        move    x0,x:(r7+$5c)
        move    #>$fe0000,x0
        move    x0,x:(r7+$5d)
        move    #>$fc0000,x0
        move    x0,x:(r7+$5e)
        move    #>$f80000,x0
        move    x0,x:(r7+$5f)
        rts

proc:
        move    x:(r7+$01),a
        tst     a
        beq     gbzz
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; TIME: slot 0, at most 5
        move    x:(r6+$0),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$5,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$22)
; ACT, tempered: 127 glitches about 70 % of the slices
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$5a0000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1f)
; SHAP: the fade is 1/64 of a repeat at 0, rising evenly to 1/2:
; Am = 1 / (1 + 31 s), as (2^41 - 2) over 2 x 2^17 (1 + 31 s)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$3e0000,y1
        mpy     x0,y1,b
        move    b1,x0
        move    #>$20000,b
        add     x0,b
        move    b1,x0
        move    #>$1ffff,a
        move    #>$fffffe,a0
        bsr     gbdi
        move    x0,x:(r7+$20)
; RPT: slot 3, 0-7, one more repeat
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$7,x0
        cmp     x0,a
        tgt     x0,a
        add     #>$1,a
        move    a1,x:(r7+$21)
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
        move    x1,b
        move    #>$10000,y0
        cmp     y0,b
        move    #>$0,y1
        tlt     y1,a
        move    a,x:(r7+$32)
; MIX: 127 and above exactly full wet
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$1a)
; TYPE: slot 6, at most 2
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$2,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$1d)
; VAR: slot 8, at most 3
        move    x:(r6+$d),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$3,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$1e)
; DIRT slot 7 (r6+$c bits 8-15), WIDE slot 9 (r6+$d bits 8-15), RAND slot 10 (r6+$e bits 16-23),
; DGRD slot 11 (r6+$e bits 8-15), each as v<<16.
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$51)
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$4e)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x:(r7+$4f)
        move    x:(r6+$e),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x:(r7+$50)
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
        move    #>$0,a
        move    #>$791fd0,a0
        move    #>$1,x0
        cmp     x0,b
        blt     gbtd
        move    #>$0,a
        move    #>$f23fa0,a0
        move    #>$2,x0
        cmp     x0,b
        blt     gbtd
        move    #>$1,a
        move    #>$e47f40,a0
        move    #>$3,x0
        cmp     x0,b
        blt     gbtd
        move    #>$3,a
        move    #>$c8fe80,a0
        move    #>$4,x0
        cmp     x0,b
        blt     gbtd
        move    #>$7,a
        move    #>$91fd00,a0
        move    #>$5,x0
        cmp     x0,b
        blt     gbtd
        move    #>$f,a
        move    #>$23fa00,a0
gbtd:
        move    x:(r7+$23),x0
        bsr     gbdi
        move    x0,b
        move    #>$1,x1
        move    #>7900,x0
        cmp     x0,b
        ble     gbh1
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh1:
        cmp     x0,b
        ble     gbh2
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh2:
        cmp     x0,b
        ble     gbh3
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh3:
        cmp     x0,b
        ble     gbh4
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh4:
        cmp     x0,b
        ble     gbh5
        asr     #$1,b,b
        move    b1,y0
        move    y0,b
        move    x1,a
        asl     #1,a,a
        move    a1,x1
gbh5:
        move    b1,x:(r7+$08)
        move    x1,x:(r7+$40)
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
        move    x:(r7+$1b),x0
        sub     x0,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        move    x:(r7+$1b),b
        move    x:(r7+$1a),y0
        tlt     y0,b
        move    b1,x:(r7+$1b)
; The tail: over below -72 dB; the writer kept off its window by a freeze.
        move    x:(r7+$18),a
        tst     a
        beq     gbt9
        move    x:(r7+$15),a
        move    #>$002000,x0
        cmp     x0,a
        bge     gbt5
        clr     a
        move    a,x:(r7+$18)
        move    a,x:(r7+$12)
        move    a,x:(r7+$17)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
        bra     gbt9
gbt5:
        move    x:(r7+$03),a
        tst     a
        beq     gbt9
        move    x:(r7+$0b),a
        move    x:(r7+$00),x0
        sub     x0,a
        move    x:(r7+$02),x0
        sub     x0,a
        move    #>$0,y0
        move    #>15870,x0
        tst     a
        move    x0,b
        tge     y0,b
        add     b,a
        move    #>32,x0
        cmp     x0,a
        bgt     gbt9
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
; Four seconds of silence in (the transport stopped): no glitch, no tail, and the ring records again.
        move    x:(r7+$53),a
        move    #>176400,x0
        cmp     x0,a
        blt     gbz1
        clr     b
        move    b,x:(r7+$18)
        move    b,x:(r7+$12)
        move    b,x:(r7+$06)
        move    b,x:(r7+$17)
        move    b,x:(r7+$04)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
        move    #>$1,x0
        move    x0,x:(r7+$03)
gbz1:
; A slice boundary: the next repeat, the end of a glitch, or the decision.
        move    x:(r7+$07),a
        move    x:(r7+$19),x0
        cmp     x0,a
        blt     gbnv
        bsr     gbev
gbnv:
; P: 1 while a glitch plays, else 0 (a tail echoes over the whole track).
        move    x:(r7+$06),b
        move    #>$7fffff,x0
        clr     a
        tst     b
        tne     x0,a
        move    a1,x:(r7+$3f)
; d = DIRT, and in a tail DGRD x how far it has faded: the crush (MASKS[d/16] with VAR's), the hold
; (a new sample every 1 + d/8), the drive (x (1/4 + 3/4 d) x 4, clipped, then x (1 - d/2)).
        move    x:(r7+$51),a
        move    x:(r7+$18),b
        tst     b
        beq     gbd1
        move    x:(r7+$15),x0
        move    #>$7fffff,b
        sub     x0,b
        move    b,x0
        move    x:(r7+$50),y1
        mpy     x0,y1,b
        add     b,a
gbd1:
        move    a,x0
        move    x0,a
        asr     #20,a,a
        add     #>$58,a
        move    a1,n1
        move    r7,r1
        move    #>$ffffff,m1
        nop
        move    x:(r1+n1),y0
        move    x:(r7+$14),a
        and     y0,a
        move    a1,x:(r7+$46)
        move    x0,a
        asr     #19,a,a
        add     #>$1,a
        move    a1,x:(r7+$47)
        move    #>$600000,y1
        mpy     x0,y1,a
        add     #>$200000,a
        move    a,x:(r7+$4a)
        move    x0,a
        asr     #1,a,a
        move    a1,y0
        move    #>$7fffff,b
        sub     y0,b
        move    b,x:(r7+$4b)
        move    x:(r7+$00),a
        move    x:(r7+$02),x0
        add     x0,a
        move    a1,r4
        move    #>$3dfd,m4
        move    x:(r7+$03),n4
        move    #>$3dfd,m5
        move    #>$1,n0
        do      n7,>gbsl
; MIX glides; D = 4/3 MIX (whole at 96), K = 4 (1 - MIX) (the dry's ceiling: whole up to 96, none at 127)
        move    x:(r7+$1a),a
        move    x:(r7+$1b),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$1b)
        move    x:(r7+$1b),x0
        move    #>$2aaaab,y1
        mpy     x0,y1,a
        add     x0,a
        move    a,x:(r7+$43)
        move    #>$7fffff,a
        sub     x0,a
        asl     #2,a,a
        move    a,x:(r7+$44)
; The frame, and the ring at a quarter of the mono sum.
        move    x:(r0),x1
        move    x:(r0+n0),y0
        move    x1,x:(r7+$2e)
        move    y0,x:(r7+$2f)
        move    x1,a
        add     y0,a
        asr     #2,a,a
        move    a,y:(r4)
        move    (r4)+n4
; The input's loudest sample this call, for the silence watch (the mono ring word: what a glitch can replay).
        move    a,x0
        move    x0,a
        abs     a
        move    x:(r7+$54),b
        cmp     a,b
        tlt     a,b
        move    b1,x:(r7+$54)
; The read head: position += rate, wrapped into [0, W).
        move    x:(r7+$0b),r5
        move    x:(r7+$0d),a
        move    x:(r7+$0e),a0
        move    x:(r7+$0f),b
        asr     #21,b,b
        add     b,a
        move    x:(r7+$0c),x0
        move    #>$0,y0
        cmp     x0,a
        move    x0,b
        tlt     y0,b
        sub     b,a
        tst     a
        move    x0,b
        tge     y0,b
        add     b,a
        move    a1,x:(r7+$0d)
        move    a0,x:(r7+$0e)
        move    a1,n5
        move    a0,b
        lsr     b
        move    b1,y1
        move    (r5)+n5
        move    y:(r5)+,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    x:(r7+$46),x0
        and     x0,a
        move    a1,x:(r7+$30)
; DIRT's hold: a new sample every N.
        move    x:(r7+$48),a
        sub     #>$1,a
        move    x:(r7+$49),b
        move    x:(r7+$30),x1
        move    x:(r7+$47),x0
        tle     x1,b
        tle     x0,a
        move    a1,x:(r7+$48)
        move    b,x:(r7+$49)
; The envelope: min(u, 1/2 - u) at the fade's slope, from 0 to 1: the whole repeat's, which the dry follows.
        move    x:(r7+$10),a
        move    x:(r7+$11),x0
        add     x0,a
        move    x:(r7+$2d),x0
        cmp     x0,a
        move    #>$0,y0
        move    x0,b
        tlt     y0,b
        sub     b,a
        move    a1,x:(r7+$10)
        move    a1,x0
        move    x:(r7+$12),y1
        mpy     x0,y1,b
        asl     #7,b,b
        move    b,x1
        move    #>$400000,b
        sub     x0,b
        move    b,x0
        mpy     x0,y1,b
        asl     #7,b,b
        move    b,x0
        move    x1,b
        cmp     x0,b
        tgt     x0,b
        tst     b
        move    #>$0,y0
        tmi     y0,b
; The dry ducks under the repeat as it swells and comes back in its fades: 1 - D x env x P,
; at most K, so from MIX 96 to 127 the dry fades out everywhere.
        move    b,y1
        move    x:(r7+$3f),x0
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$43),y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$7fffff,a
        sub     x0,a
        move    x:(r7+$44),x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r7+$1c)
; The glitch's own envelope: also at most (G/2 - u) at the slope, so STUT B's gate cuts the glitch, not the dry's duck.
        move    x:(r7+$10),x0
        move    x:(r7+$13),a
        sub     x0,a
        move    a,x0
        move    x:(r7+$12),y1
        mpy     x0,y1,a
        asl     #7,a,a
        move    a,x0
        cmp     x0,b
        tgt     x0,b
        tst     b
        move    #>$0,y0
        tmi     y0,b
        move    b,y1
; The glitch: the replay (a quarter of the mono sum) x env, then x 2 (x 0.99999 x 2): half the
; mono sum, as loud as the dry track for a mono sample; limited at full scale.
        move    x:(r7+$49),x0
        mpy     x0,y1,a
        move    a,x0
        move    #>$7fffff,y1
        mpy     x0,y1,a
        asl     #1,a,a
; DIRT's drive, clipped at full scale, and its level.
        move    a,x0
        move    x:(r7+$4a),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    x:(r7+$4b),y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$15),y1
        mpy     x0,y1,a
        move    a,x:(r7+$31)
; The tail's gain decays at c (0 outside a tail).
        move    x:(r7+$15),x0
        move    x:(r7+$17),y1
        mpy     x0,y1,b
        move    x0,a
        sub     b,a
        move    a1,x:(r7+$15)
; Left and right: glitch x D x WIDE's side + dry x its gain.
        move    x:(r7+$31),x0
        move    x:(r7+$43),y1
        mpy     x0,y1,a
        move    a,x:(r7+$52)
        move    x:(r7+$52),x0
        move    x:(r7+$4c),y1
        mpy     x0,y1,a
        move    x:(r7+$2e),x0
        move    x:(r7+$1c),y1
        mac     x0,y1,a
        move    a,x:(r0)+
        move    x:(r7+$52),x0
        move    x:(r7+$4d),y1
        mpy     x0,y1,a
        move    x:(r7+$2f),x0
        move    x:(r7+$1c),y1
        mac     x0,y1,a
        move    a,x:(r0)+
gbsl:
        nop
        move    r4,a
        move    x:(r7+$00),x0
        sub     x0,a
        move    a1,x:(r7+$02)
        move    n7,x0
        move    x:(r7+$07),a
        add     x0,a
        move    a1,x:(r7+$07)
; The silence watch: samples since the input last reached 64 LSB (at most $100000).
        move    x:(r7+$53),b
        add     x0,b
        move    #>$100000,x1
        cmp     x1,b
        tgt     x1,b
        move    x:(r7+$54),a
        move    #>64,y1
        cmp     y1,a
        move    #>$0,y0
        tge     y0,b
        move    b1,x:(r7+$53)
        clr     a
        move    a,x:(r7+$54)
        move    x:(r7+$03),b
        tst     b
        beq     gbzz
        move    x:(r7+$04),a
        add     x0,a
        move    #>15854,y0
        cmp     y0,a
        tgt     y0,a
        move    a1,x:(r7+$04)
; Back to linear addressing, as the code after us expects: m4 and m5 held the ring's modulus.
gbzz:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        rts

; A slice boundary.
gbev:
        move    x:(r7+$07),a
        move    x:(r7+$19),x0
        sub     x0,a
        cmp     x0,a
        move    #>$0,y0
        tge     y0,a
        move    a1,x:(r7+$07)
        move    x:(r7+$06),a
        tst     a
        beq     gbiw
        move    x:(r7+$09),a
        sub     #>$1,a
        move    a1,x:(r7+$09)
        tst     a
        beq     gbce
        move    x:(r7+$0a),a
        add     #>$1,a
        move    a1,x:(r7+$0a)
        bsr     gbsr
        rts
; A chunk is over: the glitch goes on through its slice of TIME, or ends.
gbce:
        bsr     gbgp
        move    x:(r7+$42),a
        sub     #>$1,a
        move    a1,x:(r7+$42)
        tst     a
        bgt     gbcs
; The glitch is over.
gbst:
        clr     a
        move    a,x:(r7+$06)
        move    x:(r7+$32),a
        tst     a
        bne     gbtl
        move    a,x:(r7+$12)
        bra     gbid
gbtl:
        move    a1,x:(r7+$17)
        move    #>$1,x0
        move    x0,x:(r7+$18)
        move    #>$400000,x0
        move    x0,x:(r7+$2d)
        bra     gbid
; Idle at a chunk's end.
gbiw:
        bsr     gbgp
gbid:
        move    x:(r7+$08),x0
        move    x0,x:(r7+$19)
; Decided only on TIME's grid, and not after a second of silence in.
        move    x:(r7+$41),a
        tst     a
        bne     gbix
        move    x:(r7+$53),a
        move    #>44100,y0
        cmp     y0,a
        bge     gbix
        move    x:(r7+$04),a
        cmp     x0,a
        blt     gbix
        bsr     gbrn
        move    x:(r7+$1f),a
        cmp     x0,a
        ble     gbix
; A tail froze the ring: end it, record again, and wait for a fresh chunk.
        move    x:(r7+$03),a
        tst     a
        bne     gbfr
        clr     a
        move    a,x:(r7+$18)
        move    a,x:(r7+$12)
        move    a,x:(r7+$17)
        move    a,x:(r7+$04)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
        move    #>$1,x0
        move    x0,x:(r7+$03)
        bra     gbix
gbfr:
        move    x:(r7+$40),x0
        move    x0,x:(r7+$42)
; A chunk starts.
gbcs:
; RAND: a random number of repeats, 1-8.
        move    x:(r7+$21),x0
        move    x0,x:(r7+$45)
        move    x:(r7+$4f),a
        tst     a
        beq     gbr9
        bsr     gbrn
        move    x:(r7+$4f),a
        cmp     x0,a
        ble     gbr9
        bsr     gbrn
        move    #>$8,y1
        mpy     x0,y1,a
        add     #>$1,a
        move    a1,x:(r7+$45)
gbr9:
        move    #>$1,x0
        move    x0,x:(r7+$06)
        move    x0,x:(r7+$03)
        clr     a
        move    a,x:(r7+$0a)
        move    a,x:(r7+$18)
        move    a,x:(r7+$17)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
        move    x:(r7+$45),x0
        move    x0,x:(r7+$09)
        move    x:(r7+$02),x0
        move    x0,x:(r7+$35)
        move    x:(r7+$08),a
        move    a1,x:(r7+$34)
        move    a1,x:(r7+$3e)
        asr     #23,a,a
        move    x:(r7+$45),x0
        bsr     gbdi
        move    x0,x:(r7+$16)
        move    #>$200000,x0
        move    x0,x:(r7+$0f)
        bsr     gbsr
gbix:
        rts
; The next chunk of TIME's slice.
gbgp:
        move    x:(r7+$41),a
        add     #>$1,a
        move    x:(r7+$40),x0
        cmp     x0,a
        move    #>$0,y0
        tge     y0,a
        move    a1,x:(r7+$41)
        rts

; The next repeat: its window, rate, phase, envelope, gate and crush.
gbsr:
; STUT ratchets: each repeat half of what is left of the slice (the last, or
; under 128 samples, all of it); with nothing left this repeat is the last.
        move    x:(r7+$1d),a
        move    #>$1,x0
        cmp     x0,a
        bne     gbo1
        move    x:(r7+$3e),a
        move    x:(r7+$09),b
        cmp     x0,b
        beq     gbl1
        move    #>128,x0
        cmp     x0,a
        blt     gbl1
        asr     #1,a,a
        move    a1,x0
        move    x0,a
gbl1:
        move    a1,x:(r7+$16)
        move    a1,x0
        move    x:(r7+$3e),a
        sub     x0,a
        move    a1,x:(r7+$3e)
        tst     a
        bne     gbl9
        move    #>$1,x0
        move    x0,x:(r7+$09)
        bra     gbl9
; CHOP and ARPG: every repeat the slice over RPT; the last, or one longer
; than what is left (TYPE changed mid-glitch), takes what is left, so a
; slice's repeats add up to the slice (no drift off TIME's grid).
gbo1:
        move    x:(r7+$3e),a
        move    x:(r7+$16),x0
        move    x:(r7+$09),b
        move    #>$1,y0
        cmp     y0,b
        beq     gbo2
        cmp     x0,a
        bge     gbo3
gbo2:
        move    a1,x:(r7+$16)
        move    a1,x0
gbo3:
        sub     x0,a
        move    a1,x:(r7+$3e)
        tst     a
        bne     gbl9
        move    y0,x:(r7+$09)
gbl9:
        move    x:(r7+$16),a
        sub     #>$1,a
        move    a1,x:(r7+$0c)
        move    x:(r7+$34),x0
        move    x:(r7+$1d),a
        tst     a
        bne     gbj9
        move    x:(r7+$16),y0
        move    x:(r7+$34),y1
        move    #>$1,x0
        move    x0,x:(r7+$33)
        move    x:(r7+$04),x0
        move    #>15854,x1
        move    y0,a
        add     y0,a
        cmp     x0,a
        bgt     gbj4
        tfr     a,b
        add     y1,b
        cmp     x1,b
        bgt     gbj4
        move    #>$2,b
        move    b,x:(r7+$33)
        add     y0,a
        cmp     x0,a
        bgt     gbj4
        tfr     a,b
        add     y1,b
        cmp     x1,b
        bgt     gbj4
        move    #>$3,b
        move    b,x:(r7+$33)
        add     y0,a
        cmp     x0,a
        bgt     gbj4
        tfr     a,b
        add     y1,b
        cmp     x1,b
        bgt     gbj4
        move    #>$4,b
        move    b,x:(r7+$33)
gbj4:
        bsr     gbrn
        move    x:(r7+$33),y1
        mpy     x0,y1,a
        add     #>$1,a
        move    a1,x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
gbj9:
        move    x:(r7+$35),a
        sub     x0,a
        move    #>$0,y0
        move    #>15870,x0
        tst     a
        move    x0,b
        tge     y0,b
        add     b,a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,x:(r7+$0b)
; The rate.
        move    x:(r7+$1d),a
        tst     a
        beq     gbch
        move    #>$1,x0
        cmp     x0,a
        beq     gbsu
        move    x:(r7+$1e),a
        tst     a
        bne     gba1
        move    x:(r7+$0a),a
        and     #>$3,a
        lua     (r7+$28),r1
        bra     gbat
gba1:
        move    #>$1,x0
        cmp     x0,a
        bne     gba2
        move    x:(r7+$0a),a
        and     #>$3,a
        move    a1,x0
        move    #>$3,a
        sub     x0,a
        lua     (r7+$36),r1
        bra     gbat
gba2:
        move    #>$2,x0
        cmp     x0,a
        bne     gba3
        move    x:(r7+$0a),a
        and     #>$3,a
        lua     (r7+$3a),r1
        bra     gbat
gba3:
        bsr     gbrn
        move    #>$4,y1
        mpy     x0,y1,a
        lua     (r7+$28),r1
gbat:
        move    a1,n1
        move    #>$ffffff,m1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$0f)
        bra     gbrd
gbch:
        move    #>$200000,x0
        move    x0,x:(r7+$0f)
        move    x:(r7+$1e),a
        move    #>$1,x0
        cmp     x0,a
        beq     gbc1
        move    #>$3,x0
        cmp     x0,a
        beq     gbc1
        move    #>$2,x0
        cmp     x0,a
        bne     gbrd
        move    #>$f00000,x0
        move    x0,x:(r7+$0f)
        bra     gbrd
gbc1:
        bsr     gbrn
        move    #>$4,y1
        mpy     x0,y1,a
        move    a1,n1
        lua     (r7+$24),r1
        move    #>$ffffff,m1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$0f)
        bra     gbrd
gbsu:
        move    x:(r7+$1e),a
        move    #>$2,x0
        cmp     x0,a
        beq     gbs2
        move    #>$3,x0
        cmp     x0,a
        beq     gbs3
        move    #>$200000,x0
        move    x0,x:(r7+$0f)
        bra     gbrd
gbs2:
        move    #>$e00000,x0
        move    x0,x:(r7+$0f)
        bra     gbrd
gbs3:
        move    x:(r7+$0a),a
        tst     a
        move    #>$200000,x0
        beq     gbs4
        move    x:(r7+$0f),x0
        move    #>$5fe443,y1
        mpy     x0,y1,a
        move    a,x0
gbs4:
        move    x0,x:(r7+$0f)
; The position (reversed: from the end), the phase and its step.
gbrd:
; RAND: a random pitch, and half as often reversed.
        move    x:(r7+$4f),a
        tst     a
        beq     gbq9
        bsr     gbrn
        move    x:(r7+$4f),a
        cmp     x0,a
        ble     gbq1
        bsr     gbrn
        move    #>$4,y1
        mpy     x0,y1,a
        move    a1,n1
        lua     (r7+$24),r1
        move    #>$ffffff,m1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$0f)
gbq1:
        bsr     gbrn
        move    x:(r7+$4f),a
        asr     #1,a,a
        cmp     x0,a
        ble     gbq9
        move    x:(r7+$0f),a
        neg     a
        move    a,x:(r7+$0f)
gbq9:
        clr     a
        move    a,x:(r7+$0e)
        move    a,x:(r7+$10)
        move    x:(r7+$0f),b
        tst     b
        bpl     gbp1
        move    x:(r7+$0c),a
        sub     #>$1,a
gbp1:
        move    a1,x:(r7+$0d)
        move    #>$0,a
        move    #>$800000,a0
        move    x:(r7+$0c),x0
        bsr     gbdi
        move    x0,x:(r7+$11)
; The fade (CHOP C: twice SHAP's, at most the full swell), the gate, the crush.
        move    x:(r7+$20),x0
        move    x:(r7+$1d),a
        tst     a
        bne     gbm1
        move    x:(r7+$1e),a
        move    #>$2,y0
        cmp     y0,a
        bne     gbm1
        move    x0,a
        asr     #$1,a,a
        move    #>$40000,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x0
gbm1:
        move    x0,x:(r7+$12)
        move    #>$400000,x0
        move    x:(r7+$1d),a
        move    #>$1,y0
        cmp     y0,a
        bne     gbg1
        move    x:(r7+$1e),a
        cmp     y0,a
        bne     gbg1
        move    #>$100000,x0
gbg1:
        move    x0,x:(r7+$13)
        move    #>$ffffff,x0
        move    x:(r7+$1e),a
        move    #>$3,y0
        cmp     y0,a
        bne     gbk1
        move    #>$fe0000,x0
gbk1:
        move    x0,x:(r7+$14)
; WIDE: the repeat's side, + on even repeats and - on odd; with RAND anywhere within it.
        move    x:(r7+$4e),a
        move    x:(r7+$0a),b
        and     #>$1,b
        tst     b
        beq     gbw1
        neg     a
gbw1:
        move    a,x:(r7+$52)
        move    x:(r7+$4f),b
        tst     b
        beq     gbw2
        bsr     gbrn
        move    x:(r7+$4f),a
        cmp     x0,a
        ble     gbw2
        bsr     gbrn
        move    x0,a
        sub     #>$400000,a
        asl     #1,a,a
        move    a,x0
        move    x:(r7+$4e),y1
        mpy     x0,y1,a
        move    a,x:(r7+$52)
gbw2:
        move    x:(r7+$52),x0
        move    #>$7fffff,y0
        move    #>$7fffff,a
        sub     x0,a
        cmp     y0,a
        tge     y0,a
        move    a,x:(r7+$4d)
        move    #>$7fffff,b
        add     x0,b
        cmp     y0,b
        tge     y0,b
        move    b,x:(r7+$4c)
        move    x:(r7+$16),x0
        move    x0,x:(r7+$19)
        rts

; The next LFSR word; x0 = a random fraction.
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
