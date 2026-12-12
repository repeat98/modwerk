; COMBO -- an amp and speaker cabinet in one insert. Original Modwerk design.
;
; A buffer-free stereo insert for FX1 or FX2: no allocator, no bus role,
; no absolute Y. One amp, like a guitar amp: both sides get its output.
;   the mono sum (L + R)/2, the voice's pre high-pass one-pole (KHP) and pre
;   low-pass biquad (its b words carry the voice's drive x 2, so q is limited
;   at full scale there), then at twice the rate (a polyphase half-band,
;   halfband.py, up and down): GAIN, plus the voice's BIAS, limited at full
;   scale, the voice's curve CA c - CB c^3 less FB (its value at BIAS, so
;   silence stays silence); then one gain OUT = COMP x LEV x VC (COMP =
;   1/sqrt(G): more GAIN, not more volume), BASS/MID/TREB as gains of three
;   bands split at the voice's KL and KT, times its weights, CAB (three
;   biquads), a 10 Hz DC blocker.
;
; Fixed point. Everything after the input runs at quarter scale (x/4). The
; one-pole states are 48 bits. Each call copies the voice's pre low-pass and
; CAB's row to X:$40..$53 and the voice's KHP CA CB BIAS FB KL KT to $54..$5a
; from the P table (tables.py).
;
; Knobs (value<<16 with an LFO's fraction bits in 8-15):
;   GAIN x:(r6+3), slot 3 (knob D): G = ((k+16)/16)^2, stored as G/256 = ((k+16)/256)^2
;   BASS x:(r6+0), MID x:(r6+1), TREB x:(r6+2), slots 0-2 (knobs A-C): band gain k/64 x the voice's
;        weight, stored k/128 x w/2
;   CAB  x:(r6+4): 0 OFF, 1 1X10, 2 1X12, 3 2X12, 4 4X12 (above 4 is 4X12)
;   LEV  x:(r6+5): (k/64)^2, 64 is 0 dB. OUT is stored as COMP/2 x (k/128)^2 x VC
;   VOIC x:(r6+$c), SETUP page slot 6: 0 CLEAN, 1 BOOST, 2 ROCK, 3 SOLID, 4 BASS (above 4 is BASS)
;   TGHT x:(r6+$c) bits 8-15, slot 7: the pre high-pass x (t+16)/80, 64 the voice's own
;   PRES x:(r6+$d), slot 8, AXIS bits 8-15, slot 9: each cab's biquad 2 and 3 move
;        k/128 of the way to their PRES 127 / AXIS 127 versions (tables.py cab_row)
;   DIST x:(r6+$e), slot 10: the mic's distance: four early reflections from a 1024-word
;        Y ring (tables.py ROOM_L, ROOM_R), the direct sound down by up to 0.35
;   MIX  x:(r6+$e) bits 8-15, slot 11: dry to wet, 127 all wet; it glides like OUT ($3a/$3b)
; GAIN, BASS, MID, TREB, OUT and MIX glide per sample (1/64 a sample) and snap
; onto their target at the start of a call once within 64 LSB. The first
; call after init starts on the knobs. CAB and VOIC switch at the start of a call.
;
; State (X, offsets from r7; init clears $00..$5f):
;   the amp's block at $00 (r5 = r7 in cmb_chan):
;     +0/+1 pre high-pass hi/lo      +2..+5 pre low-pass x1 x2 y1 y2
;     +6/+7 low split hi/lo          +8/+9 high split hi/lo
;     +a..+d cab biquad 1            +e..+11 cab biquad 2
;     +12..+15 cab biquad 3          +16/+17 DC blocker hi/lo
;     +18..+1f up all-passes a0 a2 a1 a3 (x1, y1 each)
;     +20..+27 down all-passes a0 a2 a1 a3   +28/+29/+2a scratch
;   $30/$31 GAIN target/run   $32/$33 BASS   $34/$35 MID   $36/$37 TREB
;   $38/$39 OUT target/run    $3a/$3b MIX target/run    $3f seeded
;   $40..$46 the voice's KHP CA CB BIAS FB KL KT
;   $47 ring pointer (Y)   $48 samples until the ring is full   $49..$4c reflection gains L1 L2 R1 R2
;   $4d the coefficient block's address (r7 + $4e)
;   $4e..$75 the coefficient block (YC 0..39, in the order the sample loop reads them: KHP, the pre
;   low-pass, the up all-passes, two curves' BIAS CB CA FB, the down all-passes, KL, KT, the cabinet, KDC).
;   It is in X, core-private: in the slot's buffer it cost an FX2 instance in core 0's shared window
;   about twice as much on the unit (26 November 2026, TESTING.md).
; Nothing above $75 is touched (init clears $00..$75). Y: this slot's buffer, base + $400..$7ff DIST's ring.
; Every product is the signed mpy/mac x0,y1 form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #118,>cmb_zero
        move    a,x:(r5)+
cmb_zero:
        nop
; DIST's ring: 1024 words at this slot's Y base + $400 (FX1 bases are 1024-aligned, FX2 ones more;
; + $400 also stays clear of the FX2 words stock keeps at a shared-window base). r1/n1/m1 untouched.
        move    x:>$213,r4
        move    #>$ffffff,m4
        move    x:(r4),a
        move    #>$400,x0
        add     x0,a
        move    a1,x:(r7+$47)
        move    r7,r4
        move    #>$4e,n4
        move    (r4)+n4
        move    r4,x:(r7+$4d)
        move    #>1024,x0
        move    x0,x:(r7+$48)
; The coefficient block at X r7 + $4e: 40 words in the order the sample loop reads them (YC 0..39).
; init writes the fixed ones, the half-band's (6..9, 18..21) and KDC (39); each call writes the rest.
        move    x:(r7+$4d),r4
        move    #>6,n4
        move    (r4)+n4
        move    #>$0df730,x0
        move    x0,x:(r4)+
        move    #>$5115c8,x0
        move    x0,x:(r4)+
        move    #>$2e49fa,x0
        move    x0,x:(r4)+
        move    #>$705011,x0
        move    x0,x:(r4)+
        move    #>8,n4
        move    (r4)+n4
        move    #>$2e49fa,x0
        move    x0,x:(r4)+
        move    #>$705011,x0
        move    x0,x:(r4)+
        move    #>$0df730,x0
        move    x0,x:(r4)+
        move    #>$5115c8,x0
        move    x0,x:(r4)+
        move    #>17,n4
        move    (r4)+n4
        move    #>$002ea7,x0
        move    x0,x:(r4)
        rts

proc:
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
; VOIC x:(r6+$c): r1 = its row (16 words a voice, tables.py VOICES); above 4 is BASS.
        move    #>$fab1e0,r2
        move    r2,r1
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>4,x0
        cmp     x0,a
        tgt     x0,a
        asl     #4,a,a
        move    a1,n1
        move    (r1)+n1
; The voice's pre low-pass to YC 1..5, CAB's rows (table word 80 + 25 CAB) to YC 24..38,
; then the voice's KHP CA CB BIAS FB KL KT to X $54..$5a (TGHT scales KHP there), then into the block.
        move    x:(r7+$4d),r4
        move    (r4)+
        do      #5,>cmb_pre
        move    p:(r1)+,x0
        move    x0,x:(r4)+
cmb_pre:
        nop
        move    x:(r6+$4),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>4,x0
        cmp     x0,a
        tgt     x0,a
        tfr     a,b
        asl     #3,a,a
        add     a,b
        asl     #1,a,a
        add     b,a
        move    #>80,x0
        add     x0,a
        move    r2,r3
        move    a1,n3
        move    (r3)+n3
        move    #>18,n4
        move    (r4)+n4
        do      #5,>cmb_cab
        move    p:(r3)+,x0
        move    x0,x:(r4)+
cmb_cab:
        nop
; Biquad 2 = its words + PRES/128 x the step to PRES 127 (5 words on), x:(r6+$d) knob field.
        move    #>5,n3
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,y1
        do      #5,>cmb_bqtwo
        move    p:(r3+n3),x0
        mpy     x0,y1,a
        move    p:(r3)+,x0
        add     x0,a
        move    a,x:(r4)+
cmb_bqtwo:
        nop
        move    (r3)+n3
; Biquad 3 = its words + MIC/128 x the step to MIC 127, x:(r6+$d) companion field (bits 8-15).
        move    x:(r6+$d),a
        and     #>$007f00,a
        asl     #8,a,a
        move    a1,y1
        do      #5,>cmb_bqthree
        move    p:(r3+n3),x0
        mpy     x0,y1,a
        move    p:(r3)+,x0
        add     x0,a
        move    a,x:(r4)+
cmb_bqthree:
        nop
        move    #>$40,n5
        move    r7,r5
        move    (r5)+n5
        do      #7,>cmb_voice
        move    p:(r1)+,x0
        move    x0,x:(r5)+
cmb_voice:
        nop
; TGHT, x:(r6+$c) companion field: KHP x (t+16)/80 = KHP x ((t+16)/256 x 0.8) x 4; 64 is the voice's own.
        move    x:(r6+$c),a
        and     #>$007f00,a
        asl     #7,a,a
        move    #>$080000,x0
        add     x0,a
        move    a1,x0
        move    #>$666666,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$40),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x:(r7+$40)
; KHP to YC 0, BIAS CB CA FB to YC 10..13 and 14..17 (one set per curve), KL KT to YC 22, 23.
        move    x:(r7+$4d),r4
        move    a,x:(r4)
        move    #>10,n4
        move    (r4)+n4
        do      #2,>cmb_curve
        move    x:(r7+$43),x0
        move    x0,x:(r4)+
        move    x:(r7+$42),x0
        move    x0,x:(r4)+
        move    x:(r7+$41),x0
        move    x0,x:(r4)+
        move    x:(r7+$44),x0
        move    x0,x:(r4)+
cmb_curve:
        nop
        move    #>4,n4
        move    (r4)+n4
        move    x:(r7+$45),x0
        move    x0,x:(r4)+
        move    x:(r7+$46),x0
        move    x0,x:(r4)
; MIX, x:(r6+$e) companion field (bits 8-15): k/128 + k/16384, so 127 leaves the dry 1/16384.
        move    x:(r6+$e),a
        and     #>$007f00,a
        asl     #8,a,a
        tfr     a,b
        asr     #7,b,b
        add     b,a
        move    a1,x:(r7+$3a)
; GAIN: u = kn/2 + 1/16 = (k+16)/256; u^2 = G/256 (the voice's drive is in its pre low-pass).
        move    x:(r6+$3),a
        and     #>$7fffff,a
        asr     #1,a,a
        move    #>$080000,x0
        add     x0,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x:(r7+$30)
; OUT: COMP/2 (table word 205 + GAIN's whole step) x (k/128)^2 x the voice's VC.
        move    r2,r3
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #16,a,a
        move    #>205,x0
        add     x0,a
        move    a1,n3
        move    (r3)+n3
        move    x:(r6+$5),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    p:(r3),y1
        mpy     x0,y1,a
        move    a,x0
        move    p:(r1)+,y1
        mpy     x0,y1,a
        move    a,x:(r7+$38)
; BASS, MID, TREB: k/128 times the voice's weights WB, WM, WT (w/2).
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    p:(r1)+,y1
        mpy     x0,y1,a
        move    a,x:(r7+$32)
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    p:(r1)+,y1
        mpy     x0,y1,a
        move    a,x:(r7+$34)
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    p:(r1)+,y1
        mpy     x0,y1,a
        move    a,x:(r7+$36)
; DIST, x:(r6+$e): the direct sound x (1 - 0.35 d) into OUT; the reflections' gains d x G
; ($5d..$60), 0 until the ring has been written once ($5c counts the samples left).
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a1,x0
        move    #>$2ccccd,y1
        mpy     x0,y1,b
        move    #>$7fffff,a
        sub     b,a
        move    a,x0
        move    x:(r7+$38),y1
        mpy     x0,y1,a
        move    a,x:(r7+$38)
        move    x:(r7+$48),a
        move    n7,x0
        sub     x0,a
        move    #>0,x0
        tlt     x0,a
        move    a1,x:(r7+$48)
        move    x:(r6+$e),b
        and     #>$7f0000,b
        tst     a
        tne     x0,b
        move    b1,x0
        move    #>$400000,y1
        mpy     x0,y1,a
        move    a,x:(r7+$49)
        move    #>$d1eb85,y1
        mpy     x0,y1,a
        move    a,x:(r7+$4a)
        move    #>$3ae148,y1
        mpy     x0,y1,a
        move    a,x:(r7+$4b)
        move    #>$d9999a,y1
        mpy     x0,y1,a
        move    a,x:(r7+$4c)
; The first call after init starts on the knobs.
        move    x:(r7+$3f),a
        tst     a
        bne     cmb_seeded
        lua     (r7+$30),r4
        do      #6,>cmb_seedcopy
        move    x:(r4)+,x0
        move    x0,x:(r4)+
cmb_seedcopy:
        nop
        move    #>1,x0
        move    x0,x:(r7+$3f)
cmb_seeded:
; A glide within 64 LSB of its target snaps onto it.
        lua     (r7+$30),r4
        do      #6,>cmb_snap
        move    x:(r4)+,y0
        move    x:(r4),x0
        move    y0,a
        sub     x0,a
        abs     a
        move    #>64,x1
        cmp     x1,a
        move    x0,b
        tlt     y0,b
        move    b1,x:(r4)+
cmb_snap:
        nop
        move    x:(r7+$47),r1
        move    #>$3ff,m1
        move    #>$fffffd,n2
        move    #>2,n3
        do      n7,>cmb_frameend
; The glides, two at a time: each run += (target - run)/64, stored three words behind r2.
        lua     (r7+$30),r2
        move    x:(r2)+,a
        move    x:(r2)+,x0
        sub     x0,a            x:(r2)+,b
        asr     #6,a,a
        add     x0,a            x:(r2)+,y0
        sub     y0,b            a1,x:(r2+n2)
        asr     #6,b,b
        add     y0,b            x:(r2)+,a
        move    x:(r2)+,x0
        sub     x0,a            b1,x:(r2+n2)
        asr     #6,a,a
        add     x0,a            x:(r2)+,b
        move    x:(r2)+,y0
        sub     y0,b            a1,x:(r2+n2)
        asr     #6,b,b
        add     y0,b            x:(r2)+,a
        move    x:(r2)+,x0
        sub     x0,a            b1,x:(r2+n2)
        asr     #6,a,a
        add     x0,a            x:(r2)+,b
        move    x:(r2)+,y0
        sub     y0,b            a1,x:(r2+n2)
        asr     #6,b,b
        add     y0,b
        move    b1,x:(r7+$3b)
        move    r7,r5
        bsr     cmb_chan
; DIST: the wet into the ring, then each side's two reflections (r1 runs modulo $400).
        move    a,x1
        move    x1,y:(r1)+
        move    x1,a
        move    #>$fffef8,n1
        move    x:(r7+$49),y1
        move    y:(r1+n1),x0
        mac     x0,y1,a
        move    #>$fffdc4,n1
        move    x:(r7+$4a),y1
        move    y:(r1+n1),x0
        mac     x0,y1,a
        move    x1,b
        move    #>$fffe7a,n1
        move    x:(r7+$4b),y1
        move    y:(r1+n1),x0
        mac     x0,y1,b
        move    #>$fffce2,n1
        move    x:(r7+$4c),y1
        move    y:(r1+n1),x0
        mac     x0,y1,b
        move    a,x1
        move    b,y0
; MIX: each side = 2 (d/2 + MIX (h - d/2)), h that side's wet, halved (L in x1, R in y0).
        move    x:(r7+$3b),y1
        move    x:(r0),b
        asr     #1,b,b
        move    x1,a
        sub     b,a
        move    a,x0
        mac     x0,y1,b
        asl     #1,b,b
        move    b,x:(r0)+
        move    x:(r0),b
        asr     #1,b,b
        move    y0,a
        sub     b,a
        move    a,x0
        mac     x0,y1,b
        asl     #1,b,b
        move    b,x:(r0)+
cmb_frameend:
        nop
        move    r1,x:(r7+$47)
        move    #>$ffffff,m1
        rts

; The amp: in x:(r0) and x:(r0+1), state block at r5; out in a, which the
; caller stores to both sides (its store limits it to full scale).
cmb_chan:
        move    x:(r7+$4d),r4
        move    r7,r3
; Pre high-pass (the voice's KHP, YC 0): s += KHP (h - s), y = h - s, h = (L + R)/8, the mono sum at
; quarter scale. r3 walks the state ($0 on), r4 the Y block; each product reads both in one move.
        move    x:(r0),a
        move    x:(r0+1),b
        add     b,a
        asr     #3,a,a
        move    a1,x1
        tfr     x1,a            x:(r3)+,b
        move    x:(r4)+,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mac     x0,y1,b
        tfr     x1,a            b1,x:(r3)+
        move    b0,x:(r3)+
        move    b1,b
        sub     b,a
        move    a,x1
; Pre low-pass: direct form 1, halved coefficients (YC 1..5), state $2..$5.
        move    x1,x0
        move    x:(r4)+,y1
        mpy     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-n3,y0
        asl     a               x:(r3),b
        move    x1,x:(r3)+
        move    b,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    y0,x:(r3)+
; 2x oversampling: a polyphase half-band (halfband.py), path 0 the even
; coefficients, path 1 the odd ones. Up: both paths take q; path 0 gives the
; first sample at 2x, path 1 the second. All-pass state [x1, y1] from $18.
        move    x1,x:(r5+$2a)
        lua     (r5+$18),r3
; up, path 0, a0
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
; up, path 0, a2
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    x1,x:(r5+$28)
        move    x:(r5+$2a),x1
; up, path 1, a1
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
; up, path 1, a3
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
; The amp on the second sample: GAIN (q x drive x 2 x G/256 x 512) plus BIAS, limited at full scale,
; then the voice's curve at quarter scale, CA c - CB c^3 - FB. Out in x1.
        move    x1,x0
        move    x:(r7+$31),y1
        mpy     x0,y1,a         x:(r4)+,y0
        asl     #9,a,a
        add     y0,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a         x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,b         x:(r4)+,y1
        move    x1,x0
        mpy     x0,y1,a         x:(r4)+,y0
        sub     b,a
        sub     y0,a
        move    a,x1
        move    x1,x:(r5+$29)
        move    x:(r5+$28),x1
; The amp on the first sample: GAIN (q x drive x 2 x G/256 x 512) plus BIAS, limited at full scale,
; then the voice's curve at quarter scale, CA c - CB c^3 - FB. Out in x1.
        move    x1,x0
        move    x:(r7+$31),y1
        mpy     x0,y1,a         x:(r4)+,y0
        asl     #9,a,a
        add     y0,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a         x:(r4)+,y1
        move    a,x0
        mpy     x0,y1,b         x:(r4)+,y1
        move    x1,x0
        mpy     x0,y1,a         x:(r4)+,y0
        sub     b,a
        sub     y0,a
        move    a,x1
; Down: path 1 takes the first sample, path 0 the second; p = (path 0 + path 1)/2.
        lua     (r5+$24),r3
; down, path 1, a1
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
; down, path 1, a3
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    x1,x:(r5+$28)
        move    x:(r5+$29),x1
        lua     (r5+$20),r3
; down, path 0, a0
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
; down, path 0, a2
        tfr     x1,b            x:(r3)+,a
        move    x:(r4)+,y1
        move    x:(r3)-,y0
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x1,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    x1,a
        move    x:(r5+$28),b
        add     b,a
        asr     #1,a,a
; OUT: p * COMP x LEV x VC / 8 * 16 (VC 1/2 is unity).
        move    a,x0
        move    x:(r7+$39),y1
        mpy     x0,y1,a
        asl     #4,a,a
        move    a,x1
; Tone stack: L = LP(KL), T = LP(KT), the voice's splits (YC 22, 23; state $6..$9); M = T - L,
; H = p - T; weights w/2, so << 2.
        lua     (r5+$6),r3
        tfr     x1,a            x:(r3)+,b
        move    x:(r4)+,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mac     x0,y1,b
        move    b1,x:(r3)+
        move    b0,x:(r3)+
        tfr     x1,a            x:(r3)+,b
        move    x:(r4)+,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mac     x0,y1,b
        move    b1,x:(r3)+
        move    b0,x:(r3)+
        move    x:(r5+$6),x0
        move    x:(r7+$33),y1
        mpy     x0,y1,a
        move    x:(r5+$8),b
        sub     x0,b
        move    b,x0
        move    x:(r7+$35),y1
        mac     x0,y1,a
        move    x1,b
        move    x:(r5+$8),y0
        sub     y0,b
        move    b,x0
        move    x:(r7+$37),y1
        mac     x0,y1,a
        asl     #2,a,a
        move    a,x1
; The cabinet: three biquads, halved coefficients (YC 24..38), state $a..$15.
        move    x1,x0
        move    x:(r4)+,y1
        mpy     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-n3,y0
        asl     a               x:(r3),b
        move    x1,x:(r3)+
        move    b,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    y0,x:(r3)+
        move    x1,x0
        move    x:(r4)+,y1
        mpy     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-n3,y0
        asl     a               x:(r3),b
        move    x1,x:(r3)+
        move    b,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    y0,x:(r3)+
        move    x1,x0
        move    x:(r4)+,y1
        mpy     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)+,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-,x0
        move    x:(r4)+,y1
        mac     x0,y1,a         x:(r3)-n3,y0
        asl     a               x:(r3),b
        move    x1,x:(r3)+
        move    b,x:(r3)+
        move    a,x1
        move    x1,x:(r3)+
        move    y0,x:(r3)+
; DC blocker after the cabinet (KDC, YC 39): s += KDC (u - s), y = u - s (48-bit state).
        tfr     x1,a            x:(r3)+,b
        move    x:(r4)+,y1
        sub     b,a             x:(r3)-,b0
        move    a,x0
        mac     x0,y1,b
        tfr     x1,a            b1,x:(r3)+
        move    b0,x:(r3)+
        move    b1,b
        sub     b,a
; Back to half of full scale (MIX doubles it).
        asl     #1,a,a
        rts
