; FUZZBOX -- an original fuzz insert for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y.
; Four voicings of one fuzz, picked by MODE (page 2, slot 6):
;   SUST  two cascaded soft-clip stages, then a tone that blends a
;         low-pass into a high-pass; its middle scoops the mids.
;   VINT  one biased (asymmetric) soft-clip stage, so even harmonics, and
;         a high-cut tone.
;   CLIP  one high-gain stage whose bandwidth narrows as DIST rises, into
;         a hard-kneed clipper, and a high-cut tone.
;   OCTV  a full-wave rectifier (its mean taken off by a 40 Hz high-pass)
;         into one stage, so the fuzz rings an octave up; a high-cut tone.
; 0.2.0: a level follower (the louder input's peak each call, rising 1/32
; and falling 1/2048 a call) scales VOL so 64 stays about the dry level at
; any track level; SPUT (slot 8) takes a dead zone off the band-limited
; signal, T = s^2 x env x 0.15, so decays break up; SUST's band-limit
; narrows with DIST; VOL runs before the DC blocker, at x64.
; Per channel: half-scale input, one-pole high-pass, one-pole band-limit,
; gain (and VINT's bias), the curve c + W (c - c^3) on the clamped value
; (W = 1/2 is 1.5c - 0.5c^3, smooth into the clamp; a small W is a hard
; knee), less the curve of the bias (so silence in is exact silence out);
; SUST runs the curve again at a fixed x20. Then at quarter scale the tone
; (VINT, CLIP: a low-pass; SUST: low-pass + M (high-pass - low-pass)), a
; 10 Hz DC blocker, VOL and MIX. The low-frequency one-poles (the input
; high-pass, OCTV's rectifier high-pass, the DC blocker) keep 48-bit states;
; 0.2.1 keeps the band-limit and the tone filters, all above 500 Hz, at 24
; bits (the low bits of each step dropped, about -70 dB and below under the
; fuzz). Every output takes or subtracts a state's high word, and the DC
; blocker settles onto whatever a 24-bit state leaves, so a burst's tail
; ends in exact silence.
;
; Knobs, value<<16 (page 1 at x:(r6+0..3)):
;   DIST  d = knob/128: G = C0 + C1 d, gain 256 G (x2 at half scale);
;         CLIP also narrows the band-limit, KB = B0 + B1 d.
;   TONE  t = knob/128: KT = P0 + P1 t + P2 t^2; SUST's blend M = t.
;   VOL   0.89 (knob/128)^4 x the follower's makeup m16 = env LK 2, from
;         1/16 (0.1.0's level, a quiet track) to 1, on the wet signal x64;
;         0 while a MODE change fades out.
;   MIX   knob/128, 127 and above exactly full wet: out = dry N + wet m.
;   MODE  slot 6, bits 16-23 of x:(r6+$c): 0 SUST, 1 VINT, 2 CLIP, 3 and up
;         OCTV.
;   SPUT  slot 8, bits 16-23 of x:(r6+$d): s = knob/128 (not slot 7, where
;         Parts saved with 0.1.0 hold the donor's 64).
; Six values glide per sample (1/64 a sample) and snap onto their target
; at the start of a call once within 64 LSB, so a knob at rest is exact.
; A sample's glide is one mac: run' = target/64 (target, asr 6, its low
; bits kept in a0) + run x 63/64, the same word as run + (target - run)/64.
; A MODE change glides VOL to zero, swaps the mode's constants once the run
; is zero, and glides back; the first call starts on the knobs and the mode
; with no fade (init leaves no valid active mode, and a snap threshold
; that takes every glide straight to its target; later calls snap within
; 63).
;
; The curve at W = 1/2 is c + (c - c^3)/2, a shift, so SUST and OCTV read no
; W; SUST's second stage lands at quarter scale in one mac, 3/8 c - 1/8 c^3.
; 0.2.2 orders the loop for the fewest instructions; the arithmetic, and so
; every output word, is 0.2.1's.
;
; State (X, offsets from r7; init clears $00..$4f), in the order the sample loop walks it:
;   $00-$08 L, $09-$11 R (r5): input high-pass hi/lo, band-limit, OCTV's rectifier high-pass hi/lo,
;     SUST's tone high-pass, tone low-pass, DC blocker hi/lo
;   $12-$17 the six gliding values (r4 reads, r6 writes): KB, G, KT, M, VOL, MIX; $18 N = $7fffff - m
;   $19-$1e their targets (r2), $1f $7fffff, $20 the peak
;   $21-$24 the mode's constants (r1): HPK, T (SPUT's dead zone), then KH (SUST), W (VINT, CLIP) or the
;     rectifier's high-pass (OCTV), then KD; $25 BIAS and $26 SB (VINT, CLIP)
;   $27 the snap threshold, $28 the follower, $29 fading, $2a active mode, $2b C0, $2c C1, $2d B0,
;     $2e B1, $2f P0, $30 P1, $31 P2, $32 LK, $33 the step from the band-limit to the mode's first
;     state (3 SUST, 4 VINT and CLIP, 1 OCTV)
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #80,>fzclr
        move    a,x:(r5)+
fzclr:
        move    #>$7fffff,x0
        move    x0,x:(r7+$2a)
        move    x0,x:(r7+$27)
        move    x0,x:(r7+$1f)
        rts

proc:
        move    #>$ffffff,m5
; MODE: the select's word, masked (clean: bit 23 survives the mask). A
; change glides VOL out; at zero its constants come in (fzmode reads a).
        move    x:(r6+$c),a
        and     #>$ff0000,a
        move    x:(r7+$2a),x0
        cmp     x0,a
        beq     fzsteady
        move    x:(r7+$16),b
        tst     b
        bne     fzfading
        bsr     fzmode
fzsteady:
        clr     b
fzfading:
        move    b,x:(r7+$29)
; DIST: G = C0 + C1 d; KB = B0 + B1 d.
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x:(r7+$2c),y1
        move    x:(r7+$2b),a
        mac     x0,y1,a
        move    a,x:(r7+$1a)
        move    x:(r7+$2e),y1
        move    x:(r7+$2d),a
        mac     x0,y1,a
        move    a,x:(r7+$19)
; TONE: KT = P0 + P1 t + P2 t^2; M = t.
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$1c)
        move    x0,y1
        mpy     x0,y1,b
        move    x:(r7+$30),y1
        move    x:(r7+$2f),a
        mac     x0,y1,a
        move    b,x0
        move    x:(r7+$31),y1
        mac     x0,y1,a
        move    a,x:(r7+$1b)
; The level follower: env moves toward the last call's peak (kept with its sign; its size is what
; counts), 1/32 of the way up, 1/2048 down; the peak restarts. asr #5 leaves the sign of the step.
        move    x:(r7+$20),a
        abs     a
        move    a,y0
        clr     b
        move    b,x:(r7+$20)
        move    x:(r7+$28),x0
        tfr     y0,a
        sub     x0,a
        move    a,b
        asr     #11,b,b
        asr     #5,a,a
        tle     b,a
        add     x0,a
        move    a1,x:(r7+$28)
        move    a1,x0
; The makeup: env x LK x 2, limited, floored at 1/16; kept in x1 for VOL.
; SPUT (slot 8, bits 16-23 of x:(r6+$d)): T = s^2 x (env x 0.15).
        move    x:(r7+$32),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    #>$133333,y1
        mpy     x0,y1,b
        move    #$08,y0
        cmp     y0,a
        tlt     y0,a
        move    a,x1
        move    b,y0
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    y0,y1
        mpy     x0,y1,a
        move    a,x:(r7+$22)
; VOL: 0.89 (knob/128)^4 x the makeup, zero while a MODE change fades out.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$71eb85,y1
        mpy     x0,y1,a
        move    a,x0
        move    x1,y1
        mpy     x0,y1,a
        move    x:(r7+$29),b
        tst     b
        move    #$00,y0
        tne     y0,a
        move    a,x:(r7+$1d)
; MIX: knob/128, 127 and above exactly full wet.
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    #$7f,a
        cmp     x0,a
        move    #>$7fffff,a
        tgt     x0,a
        move    a1,x:(r7+$1e)
; A glide's run within the threshold of its target (under 64 LSB; the
; whole range on the first call) snaps onto it.
        move    #>$ffffff,m4
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        lua     (r7+$12),r4
        lua     (r7+$19),r2
        move    x:(r7+$27),y1
        do      #6,>fzsnapend
        move    x:(r2)+,y0
        move    x:(r4),b
        tfr     y0,a
        sub     b,a
        abs     a
        cmp     y1,a
        tle     y0,b
        move    b1,x:(r4)+
fzsnapend:
        move    #>63,x0
        move    x0,x:(r7+$27)
; The channel jumps through r3 to the mode's middle; n5 steps r5 to its first state.
        move    x:(r7+$33),a
        move    a1,n5
        move    #>fz_sust,r3
        move    #>3,x0
        cmp     x0,a
        beq     fzpick
        move    #>fz_one,r3
        bgt     fzpick
        move    #>fz_oct,r3
fzpick:
        move    #>$ffffff,m6
        lua     (r7+$12),r4
        lua     (r7+$12),r6
        lua     (r7+$19),r2
        lua     (r7+$21),r1
        move    #>$fffffa,n4
        move    #>$fffffb,n6
        move    #>$fffff9,n2
        move    #>$fffffd,n1
        move    x:(r2)+,x0
        move    #$02,y0
        mpy     y0,x0,a         x:(r4)+,x0
        do      n7,>fzloopend
; Six glides, run' = target/64 + run x 63/64 (both products exact): r2 walks the targets, r4 the runs, r6 writes.
        move    #$7e,y1
        mac     x0,y1,a         x:(r2)+,x0
        mpy     y0,x0,b         x:(r2)+,x0
        mpy     y0,x0,a         a,x:(r6)+
        move    x:(r4)+,x0
        mac     x0,y1,b         x:(r4)+,x0
        mac     x0,y1,a         x:(r2)+,x0
        move    b,x:(r6)+
        mpy     y0,x0,a         a,x:(r6)+
        move    x:(r4)+,x0
        mac     x0,y1,a         x:(r2)+,x0
        mpy     y0,x0,b         x:(r2)+,x0
        mpy     y0,x0,a         a,x:(r6)+
        move    x:(r4)+,y0
        mac     y1,y0,b         x:(r4)+,x0
        mac     x0,y1,a         x:(r2)+,x0
        move    b,x:(r6)+
; N = $7fffff - m; the follower's peak, whichever input of either channel is the largest this call.
        move    x:(r2),b
        move    x:(r0)+,x1
        move    a,x:(r6)+n6
        eor     x0,a
        tfr     x1,a            a,x:(r4)+n4
        maxm    a,b
        move    x:(r0)-,a
        maxm    a,b
        move    b,x:(r2)+n2
        move    r7,r5
        do      #2,>fzchend
; One channel, in place at (r0). Half scale; input high-pass: s += HPK (h - s), hp = h - s.
        move    x:(r0),a
        asr     a               x:(r5)+,b
        sub     b,a             a,x1
        move    x:(r5)-,b0
        move    x:(r1)+,x0 a,y1
        mac     x0,y1,b
        move    #$00,y0
        tfr     x1,a            b,x0
; Band-limit before the curve: s += KB (hp - s), lp = s.
        sub     x0,a            x0,x:(r5)+
        move    b0,x:(r5)+
        move    x:(r5),b
        sub     b,a             b,x0
        move    x:(r4)+,x0 a,y1
        mac     x0,y1,b         x:(r1)+,x0
; SPUT: lp less its clamp to +-T, as the larger of lp - T and min(lp + T, 0).
        move    b,x:(r5)+n5
        add     x0,b            b,y1
        tpl     y0,b
        tfr     y1,a
        sub     x0,a            x:(r4)+,y0
        max     a,b
        move    x:(r4)+,y1
        move    b,x0
        jmp     (r3)

; OCTV: the full-wave rectifier, its mean taken off by a 40 Hz high-pass,
fz_oct:
        move    x0,a
        abs     a
        move    x:(r5)+,b
        sub     b,a             a,x1
        move    x:(r5)-,b0
        tfr     x1,a            a,x0
        move    x:(r1)+,x1
        mac     x1,x0,b         x:(r4)+,x0
        move    b,x0
        sub     x0,a            x0,x:(r5)+
        move    b0,x:(r5)+
        move    a,x1
; then gain and the curve (no bias, W = 1/2: the cube's half comes from a shift), quarter scale and the low-pass.
        mpy     x1,y0,b
        asl     #9,b,b
        move    (r5)+
        move    b,x0
        mpy     x0,x0,b
        move    x:(r5),a
        tfr     x0,b            b,x1
        mac     -x1,x0,b
        asr     b
        add     x0,b
        asr     #2,b,b
        sub     a,b
        move    b,x0
        mac     x0,y1,a         x:(r4)+,x0
        move    a,x:(r5)+ a,y1
        bra     fztail
; VINT and CLIP: gain and bias, the curve c + W (c - c^3), less the curve of the bias, quarter scale, the low-pass.
fz_one:
        mpy     y0,x0,a         x:(r1)+,y0
        asl     #9,a,a
        move    x:(r7+$25),x0
        add     x0,a            x:(r4)+,x1
        move    a,x0
        mpy     x0,x0,b
        tfr     x0,b            b,x1
        mac     -x1,x0,b
        move    x:(r5),a
        tfr     x0,b            b,x1
        mac     x1,y0,b
        move    x:(r7+$26),x1
        sub     x1,b            a,y0
        asr     #2,b,b
        sub     y0,b
        move    b,x0
        mac     x0,y1,a         x:(r4)+,x0
        move    a,x:(r5)+ a,y1
        bra     fztail

; SUST: gain and the curve (W = 1/2: the cube's half comes from a shift),
fz_sust:
        mpy     y0,x0,b         #$30,x1
        asl     #9,b,b
        move    b,y0
        mpy     y0,y0,a
        tfr     y0,a            a,x0
        mac     -y0,x0,a
        asr     a               x:(r5)+,b
        add     y0,a
; x20 and the curve again, straight to quarter scale: 3/8 c - 1/8 c^3,
        move    #$05,y0
        move    a,x0
        mpy     y0,x0,a
        asl     #8,a,a
        move    a,y0
        mpy     y0,y0,a
        tfr     b,a             a,x0
        mpy     -y0,x0,a        x:(r1)+,x0
        asr     #3,a,a
        mac     x1,y0,a
; then the 1.6 kHz high-pass's state and the low-pass, and t = lp + M (hp - lp).
        sub     b,a             a,x1
        tfr     x1,a            a,y0
        mac     y0,x0,b         x:(r5)-,x0
        sub     x0,a
        tfr     x0,b            b1,y0
        tfr     x1,a            a,x0
        mac     x0,y1,b         x:(r4)+,x0
        sub     y0,a            b1,x1
        sub     x1,a
        move    y0,x:(r5)+
        move    a,y1
        mpy     x0,y1,a         b,x:(r5)+
        add     x1,a
        move    x:(r4)+,x0 a,y1
; VOL, x64 (the makeup is in VOL's run), limited; then the 10 Hz DC blocker on that; MIX: wet m + dry N.
fztail:
        mpy     x0,y1,a         x:(r1)+n1,x1
        asl     #6,a,a
        move    x:(r5)+,b a,y0
        tfr     y0,a            b,x0
        sub     b,a             x:(r0),y1
        move    x:(r5)-,b0
        tfr     y0,a            a,x0
        mac     x1,x0,b         x:(r4)+,x0
        move    b,y0
        sub     y0,a
        move    a,y0
        mpy     y0,x0,a         x:(r4)+n4,x0
        mac     x0,y1,a         b,x:(r5)+
        move    b0,x:(r5)+
        move    a,x:(r0)+
fzchend:
; the next sample's first three
        move    x:(r2)+,x0
        move    #$02,y0
        mpy     y0,x0,a         x:(r4)+,x0
fzloopend:
        rts

; The active mode's constants for the pending mode in a: the values most
; modes share, then each mode's own. SB is the curve of BIAS (VINT's
; 0.4 gives $48b439; zero elsewhere).
fzmode:
        move    a1,x:(r7+$2a)
        clr     b
; OCTV's rectifier high-pass starts clean at every swap.
        move    b,x:(r7+$03)
        move    b,x:(r7+$04)
        move    b,x:(r7+$0c)
        move    b,x:(r7+$0d)
        move    b,x:(r7+$25)
        move    b,x:(r7+$26)
        move    b,x:(r7+$2e)
        move    #>$002ea7,x0
        move    x0,x:(r7+$24)
        move    #$40,x0
        move    x0,x:(r7+$23)
        move    #>4,x1
        move    x1,x:(r7+$33)
        move    #$02,y0
        move    y0,x:(r7+$2b)
        move    #$1e,x0
        move    x0,x:(r7+$2c)
        move    #>$13952f,x0
        move    x0,x:(r7+$2f)
        move    #>$2ac83e,x0
        move    x0,x:(r7+$30)
        move    #>$244f28,x0
        move    x0,x:(r7+$31)
        tst     a
        beq     fzsust
        cmp     y0,a
        beq     fzclip
        move    #$01,y0
        cmp     y0,a
        beq     fzvint
; OCTV (and any word past CLIP): its third constant is the rectifier's high-pass
        move    #>$022b7a,x0
        move    x0,x:(r7+$21)
        move    #>$00ba37,x0
        move    x0,x:(r7+$23)
        move    #>$39999a,x0
        move    x0,x:(r7+$32)
        move    #>$498e4d,x0
        move    x0,x:(r7+$2d)
        move    #>1,x0
        move    x0,x:(r7+$33)
        rts
fzvint:
        move    #>$01735f,x0
        move    x0,x:(r7+$21)
        move    #>$35c28f,x0
        move    x0,x:(r7+$32)
        move    #>$413817,x0
        move    x0,x:(r7+$2d)
        move    #>$333333,x0
        move    x0,x:(r7+$25)
        move    #>$48b439,x0
        move    x0,x:(r7+$26)
        rts
fzclip:
        move    #>$0639f4,x0
        move    x0,x:(r7+$21)
        move    #>$066666,x0
        move    x0,x:(r7+$23)
        move    #>$370a3d,x0
        move    x0,x:(r7+$32)
        move    #>$6e9599,x0
        move    x0,x:(r7+$2d)
        move    #>$b7c5ab,x0
        move    x0,x:(r7+$2e)
        move    #>$09c31b,x0
        move    x0,x:(r7+$2f)
        move    #>$20011d,x0
        move    x0,x:(r7+$30)
        move    #>$4906c5,x0
        move    x0,x:(r7+$31)
        bra     fzc0
fzsust:
        move    #>$01a17f,x0
        move    x0,x:(r7+$21)
        move    #>$6e147b,x0
        move    x0,x:(r7+$32)
        move    #>$5c7e0c,x0
        move    x0,x:(r7+$2d)
        move    #>$d5c49e,x0
        move    x0,x:(r7+$2e)
        move    #>$0c265f,x0
        move    x0,x:(r7+$2f)
        move    b,x:(r7+$30)
        move    b,x:(r7+$31)
; SUST's third constant is its 1.6 kHz high-pass
        move    #>$1a1798,x0
        move    x0,x:(r7+$23)
        move    #>3,x0
        move    x0,x:(r7+$33)
fzc0:
        move    #$03,x0
        move    x0,x:(r7+$2b)
        move    #$39,x0
        move    x0,x:(r7+$2c)
        rts
