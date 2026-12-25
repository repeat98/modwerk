; Resonator: eight tuned partials, shared by one to four voices. A voice
; rings at a chord note, a scale note or a Colundi frequency; TYPE gives it a
; body (its partials' ratios and levels). A stereo FX1/FX2 insert; no shared
; buffers, all state private to r7.
;
; Each partial is a coupled-form (rotation) resonator: u' = C*u - S*v + G*in,
; v' = S*u + C*v, with C = r cos w and S = r sin w. Its pitch is exactly
; atan2(S, C), so a p-locked pitch or decay jumps without a transient.
; The state is kept in double precision: hi, rounded to 24 bits, and lo,
; the signed 24-bit remainder (the accumulator's a0), so a ten-second tail
; decays to silence instead of sticking in the 24-bit dead band (#2047
; measured that failure on a 24-bit state). A rounded hi reads zero once the
; state is below half an LSB, so the output ends in digital silence.
; The state holds the signal at 1/16 for 24 dB of headroom; the output
; stage restores it and soft-clips the wet signal (x - x^3/3).
;
; Mode m belongs to voice m mod VOIC as its partial m div VOIC. The main
; call of each block (a != 0) retunes one mode, in turn, so a change
; settles within eight blocks (2.9 ms) and the split call before a trig
; (a = 0) costs nothing extra. A voice's note is the root plus its chord
; offset, snapped into SCALE's key, or snapped to the nearest Colundi
; frequency with COLUN on; the partial multiplies it by TYPE's ratio. sin
; and cos come from a Taylor kernel. A note's theta is its top-octave twin's
; (48 bits in the table) shifted down by octaves; decay, input gain and TONE
; interpolate linearly between every fourth value (tables.py).
;
; Input: (L+R)/8 through the TONE one-pole: low-pass below 64, flat at 64,
; high-pass above. Output: modes 0 and 1 centre, 2/4/6 left, 3/5/7 right,
; mixed at constant power: dry (1 - MIX)^2, ring sqrt(1 - dry^2). The
; ring's gain glides 1/64 a sample (1.45 ms) toward MIX's: near MIX 0 it
; rises steeply (0 to -15 dB in MIX's first step), so a moving MIX, by
; hand, fader or LFO, stepped it audibly at every block's edge (#2173).
; The dry's steps are at most 0.14 dB and stay exact.
; The sample loop's order leaves the core one wait (interlock_scan.py): moves ride
; on the multiplies, and each mode's stores share its neighbour's loads. dmac ss is
; the asr #$18 and the mac in one. Modes 1 to 6 share one copy of their code: 68
; words fewer than six copies, for about 5 cycles a sample.
; Every product uses an operand pair dsp_asm encodes as signed mpy/mac.
;
; r7 block, 91 words ($00-$5a), all zeroed by init:
;   mode m at 7m: C, S, ul, vl, uh, vh, G      ($00-$37)
;   $38 mode counter
;   in the order the sample loop reads them: $39 wet gain  $3a ring's mix gain
;   $3b tone state  $3c tone k  $3d low-pass weight  $3e direct weight
;   $3f ring's mix target  $40 one third (set by init)  $41 the dry's mix gain minus 1
;   scratch of the main call: $42 chord offset  $46 the scale's packed steps (0 off)  $47 key
;   $4a 1/2 - theta  $4d sin  $4e cos  $52 partial  $55 partial ratio  $56 partial level
;   $58 exciter (read through r3)  $5a nonzero once the first block has set the mix
;   unused: $43-$45 $48 $49 $4b $4c $4f-$51 $53 $54 $57 $59
; The main call holds r1 = r7 + $3f, so its words from $41 on are one-word moves.
; P table (tables.py OFF): NOTE 0 (note 127 first), COL 24, R 152, G 185, SEMI 218, CRATIO 232,
; TRATIO 269, TAMP 325, VJ 381, TONEK 389, SNAP 423, KERNEL 433, WMIX 439.
init:
;   mode m at 7m: C, S, ul, vl, uh, vh, G      ($00-$37)
;   $38 mode counter
;   in the order the sample loop reads them: $39 wet gain  $3a ring's mix gain
;   $3b tone state  $3c tone k  $3d low-pass weight  $3e direct weight
;   $3f ring's mix target  $40 one third (set by init)  $41 the dry's mix gain minus 1
;   per block: $4c PTCH $42 chord row $43 DCAY $44 damping step $45 COLUN
;   $46 SCALE $47 key $48 snap row $49 root note $4a target $4b unused
;   $4d sin $4e cos $4f note
;   (also rzlerp's index) $50 mode $51 voice $52 partial $53 type row
;   $54 voice row $55 partial ratio $56 partial level $57 voice theta
;   $58 exciter (read through r3)  $59 unused  $5a nonzero once
;   the first block has set the mix
; P table (tables.py OFF): NOTE 0 (note 127 first), COL 24, R 152, G 185, SEMI 218, CRATIO 274,
; TRATIO 330, TAMP 386, VJ 442, TONEK 474, SNAP 508, KERNEL 628, WMIX 634.
init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #>91,>rzwipe
        move    a,x:(r5)+
rzwipe:
        move    #>$2aaaab,x0
        move    x0,x:(r7+$40)
        rts

proc:
        move    #>$ffffff,x0
        move    x0,m1
        move    x0,m2
        move    x0,m3
        move    x0,m4
        move    x0,m5
        move    #>$fab1e0,r5
        tst     a
        beq     rzaudio
; ---- main call: knobs to integers (LFO fraction bits dropped)
        lua     (r7+$3f),r1
        move    #>$7f0000,y1
; TONE, slot 3: the exciter one-pole's corner, interpolated from the table (the
; high-pass points follow the low-pass ones' 64); below 64 its low-pass output,
; above 64 the high-pass (input minus low-pass), 64 flat. Set here, so a split
; call keeps the last block's, as it keeps the tuning.
        move    x:(r6+$3),a
        and     y1,a
        asr     #$10,a,a
        clr     b            #>$7fffff,y0
        cmp     #>64,a
        bge     rzthigh
        move    b,x:(r7+$3e)
        tfr     y0,b
        bra     rztdone
rzthigh:
        move    #$80,x0
        tne     x0,b
        add     #4,a
        move    y0,x:(r7+$3e)
rztdone:
        move    b,x:(r7+$3d)
        move    #>389,x0
        bsr     rzlerp
        move    b,x:(r7+$3c)
; MIX m = v/128, at constant power: the dry falls as d = (1 - m)^2 (-26 dB
; at 100), the ring rises as sqrt(1 - d^2), interpolated from the table.
; $41 = d - 1 = m^2 - 2m, exactly -1 at 127 (only the ring); at 0 both
; products are zero, so the dry passes bit for bit.
        move    x:(r6+$5),a
        and     y1,a
        move    a1,y0
        asr     #$10,a,a
        move    #>439,x0
        bsr     rzlerp
        move    b,x:(r7+$3f)
        tfr     y0,a
        asl     a
        mpy     y0,y0,b
        sub     a,b
        tfr     y0,a
        cmp     y1,a
        move    #$80,x0
        teq     x0,b
        move    b,x:(r1+$2)
; The ring's gain snaps onto its target within 64 LSB, so MIX at rest is
; exact (MIX 0 passes the dry bit for bit); the first block after init
; starts on it.
        move    x:(r7+$3f),x1
        move    x:(r7+$3a),b
        tfr     x1,a
        sub     b,a
        abs     a
        cmp     #>64,a
        tlt     x1,b
        move    x:(r1+$1b),a
        tst     a
        teq     x1,b
        move    b1,x:(r7+$3a)
        move    y1,x:(r1+$1b)
; This block's mode m: y0 = 3m, r3 = its slot r7 + 7m.
        move    x:(r7+$38),a
        add     #1,a
        and     #7,a
        move    a1,x:(r7+$38)
        move    a1,x0
        move    x0,b
        asl     b
        add     x0,b
        move    b1,y0
        asl     #$3,a,a
        sub     x0,a
        move    a1,n3
        move    r7,r3
; VOIC, slot 8 (knob field of $d): 0..3 is one to four voices. The mode's voice
; (x1) and partial, three bits a mode in two table words.
        move    x:(r6+$d),a
        move    (r3)+n3
        and     y1,a
        move    #3,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$f,a,a
        add     #>381,a
        move    a1,n5
        lua     (r5)+n5,r2
        move    p:(r2)+,a
        lsl     y0,a
        lsr     #$15,a
        move    a1,x1
        move    p:(r2),a
        lsl     y0,a
        lsr     #$15,a
        move    a1,x:(r1+$13)
; TYPE, slot 7 (companion field of $c): the partial's ratio and level; ratio 0 leaves it out.
        move    a1,y0
        move    x:(r6+$c),a
        and     #>$007f00,a
        move    #>$600,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$5,a,a
        add     y0,a
        add     #>269,a
        move    a1,n5
        move    #$38,n2
        lua     (r5)+n5,r2
        move    p:(r2)+n2,b
        move    p:(r2),x0
        move    x0,x:(r1+$17)
        move    b,x:(r1+$16)
        tst     b
        beq     rzmute
; CHRD, slot 1: the voice's semitones, six bits a voice.
        move    x1,b
        asl     b
        add     x1,b
        asl     b
        move    b1,y0
        move    x:(r6+$1),a
        and     y1,a
        move    #13,x0
        cmp     x0,a
        tgt     x0,a
        asr     #$10,a,a
        add     #>218,a
        move    a1,n5
        move    x:(r6+$c),b
        move    p:(r5+n5),a
        lsl     y0,a
        lsr     #$12,a
        move    a1,x1
; COLUN, slot 6 (knob field of $c): nonzero is on.
        tfr     b,a
        and     y1,a
        beq     rznote
; The Colundi frequency nearest to the root times the voice's ratio (y0), by
; ratio: binary search for the last entry at or below the target (r4 walks the
; table, a holds the step, the next one written to n4 an instruction before it is
; used), then the next one up if target^2 > lower * upper.
        move    x1,a
        add     #>232,a
        move    a1,n5
        move    x:(r6+$0),a
        and     y1,a
        asr     #$10,a,a
        add     #24,a
        move    p:(r5+n5),x1
        move    a1,n5
        move    #24,n4
        move    r5,r4
        move    #>$40,a
        move    p:(r5+n5),y0
        mpy     x1,y0,b
        asl     #$5,b,b
        move    b,y0
        move    y0,b
        move    (r4)+n4
        do      #7,>rzcstep
        move    a1,n4
        asr     a
        move    p:(r4+n4),x0
        cmp     x0,b
        blt     rzcskip
        move    (r4)+n4
rzcskip:
        nop
rzcstep:
; Entry 127 has no next one up (the table's R follows).
        move    r4,a
        move    r5,x0
        sub     x0,a
        cmp     #>151,a
        beq     rzcpick
        move    p:(r4)+,x0
        move    p:(r4)-,x1
        mpy     x1,x0,b
        mpy     y0,y0,a
        sub     b,a
        ble     rzcpick
        move    (r4)+
rzcpick:
        move    p:(r4),a
        bra     rzvoice
; A note: root + the voice's chord offset, each snapped into SCALE's key. SCALE,
; slot 9 (companion field of $d): 0 off, else s = v - 1, key = s / 10, scale =
; s mod 10, whose twelve steps to its nearest note are one table word.
rznote:
        move    x1,x:(r1+$3)
        move    x:(r6+$d),a
        and     #>$007f00,a
        asr     #$8,a,a
        move    a1,x:(r1+$7)
        beq     rzscoff
        sub     #1,a
        move    #>119,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        move    #>$0ccccd,y0
        mpy     y0,x0,b
        move    b1,x:(r1+$8)
        move    b1,y0
        move    y0,b
        asl     b
        sub     b,a
        asl     #$2,b,b
        sub     b,a
        add     #>423,a
        move    a1,n5
        move    x:(r6+$0),a
        move    p:(r5+n5),x0
        move    x0,x:(r1+$7)
rzscoff:
        move    x:(r6+$0),a
        and     y1,a
        asr     #$10,a,a
        bsr     rzsnap
        move    x:(r1+$3),x0
        add     x0,a
        bsr     rzsnap
; The note's theta: with k, r = divmod(127 - note, 12), the 48-bit theta of note
; 127 - r (table words 2r, high first) shifted right k times, then rounded:
; exactly the 24-bit theta of the note.
        neg     a
        add     #>127,a
        bsr     rzdiv
        asl     a
        move    a1,n5
        lua     (r5)+n5,r2
        move    p:(r2)+,a
        move    p:(r2),a0
        asr     y1,a,a
        rnd     a
; The partial: the voice's theta times TYPE's ratio. Above 0.9 (about
; 19.8 kHz) it takes no input and rings out.
rzvoice:
        move    a,y0
        move    x:(r1+$16),x1
        mpy     x1,y0,a
        asl     #$5,a,a
        cmp     #>$733333,a
        bge     rzmute
; cos(pi t) = sin(pi (1/2 - t)); sin(pi t) = sin(pi (1/2 - |1/2 - t|)).
        move    a1,x0
        move    #$40,b
        sub     x0,b
        move    b1,x:(r1+$b)
        abs     b
        move    #$40,a
        sub     b,a
        move    a1,x0
        bsr     rzsin
        move    a,x:(r1+$e)
        move    x:(r1+$b),x0
        bsr     rzsin
        move    a,x:(r1+$f)
; DCAY, slot 2: each partial above a voice's first rings 4 decay steps shorter
; than the one below (a fixed, gentle damping), at least 0.
        move    x:(r1+$13),b
        asl     #$2,b,b
        move    x:(r6+$2),a
        and     #>$7f0000,a
        asr     #$10,a,a
        sub     b,a
        bge     rzdpos
        clr     a
rzdpos:
        move    a1,y0
        move    #>152,x0
        bsr     rzlerp
        move    b,y1
        move    y0,a
        move    #>185,x0
        bsr     rzlerp
        move    x:(r1+$f),x0
        mpyr    x0,y1,a
        move    a,x:(r3)
        move    x:(r1+$e),x0
        mpyr    x0,y1,a
        move    a,x:(r3+$1)
        move    b,y0
        move    x:(r1+$17),x0
        mpyr    y0,x0,a
        bra     rzput
; A partial TYPE leaves out keeps C and S and rings down at its last pitch.
rzmute:
        clr     a
rzput:
        move    a,x:(r3+$6)
rzaudio:
; GAIN: v/512 here, v/32 after the x256 below and the state's 1/16: 0
; silences the ring, 32 is 0 dB, 127 is +12 dB (the soft clip is reached
; less, so it aliases less).
        move    x:(r6+$4),a
        asr     #$2,a,a
        move    a,x:(r7+$39)
        move    #7,n4
        move    #4,n5
        move    #$58,n3
        move    r7,r3
        move    (r3)+n3
; n0, n2 and n3 hold where r4, r1 and r5 start again. They are set through R
; registers: neither stock nor a released effect has a lua into an N register.
        lua     (r7+$4),r4
        lua     (r7+$3b),r1
        lua     (r7+$2),r5
        move    r4,n0
        move    r1,n2
        move    r5,n3
        move    r1,r2
        move    r7,r4
        do      n7,>rzframe
; ---- the exciter: (L+R)/8 through TONE's one-pole. x1 the input, x0 the
; one-pole's new state; the ring's mix gain glides 1/64 toward its target
; beside it (b, from the target; x1 the gain).
        move    x:(r0)+,a
        move    x:(r0)-,x0
        add     x0,a        x:(r1)+,b
        asr     #$3,a,a
        move    x:(r1)+,y1
        sub     b,a         a,x1
        move    x:(r1)+,y0
        move    a,x0
        mpy     x0,y1,a     x:(r1)+,y1
        add     b,a         x:(r1)+,b
        move    a,x0
        mpy     y0,x0,a     a,x:(r2)-
        mac     y1,x1,a     x:(r2),x1
        sub     x1,b        x:(r4)+,y1
        asr     #6,b,b
        add     x1,b        a,x:(r3)
        move    x:(r4)+,y0
        move    x:(r4)+,x0
; ---- mode 0
        mpy     x0,y1,a     x:(r4)+,x1
        mac     -x1,y0,a    b1,x:(r2)-
        mpy     y0,x0,b     x:(r4)+,x0
        mac     y1,x1,b     x:(r4)+,x1
        dmac    ss x0,y1,a
        dmac    ss x0,y0,b
        mac     -x1,y0,a    x:(r3),x0
        mac     y1,x1,b     x:(r4)+,y1
        mac     x0,y1,a     x:(r4)+,y1
        move    x:(r4)+,y0
        move    a0,x:(r5)+
        rnd     a           b0,x:(r5)+
        move    x:(r4)+,x0
        rnd     b           a,x:(r5)+
; ---- modes 1 to 6
        do      #6,>rzmode
        mpy     x0,y1,a     x:(r4)+,x1
        mac     -x1,y0,a    b,x:(r5)+n5
        mpy     y0,x0,b     x:(r4)+,x0
        mac     y1,x1,b     x:(r4)+,x1
        dmac    ss x0,y1,a
        dmac    ss x0,y0,b
        mac     -x1,y0,a    x:(r3),x0
        mac     y1,x1,b     x:(r4)+,y1
        mac     x0,y1,a     x:(r4)+,y1
        move    x:(r4)+,y0
        move    a0,x:(r5)+
        rnd     a           b0,x:(r5)+
        move    x:(r4)+,x0
        rnd     b           a,x:(r5)+
rzmode:
; ---- mode 7
        mpy     x0,y1,a     x:(r4)+,x1
        mac     -x1,y0,a    b,x:(r5)+n5
        mpy     y0,x0,b     x:(r4)+,x0
        mac     y1,x1,b     x:(r4)+,x1
        dmac    ss x0,y1,a
        dmac    ss x0,y0,b
        mac     -x1,y0,a    x:(r3),x0
        mac     y1,x1,b     x:(r4)+,y1
        mac     x0,y1,a     n0,r4
        move    x:(r2)+,y1
        move    a0,x:(r5)+
        rnd     a           b0,x:(r5)+
        move    x:(r4)+n4,x0
        rnd     b           a,x:(r5)+
; ---- both sums at once: left takes modes 0,1,2,4,6, right 0,1,3,5,7.
        mpy     x0,y1,a     x:(r4)+n4,x1
        mac     y1,x1,a     b,x:(r5)
        tfr     a,b         x:(r4)+n4,x0
        mac     x0,y1,a     x:(r4)+n4,x1
        mac     y1,x1,b     x:(r4)+n4,x0
        mac     x0,y1,a     x:(r4)+n4,x1
        mac     y1,x1,b     x:(r4)+n4,x0
        mac     x0,y1,a     x:(r4)+n4,x1
        mac     y1,x1,b     r7,r4
; ---- left in a, right in b: gain x256 in two limited steps of x16 (the
; accumulator keeps its eight guard bits), soft clip, then
; out = dry + ring*wet + (d - 1)*dry.
        asl     #$4,a,a
        asl     #$4,b,b
        move    a,x0
        tfr     x0,a        b,y0
        tfr     y0,b        n3,r5
        asl     #$4,a,a
        asl     #$4,b,b
        move    a,x0
        mpy     x0,x0,a     b,y0
        mpy     y0,y0,b
        move    a,x1
        mpy     x1,x0,a     b,y1
        mpy     y1,y0,b     x:(r1)+,x1
        move    a,y1
        tfr     x0,a        b,x0
        mac     -y1,x1,a    x:(r1)+,y1
        tfr     y0,b        x:(r0)+,y0
        mac     -x1,x0,b    a,x0
        move    x:(r2)+,x1
        mpy     x1,x0,a     b,x0
        mac     y1,y0,a     n2,r1
        add     y0,a        x:(r0)-,y0
        mpy     x1,x0,b
        mac     y1,y0,b     a,x:(r0)+
        add     y0,b
        nop
        move    b,x:(r0)+
rzframe:
        nop
        rts

; a = note (a0 and a2 clean) -> a = the nearest note of SCALE's key (ties go down),
; clamped to 0..127, clean. Uses b, x0, x1, y0, y1.
rzsnap:
        move    x:(r1+$7),b
        move    a1,x1
        tst     b
        beq     rzsnlim
        move    x:(r1+$8),x0
        sub     x0,a
        add     #12,a
        bsr     rzdiv
        asl     a
        move    a1,y0
        move    x:(r1+$7),a
        lsl     y0,a
        lsr     #$16,a
        sub     #1,a
        add     x1,a
rzsnlim:
        clr     b
        tst     a
        tlt     b,a
        move    #>$7f,x0
        cmp     x0,a
        tgt     x0,a
        rts

; a = n (clean) -> y1 = n div 12, a = n mod 12. Uses b, x0, y0.
rzdiv:
        move    a1,x0
        move    #>$0aaaab,y0
        mpy     y0,x0,b
        move    b1,y1
        move    y1,b
        asl     #$2,b,b
        sub     b,a
        asl     b
        sub     b,a
        rts

; x0 = t, -1/2 <= t <= 1/2 -> a = sin(pi t) = t * P(t^2), Horner on P/8.
; Uses x0, x1, y0, y1, r2, n5.
rzsin:
        move    #>433,n5
        move    x0,x1
        mpy     x0,x0,a
        lua     (r5)+n5,r2
        move    a,y0
        move    p:(r2)+,a
        do      #5,>rzpoly
        move    a,y1
        mpyr    y1,y0,a
        move    p:(r2)+,x0
        add     x0,a
rzpoly:
        move    a,y1
        mpy     y1,x1,a
        asl     #$3,a,a
        rnd     a
        rts

; a = v (clean), x0 = a table's offset -> b = point v div 4 plus (v mod 4)
; quarters of the step to the next, rounded. Uses a, x0, x1, r2, n5.
rzlerp:
        move    a1,x1
        asr     #$2,a,a
        add     x0,a
        move    a1,n5
        move    x1,a
        and     #3,a
        lua     (r5)+n5,r2
        asl     #$15,a,a
        move    a1,x1
        move    p:(r2)+,b
        move    p:(r2),a
        sub     b,a
        move    a,x0
        macr    x1,x0,b
        rts
