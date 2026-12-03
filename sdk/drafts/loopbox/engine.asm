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
; and with a chunk captured, ACT is the chance that the slice loops. A loop
; takes the latest chunk / RPT of the ring as its window, once a chunk, and
; plays it with three read heads that wrap inside the window:
;   LAYER  heads at 1/2, 1/4 and 1/4: the loop at its speed, and A an octave
;          up and down, B a fifth up and a fourth down, C reversed and an
;          octave down, D two random speeds
;   SHUFL  one head: the window cut into 4 (A, C) or 8 (B, D) slices played in
;          a shuffled order, RPT times (C reverses every other slice, D plays
;          each slice's first half twice)
;   SLIDE  two heads half a window apart, gliding over the chunk: A up an
;          octave, B down an octave, C one up and one down, D to a random speed
; Each head fades by its own position, min(p, W - p) x K (K = 2^28 / F, F the
; window x SHAP's share, at least 64 samples), so a head at any speed wraps
; without a click; the chunk has its own envelope over it. The window always
; lies behind the write position and a loop lasts a chunk at a time, so the
; writer never reaches it. TAIL (slot 5): when a loop ends its heads loop on,
; steady in pitch, under a gain that decays a sample at c (about 3 s to
; -60 dB at 127; 0 no tail) until -72 dB or the next loop. Should the writer
; come within 32 samples of the window, the ring freezes; a loop due then ends
; the tail and waits for a fresh chunk. After a second of silence in no loop
; starts; after four, any loop or tail stops and the ring records again.
;
; Knobs (value<<16): page 1 TIME r6+0 (0-5), ACT r6+1, SHAP r6+2, RPT r6+3
; (0-7: 1-8 cycles), MIX r6+4, TAIL r6+5; page 2 TYPE slot 6 (r6+$c bits 16-23,
; 0-2), DIRT slot 7, VAR slot 8 (r6+$d bits 16-23, 0-3), WIDE slot 9, RAND
; slot 10, DGRD slot 11. MIX glides per sample and snaps within 64 LSB. Between
; loops the track plays dry (a tail echoes over it at MIX); while a loop plays
; the dry ducks by D x the chunk's envelope (D = 4/3 MIX, whole at 96); from 96
; to 127 the dry fades out everywhere: 127 is the loops alone.
;
; State (X, offsets from r7; init clears $00..$77):
;   $00 ring base (Y)   $01 live (an FX2-sized slot)   $02 write index
;   $03 the write step (1)   $04 samples captured   $05 LFSR   $06 playing
;   $07 samples into the slice   $08 a chunk   $09 events left in the chunk
;   $0a event number   $0b window start (Y)   $0c W, the window less one
;   $0d/$0e head 0 position hi/lo   $0f head 0 rate (Q21)
;   $10 the chunk's phase u   $11 its step   $12 its fade slope Am   $13 K, the heads' fade slope
;   $14 crush mask (whole)   $15 the tail's gain   $16 the loop (chunk / RPT)   $17 the tail's decay
;   $18 a tail playing   $19 samples to the next event   $1a/$1b MIX target/run   $1c the dry's gain
;   $1d TYPE   $1e VAR   $1f ACT   $20 Am from SHAP   $21 RPT   $22 TIME   $23 tempo24
;   $24-$27 random speeds (Q21)   $2c seeded   $2d the phase's wrap (never)   $2e/$2f the frame's L/R
;   $30 the heads' sum   $31 the loop   $32 TAIL's decay   $33 SHAP's share of a window   $34 the chunk now
;   $36-$3b LAYER's speeds for A-C   $3f P (1 in a loop)
;   $40 chunks in a slice of TIME   $41 the chunk's place in it   $42 chunks left in the loop
;   $43 D, the loop's gain   $44 K, the dry's ceiling   $45 events in a chunk (RPT, x N for SHUFL)
;   $46 the crush mask (DIRT's)   $47 DIRT's hold N   $48 its countdown   $49 the held sample
;   $4a/$4b DIRT's drive and level   $4c/$4d WIDE's left/right gain   $4e WIDE   $4f RAND   $50 DGRD
;   $51 DIRT   $52 scratch   $53 samples of silence in   $54 the call's loudest input
;   $55-$57 the heads' faded reads (scratch)   $58-$5f DIRT's crush masks
;   $60-$64 head 1: position hi/lo, rate, glide, gain   $65-$69 head 2: the same (no glide)
;   $6a/$6b head 0's glide and gain   $6c SHUFL's N   $6d a slice   $6e the window's ring index
;   $6f-$76 SHUFL's slice order   $77 the tail's hold (the chunk's envelope whole)
; Nothing above $77 is touched. Every product is the signed mpy/mac x0,y1
; form. Labels are gb and two characters, so none is another's prefix.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$78,>gbi0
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
        move    #>$400000,x0
        move    x0,x:(r7+$36)
        move    #>$100000,x0
        move    x0,x:(r7+$37)
        move    #>$2ff222,x0
        move    x0,x:(r7+$38)
        move    #>$17f911,x0
        move    x0,x:(r7+$39)
        move    #>$e00000,x0
        move    x0,x:(r7+$3a)
        move    #>$100000,x0
        move    x0,x:(r7+$3b)
        move    #>$ffffff,x0
        move    x0,x:(r7+$14)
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
        move    x0,x:(r7+$33)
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
        move    a,x:(r7+$77)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
        bra     gbt9
gbt5:
        move    x:(r7+$03),a
        tst     a
        beq     gbt9
        move    x:(r7+$6e),a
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
        move    b,x:(r7+$77)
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
; Head 0: position += rate, wrapped into [0, W); an interpolated read; faded by min(p, W - p) x K.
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
        move    a1,x1
        move    x:(r7+$0d),a
        move    x:(r7+$0c),b
        sub     a,b
        cmp     b,a
        tgt     b,a
        move    a1,x0
        move    x:(r7+$13),y1
        mpy     x0,y1,a
        asl     #18,a,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$55)
        move    x:(r7+$0f),a
        move    x:(r7+$6a),x0
        add     x0,a
        move    a1,x:(r7+$0f)
; Head 1: position += rate, wrapped into [0, W); an interpolated read; faded by min(p, W - p) x K.
        move    x:(r7+$0b),r5
        move    x:(r7+$60),a
        move    x:(r7+$61),a0
        move    x:(r7+$62),b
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
        move    a1,x:(r7+$60)
        move    a0,x:(r7+$61)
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
        move    a1,x1
        move    x:(r7+$60),a
        move    x:(r7+$0c),b
        sub     a,b
        cmp     b,a
        tgt     b,a
        move    a1,x0
        move    x:(r7+$13),y1
        mpy     x0,y1,a
        asl     #18,a,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$56)
        move    x:(r7+$62),a
        move    x:(r7+$63),x0
        add     x0,a
        move    a1,x:(r7+$62)
; Head 2: position += rate, wrapped into [0, W); an interpolated read; faded by min(p, W - p) x K.
        move    x:(r7+$0b),r5
        move    x:(r7+$65),a
        move    x:(r7+$66),a0
        move    x:(r7+$67),b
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
        move    a1,x:(r7+$65)
        move    a0,x:(r7+$66)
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
        move    a1,x1
        move    x:(r7+$65),a
        move    x:(r7+$0c),b
        sub     a,b
        cmp     b,a
        tgt     b,a
        move    a1,x0
        move    x:(r7+$13),y1
        mpy     x0,y1,a
        asl     #18,a,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$57)
; The heads at their gains, then the crush mask (DIRT's).
        move    x:(r7+$55),x0
        move    x:(r7+$6b),y1
        mpy     x0,y1,a
        move    x:(r7+$56),x0
        move    x:(r7+$64),y1
        mac     x0,y1,a
        move    x:(r7+$57),x0
        move    x:(r7+$69),y1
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
        move    x:(r7+$77),x0
        cmp     x0,b
        tlt     x0,b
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
        move    #>$7fffff,x0
        move    x0,x:(r7+$77)
        clr     a
        move    a,x:(r7+$6a)
        move    a,x:(r7+$63)
        move    a,x:(r7+$68)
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
        move    a,x:(r7+$77)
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
        move    a,x:(r7+$77)
        move    #>$7fffff,x0
        move    x0,x:(r7+$15)
        move    x0,x:(r7+$2d)
; The loop: a chunk / RPT, the latest audio behind the writer.
        move    x:(r7+$08),a
        move    a1,x:(r7+$34)
        asr     #23,a,a
        move    x:(r7+$45),x0
        bsr     gbdi
        move    x0,x:(r7+$16)
        move    x0,x:(r7+$6d)
        move    x:(r7+$02),a
        sub     x0,a
        move    #>$0,y0
        move    #>15870,x1
        tst     a
        move    x1,b
        tge     y0,b
        add     b,a
        move    a1,x:(r7+$6e)
        move    x:(r7+$00),x1
        add     x1,a
        move    a1,x:(r7+$0b)
        move    x0,a
        sub     #>$1,a
        move    a1,x:(r7+$0c)
; The chunk's own envelope, over the whole chunk.
        clr     a
        move    a,x:(r7+$10)
        move    #>$0,a
        move    #>$800000,a0
        move    x:(r7+$34),b
        sub     #>$1,b
        move    b1,x0
        bsr     gbdi
        move    x0,x:(r7+$11)
        move    x:(r7+$20),x0
        move    x0,x:(r7+$12)
; Every head at rest: no position, glide or gain, a rate of 1.
        clr     a
        move    #>$200000,x0
        move    a,x:(r7+$0d)
        move    a,x:(r7+$0e)
        move    a,x:(r7+$6a)
        move    a,x:(r7+$6b)
        move    x0,x:(r7+$0f)
        move    a,x:(r7+$60)
        move    a,x:(r7+$61)
        move    a,x:(r7+$63)
        move    a,x:(r7+$64)
        move    x0,x:(r7+$62)
        move    a,x:(r7+$65)
        move    a,x:(r7+$66)
        move    a,x:(r7+$68)
        move    a,x:(r7+$69)
        move    x0,x:(r7+$67)
        move    #>$1,x0
        move    x0,x:(r7+$6c)
        move    x:(r7+$1d),a
        tst     a
        beq     gbla
        move    #>$2,x0
        cmp     x0,a
        beq     gbgl
; SHUFL: N slices of the loop (4, or 8 for B and D) in a new order, played RPT times.
        move    #>$7fffff,x0
        move    x0,x:(r7+$6b)
        move    #>$4,x1
        move    x:(r7+$1e),a
        and     #>$1,a
        tst     a
        beq     gbh8
        move    #>$8,x1
gbh8:
        move    x1,x:(r7+$6c)
        move    x:(r7+$16),a
        asl     #1,a,a
        move    a1,a0
        move    #>$0,a1
        move    x1,x0
        bsr     gbdi
        move    x0,x:(r7+$6d)
        move    r7,a
        add     #>$6f,a
        move    a1,r1
        move    #>$ffffff,m1
        clr     a
        do      #8,>gbhp
        move    a1,x:(r1)+
        add     #>$1,a
gbhp:
        nop
        move    r7,a
        add     #>$6f,a
        move    a1,r1
        move    x:(r7+$6c),a
        sub     #>$1,a
        move    a1,x:(r7+$55)
        move    a1,x0
        do      x0,>gbhs
        bsr     gbrn
        move    x:(r7+$55),a
        add     #>$1,a
        move    a1,y1
        mpy     x0,y1,a
        move    a1,n1
        nop
        move    x:(r1+n1),y0
        move    x:(r7+$55),n1
        nop
        move    x:(r1+n1),x1
        move    y0,x:(r1+n1)
        move    a1,n1
        nop
        move    x1,x:(r1+n1)
        move    x:(r7+$55),a
        sub     #>$1,a
        move    a1,x:(r7+$55)
gbhs:
        nop
        move    x:(r7+$45),a
        asl     #2,a,a
        move    x:(r7+$6c),b
        move    #>$8,x0
        cmp     x0,b
        bne     gbh9
        asl     #1,a,a
gbh9:
        move    a1,x:(r7+$45)
        bra     gbse
; LAYER: three heads on the loop at different speeds, at 1/2, 1/4 and 1/4.
gbla:
        move    #>$400000,x0
        move    x0,x:(r7+$6b)
        move    #>$200000,x0
        move    x0,x:(r7+$64)
        move    x0,x:(r7+$69)
        move    x:(r7+$1e),a
        move    #>$3,x0
        cmp     x0,a
        beq     gbl3
        asl     #1,a,a
        move    a1,n1
        move    #>$ffffff,m1
        lua     (r7+$36),r1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$62)
        lua     (r7+$37),r1
        nop
        move    x:(r1+n1),x0
        move    x0,x:(r7+$67)
        bra     gbl4
gbl3:
        bsr     gbt0
        move    x0,x:(r7+$62)
        bsr     gbt0
        move    x0,x:(r7+$67)
gbl4:
        move    x:(r7+$4f),a
        tst     a
        beq     gbl5
        bsr     gbrn
        move    x:(r7+$4f),a
        cmp     x0,a
        ble     gbl5
        bsr     gbt0
        move    x0,x:(r7+$62)
gbl5:
        move    x:(r7+$62),a
        tst     a
        bpl     gbl6
        move    x:(r7+$0c),a
        sub     #>$1,a
        move    a1,x:(r7+$60)
gbl6:
        bsr     gbfa
        bra     gbse
; SLIDE: two heads half a loop apart, gliding over the chunk (A up an octave, B down, C apart, D to a random speed).
gbgl:
        move    #>$400000,x0
        move    x0,x:(r7+$6b)
        move    x0,x:(r7+$64)
        move    x:(r7+$0c),a
        asr     #1,a,a
        move    a1,x:(r7+$60)
        move    #>$400000,x0
        move    #>$100000,x1
        move    x:(r7+$1e),a
        tst     a
        bne     gbg2
        move    x0,x1
        bra     gbg4
gbg2:
        move    #>$1,y0
        cmp     y0,a
        bne     gbg3
        move    x1,x0
        bra     gbg4
gbg3:
        move    #>$3,y0
        cmp     y0,a
        bne     gbg4
        bsr     gbt0
        move    x0,x1
gbg4:
        move    x0,x:(r7+$55)
        move    x1,x:(r7+$56)
        move    x:(r7+$4f),a
        tst     a
        beq     gbg5
        bsr     gbrn
        move    x:(r7+$4f),a
        cmp     x0,a
        ble     gbg5
        bsr     gbt0
        move    x0,x:(r7+$55)
gbg5:
        move    x:(r7+$55),x0
        bsr     gbgo
        move    x0,x:(r7+$6a)
        move    x:(r7+$56),x0
        bsr     gbgo
        move    x0,x:(r7+$63)
        bsr     gbfa
gbse:
        move    x:(r7+$45),x0
        move    x0,x:(r7+$09)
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

; An event within the chunk: SHUFL's next slice; for every TYPE, WIDE's side.
gbsr:
        move    x:(r7+$1d),a
        move    #>$1,x0
        cmp     x0,a
        beq     gbs1
        move    x:(r7+$16),x0
        move    x0,x:(r7+$19)
        bra     gbs9
; The slice perm[k mod N]: its window, rate (C reverses every other one) and fade.
gbs1:
        move    x:(r7+$6c),a
        sub     #>$1,a
        move    a1,x0
        move    x:(r7+$0a),a
        and     x0,a
        move    a1,n1
        move    r7,a
        add     #>$6f,a
        move    a1,r1
        move    #>$ffffff,m1
        nop
        move    x:(r1+n1),x0
        move    x:(r7+$6d),y1
        mpy     x0,y1,a
        asr     #1,a,a
        move    a0,x0
        move    x:(r7+$6e),a
        add     x0,a
        move    #>15870,x0
        cmp     x0,a
        blt     gbs2
        sub     x0,a
gbs2:
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,x:(r7+$0b)
        move    x:(r7+$6d),a
        move    x:(r7+$1e),b
        move    #>$3,x0
        cmp     x0,b
        bne     gbs3
        asr     #1,a,a
gbs3:
        sub     #>$1,a
        move    a1,x:(r7+$0c)
        clr     a
        move    a,x:(r7+$0e)
        move    a,x:(r7+$0d)
        move    #>$200000,x0
        move    x0,x:(r7+$0f)
        move    #>$2,x0
        cmp     x0,b
        bne     gbs4
        move    x:(r7+$0a),a
        and     #>$1,a
        tst     a
        beq     gbs4
        move    #>$e00000,x0
        move    x0,x:(r7+$0f)
        move    x:(r7+$0c),a
        sub     #>$1,a
        move    a1,x:(r7+$0d)
gbs4:
        bsr     gbfa
        move    x:(r7+$6d),x0
        move    x0,x:(r7+$19)
gbs9:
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
        rts

; The next LFSR word; x0 = a random fraction.
; x0 = a random speed from T0.
gbt0:
        bsr     gbrn
        move    #>$4,y1
        mpy     x0,y1,a
        move    a1,n1
        lua     (r7+$24),r1
        move    #>$ffffff,m1
        nop
        move    x:(r1+n1),x0
        rts

; x0 = the change a sample taking a rate of 1 to x0 over the chunk: (target - 1) / chunk, Q21.
gbgo:
        move    x0,a
        sub     #>$200000,a
        tfr     a,b
        abs     a
        move    a1,x0
        clr     a
        move    x0,a0
        asl     a
        move    x:(r7+$34),x0
        bsr     gbdi
        move    x0,a
        tst     b
        bge     gbo1
        neg     a
gbo1:
        move    a1,x0
        rts

; A head's fade for the window now: F = (W + 1) x SHAP's share, at least 64; K = 2^28 / F.
gbfa:
        move    x:(r7+$0c),a
        add     #>$1,a
        move    a1,x0
        move    x:(r7+$33),y1
        mpy     x0,y1,a
        move    a1,x0
        move    x0,a
        move    #>64,y0
        cmp     y0,a
        tlt     y0,a
        move    a1,x0
        move    #>$20,a
        move    #>$0,a0
        bsr     gbdi
        move    x0,x:(r7+$13)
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
