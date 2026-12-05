; PITCHBOX -- an original pitch shifter and harmonizer for FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE). Written by gen_engine.py from reference.py.
;
; The track goes, at half scale, into a stereo ring in the FX2 slot's buffer
; (frames of L and R, 4096 of them, then a guard frame); on an FX1-sized slot (base
; under $4000) the frames pass dry. Each of two voices reads the ring with two
; heads half a window apart: the voice's phase p moves (1 - ratio) / L a
; sample, a head reads at a delay of 4 + p L samples (linearly
; interpolated), and the heads crossfade by S (triangle - 1/2) + 1/2, limited,
; so one head plays alone except near its wrap. MODE sets L and S: SMTH
; 2048/8, TIGHT 1024/8, GRIT 512/64 (a hard switch).
; The ratio is 2^x, x = (PTCH or INTV) + FINE +- DTUN in octaves, from a
; 4th-order polynomial once a call; the phase step glides to it at GLID's
; rate. Voice 2 is scaled by VOC2; WIDE turns voice 1 left and voice 2 right.
; The wet sum passes TONE's one-pole low-pass, is fed back into the ring at
; FDBK (at most 0.85) and blended with the dry track by MIX (127 wet alone).
; A MODE change fades the wet out, swaps the window once nearly silent, and
; fades it back. A call after a silent one whose wet stayed faint clears the
; feedback and TONE's states, so a tail ends in exact silence.
;
; Knobs (value<<16): PTCH r6+0 (0-24: -12..+12), FINE r6+1, INTV r6+2 (0-24),
; VOC2 r6+3, FDBK r6+4, MIX r6+5; MODE slot 6 (r6+$c bits 16-23), TONE slot 7
; (bits 8-15), WIDE slot 8 (r6+$d bits 16-23), GLID slot 9 (bits 8-15), DTUN
; slot 10 (r6+$e bits 16-23).
;
; State (X, offsets from r7; init clears $00..$37): see reference.py. Every
; product is the signed mpy/mac x0,y1 form; labels are pb and two characters.
; CYCLES_FORWARD_BRANCHES
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #$38,>pbi0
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
        move    #>8192,x0
        add     x0,a
        move    a1,x:(r7+$36)
        move    #>$2,x0
        add     x0,a
        move    a1,x:(r7+$37)
        tst     b
        beq     pbi2
        move    x:(r7+$00),r4
        clr     a
        move    #>8196,x0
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
        move    #>$020000,x0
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
        move    #>$001000,x0
        cmp     x0,a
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
; Each voice's pitch in units of 2400 cents (x / 2) and its phase step's target
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$400000,a
        move    x0,b
        sub     a,b
        move    b,x0
        move    #>$055555,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1a)
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$01999a,y1
        mpy     x0,y1,a
        move    a,x:(r7+$1b)
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$555555,y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    #>$400000,x0
        sub     x0,a
        move    x:(r7+$1a),x0
        add     x0,a
        move    x:(r7+$1b),x0
        add     x0,a
        move    a,x1
        bsr     pbsw
        move    a,x:(r7+$23)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$555555,y1
        mpy     x0,y1,a
        asl     #3,a,a
        move    #>$400000,x0
        sub     x0,a
        move    x:(r7+$1a),x0
        add     x0,a
        move    x:(r7+$1b),x0
        sub     x0,a
        move    a,x1
        bsr     pbsw
        move    a,x:(r7+$24)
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
        move    #>$000040,x0
        cmp     x0,a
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
; FDBK x 0.85, none when quiet; TONE's k = k0 + kd t^2; WIDE's gains
        move    x:(r6+$4),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$6ccccd,y1
        mpy     x0,y1,a
        move    x:(r7+$26),b
        tst     b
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
        move    #>$10ff50,x0
        add     x0,a
        move    a,x:(r7+$0c)
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$7fffff,a
        sub     x0,a
        move    a,x:(r7+$16)
        move    a,x:(r7+$17)
; targets: MIX (127 and above whole), the wet's level (none while a change is pending); VOC2 a call
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,x0
        cmp     x0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$1d)
        move    #>$7fffff,a
        move    x:(r7+$21),b
        tst     b
        move    #>0,y0
        tne     y0,a
        move    a1,x:(r7+$1e)
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$13)
; the first call starts every run on its target; later the steps glide at GLID's rate
        move    x:(r7+$22),a
        tst     a
        bne     pbs1
        move    x:(r7+$23),x0
        move    x0,x:(r7+$05)
        move    x:(r7+$24),x0
        move    x0,x:(r7+$08)
        move    x:(r7+$1d),x0
        move    x0,x:(r7+$0f)
        move    x:(r7+$1e),x0
        move    x0,x:(r7+$11)
        move    #>$1,x0
        move    x0,x:(r7+$22)
        bra     pbs2
pbs1:
        move    x:(r7+$05),a
        move    x:(r7+$23),b
        sub     a,b
        move    b,x0
        move    x:(r7+$25),y1
        mac     x0,y1,a
        move    a,x:(r7+$05)
        move    x:(r7+$08),a
        move    x:(r7+$24),b
        sub     a,b
        move    b,x0
        move    x:(r7+$25),y1
        mac     x0,y1,a
        move    a,x:(r7+$08)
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
; The sample loop
        move    #>$1,n0
        do      n7,>pbsl
        move    x:(r7+$0f),a
        move    x:(r7+$10),x0
        add     x0,a
        move    a,x:(r7+$0f)
        move    x:(r7+$11),a
        move    x:(r7+$12),x0
        add     x0,a
        move    a,x:(r7+$11)
; the frame; the call's input OR'd (nonzero: something came in); the write frame + DMIN
        move    x:(r0),x1
        move    x:(r0+n0),y0
        move    x1,x:(r7+$28)
        move    y0,x:(r7+$29)
        move    x:(r7+$18),a
        or      x1,a
        or      y0,a
        move    a1,x:(r7+$18)
        move    x:(r7+$02),a
        move    #>4,x0
        add     x0,a
        move    a1,x:(r7+$35)
; the two voices (each returns b = L, a = R)
        lua     (r7+$03),r1
        bsr     pbvc
        move    b,x:(r7+$2a)
        move    a,x:(r7+$2b)
        lua     (r7+$06),r1
        bsr     pbvc
        move    b,x:(r7+$2c)
        move    a,x:(r7+$2d)
; the wet: voice 1 + voice 2 x VOC2, WIDE's gains
        move    x:(r7+$13),x0
        move    x:(r7+$17),y1
        mpy     x0,y1,a
        move    a,y1
        move    x:(r7+$2a),a
        move    x:(r7+$2c),x0
        mac     x0,y1,a
        move    a,x:(r7+$2a)
        move    x:(r7+$2b),x0
        move    x:(r7+$16),y1
        mpy     x0,y1,a
        move    x:(r7+$2d),x0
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
        move    x:(r7+$0c),y1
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
; the ring: half the input + the wet x the feedback, at the write frame; frame 0 also into the guard
        move    x:(r7+$37),b
        move    x:(r7+$02),a
        tst     a
        move    x:(r7+$36),x0
        teq     x0,b
        move    b1,r4
        asl     a
        move    x:(r7+$00),x0
        add     x0,a
        move    a1,r5
        move    x:(r7+$28),a
        asr     a
        move    x:(r7+$0d),x0
        move    x:(r7+$15),y1
        mac     x0,y1,a
        move    a,x1
        move    x1,y:(r5)+
        move    x1,y:(r4)+
        move    x:(r7+$29),a
        asr     a
        move    x:(r7+$0e),x0
        mac     x0,y1,a
        move    a,x1
        move    x1,y:(r5)
        move    x1,y:(r4)
        move    x:(r7+$02),a
        move    #>$1,x0
        sub     x0,a
        move    #>$000fff,x0
        and     x0,a
        move    a1,x:(r7+$02)
; MIX: the wet (x2) x MIX x the wet's level + the dry x (1 - MIX)
        move    x:(r7+$0f),x0
        move    x:(r7+$11),y1
        mpy     x0,y1,a
        move    a,x:(r7+$1f)
        move    #>$7fffff,a
        sub     x0,a
        move    a,y0
        move    x:(r7+$0d),a
        asl     a
        move    a,x0
        move    x:(r7+$1f),y1
        mpy     x0,y1,a
        move    x:(r7+$28),x0
        move    y0,y1
        mac     x0,y1,a
        move    a,x:(r0)+
        move    x:(r7+$0e),a
        asl     a
        move    a,x0
        move    x:(r7+$1f),y1
        mpy     x0,y1,a
        move    x:(r7+$29),x0
        move    y0,y1
        mac     x0,y1,a
        move    a,x:(r0)+
pbsl:
        nop
        rts
; One voice (r1 at its block: phase hi, lo, step): the phase, the crossfade, two heads; out b = L, a = R
pbvc:
        move    x:(r1),a
        move    x:(r1+1),a0
        move    x:(r1+2),x0
        move    x:(r7+$09),y1
        mpy     x0,y1,b
        add     b,a
        and     #>$7fffff,a
        move    a1,x:(r1)
        move    a0,x:(r1+1)
        move    a1,b
        move    #>$400000,x0
        sub     x0,b
        asl     #1,b,b
        abs     b
        move    #>$7fffff,a
        sub     b,a
        move    a,x0
        move    x0,a
        move    #>$400000,y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$0b),y1
        mpy     x0,y1,a
        asl     #6,a,a
        add     y0,a
        move    a,x:(r7+$2e)
        move    #>$7fffff,a
        move    x:(r7+$2e),x0
        sub     x0,a
        move    a,x:(r7+$2f)
        move    x:(r1),x0
        bsr     pbhd
        move    a,x0
        move    x:(r7+$2e),y1
        mpy     x0,y1,a
        move    a,x:(r7+$31)
        move    y0,x0
        mpy     x0,y1,a
        move    a,x:(r7+$30)
        move    x:(r1),a
        move    #>$400000,x0
        add     x0,a
        and     #>$7fffff,a
        move    a1,x0
        bsr     pbhd
        move    a,x0
        move    x:(r7+$2f),y1
        move    x:(r7+$31),a
        mac     x0,y1,a
        move    y0,x0
        move    x:(r7+$30),b
        mac     x0,y1,b
        rts
; One head at phase x0: the frame DMIN + p L back and the older one, four words in a row; out y0 = L, a = R
pbhd:
        move    x:(r7+$0a),y1
        mpy     x0,y1,a
        asr     #11,a,a
        move    a0,b
        lsr     b
        move    b1,y1
        move    x:(r7+$35),b
        move    a1,x0
        add     x0,b
        move    #>$000fff,x0
        and     x0,b
        asl     b
        move    x:(r7+$00),x0
        add     x0,b
        move    b1,r5
        move    y:(r5)+,a
        move    y:(r5)+,x1
        move    y:(r5)+,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a
        move    a,y0
        move    y:(r5),b
        move    x1,a
        sub     a,b
        move    b,x0
        mac     x0,y1,a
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
; The window's constants for the mode asked for ($27): Lr, LQ, SQ
pbmd:
        move    x:(r7+$27),a
        move    a1,x:(r7+$20)
        tst     a
        beq     pbd0
        move    #>$010000,x0
        cmp     x0,a
        beq     pbd1
        move    #>$008000,x0
        move    x0,x:(r7+$09)
        move    #>$100000,x0
        move    x0,x:(r7+$0a)
        move    #>$7fffff,x0
        move    x0,x:(r7+$0b)
        bra     pbd9
pbd0:
        move    #>$002000,x0
        move    x0,x:(r7+$09)
        move    #>$400000,x0
        move    x0,x:(r7+$0a)
        move    #>$100000,x0
        move    x0,x:(r7+$0b)
        bra     pbd9
pbd1:
        move    #>$004000,x0
        move    x0,x:(r7+$09)
        move    #>$200000,x0
        move    x0,x:(r7+$0a)
        move    #>$100000,x0
        move    x0,x:(r7+$0b)
pbd9:
        rts
pbzz:
        rts
