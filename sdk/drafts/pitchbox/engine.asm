; PITCHBOX -- an original pitch shifter and harmonizer for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes into a stereo ring in the FX2 slot's buffer: 7680 frames of
; L and R, the write frame counting down, then frames 0-31 again (a guard)
; and a dummy frame. On an FX1-sized slot (base under $4000) the frames pass
; dry. Each of two voices reads the ring with two heads half a window apart:
; the voice's phase p moves (1 - ratio) / L a sample, a head reads at
; DMIN + K + p L + its offset samples back (interpolated), and the heads
; crossfade by S (triangle - 1/2) + 1/2, limited to 0..1, so one plays alone
; except near the other's wrap. While a head is silent after its wrap, each
; full call tries one more offset in -K..K, by four words 8 frames apart,
; against the playing head and keeps the best match: a waveform-matched splice.
; Each voice's window follows its pitch within MODE (long, mid, up): SMTH
; (2048, 2048, 1024), TIGHT (2048, 1024, 512), GRIT (1024, 512, 512); long under 1.5
; semitones either way and from -6.5 down, up from +6.5. It halves or doubles
; while one head plays alone: the phase's low bits move so that head's place
; stays exact (its offset takes the whole frames), the silent head starts again.
; Crossfade S: SMTH and TIGHT 8, GRIT 64 (hard); K 256, 128, 128. A MODE word
; of 3 (the drafts' ARP, removed) plays SMTH. The ratio is 2^x from a 4th-order
; polynomial, one voice a full call in turn; each step moves 1/4 of the way to
; its target a full call (about 4 ms). JUMP: every call keeps a rising edge of
; the trig bit (r6+$12 bit 15, not yet confirmed on a unit); a full call takes
; it when 64 full calls have passed since the last one taken: 16 steps of
; an LFSR, and under the zone's chance voice 1's ratio is multiplied by an
; interval of the zone's set (its mirror, entry xor 4, where it would pass 25
; semitones; a later PTCH change folds an octave back), else voice 1 returns
; to PTCH. DTUN detunes the voices apart, drifting. DLY2 delays voice 2 up to 100 ms (sliding a sample a sample).
; Voice 2 is scaled by VOC2; WIDE turns voice 1 left and voice 2 right. The
; wet passes TONE's one-pole low-pass, is fed back into the ring at FDBK (at
; most 0.85) and crossfaded with the dry by MIX (D = m (2 - m), the dry's
; gain less one -m^2). FDBK 127 freezes: the input fades out of the ring and
; the feedback rises to 0.999 (1 - v + v^2 / 2). A MODE change fades the wet
; out and swaps once nearly silent. A call after a silent one whose wet stayed
; faint clears the feedback and TONE's states. The first 61
; calls clear the ring, 256 words each, the frames passing dry. A call
; ending short of the block only plays, but never two in a row.
;
; Knobs (value<<16): PTCH r6+0 (0-24), FINE r6+1, INTV r6+2 (0-24), VOC2 r6+3,
; FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; WIDE slot 8 (r6+$d bits 16-23), JUMP slot 9, DTUN slot 10 (r6+$e bits
; 16-23), DLY2 slot 11 (bits 8-15).
;
; State (X, offsets from r7; init clears $00..$71): see reference.py,
; except what the engine keeps in its own form: $3f 1/2 - C, $14 VOC2 x
; WIDE's gain (a call), $v+d each voice's step x Lr (rounded), $4a/$62 voice
; 1's base + head A's and B's offsets, $5a voice 2's base + the write frame.
; Every product is the signed mpy/mac x0,y1 form; labels are pb and two
; characters.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #114,>pbi0
        move    a,x:(r5)+
pbi0:
        nop
        move    #>$021867,x0
        move    x0,x:(r7+$25)
        move    #>$200000,x0
        move    x0,x:(r7+$08)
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
        move    x:(r7+$00),a
        move    #>15360,x0
        add     x0,a
        move    a1,x:(r7+$36)
        move    #>64,x0
        add     x0,a
        move    a1,x:(r7+$37)
        tst     b
        beq     pbi2
        move    #>15426,x0
        move    x0,x:(r7+$03)
        move    x:(r7+$00),a
        move    a1,x:(r7+$04)
        move    #>15170,x0
        add     x0,a
        move    a1,x:(r7+$05)
pbi2:
        rts
proc:
        move    x:(r7+$01),a
        tst     a
        beq     pbzz
; the ring: CLEAR words a call until it is clear, the frames passing dry meanwhile
        move    x:(r7+$03),a
        tst     a
        beq     pbc9
        move    #>256,x0
        sub     x0,a
        tst     a
        ble     pbc1
        move    a1,x:(r7+$03)
        move    x:(r7+$04),r4
        move    x:(r7+$04),a
        add     x0,a
        move    a1,x:(r7+$04)
        bra     pbc2
pbc1:
        clr     a
        move    a,x:(r7+$03)
        move    x:(r7+$05),r4
        nop
pbc2:
        move    #>$ffffff,m4
        clr     a
        do      #256,>pbc3
        move    a,y:(r4)+
pbc3:
        nop
        rts
pbc9:
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; a full call does the frame's work: one that ends a 16-frame block (r0 + 2 n7 a multiple of 32), the very first,
; or one after a light call ($35): a call that ends short of the block (a split's first) is light, holding the runs,
; but never two in a row, so the knobs reach the sound whatever the calls' shape (the unit's are mostly 8 frames,
; split anywhere: 10 December 2026, bcab56a8 latched them). Not the dispatcher's a register (6a28f3c6)
        clr     b
        move    #>$1,y0
        move    n7,a
        asl     a
        move    r0,x0
        add     x0,a
        and     #>$00001f,a
        teq     y0,b
        move    x:(r7+$22),a
        tst     a
        teq     y0,b
        move    x:(r7+$35),a
        tst     a
        tne     y0,b
        move    b1,x:(r7+$34)
        tst     b
        bne     pbfu
        move    y0,x:(r7+$35)
        clr     a
        move    a,x:(r7+$10)
        move    a,x:(r7+$07)
; a light call keeps the trig bit (r6+$12 bit 15; dsp_host's, not yet confirmed on a unit) for the next full call
        move    x:(r7+$64),x0
        move    x:(r6+$12),a
        and     #>$008000,a
        or      x0,a
        move    a1,x:(r7+$64)
        bra     pblp
pbfu:
        clr     a
        move    a,x:(r7+$35)
        move    #>$ffffff,m1
        move    #>$ffffff,m3
; MODE: at once on the first call; a change fades the wet out and swaps once it is nearly silent
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    #>$030000,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$27)
        move    x:(r7+$22),a
        tst     a
        bne     pbm1
        bsr     pbmd
        clr     a
        move    a,x:(r7+$21)
        bra     pbm9
pbm1:
        move    x:(r7+$21),a
        tst     a
        beq     pbm2
        move    x:(r7+$11),a
        cmp     #>$001000,a
        bge     pbm9
        bsr     pbmd
        clr     a
        move    a,x:(r7+$21)
        bra     pbm9
pbm2:
        move    x:(r7+$27),a
        move    x:(r7+$20),x0
        cmp     x0,a
        beq     pbm9
        move    #>$1,x0
        move    x0,x:(r7+$21)
pbm9:
; the drift's phase, a full call's worth
        move    x:(r7+$3d),a
        add     #>$0001c0,a
        move    a1,x:(r7+$3d)
; FINE and DTUN's depth; each voice's pitch (pbvp): both on the first call, then one a full call in turn
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,b
        sub     #>$400000,b
        move    b,x0
        move    #>$055555,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1a)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$01999a,y1
        mpy     x0,y1,a
        move    a,x:(r7+$2c)
        move    x:(r7+$22),a
        tst     a
        bne     pbv1
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1e)
        move    x:(r7+$2c),x0
        move    x0,x:(r7+$1b)
        move    r7,r1
        move    #>$40,n1
        move    (r1)+n1
        move    x:(r7+$3d),a
        bsr     pbvp
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1e)
        move    x:(r7+$2c),a
        neg     a
        move    a,x:(r7+$1b)
        move    r7,r1
        move    #>$50,n1
        move    (r1)+n1
        move    x:(r7+$3d),a
        add     #>$400000,a
        move    a1,x0
        move    x0,a
        bsr     pbvp
        bra     pbv9
pbv1:
        move    x:(r7+$63),a
        tst     a
        bne     pbv2
        move    #>$1,x0
        move    x0,x:(r7+$63)
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1e)
        move    x:(r7+$2c),x0
        move    x0,x:(r7+$1b)
        move    r7,r1
        move    #>$40,n1
        move    (r1)+n1
        move    x:(r7+$3d),a
        bsr     pbvp
        bra     pbv9
pbv2:
        clr     a
        move    a,x:(r7+$63)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1e)
        move    x:(r7+$2c),a
        neg     a
        move    a,x:(r7+$1b)
        move    r7,r1
        move    #>$50,n1
        move    (r1)+n1
        move    x:(r7+$3d),a
        add     #>$400000,a
        move    a1,x0
        move    x0,a
        bsr     pbvp
pbv9:
; JUMP: its word in x1 for the call; the count to the next trig allowed falls
        move    x:(r6+$d),a
        and     #>$007f00,a
        asl     #8,a,a
        move    a1,x1
        move    x:(r7+$3c),a
        tst     a
        beq     pbj0
        sub     #>$000001,a
        move    a1,x:(r7+$3c)
; the trig's rising edge: the bit now or in a light call since ($64), where the last full call ($33) had it clear;
; taken when the count is 0 (else dropped); logical ops on a1 only (their Z is a1's), so a2 never matters
pbj0:
        move    x:(r7+$33),x0
        move    x:(r7+$64),y0
        clr     b
        move    b1,x:(r7+$64)
        move    x:(r6+$12),a
        and     #>$008000,a
        move    a1,x:(r7+$33)
        or      y0,a
        or      x0,a
        eor     x0,a
        beq     pbj8
        move    x:(r7+$3c),a
        tst     a
        bne     pbj8
        move    #>64,x0
        move    x0,x:(r7+$3c)
        move    x:(r7+$22),a
        tst     a
        beq     pbj2
        move    #>$2,x0
        move    x0,x:(r7+$22)
pbj2:
; the LFSR (Galois, shifting right)
        move    x:(r7+$25),a
        move    #>$e10000,x0
        do      #16,>pbjl
        clr     b
        lsr     a
        tcs     x0,b
        move    b1,y0
        eor     y0,a
pbjl:
        move    a1,x:(r7+$25)
; the zone's chance, 1/8 + (v - lo) x 4 K4; jump when the LFSR's low 23 bits are under it
        move    x1,b
        move    #>$010000,x0
        move    #>$576a26,y1
        cmp     #>$2b0000,b
        blt     pbj1
        move    #>$2b0000,x0
        move    #>$555556,y1
        cmp     #>$560000,b
        blt     pbj1
        move    #>$560000,x0
        move    #>$576a26,y1
pbj1:
        sub     x0,b
        move    b,x0
        mpy     x0,y1,b
        asl     #2,b,b
        add     #>$100000,b
        move    x:(r7+$25),a
        and     #>$7fffff,a
        move    a1,y0
        move    y0,a
        cmp     b,a
        move    #>$200000,b
        bge     pbj7
; the interval: the zone's set by the LFSR's low 3 bits, as q/4 (the index re-extended from a1: and keeps a2)
        move    x:(r7+$25),a
        and     #>$000007,a
        move    a1,y0
        move    y0,a
        bsr     pbch
; past +-25 semitones from voice 1's pitch now (1/4 + q (s' - 1/4) beyond W_UP or W_DN): the mirror, index xor 4
        move    x:(r7+$61),a
        sub     #>$200000,a
        move    a,x0
        move    b1,y1
        mpy     x0,y1,a
        asl     #2,a,a
        add     #>$200000,a
        cmp     #>$986383,a
        blt     pbjm
        cmp     #>$1872f2,a
        ble     pbj7
pbjm:
        move    y0,a
        eor     #>$000004,a
        bsr     pbch
pbj7:
        move    b1,x:(r7+$08)
; JUMP 0 is PTCH
pbj8:
        move    x1,a
        tst     a
        bne     pbj9
        move    #>$200000,x0
        move    x0,x:(r7+$08)
; the steps' targets: voice 2's as it is; voice 1's s' = 1/4 + q (s' - 1/4), folded an octave back past +-25
pbj9:
        move    x:(r7+$71),x0
        move    x0,x:(r7+$5b)
        move    x:(r7+$08),a
        cmp     #>$200000,a
        bne     pbk0
        move    x:(r7+$61),x0
        move    x0,x:(r7+$4b)
        bra     pbk9
pbk0:
        move    x:(r7+$61),a
        sub     #>$200000,a
        move    a,x0
        move    x:(r7+$08),y1
        mpy     x0,y1,a
        asl     #2,a,a
        add     #>$200000,a
        cmp     #>$986383,a
        bge     pbk1
        add     #>$200000,a
        asr     a
        bra     pbk2
pbk1:
        cmp     #>$1872f2,a
        ble     pbk2
        asl     a
        sub     #>$200000,a
pbk2:
        move    a,x:(r7+$4b)
pbk9:
; quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared
        clr     b
        move    x:(r7+$18),a
        tst     a
        bne     pbq1
        move    x:(r7+$19),a
        cmp     #>$000040,a
        bge     pbq1
        move    #>$1,b
pbq1:
        move    b1,x:(r7+$26)
        clr     a
        move    a,x:(r7+$18)
        move    a,x:(r7+$19)
        tst     b
        beq     pbq2
        move    a,x:(r7+$0d)
        move    a,x:(r7+$0e)
pbq2:
; the freeze F: up 1/256 a call while FDBK is 127 and no MODE change is pending, else down; the input's gain 1/2 - F
        move    x:(r7+$12),b
        move    #>$008000,x0
        move    x:(r6+$4),a
        and     #>$7fffff,a
        cmp     #>$7f0000,a
        blt     pbz1
        move    x:(r7+$21),a
        tst     a
        bne     pbz1
        add     x0,b
        move    #>$400000,x0
        cmp     x0,b
        tgt     x0,b
        bra     pbz2
pbz1:
        sub     x0,b
        clr     a
        tst     b
        tlt     a,b
pbz2:
        move    b1,x:(r7+$12)
        move    #>$400000,a
        sub     b,a
        move    a1,x:(r7+$24)
; FDBK x 0.75 x (1 - VOC2 / 2), blended by 2F to the freeze's FZ (1 - v + v^2 / 2); none when quiet or a MODE
; change is pending; TONE's k = k0 + kd t^2; WIDE's gains
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x1
        move    #>$7fffff,a
        move    x1,b
        asr     b
        sub     b,a
        move    a,x:(r7+$1c)
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$600000,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$1c),y1
        mpy     x0,y1,a
        move    a,x:(r7+$1b)
        move    x:(r7+$12),b
        tst     b
        beq     pbz3
        move    x1,x0
        move    x1,y1
        mpy     x0,y1,a
        asr     a
        add     #>$7fffff,a
        sub     x1,a
        move    a,x0
        move    #>$7fdf3b,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$1b),b
        move    x0,a
        sub     b,a
        move    a,x0
        move    x:(r7+$12),y1
        mpy     x0,y1,a
        asl     a
        add     b,a
pbz3:
        move    x:(r7+$26),b
        move    x:(r7+$21),x0
        or      x0,b
        move    #>0,y0
        tne     y0,a
        move    a,x:(r7+$15)
        move    x:(r6+$c),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$65271b,y1
        mpy     x0,y1,a
        add     #>$10ff50,a
        move    a,x:(r7+$0c)
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a,x:(r7+$16)
        move    a,x:(r7+$17)
        move    x1,x0
        move    x0,x:(r7+$13)
        move    x:(r7+$17),y1
        mpy     x0,y1,a
        move    a,x:(r7+$14)
; MIX (127 and above: 1): the wet's D = 2m - m^2, the dry's K - 1 = -(m^2 + 2m below an LSB); the wet's level
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        cmp     #>$7f0000,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,b
        asl     a
        sub     b,a
        move    a,x:(r7+$1d)
        move    #>$000002,y1
        mac     x0,y1,b
        tfr     b,a
        neg     a
        move    a,x:(r7+$1e)
        move    #>$7fffff,a
        move    x:(r7+$21),b
        tst     b
        move    #>0,y0
        tne     y0,a
        move    a1,x:(r7+$1f)
        move    x:(r6+$e),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    #>$44e800,y1
        mpy     x0,y1,a
        asr     #2,a,a
        move    a1,b
        asr     #8,b,b
        move    x:(r7+$38),a
        add     #>$000004,a
        move    b1,x0
        add     x0,a
        move    a1,x:(r7+$3e)
; the first call starts the steps, the wet's level and voice 2's delay on their targets; later the steps move a
; quarter of the way a call (about 4 ms) and the level a 16th
        move    x:(r7+$22),a
        tst     a
        bne     pbs1
        move    x:(r7+$4b),x0
        move    x0,x:(r7+$42)
        move    x:(r7+$5b),x0
        move    x0,x:(r7+$52)
        move    x:(r7+$1f),x0
        move    x0,x:(r7+$11)
        move    x:(r7+$3e),x0
        move    x0,x:(r7+$5c)
        bra     pbs2
pbs1:
        move    x:(r7+$42),a
        move    x:(r7+$4b),b
        sub     a,b
        move    b,x0
        move    #>$200000,y1
        mac     x0,y1,a
        move    a,x:(r7+$42)
        move    x:(r7+$52),a
        move    x:(r7+$5b),b
        sub     a,b
        move    b,x0
        move    #>$200000,y1
        mac     x0,y1,a
        move    a,x:(r7+$52)
        move    x:(r7+$1f),a
        move    x:(r7+$11),x0
        sub     x0,a
        asr     #4,a,a
        add     x0,a
        move    a,x:(r7+$11)
pbs2:
; the runs' steps: a 16th of the way a sample; the cut's step of 0 (under 16 LSB away) lands it on its target
        move    x:(r7+$1d),x0
        move    x:(r7+$11),y1
        mpy     x0,y1,a
        move    a,x:(r7+$1d)
        move    x:(r7+$1d),a
        move    x:(r7+$0f),x0
        sub     x0,a
        asr     #4,a,a
        move    a1,x:(r7+$10)
        move    x:(r7+$1e),a
        move    x:(r7+$06),x0
        sub     x0,a
        asr     #4,a,a
        move    a1,x0
        move    x0,x:(r7+$07)
        move    x0,b
        tst     b
        bne     pbr2
        move    x:(r7+$1e),x0
        move    x0,x:(r7+$06)
pbr2:
; voice 1's delay base: DMIN + K (voice 2's slides to its target a sample a sample in the loop)
        move    x:(r7+$38),a
        add     #>$000004,a
        move    a1,x:(r7+$4c)
; the splice: each voice's silent head tries one more offset (or the window changes); not on the first call,
; nor on one that took a trig ($22 2: it did the draw instead)
        move    x:(r7+$22),a
        cmp     #>$000001,a
        bne     pbsy
        move    r7,r1
        move    #>$40,n1
        move    #>$10,n3
        move    (r1)+n1
        move    #>$10,n1
        move    #>$10,n5
        bsr     pbss
        move    (r1)+n1
        bsr     pbss
        move    (r1)-n1
pbsy:
        move    #>$1,x0
        move    x0,x:(r7+$22)
        bsr     pbpp
; The sample loop
pblp:
        move    #>$1,n0
        move    #>$2,n5
        do      n7,>pbsl
        move    x:(r7+$0f),a
        move    x:(r7+$10),x0
        add     x0,a
        move    a,x:(r7+$0f)
        move    x:(r7+$06),a
        move    x:(r7+$07),x0
        add     x0,a
        move    a,x:(r7+$06)
; the frame; the call's input OR'd (nonzero: something came in)
        move    x:(r0),x1
        move    x:(r0+n0),y0
        move    x1,x:(r7+$28)
        move    y0,x:(r7+$29)
        move    x:(r7+$18),a
        or      x1,a
        or      y0,a
        move    a1,x:(r7+$18)
; the two voices (each returns b = L, a = R)
        move    x:(r7+$40),a
        move    x:(r7+$4d),x0
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$40)
        move    a1,b
        sub     #>$400000,b
        abs     b
        move    x:(r7+$3f),a
        sub     b,a
        move    a,x0
        clr     b
        move    x:(r7+$0b),y1
        mpy     x0,y1,a
        asl     #7,a,a
        tlt     b,a
        move    a,x:(r7+$2e)
        move    x:(r7+$40),x0
; head A: mpy by L puts the whole frames in a1 and twice the fraction in a0
        move    x:(r7+$41),y1
        mpy     x0,y1,a
        move    a0,b
        lsr     b
        move    b1,y1
        move    a1,x1
        move    x:(r7+$02),b
        add     x1,b
        move    x:(r7+$4a),x0
        add     x0,b
        tfr     b,a
        sub     #>7680,a
        tge     a,b
        asl     b
        move    x:(r7+$00),x0
        add     x0,b
        move    b1,r5
        move    y:(r5)+n5,a
        move    y:(r5)-,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,y0
        move    y:(r5)+n5,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,x0
        move    y1,b
        move    x:(r7+$2e),y1
        mpy     x0,y1,a
        move    a,x:(r7+$31)
        move    y0,x0
        mpy     x0,y1,a
        move    a,x:(r7+$30)
; head B
        move    b,y1
        move    x:(r7+$4e),a
        eor     x1,a
        move    x:(r7+$02),x0
        add     x0,a
        move    x:(r7+$62),x0
        add     x0,a
        tfr     a,b
        sub     #>7680,b
        tge     b,a
        asl     a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,r5
        move    y:(r5)+n5,a
        move    y:(r5)-,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,y0
        move    y:(r5)+n5,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    #>$7fffff,b
        move    x:(r7+$2e),x0
        sub     x0,b
        move    b,y1
        move    a,x0
        move    x:(r7+$31),a
        mac     x0,y1,a
        move    y0,x0
        move    x:(r7+$30),b
        mac     x0,y1,b
        move    b,x:(r7+$2a)
        move    a,x:(r7+$2b)
; voice 2's delay slides a sample a sample toward its target; + the write frame, its heads' base
        move    x:(r7+$5c),b
        move    x:(r7+$3e),x0
        clr     a
        move    #>$1,y0
        move    #>$ffffff,y1
        cmp     x0,b
        tlt     y0,a
        tgt     y1,a
        add     a,b
        move    b1,x:(r7+$5c)
        move    x:(r7+$02),x0
        add     x0,b
        move    b1,x:(r7+$5a)
        move    x:(r7+$50),a
        move    x:(r7+$5d),x0
        add     x0,a
        and     #>$7fffff,a
        move    a1,x:(r7+$50)
        move    a1,b
        sub     #>$400000,b
        abs     b
        move    x:(r7+$3f),a
        sub     b,a
        move    a,x0
        clr     b
        move    x:(r7+$0b),y1
        mpy     x0,y1,a
        asl     #7,a,a
        tlt     b,a
        move    a,x:(r7+$2e)
        move    x:(r7+$50),x0
; head A: mpy by L puts the whole frames in a1 and twice the fraction in a0
        move    x:(r7+$51),y1
        mpy     x0,y1,a
        move    a0,b
        lsr     b
        move    b1,y1
        move    a1,x1
        move    x:(r7+$5a),b
        add     x1,b
        move    x:(r7+$53),x0
        add     x0,b
        tfr     b,a
        sub     #>7680,a
        tge     a,b
        asl     b
        move    x:(r7+$00),x0
        add     x0,b
        move    b1,r5
        move    y:(r5)+n5,a
        move    y:(r5)-,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,y0
        move    y:(r5)+n5,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,x0
        move    y1,b
        move    x:(r7+$2e),y1
        mpy     x0,y1,a
        move    a,x:(r7+$31)
        move    y0,x0
        mpy     x0,y1,a
        move    a,x:(r7+$30)
; head B
        move    b,y1
        move    x:(r7+$5e),a
        eor     x1,a
        move    x:(r7+$5a),x0
        add     x0,a
        move    x:(r7+$54),x0
        add     x0,a
        tfr     a,b
        sub     #>7680,b
        tge     b,a
        asl     a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,r5
        move    y:(r5)+n5,a
        move    y:(r5)-,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,y0
        move    y:(r5)+n5,a
        move    y:(r5),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    #>$7fffff,b
        move    x:(r7+$2e),x0
        sub     x0,b
        move    b,y1
        move    a,x0
        move    x:(r7+$31),a
        mac     x0,y1,a
        move    y0,x0
        move    x:(r7+$30),b
        mac     x0,y1,b
; the wet: voice 1 + voice 2 x VOC2 x WIDE ($14, a call), WIDE's gains; voice 2 straight from b and a
        move    a,x1
        move    b,x0
        move    x:(r7+$14),y1
        move    x:(r7+$2a),b
        mac     x0,y1,b
        move    b,x:(r7+$2a)
        move    x:(r7+$2b),x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        move    x1,x0
        move    x:(r7+$13),y1
        mac     x0,y1,a
        move    a,x:(r7+$2b)
; TONE: t += k (w - t)
        move    x:(r7+$0d),a
        move    x:(r7+$2a),b
        sub     a,b
        move    b,x0
        move    x:(r7+$0c),y1
        mac     x0,y1,a
        move    a,x:(r7+$0d)
        move    x:(r7+$0e),a
        move    x:(r7+$2b),b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,x:(r7+$0e)
        move    x:(r7+$0d),a
        abs     a
        move    x:(r7+$19),b
        cmp     a,b
        tlt     a,b
        move    x:(r7+$0e),a
        abs     a
        cmp     a,b
        tlt     a,b
        move    b,x:(r7+$19)
; the ring: the input x its gain (1/2, less as it freezes) + the wet x the feedback at the write frame; frames
; 0-31 also into the guard
        move    x:(r7+$02),a
        asl     a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,r5
        add     #>15360,a
        move    x:(r7+$37),b
        cmp     a,b
        tgt     a,b
        move    b1,r4
        move    x:(r7+$28),x0
        move    x:(r7+$24),y1
        mpy     x0,y1,a
        move    x:(r7+$0d),x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    a,y:(r5)+
        move    a,y:(r4)+
        move    x:(r7+$0e),x0
        mpy     x0,y1,a
        move    x:(r7+$29),x0
        move    x:(r7+$24),y1
        mac     x0,y1,a
        move    a,y:(r5)
        move    a,y:(r4)
        move    x:(r7+$02),a
        sub     #>$000001,a
        move    #>7679,x0
        tlt     x0,a
        move    a1,x:(r7+$02)
; MIX: the wet (x2, two macs) x D x the wet's level ($0f) + the dry + the dry x (K - 1) ($06)
        move    x:(r7+$0f),y1
        move    x:(r7+$0f),x1
        move    x:(r7+$06),y0
        move    x:(r7+$0d),x0
        mpy     x0,y1,a
        mac     x0,y1,a
        move    x:(r7+$28),x0
        add     x0,a
        move    y0,y1
        mac     x0,y1,a
        move    a,x:(r0)+
        move    x:(r7+$29),x0
        mpy     x0,y1,a
        add     x0,a
        move    x:(r7+$0e),x0
        move    x1,y1
        mac     x0,y1,a
        mac     x0,y1,a
        move    a,x:(r0)+
pbsl:
        nop
        rts
; The splice for the voice at r1: a head wrapping starts its search from offset 0; while it stays silent each call
; tries more offsets, each scored by four words 8 frames apart against the playing head, and keeps the best
pbss:
        move    x:(r1),a
        move    a1,x:(r7+$28)
        add     #>$400000,a
        and     #>$7fffff,a
        move    a1,x:(r7+$29)
        move    x:(r1+5),x0
        move    x:(r7+$28),a
        sub     x0,a
        abs     a
        cmp     #>$400000,a
        ble     pbsa
        move    #>$1,b
        bra     pbsb
pbsa:
        move    x:(r1+5),a
        add     #>$400000,a
        and     #>$7fffff,a
        move    a1,x0
        move    x:(r7+$29),a
        sub     x0,a
        abs     a
        cmp     #>$400000,a
        ble     pbsc
        move    #>$2,b
pbsb:
        move    b1,x:(r1+6)
        clr     a
        move    a1,x:(r1+7)
        move    #>$7fffff,x0
        move    x0,x:(r1+9)
        cmp     #>$000001,b
        bne     pbsj
        move    a1,x:(r1+3)
        bra     pbsc
pbsj:
        move    a1,x:(r1+4)
pbsc:
        move    x:(r7+$28),x0
        move    x0,x:(r1+5)
; the window: toward the one the pitch asks for, while one head plays alone
        move    x:(r1+15),a
        move    x:(r1+1),x0
        cmp     x0,a
        beq     pbwz
        move    x:(r7+$28),a
        sub     #>$400000,a
        abs     a
        move    x:(r7+$3a),x0
        move    #>$1,b
        move    x:(r7+$28),y0
        cmp     x0,a
        ble     pbw1
        add     x0,a
        sub     #>$400000,a
        tst     a
        blt     pbwz
        move    #>$2,b
        move    x:(r7+$29),y0
pbw1:
        move    b1,x:(r7+$2a)
        move    y0,x:(r7+$2b)
        cmp     #>$000001,b
        move    x:(r1+3),a
        move    x:(r1+4),x0
        tne     x0,a
        move    a1,x:(r7+$2c)
        abs     a
        move    x:(r7+$38),x0
        cmp     x0,a
        bgt     pbwz
        move    x:(r1+15),a
        move    x:(r1+1),x0
        cmp     x0,a
        ble     pbw2
        move    x:(r7+$2b),a
        move    x:(r7+$3b),x0
        cmp     x0,a
        bgt     pbwz
; double: the low bits (under 2^23 / L) halved
pbw3:
        move    #>$1,x0
        move    x0,x:(r7+$31)
        move    x:(r1+$20),a
        asr     #2,a,a
        sub     #>$000001,a
        move    a1,x0
        move    x:(r7+$28),a
        and     x0,a
        move    a1,y0
        move    x:(r7+$28),b
        sub     y0,b
        lsr     a
        move    a1,x0
        add     x0,b
        move    x:(r1+1),a
        asl     a
        bra     pbw4
; halve: the low bits (under 2^24 / L) doubled
pbw2:
        clr     a
        move    a,x:(r7+$31)
        move    x:(r1+$20),a
        asr     a
        sub     #>$000001,a
        move    a1,x0
        move    x:(r7+$28),a
        and     x0,a
        move    a1,y0
        move    x:(r7+$28),b
        sub     y0,b
        move    x:(r7+$28),a
        asl     a
        and     x0,a
        move    a1,x0
        add     x0,b
        move    x:(r1+1),a
        asr     a
; the playing head's offset takes whole - whole' (B's wholes are A's xor half the window)
pbw4:
        move    a1,x:(r7+$2e)
        move    b1,x:(r7+$2d)
        move    x:(r7+$28),x0
        move    x:(r1+1),y1
        mpy     x0,y1,a
        move    a1,x1
        move    x:(r7+$2d),x0
        move    x:(r7+$2e),y1
        mpy     x0,y1,b
        move    b1,y0
        move    x:(r7+$2a),a
        cmp     #>$000002,a
        bne     pbw5
        move    x:(r1+14),a
        eor     x1,a
        move    a1,x1
        move    x:(r7+$2e),a
        lsr     a
        move    y0,x0
        eor     x0,a
        move    a1,y0
pbw5:
        move    x:(r7+$2c),a
        add     x1,a
        sub     y0,a
        move    a1,x1
        clr     b
        move    x:(r7+$2a),a
        cmp     #>$000001,a
        beq     pbw6
        move    x1,x:(r1+4)
        move    b1,x:(r1+3)
        move    #>$1,x0
        bra     pbw7
pbw6:
        move    x1,x:(r1+3)
        move    b1,x:(r1+4)
        move    #>$2,x0
pbw7:
        move    x0,x:(r1+6)
        move    b1,x:(r1+7)
        move    #>$7fffff,x0
        move    x0,x:(r1+9)
        move    x:(r7+$2d),x0
        move    x0,x:(r1)
        move    x0,x:(r1+5)
        move    x0,x:(r7+$28)
        move    x0,a
        add     #>$400000,a
        and     #>$7fffff,a
        move    a1,x:(r7+$29)
        move    x:(r7+$2e),a
        move    a1,x:(r1+1)
        asr     a
        move    a1,x:(r1+14)
        move    x:(r1+$20),a
        move    x:(r7+$31),b
        tst     b
        beq     pbw8
        asr     a
        bra     pbw9
pbw8:
        asl     a
pbw9:
        move    a1,x:(r1+$20)
        bra     pbsz
pbwz:
; still silent? A while |pa - 1/2| >= 1/2 - C, B while 1/2 - |pa - 1/2| >= 1/2 - C ($3f holds 1/2 - C)
        move    x:(r1+6),b
        tst     b
        beq     pbsz
        move    x:(r7+$28),a
        sub     #>$400000,a
        abs     a
        cmp     #>$000001,b
        beq     pbsk
        neg     a
        add     #>$400000,a
pbsk:
        move    x:(r7+$3f),x0
        cmp     x0,a
        bge     pbsd
        clr     a
        move    a,x:(r1+6)
        bra     pbsz
pbsd:
; me and the other head's phases, the other's offset; the playing head's word and the base of the candidates
        move    x:(r7+$28),x0
        move    x:(r7+$29),x1
        move    x:(r1+3),y0
        move    x:(r1+4),y1
        move    x:(r1+6),b
        cmp     #>$000001,b
        move    x1,a
        teq     x0,a
        move    a1,x:(r7+$2d)
        move    x0,b
        teq     x1,b
        move    y0,a
        teq     y1,a
        move    a1,x:(r7+$2f)
        move    x:(r7+$02),a
        move    x:(r1+12),x0
        add     x0,a
        move    a1,x:(r7+$30)
        move    b1,x0
        move    x:(r1+1),y1
        mpy     x0,y1,a
        move    a1,x0
        move    x:(r7+$30),a
        add     x0,a
        move    x:(r7+$2f),x0
        add     x0,a
        tfr     a,b
        sub     #>7680,b
        tge     b,a
        asl     a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,x:(r7+$31)
        move    x:(r7+$2d),x0
        mpy     x0,y1,a
        move    a1,x0
        move    x:(r7+$30),a
        add     x0,a
        move    a1,x:(r7+$32)
        move    x:(r1+7),a
        move    x:(r7+$38),x0
        cmp     x0,a
        ble     pbsg
        clr     a
        move    a,x:(r1+6)
        bra     pbsn
pbsg:
        move    x:(r7+$32),b
        move    x:(r1+7),x0
        add     x0,b
        tfr     b,a
        sub     #>7680,a
        tge     a,b
        asl     b
        move    x:(r7+$00),x0
        add     x0,b
        move    b1,r3
        move    x:(r7+$31),r5
        clr     b
        move    y:(r5)+n5,a
        move    y:(r3)+n3,x0
        sub     x0,a
        abs     a
        add     a,b
        move    y:(r5)+n5,a
        move    y:(r3)+n3,x0
        sub     x0,a
        abs     a
        add     a,b
        move    y:(r5)+n5,a
        move    y:(r3)+n3,x0
        sub     x0,a
        abs     a
        add     a,b
        move    y:(r5)+n5,a
        move    y:(r3)+n3,x0
        sub     x0,a
        abs     a
        add     a,b
        move    b,x0
        move    x:(r1+9),a
        cmp     x0,a
        ble     pbsh
        move    x0,x:(r1+9)
        move    x:(r1+7),x0
        move    x0,x:(r1+8)
        move    x:(r1+6),a
        cmp     #>$000001,a
        bne     pbsi
        move    x0,x:(r1+3)
        bra     pbsh
pbsi:
        move    x0,x:(r1+4)
pbsh:
        move    x:(r7+$39),x0
        move    x:(r1+7),a
        neg     a
        tfr     a,b
        add     x0,b
        tst     a
        tge     b,a
        move    a1,x:(r1+7)
pbsn:
pbsz:
        rts
; one voice's drift, pitch, window and step target (r1 the voice, a the drift's phase, $1b the depth, $1e PTCH or INTV)
pbvp:
        move    a1,x1
        abs     a
        move    #>$7fffff,b
        sub     a,b
        move    b,y1
        move    x1,x0
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    #>$333333,y1
        mpy     x0,y1,a
        add     #>$4ccccd,a
        move    a,y1
        move    x:(r7+$1b),x0
        mpy     x0,y1,a
        move    a,x:(r7+$1d)
        move    x:(r7+$1e),x0
        move    #>$555555,y1
        mpy     x0,y1,a
        asl     #3,a,a
        sub     #>$400000,a
        move    x:(r7+$1a),x0
        add     x0,a
        move    x:(r7+$1d),x0
        add     x0,a
        move    a,x1
; s = (1 - 2^x) / 2 from x1 = x / 2: by halves, h = 0.5 x 2^(2 yh) from the polynomial; then s / 2
        clr     b
        move    x1,a
        tst     a
        move    #>$400000,x0
        tge     x0,b
        move    b1,x:(r7+$1c)
        sub     b,a
        move    a,y1
        move    #>$070375,x0
        move    #>$1b482c,b
        mac     x0,y1,b
        move    b,x0
        move    #>$3d50d3,b
        mac     x0,y1,b
        move    b,x0
        move    #>$58b6e1,b
        mac     x0,y1,b
        move    b,x0
        move    #>$400008,b
        mac     x0,y1,b
        move    b,x0
        move    x:(r7+$1c),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    a,y1
        move    #>$400000,a
        sub     x0,a
        sub     y1,a
        asr     a
        move    a,x:(r1+$21)
; the window the pitch asks for: up from +6.5, long under 1.5 either way and from -6.5 down, else the middle
        move    x:(r7+$0a),b
        move    x1,a
        move    x:(r7+$23),y0
        cmp     #>$22aaab,a
        tge     y0,b
        move    x:(r7+$09),y0
        cmp     #>$dd5555,a
        tle     y0,b
        abs     a
        cmp     #>$080000,a
        tlt     y0,b
        move    b1,x:(r1+15)
        rts
; JUMP's sets as q/4: entry a of the zone x1 picks, into b
pbch:
        move    x1,b
        cmp     #>$2b0000,b
        blt     pbh0
        cmp     #>$560000,b
        blt     pbh1
        move    #>$260dfc,b
        move    #>$2ab702,x0
        cmp     #>$000001,a
        teq     x0,b
        move    #>$2ff222,x0
        cmp     #>$000002,a
        teq     x0,b
        move    #>$39047c,x0
        cmp     #>$000003,a
        teq     x0,b
        move    #>$1306fe,x0
        cmp     #>$000004,a
        teq     x0,b
        move    #>$155b81,x0
        cmp     #>$000005,a
        teq     x0,b
        move    #>$17f911,x0
        cmp     #>$000006,a
        teq     x0,b
        move    #>$1c823e,x0
        cmp     #>$000007,a
        teq     x0,b
        rts
pbh1:
        move    #>$2ff222,b
        move    #>$400000,x0
        cmp     #>$000001,a
        teq     x0,b
        move    #>$5fe443,x0
        cmp     #>$000002,a
        teq     x0,b
        move    #>$7fffff,x0
        cmp     #>$000003,a
        teq     x0,b
        move    #>$17f911,x0
        cmp     #>$000004,a
        teq     x0,b
        move    #>$100000,x0
        cmp     #>$000005,a
        teq     x0,b
        move    #>$0bfc88,x0
        cmp     #>$000006,a
        teq     x0,b
        move    #>$080000,x0
        cmp     #>$000007,a
        teq     x0,b
        rts
pbh0:
        move    #>$400000,b
        move    #>$400000,x0
        cmp     #>$000001,a
        teq     x0,b
        move    #>$400000,x0
        cmp     #>$000002,a
        teq     x0,b
        move    #>$7fffff,x0
        cmp     #>$000003,a
        teq     x0,b
        move    #>$100000,x0
        cmp     #>$000004,a
        teq     x0,b
        move    #>$100000,x0
        cmp     #>$000005,a
        teq     x0,b
        move    #>$100000,x0
        cmp     #>$000006,a
        teq     x0,b
        move    #>$080000,x0
        cmp     #>$000007,a
        teq     x0,b
        rts
; The mode asked for ($27): the crossfade, K, the search's step, the window's limits and the three windows; both
; voices on the mode's middle window; offsets and searches clear
pbmd:
        move    x:(r7+$27),a
        move    a1,x:(r7+$20)
        clr     b
        move    b,x:(r7+$43)
        move    b,x:(r7+$44)
        move    b,x:(r7+$46)
        move    b,x:(r7+$53)
        move    b,x:(r7+$54)
        move    b,x:(r7+$56)
        move    #>$010000,x0
        cmp     x0,a
        beq     pbd1
        move    #>$020000,x0
        cmp     x0,a
        beq     pbd2
        move    #>$100000,x0
        move    x0,x:(r7+$0b)
        move    #>$000100,x0
        move    x0,x:(r7+$38)
        move    #>$000010,x0
        move    x0,x:(r7+$39)
        move    #>$240000,x0
        move    x0,x:(r7+$3f)
        move    #>$1a0000,x0
        move    x0,x:(r7+$3a)
        move    #>$380000,x0
        move    x0,x:(r7+$3b)
        move    #>$000800,x0
        move    x0,x:(r7+$09)
        move    #>$000800,x0
        move    x0,x:(r7+$0a)
        move    #>$000400,x0
        move    x0,x:(r7+$23)
        move    #>$000800,x0
        move    x0,x:(r7+$41)
        move    #>$000800,x0
        move    x0,x:(r7+$51)
        move    #>$000400,x0
        move    x0,x:(r7+$4e)
        move    #>$000400,x0
        move    x0,x:(r7+$5e)
        move    #>$004000,x0
        move    x0,x:(r7+$60)
        move    #>$004000,x0
        move    x0,x:(r7+$70)
        move    #>$2e0000,x0
        move    x0,x:(r7+$40)
        move    #>$2e0000,x0
        move    x0,x:(r7+$45)
        move    #>$2e0000,x0
        move    x0,x:(r7+$50)
        move    #>$2e0000,x0
        move    x0,x:(r7+$55)
        move    #>$000800,x0
        move    x0,x:(r7+$4f)
        move    #>$000800,x0
        move    x0,x:(r7+$5f)
        bra     pbd9
pbd1:
        move    #>$100000,x0
        move    x0,x:(r7+$0b)
        move    #>$000080,x0
        move    x0,x:(r7+$38)
        move    #>$000010,x0
        move    x0,x:(r7+$39)
        move    #>$240000,x0
        move    x0,x:(r7+$3f)
        move    #>$1a0000,x0
        move    x0,x:(r7+$3a)
        move    #>$380000,x0
        move    x0,x:(r7+$3b)
        move    #>$000800,x0
        move    x0,x:(r7+$09)
        move    #>$000400,x0
        move    x0,x:(r7+$0a)
        move    #>$000200,x0
        move    x0,x:(r7+$23)
        move    #>$000400,x0
        move    x0,x:(r7+$41)
        move    #>$000400,x0
        move    x0,x:(r7+$51)
        move    #>$000200,x0
        move    x0,x:(r7+$4e)
        move    #>$000200,x0
        move    x0,x:(r7+$5e)
        move    #>$008000,x0
        move    x0,x:(r7+$60)
        move    #>$008000,x0
        move    x0,x:(r7+$70)
        move    #>$2e0000,x0
        move    x0,x:(r7+$40)
        move    #>$2e0000,x0
        move    x0,x:(r7+$45)
        move    #>$2e0000,x0
        move    x0,x:(r7+$50)
        move    #>$2e0000,x0
        move    x0,x:(r7+$55)
        move    #>$000400,x0
        move    x0,x:(r7+$4f)
        move    #>$000400,x0
        move    x0,x:(r7+$5f)
        bra     pbd9
pbd2:
        move    #>$7fffff,x0
        move    x0,x:(r7+$0b)
        move    #>$000080,x0
        move    x0,x:(r7+$38)
        move    #>$000008,x0
        move    x0,x:(r7+$39)
        move    #>$208000,x0
        move    x0,x:(r7+$3f)
        move    #>$1d8000,x0
        move    x0,x:(r7+$3a)
        move    #>$3f0000,x0
        move    x0,x:(r7+$3b)
        move    #>$000400,x0
        move    x0,x:(r7+$09)
        move    #>$000200,x0
        move    x0,x:(r7+$0a)
        move    #>$000200,x0
        move    x0,x:(r7+$23)
        move    #>$000200,x0
        move    x0,x:(r7+$41)
        move    #>$000200,x0
        move    x0,x:(r7+$51)
        move    #>$000100,x0
        move    x0,x:(r7+$4e)
        move    #>$000100,x0
        move    x0,x:(r7+$5e)
        move    #>$010000,x0
        move    x0,x:(r7+$60)
        move    #>$010000,x0
        move    x0,x:(r7+$70)
        move    #>$2e0000,x0
        move    x0,x:(r7+$40)
        move    #>$2e0000,x0
        move    x0,x:(r7+$45)
        move    #>$2e0000,x0
        move    x0,x:(r7+$50)
        move    #>$2e0000,x0
        move    x0,x:(r7+$55)
        move    #>$000200,x0
        move    x0,x:(r7+$4f)
        move    #>$000200,x0
        move    x0,x:(r7+$5f)
pbd9:
; each voice's phase step x Lr and voice 1's heads' bases, for the loop (falls through from pbmd)
pbpp:
        move    x:(r7+$60),y1
        clr     a
        move    #>$800000,a0
        move    x:(r7+$42),x0
        mac     x0,y1,a
        move    a1,x:(r7+$4d)
        move    x:(r7+$70),y1
        clr     a
        move    #>$800000,a0
        move    x:(r7+$52),x0
        mac     x0,y1,a
        move    a1,x:(r7+$5d)
        move    x:(r7+$4c),a
        move    x:(r7+$4c),b
        move    x:(r7+$43),x0
        add     x0,a
        move    x:(r7+$44),x0
        add     x0,b
        move    a1,x:(r7+$4a)
        move    b1,x:(r7+$62)
        rts
pbzz:
        rts
