; PITCHBOX -- an original pitch shifter and harmonizer for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes, at half scale, into a stereo ring in the FX2 slot's buffer:
; 7680 frames of L and R, the write frame counting down, then frames 0-31
; again (a guard) and a dummy frame. On an FX1-sized slot (base under $4000)
; the frames pass dry. Each of two voices reads the ring with two heads half a
; window apart: the voice's phase p moves (1 - ratio) / L a sample, a head
; reads at DMIN + K + p L + its offset samples back (interpolated), and the
; heads crossfade by S (triangle - 1/2) + 1/2, limited to 0..1, so one plays
; alone except near the other's wrap. While a head is silent after its wrap,
; each call tries one more offset in -K..K, by four words 8 frames apart,
; against the playing head and keeps the best match: a waveform-matched splice.
; MODE: SMTH 2048/8 (K 256), TIGHT 1024/8 (K 128), GRIT 512/64 (K 128), ARP
; (SMTH's window, voice 1 stepping 0, PTCH, INTV, +12 a sixteenth at the
; tempo, a trig restarting it). The ratio is 2^x from a 4th-order polynomial a
; call; the phase step glides to it at GLID's rate. DTUN detunes the voices
; apart, its depth drifting (voice 1 on a sine, voice 2 a cosine, 0.15 Hz).
; DLY2 delays voice 2 up to 100 ms (sliding a sample a sample). Voice 2 is scaled by VOC2; WIDE
; turns voice 1 left and voice 2 right. The wet passes TONE's one-pole low-
; pass, is fed back into the ring at FDBK (at most 0.85) and blended by MIX.
; A MODE change fades the wet out and swaps once nearly silent. A call after
; a silent one whose wet stayed faint clears the feedback and TONE's states.
;
; Knobs (value<<16): PTCH r6+0 (0-24), FINE r6+1, INTV r6+2 (0-24), VOC2 r6+3,
; FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7 (bits 8-15),
; WIDE slot 8 (r6+$d bits 16-23), GLID slot 9, DTUN slot 10 (r6+$e bits
; 16-23), DLY2 slot 11 (bits 8-15); the tempo word r6+$13, the trig word r6+$12.
;
; State (X, offsets from r7; init clears $00..$5f): see reference.py, except
; what the engine keeps in its own form: $0a L (not L/4096: mpy by it leaves the
; whole frames in a1), $3f 1/2 - C, $23 L/2, $14 VOC2 x WIDE's gain (a call),
; $v+d/$v+e each voice's step x Lr (48 bits), $4a/$4f voice 1's base + head A's
; and B's offsets, $5a voice 2's base + the write frame. Every product is the
; signed mpy/mac x0,y1 form; labels are pb and two characters.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$60,>pbi0
        move    a,x:(r5)+
pbi0:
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
        move    x:(r7+$00),a
        move    #>15360,x0
        add     x0,a
        move    a1,x:(r7+$36)
        move    #>64,x0
        add     x0,a
        move    a1,x:(r7+$37)
        tst     b
        beq     pbi2
        move    x:(r7+$00),r4
        clr     a
        move    #>15426,x0
        do      x0,>pbi1
        move    a,y:(r4)+
pbi1:
        nop
pbi2:
        rts
proc:
        move    x:(r7+$01),a
        tst     a
        beq     pbzz
        move    #>$ffffff,m1
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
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
; ARP: a sixteenth's samples at the tempo (none or under 30 BPM is 120, over 300 is 300); a trig restarts
        move    x:(r6+$13),b
        asr     #8,b,b
        move    b1,x0
        move    x0,b
        cmp     #>$2d0,b
        move    #>$b40,x0
        tlt     x0,b
        move    #>$1c20,x0
        cmp     x0,b
        tgt     x0,b
        move    b1,x0
        move    x:(r7+$33),a
        cmp     x0,a
        beq     pbt9
        move    x0,x:(r7+$33)
        move    #>$000001,a
        move    #>$e47f40,a0
        bsr     pbdi
        move    x0,x:(r7+$3c)
        clr     a
        move    a,x:(r7+$3b)
pbt9:
        move    x:(r6+$12),a
        and     #>$008000,a
        beq     pba1
        move    x:(r6+$12),a
        and     #>$f,a
        move    a1,x0
        move    n7,b
        cmp     x0,b
        ble     pba1
        sub     x0,b
        move    b1,x:(r7+$3b)
        clr     a
        move    a,x:(r7+$3a)
        bra     pba2
pba1:
        move    x:(r7+$3b),a
        move    n7,x0
        add     x0,a
        move    x:(r7+$3c),x0
        cmp     x0,a
        blt     pba3
        sub     x0,a
        move    a1,x:(r7+$3b)
        move    x:(r7+$3a),a
        add     #1,a
        and     #>$3,a
        move    a1,x:(r7+$3a)
        bra     pba2
pba3:
        move    a1,x:(r7+$3b)
pba2:
; a full call (16 frames since the last, or the first) does the rest; a light one only holds the runs and plays
        clr     b
        move    #>$1,y0
        move    x:(r7+$35),a
        move    n7,x0
        add     x0,a
        cmp     #16,a
        tge     y0,b
        move    a1,x:(r7+$35)
        move    x:(r7+$22),a
        tst     a
        teq     y0,b
        move    b1,x:(r7+$34)
        tst     b
        beq     pbfl
        clr     a
        move    a,x:(r7+$35)
pbfl:
        move    n7,x0
        move    #>$00001c,y1
        mpy     x0,y1,a
        move    a0,a
        asr     a
        move    x:(r7+$3d),x0
        add     x0,a
        move    a1,x:(r7+$3d)
        move    x:(r7+$34),b
        tst     b
        bne     pbfu
        clr     a
        move    a,x:(r7+$10)
        move    a,x:(r7+$12)
        bra     pblp
pbfu:
; voice 1's semitone word: PTCH, or in ARP the figure 0, PTCH, INTV, +12
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1d)
        move    x:(r7+$20),a
        cmp     #>$030000,a
        bne     pbp9
        move    x:(r7+$3a),a
        tst     a
        bne     pbp1
        move    #>$0c0000,x0
        move    x0,x:(r7+$1d)
        bra     pbp9
pbp1:
        cmp     #1,a
        beq     pbp9
        cmp     #2,a
        bne     pbp3
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1d)
        bra     pbp9
pbp3:
        move    #>$180000,x0
        move    x0,x:(r7+$1d)
pbp9:
; the drift: DTUN's depth swings 0.2-1.0, voice 1 on a sine, voice 2 a cosine
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$01999a,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1b)
        move    x:(r7+$3d),a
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
        move    a,x:(r7+$2c)
        move    x:(r7+$3d),a
        add     #>$400000,a
        move    a1,x0
        move    x0,a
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
        move    a,x:(r7+$2d)
; Each voice's pitch in units of 2400 cents (x / 2) and its phase step's target
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,b
        sub     #>$400000,b
        move    b,x0
        move    #>$055555,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1a)
        move    x:(r7+$1d),x0
        move    #>$555555,y1
        mpy     x0,y1,a
        asl     #3,a,a
        sub     #>$400000,a
        move    x:(r7+$1a),x0
        add     x0,a
        move    x:(r7+$2c),x0
        add     x0,a
        move    a,x1
        bsr     pbsw
        move    a,x:(r7+$4b)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$555555,y1
        mpy     x0,y1,a
        asl     #3,a,a
        sub     #>$400000,a
        move    x:(r7+$1a),x0
        add     x0,a
        move    x:(r7+$2d),x0
        sub     x0,a
        move    a,x1
        bsr     pbsw
        move    a,x:(r7+$5b)
; GLID: (1 - t)^3 a call, at least 1/4096
        move    x:(r6+$d),a
        and     #>$00ff00,a
        asl     #8,a,a
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,y1
        mpy     x0,y1,a
        move    #>$000800,x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$25)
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
; FDBK x 0.75 x (1 - VOC2 / 2), none when quiet or a MODE change is pending; TONE's k = k0 + kd t^2; WIDE's gains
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
; targets: MIX (127 and above whole), the wet's level (none while a change is pending); VOC2; DLY2 (x 256)
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        cmp     #>$7f0000,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$1d)
        move    #>$7fffff,a
        move    x:(r7+$21),b
        tst     b
        move    #>0,y0
        tne     y0,a
        move    a1,x:(r7+$1e)
        move    x1,x0
        move    x0,x:(r7+$13)
        move    x:(r7+$17),y1
        mpy     x0,y1,a
        move    a,x:(r7+$14)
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
        add     #4,a
        move    b1,x0
        add     x0,a
        move    a1,x:(r7+$3e)
; the first call starts every run on its target; later the steps glide at GLID's rate, DLY2 a 16th a call
        move    x:(r7+$22),a
        tst     a
        bne     pbs1
        move    x:(r7+$4b),x0
        move    x0,x:(r7+$42)
        move    x:(r7+$5b),x0
        move    x0,x:(r7+$52)
        move    x:(r7+$1d),x0
        move    x0,x:(r7+$0f)
        move    x:(r7+$1e),x0
        move    x0,x:(r7+$11)
        move    x:(r7+$3e),x0
        move    x0,x:(r7+$5c)
        move    #>$1,x0
        move    x0,x:(r7+$22)
        bra     pbs2
pbs1:
        move    x:(r7+$42),a
        move    x:(r7+$4b),b
        sub     a,b
        move    b,x0
        move    x:(r7+$25),y1
        mac     x0,y1,a
        move    a,x:(r7+$42)
        move    x:(r7+$52),a
        move    x:(r7+$5b),b
        sub     a,b
        move    b,x0
        move    x:(r7+$25),y1
        mac     x0,y1,a
        move    a,x:(r7+$52)
pbs2:
        move    x:(r7+$1d),a
        move    x:(r7+$0f),x0
        sub     x0,a
        asr     #4,a,a
        move    a,x:(r7+$10)
        move    x:(r7+$1e),a
        move    x:(r7+$11),x0
        sub     x0,a
        asr     #8,a,a
        move    a,x:(r7+$12)
; voice 1's delay base: DMIN + K (voice 2's slides to its target a sample a sample in the loop)
        move    x:(r7+$38),a
        add     #4,a
        move    a1,x:(r7+$4c)
; the splice: each voice's silent head tries one more offset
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
        move    x:(r7+$11),a
        move    x:(r7+$12),x0
        add     x0,a
        move    a,x:(r7+$11)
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
        move    x:(r7+$41),a0
        move    x:(r7+$4d),b
        move    x:(r7+$4e),b0
        add     b,a
        and     #>$7fffff,a
        move    a1,x:(r7+$40)
        move    a0,x:(r7+$41)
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
        move    x:(r7+$0a),y1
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
        move    x:(r7+$23),a
        eor     x1,a
        move    x:(r7+$02),x0
        add     x0,a
        move    x:(r7+$4f),x0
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
        move    x:(r7+$51),a0
        move    x:(r7+$5d),b
        move    x:(r7+$5e),b0
        add     b,a
        and     #>$7fffff,a
        move    a1,x:(r7+$50)
        move    a0,x:(r7+$51)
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
        move    x:(r7+$0a),y1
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
        move    x:(r7+$23),a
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
; the ring: half the input + the wet x the feedback at the write frame; frames 0-31 also into the guard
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
        move    x:(r7+$28),a
        asr     a
        move    x:(r7+$0d),x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    a,y:(r5)+
        move    a,y:(r4)+
        move    x:(r7+$29),a
        asr     a
        move    x:(r7+$0e),x0
        mac     x0,y1,a
        move    a,y:(r5)
        move    a,y:(r4)
        move    x:(r7+$02),a
        sub     #1,a
        move    #>7679,x0
        tlt     x0,a
        move    a1,x:(r7+$02)
; MIX: the wet (x2) x MIX x the wet's level + the dry x (1 - MIX); the right sums its products the other way round
        move    x:(r7+$0f),x0
        move    x:(r7+$11),y1
        mpy     x0,y1,a
        move    a,y1
        move    a,x1
        move    #>$7fffff,a
        sub     x0,a
        move    a,y0
        move    x:(r7+$0d),b
        asl     b
        move    b,x0
        mpy     x0,y1,a
        move    x:(r7+$28),x0
        move    y0,y1
        mac     x0,y1,a
        move    a,x:(r0)+
        move    x:(r7+$29),x0
        mpy     x0,y1,a
        move    x:(r7+$0e),b
        asl     b
        move    b,x0
        move    x1,y1
        mac     x0,y1,a
        move    a,x:(r0)+
pbsl:
        nop
        rts
; The splice for the voice at r1: a head wrapping starts its search; while it stays silent each call tries
; more offsets, each scored by four words 8 frames apart against the playing head, and keeps the best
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
pbsc:
        move    x:(r7+$28),x0
        move    x0,x:(r1+5)
        move    x:(r1+6),a
        tst     a
        beq     pbsz
        move    x:(r7+$28),x1
        move    x1,b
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
        move    a,x0
        move    #>$7fffff,a
        sub     x0,a
        move    x:(r1+6),b
        cmp     #1,b
        teq     x0,a
        tst     a
        beq     pbsd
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
        cmp     #1,b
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
        move    x:(r7+$0a),y1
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
        cmp     #1,a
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
; s = (1 - 2^x) / 2 from x1 = x / 2: by halves, h = 0.5 x 2^(2 yh) from the polynomial; out a
pbsw:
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
        rts
; x0 = floor(a / (2 x0)): a the 48-bit dividend
pbdi:
        andi    #$fe,ccr
        do      #24,>pbdl
        div     x0,a
pbdl:
        move    a0,x0
        rts
; The window's constants for the mode asked for ($27): Lr, LQ, SQ, K, the search's step; offsets and searches clear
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
        move    #>$002000,x0
        move    x0,x:(r7+$09)
        move    #>$000800,x0
        move    x0,x:(r7+$0a)
        move    #>$100000,x0
        move    x0,x:(r7+$0b)
        move    #>$000100,x0
        move    x0,x:(r7+$38)
        move    #>$000010,x0
        move    x0,x:(r7+$39)
        move    #>$240000,x0
        move    x0,x:(r7+$3f)
        move    #>$000400,x0
        move    x0,x:(r7+$23)
        bra     pbd9
pbd1:
        move    #>$004000,x0
        move    x0,x:(r7+$09)
        move    #>$000400,x0
        move    x0,x:(r7+$0a)
        move    #>$100000,x0
        move    x0,x:(r7+$0b)
        move    #>$000080,x0
        move    x0,x:(r7+$38)
        move    #>$000010,x0
        move    x0,x:(r7+$39)
        move    #>$240000,x0
        move    x0,x:(r7+$3f)
        move    #>$000200,x0
        move    x0,x:(r7+$23)
        bra     pbd9
pbd2:
        move    #>$008000,x0
        move    x0,x:(r7+$09)
        move    #>$000200,x0
        move    x0,x:(r7+$0a)
        move    #>$7fffff,x0
        move    x0,x:(r7+$0b)
        move    #>$000080,x0
        move    x0,x:(r7+$38)
        move    #>$000008,x0
        move    x0,x:(r7+$39)
        move    #>$208000,x0
        move    x0,x:(r7+$3f)
        move    #>$000100,x0
        move    x0,x:(r7+$23)
pbd9:
; each voice's phase step x Lr and voice 1's heads' bases, for the loop (falls through from pbmd)
pbpp:
        move    x:(r7+$09),y1
        move    x:(r7+$42),x0
        mpy     x0,y1,a
        move    a1,x:(r7+$4d)
        move    a0,x:(r7+$4e)
        move    x:(r7+$52),x0
        mpy     x0,y1,a
        move    a1,x:(r7+$5d)
        move    a0,x:(r7+$5e)
        move    x:(r7+$4c),a
        move    x:(r7+$4c),b
        move    x:(r7+$43),x0
        add     x0,a
        move    x:(r7+$44),x0
        add     x0,b
        move    a1,x:(r7+$4a)
        move    b1,x:(r7+$4f)
        rts
pbzz:
        rts
