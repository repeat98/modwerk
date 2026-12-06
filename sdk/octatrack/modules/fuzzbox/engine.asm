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
; State (X, offsets from r7; init clears $00..$4f):
;   channel block, L at $00, R at $10 (r5 points at it in the channel):
;     +0/+1 input high-pass hi/lo   +2 band-limit (24-bit)
;     +4 tone low-pass (24-bit)     +6 tone high-pass (24-bit, SUST)
;     +8/+9 DC blocker hi/lo        (the dry sample is reread at x:(r0))
;     +c/+d OCTV's rectifier high-pass hi/lo (cleared at every swap)
;   $0b T (SPUT's dead zone), $0e zero (never written), $0f the peak,
;   $1b N = 1 - m, $1e OCTV (nonzero), $1f the loop (0 SUST, else fz_one)
;   glides, target then run: $20/$21 G, $22/$23 KB, $24/$25 KT, $26/$27 M,
;     $28/$29 VOL, $2a/$2b MIX; $2c the snap threshold, $2d the follower
;   mode constants: $32 W, $33 BIAS, $34 SB (the curve of BIAS), $35 HPK,
;     $36 LK, $38 C0, $39 C1, $3a B0, $3b B1, $3c P0, $3d P1, $3e P2
;   $37 fading (nonzero while a MODE change waits for VOL's run to reach
;   zero), $3f active mode (value<<16)
; Nothing above $3f is touched. Every product is the signed mpy/mac x0,y1
; form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #80,>fzclr
        move    a,x:(r5)+
fzclr:
        move    #>$7fffff,x0
        move    x0,x:(r7+$3f)
        move    x0,x:(r7+$2c)
        rts

proc:
        move    #>$ffffff,m5
; MODE: the select's word, masked (clean: bit 23 survives the mask). A
; change glides VOL out; at zero its constants come in (fzmode reads a).
        move    x:(r6+$c),a
        and     #>$ff0000,a
        move    x:(r7+$3f),x0
        cmp     x0,a
        beq     fzsteady
        move    x:(r7+$29),b
        tst     b
        bne     fzfading
        bsr     fzmode
fzsteady:
        clr     b
fzfading:
        move    b,x:(r7+$37)
; DIST: G = C0 + C1 d; KB = B0 + B1 d.
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x:(r7+$39),y1
        move    x:(r7+$38),a
        mac     x0,y1,a
        move    a,x:(r7+$20)
        move    x:(r7+$3b),y1
        move    x:(r7+$3a),a
        mac     x0,y1,a
        move    a,x:(r7+$22)
; TONE: KT = P0 + P1 t + P2 t^2; M = t.
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$26)
        move    x0,y1
        mpy     x0,y1,b
        move    x:(r7+$3d),y1
        move    x:(r7+$3c),a
        mac     x0,y1,a
        move    b,x0
        move    x:(r7+$3e),y1
        mac     x0,y1,a
        move    a,x:(r7+$24)
; The level follower: env moves toward the last call's peak, 1/32 of the way
; up, 1/2048 down; the peak restarts. asr #5 leaves the sign of the step.
        move    x:(r7+$0f),a
        move    x:(r7+$2d),x0
        clr     b
        move    b,x:(r7+$0f)
        sub     x0,a
        move    a,b
        asr     #11,b,b
        asr     #5,a,a
        tle     b,a
        add     x0,a
        move    a1,x:(r7+$2d)
        move    a1,x0
; The makeup: env x LK x 2, limited, floored at 1/16; kept in x1 for VOL.
; SPUT (slot 8, bits 16-23 of x:(r6+$d)): T = s^2 x (env x 0.15).
        move    x:(r7+$36),y1
        mpy     x0,y1,a
        asl     #1,a,a
        move    #>$133333,y1
        mpy     x0,y1,b
        move    #>$080000,y0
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
        move    a,x:(r7+$0b)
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
        move    x:(r7+$37),b
        tst     b
        move    x:(r7+$0e),y0
        tne     y0,a
        move    a,x:(r7+$28)
; MIX: knob/128, 127 and above exactly full wet.
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    #>$7f0000,a
        cmp     x0,a
        move    #>$7fffff,a
        tgt     x0,a
        move    a1,x:(r7+$2a)
; A glide's run within the threshold of its target (under 64 LSB; the
; whole range on the first call) snaps onto it.
        lua     (r7+$20),r4
        move    #>$ffffff,m4
        move    x:(r7+$2c),y1
        do      #6,>fzsnapend
        move    x:(r4)+,y0
        move    x:(r4),b
        move    y0,a
        sub     b,a
        abs     a
        cmp     y1,a
        tle     y0,b
        move    b1,x:(r4)+
fzsnapend:
        move    #>63,x0
        move    x0,x:(r7+$2c)
; One sample loop for SUST, one for VINT, CLIP and OCTV.
        move    x:(r7+$1f),a
        tst     a
        bne     fzloopone
        do      n7,>fzsdone
        bsr     fz_glide
        move    r7,r5
        bsr     fz_sust
        move    a,x:(r0)+
        lua     (r7+$10),r5
        bsr     fz_sust
        move    a,x:(r0)+
fzsdone:
        rts
fzloopone:
        do      n7,>fzodone
        bsr     fz_glide
        move    r7,r5
        bsr     fz_one
        move    a,x:(r0)+
        lua     (r7+$10),r5
        bsr     fz_one
        move    a,x:(r0)+
fzodone:
        rts

; The active mode's constants for the pending mode in a: the values most
; modes share, then each mode's own. SB is the curve of BIAS (VINT's
; 0.4 gives $48b439; zero elsewhere).
fzmode:
        move    a1,x:(r7+$3f)
        clr     b
; OCTV's rectifier high-pass starts clean at every swap.
        move    b,x:(r7+$0c)
        move    b,x:(r7+$0d)
        move    b,x:(r7+$1c)
        move    b,x:(r7+$1d)
        move    b,x:(r7+$33)
        move    b,x:(r7+$34)
        move    b,x:(r7+$3b)
        move    b,x:(r7+$1e)
        move    #>$400000,x0
        move    x0,x:(r7+$32)
        move    #>$020000,y0
        move    y0,x:(r7+$38)
        move    #>$1e0000,x0
        move    x0,x:(r7+$39)
        move    #>$13952f,x0
        move    x0,x:(r7+$3c)
        move    #>$2ac83e,x0
        move    x0,x:(r7+$3d)
        move    #>$244f28,x0
        move    x0,x:(r7+$3e)
        move    y0,x:(r7+$1f)
        tst     a
        beq     fzsust
        cmp     y0,a
        beq     fzclip
        move    #>$010000,y0
        cmp     y0,a
        beq     fzvint
; OCTV (and any word past CLIP)
        move    #>$022b7a,x0
        move    x0,x:(r7+$35)
        move    #>$39999a,x0
        move    x0,x:(r7+$36)
        move    #>$498e4d,x0
        move    x0,x:(r7+$3a)
        move    x0,x:(r7+$1e)
        rts
fzvint:
        move    #>$01735f,x0
        move    x0,x:(r7+$35)
        move    #>$35c28f,x0
        move    x0,x:(r7+$36)
        move    #>$413817,x0
        move    x0,x:(r7+$3a)
        move    #>$333333,x0
        move    x0,x:(r7+$33)
        move    #>$48b439,x0
        move    x0,x:(r7+$34)
        rts
fzclip:
        move    #>$0639f4,x0
        move    x0,x:(r7+$35)
        move    #>$066666,x0
        move    x0,x:(r7+$32)
        move    #>$370a3d,x0
        move    x0,x:(r7+$36)
        move    #>$6e9599,x0
        move    x0,x:(r7+$3a)
        move    #>$b7c5ab,x0
        move    x0,x:(r7+$3b)
        move    #>$09c31b,x0
        move    x0,x:(r7+$3c)
        move    #>$20011d,x0
        move    x0,x:(r7+$3d)
        move    #>$4906c5,x0
        move    x0,x:(r7+$3e)
        bra     fzc0
fzsust:
        move    #>$01a17f,x0
        move    x0,x:(r7+$35)
        move    #>$6e147b,x0
        move    x0,x:(r7+$36)
        move    #>$5c7e0c,x0
        move    x0,x:(r7+$3a)
        move    #>$d5c49e,x0
        move    x0,x:(r7+$3b)
        move    #>$0c265f,x0
        move    x0,x:(r7+$3c)
        move    b,x:(r7+$3d)
        move    b,x:(r7+$3e)
        move    b,x:(r7+$1f)
fzc0:
        move    #>$030000,x0
        move    x0,x:(r7+$38)
        move    #>$390000,x0
        move    x0,x:(r7+$39)
        rts

; Once a sample: the follower's peak, the largest |input| of either channel
; this call (limited on the store); six glides; N = 1 - m ($7fffff - m is m
; with its 23 low bits flipped). Straight-line, one rts.
fz_glide:
        move    x:(r0)+,a
        move    x:(r0)-,b
        abs     a
        abs     b
        cmp     b,a
        tlt     b,a
        move    x:(r7+$0f),x0
        cmp     x0,a
        tlt     x0,a
        move    a,x:(r7+$0f)
        move    #>$7e0000,y1
        move    x:(r7+$20),a
        asr     #6,a,a
        move    x:(r7+$21),x0
        mac     x0,y1,a
        move    a1,x:(r7+$21)
        move    x:(r7+$22),a
        asr     #6,a,a
        move    x:(r7+$23),x0
        mac     x0,y1,a
        move    a1,x:(r7+$23)
        move    x:(r7+$24),a
        asr     #6,a,a
        move    x:(r7+$25),x0
        mac     x0,y1,a
        move    a1,x:(r7+$25)
        move    x:(r7+$26),a
        asr     #6,a,a
        move    x:(r7+$27),x0
        mac     x0,y1,a
        move    a1,x:(r7+$27)
        move    x:(r7+$28),a
        asr     #6,a,a
        move    x:(r7+$29),x0
        mac     x0,y1,a
        move    a1,x:(r7+$29)
        move    x:(r7+$2a),a
        asr     #6,a,a
        move    x:(r7+$2b),x0
        mac     x0,y1,a
        move    a1,x:(r7+$2b)
        move    #>$7fffff,x0
        eor     x0,a
        move    a1,x:(r7+$1b)
        rts

; SUST, one channel: in x:(r0), state block at r5; out in a (the caller's
; store limits it to full scale). Each one-pole subtracts its state's
; high word while b0 is still clear, then loads the low word (48-bit
; states). Straight-line, one rts.
fz_sust:
; Half scale (the dry sample stays at x:(r0) for MIX).
        move    x:(r0),a
        asr     #1,a,a
        move    a1,x1
; Input high-pass: s += HPK (h - s), hp = h - s (a holds h).
        move    x:(r5+$0),b
        sub     b,a
        move    x:(r5+$1),b0
        move    a,x0
        move    x:(r7+$35),y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)
        move    x1,a
        move    b1,y0
        sub     y0,a
; Band-limit before the curve: s += KB (hp - s), lp = s.
        move    x:(r5+$2),b
        sub     b,a
        move    a,x0
        move    x:(r7+$23),y1
        mac     x0,y1,b
        move    b1,x:(r5+$2)
; SPUT: lp less its clamp to +-T, as max(lp - T, 0) + min(lp + T, 0).
        move    b1,a
        move    x:(r7+$0b),x0
        move    x:(r7+$0e),y0
        sub     x0,a
        tmi     y0,a
        add     x0,b
        tpl     y0,b
        add     b,a
        move    a,x0
; Stage 1: gain (G x 512 at half scale), the curve on the clamp (it stays
; inside full scale, W being 1/2). The curve: t = c - c^3 (c^3 as c x the
; limited c^2), then c + W t.
        move    x:(r7+$21),y1
        mpy     x0,y1,a
        asl     #9,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        move    x0,b
        mac     -x0,y1,b
        move    x0,a
        move    b,y1
        move    x:(r7+$32),x0
        mac     x0,y1,a
        move    a,x0
; Stage 2: x20 at half scale (10/256 x 256 on stage 1's unhalved output),
; the same curve, quarter scale.
        move    #>$050000,y1
        mpy     x0,y1,a
        asl     #8,a,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        move    x0,b
        mac     -x0,y1,b
        move    x0,a
        move    b,y1
        move    x:(r7+$32),x0
        mac     x0,y1,a
        asr     #2,a,a
        move    a,x1
; Tone low-pass: s += KT (q - s), lp = s (a holds q).
        move    x:(r5+$4),b
        sub     b,a
        move    a,x0
        move    x:(r7+$25),y1
        mac     x0,y1,b
        move    b1,x:(r5+$4)
        move    b1,y0
; Tone high-pass at 1.6 kHz: s += KH (q - s), hp = q - s;
; t = lp + M (hp - lp).
        move    x1,a
        move    x:(r5+$6),b
        sub     b,a
        move    a,x0
        move    #>$1a1798,y1
        mac     x0,y1,b
        move    b1,x:(r5+$6)
        move    x1,a
        move    b1,x0
        sub     x0,a
        sub     y0,a
        move    a,x0
        move    x:(r7+$27),y1
        mpy     x0,y1,a
        add     y0,a
        move    a,x0
; VOL, x64 (the makeup is in VOL's run), limited; then the 10 Hz DC blocker
; on that, so a clip of the wet signal leaves no DC.
        move    x:(r7+$29),y1
        mpy     x0,y1,a
        asl     #6,a,a
        move    a,x1
        move    x1,a
        move    x:(r5+$8),b
        sub     b,a
        move    x:(r5+$9),b0
        move    a,x0
        move    #>$002ea7,y1
        mac     x0,y1,b
        move    b1,x:(r5+$8)
        move    b0,x:(r5+$9)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x0
; MIX: wet m + dry N.
        move    x:(r7+$2b),y1
        mpy     x0,y1,a
        move    x:(r0),x0
        move    x:(r7+$1b),y1
        mac     x0,y1,a
        rts

; VINT, CLIP and OCTV, one channel: as fz_sust with the bias, one stage and
; a low-pass tone; OCTV adds the rectifier after SPUT. One forward branch,
; one rts.
fz_one:
        move    x:(r0),a
        asr     #1,a,a
        move    a1,x1
; Input high-pass.
        move    x:(r5+$0),b
        sub     b,a
        move    x:(r5+$1),b0
        move    a,x0
        move    x:(r7+$35),y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)
        move    x1,a
        move    b1,y0
        sub     y0,a
; Band-limit.
        move    x:(r5+$2),b
        sub     b,a
        move    a,x0
        move    x:(r7+$23),y1
        mac     x0,y1,b
        move    b1,x:(r5+$2)
; SPUT.
        move    b1,a
        move    x:(r7+$0b),x0
        move    x:(r7+$0e),y0
        sub     x0,a
        tmi     y0,a
        add     x0,b
        tpl     y0,b
        add     b,a
        move    a,x0
; OCTV only: the full-wave rectifier, its mean taken off by a 40 Hz
; high-pass (s += KO (r - s), r - s), so the clipper hears the octave up.
        move    x:(r7+$1e),b
        tst     b
        beq     fzonemid
        move    x0,a
        abs     a
        move    a,x1
        move    x:(r5+$c),b
        sub     b,a
        move    x:(r5+$d),b0
        move    a,x0
        move    #>$00ba37,y1
        mac     x0,y1,b
        move    b1,x:(r5+$c)
        move    b0,x:(r5+$d)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x0
fzonemid:
; Gain and bias, the curve, less the curve of the bias, quarter scale.
        move    x:(r7+$21),y1
        mpy     x0,y1,a
        asl     #9,a,a
        move    x:(r7+$33),y0
        add     y0,a
        move    a,x0
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        move    x0,b
        mac     -x0,y1,b
        move    x0,a
        move    b,y1
        move    x:(r7+$32),x0
        mac     x0,y1,a
        move    x:(r7+$34),y0
        sub     y0,a
        asr     #2,a,a
; Tone low-pass: t = lp (a holds q).
        move    x:(r5+$4),b
        sub     b,a
        move    a,x0
        move    x:(r7+$25),y1
        mac     x0,y1,b
        move    b1,x:(r5+$4)
        move    b1,x0
; VOL, x64, limited; then the 10 Hz DC blocker.
        move    x:(r7+$29),y1
        mpy     x0,y1,a
        asl     #6,a,a
        move    a,x1
        move    x1,a
        move    x:(r5+$8),b
        sub     b,a
        move    x:(r5+$9),b0
        move    a,x0
        move    #>$002ea7,y1
        mac     x0,y1,b
        move    b1,x:(r5+$8)
        move    b0,x:(r5+$9)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x0
; MIX.
        move    x:(r7+$2b),y1
        mpy     x0,y1,a
        move    x:(r0),x0
        move    x:(r7+$1b),y1
        mac     x0,y1,a
        rts
