; FUZZBOX -- an original fuzz insert for FX1 or FX2 of any track.
; Copyright (c) 2026 jrs1717, MIT (LICENSE).
;
; A buffer-free stereo insert: no allocator, no bus role, no absolute Y.
; Three voicings of one fuzz, picked by MODE (page 2, slot 6):
;   SUST  two cascaded soft-clip stages, then a tone that blends a
;         low-pass into a high-pass; its middle scoops the mids.
;   VINT  one biased (asymmetric) soft-clip stage, so even harmonics, and
;         a high-cut tone.
;   CLIP  one high-gain stage whose bandwidth narrows as DIST rises, into
;         a hard-kneed clipper, and a high-cut tone.
; Per channel: half-scale input, one-pole high-pass, one-pole band-limit,
; gain (and VINT's bias), the curve c + W (c - c^3) on the clamped value
; (W = 1/2 is 1.5c - 0.5c^3, smooth into the clamp; a small W is a hard
; knee), less the curve of the bias (so silence in is exact silence out);
; SUST runs the curve again at a fixed x20. Then at quarter scale the tone
; (VINT, CLIP: a low-pass; SUST: low-pass + M (high-pass - low-pass)), a
; 10 Hz DC blocker, VOL and MIX. Every one-pole state is 48 bits and every
; output takes or subtracts the state's high word, so a burst's tail ends
; in exact silence.
;
; Knobs, value<<16 (page 1 at x:(r6+0..3)):
;   DIST  d = knob/128: G = C0 + C1 d^2, gain 256 G (x2 at half scale);
;         CLIP also narrows the band-limit, KB = B0 + B1 d.
;   TONE  t = knob/128: KT = P0 + P1 t + P2 t^2; SUST's blend M = t.
;   VOL   0.89 (knob/128)^2 on the wet signal (127 peaks at -1 dBFS, 64 is
;         about the dry level); 0
;         while a MODE change fades out.
;   MIX   knob/128, 127 and above exactly full wet: out = dry N + wet m.
;   MODE  slot 6, bits 16-23 of x:(r6+$c): 0 SUST, 1 VINT, 2 and up CLIP.
; Six values glide per sample (1/64 a sample) and snap onto their target
; at the start of a call once within 64 LSB, so a knob at rest is exact.
; A MODE change glides VOL to zero, swaps the mode's constants once the run
; is zero, and glides back; the first call starts on the knobs and the mode
; with no fade.
;
; State (X, offsets from r7; init clears $00..$4f):
;   channel block, L at $00, R at $10 (r5 points at it in the channel):
;     +0/+1 input high-pass hi/lo   +2/+3 band-limit hi/lo
;     +4/+5 tone low-pass hi/lo     +6/+7 tone high-pass hi/lo (SUST)
;     +8/+9 DC blocker hi/lo        +a dry sample
;   glides, target then run: $20/$21 G, $22/$23 KB, $24/$25 KT, $26/$27 M,
;     $28/$29 VOL, $2a/$2b MIX
;   $2c fading (a MODE change waits for VOL's run to reach zero)
;   $2e seeded, $2f active mode (value<<16)
;   mode constants: $31 HPK, $32 W, $33 BIAS, $34 SB (the curve of BIAS),
;     $38 C0, $39 C1, $3a B0, $3b B1, $3c P0, $3d P1, $3e P2
;   per call: $40 pending mode; per sample: $47 N = 1 - m
; Nothing above $4f is touched. Every product is the signed mpy/mac x0,y1
; form.
; CYCLES_FORWARD_BRANCHES
init:
        move    r7,r5
        move    #>$ffffff,m5
        clr     a
        do      #80,>fzclr
        move    a,x:(r5)+
fzclr:
        nop
        rts

proc:
        move    #>$ffffff,m5
; MODE: the select's word, masked clean, reloaded so the compare is clean.
        move    x:(r6+$c),a
        and     #>$ff0000,a
        move    a1,x0
        move    x0,x:(r7+$40)
; First call after init: take the mode at once, no fade.
        move    x:(r7+$2e),a
        tst     a
        bne     fzwarm
        bsr     fzmode
        clr     a
        move    a,x:(r7+$2c)
        bra     fzknobs
fzwarm:
; A pending mode glides VOL out; at zero its constants come in.
        move    x:(r7+$40),a
        move    x:(r7+$2f),x0
        cmp     x0,a
        beq     fzsteady
        move    x:(r7+$29),a
        tst     a
        bne     fzfading
        bsr     fzmode
fzsteady:
        clr     a
        move    a,x:(r7+$2c)
        bra     fzknobs
fzfading:
        move    #>1,x0
        move    x0,x:(r7+$2c)
fzknobs:
; DIST: G = C0 + C1 d^2; KB = B0 + B1 d.
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x1
        move    x1,x0
        move    x:(r7+$39),y1
        mpy     x0,y1,a
        move    x:(r7+$38),y0
        add     y0,a
        move    a,x:(r7+$20)
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a1,x0
        move    x:(r7+$3b),y1
        mpy     x0,y1,a
        move    x:(r7+$3a),y0
        add     y0,a
        move    a,x:(r7+$22)
; TONE: KT = P0 + P1 t + P2 t^2; M = t.
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,x:(r7+$26)
        move    x0,x1
        move    x:(r7+$3d),y1
        mpy     x0,y1,a
        move    x:(r7+$3c),y0
        add     y0,a
        move    x1,y1
        mpy     x0,y1,b
        move    b,x0
        move    x:(r7+$3e),y1
        mac     x0,y1,a
        move    a,x:(r7+$24)
; VOL: 0.89 (knob/128)^2, zero while a MODE change fades out.
        move    x:(r6+$2),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,y1
        mpy     x0,y1,a
        move    a,x0
        move    #>$71eb85,y1
        mpy     x0,y1,a
        move    x:(r7+$2c),b
        tst     b
        move    #>0,y0
        tne     y0,a
        move    a,x:(r7+$28)
; MIX: knob/128, 127 and above exactly full wet.
        move    x:(r6+$3),a
        and     #>$7fffff,a
        move    a1,x0
        move    x0,a
        move    #>$7f0000,y0
        cmp     y0,a
        move    #>$7fffff,y1
        tge     y1,a
        move    a1,x:(r7+$2a)
; The first call after init starts every glide on its target.
        move    x:(r7+$2e),a
        tst     a
        bne     fzseeded
        lua     (r7+$20),r4
        move    #>$ffffff,m4
        do      #6,>fzseedend
        move    x:(r4)+,x0
        move    x0,x:(r4)+
fzseedend:
        nop
        move    #>1,x0
        move    x0,x:(r7+$2e)
fzseeded:
; A glide within 64 LSB of its target snaps onto it.
        lua     (r7+$20),r4
        move    #>$ffffff,m4
        do      #6,>fzsnapend
        move    x:(r4)+,a
        move    x:(r4),x0
        sub     x0,a
        abs     a
        move    #>64,x0
        cmp     x0,a
        move    x:(r4),b
        move    (r4)-
        move    x:(r4)+,y0
        tlt     y0,b
        move    b1,x:(r4)+
fzsnapend:
        nop
; One sample loop per channel routine.
        move    x:(r7+$2f),a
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
        nop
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
        nop
        rts

; The active mode's constants, from the pending mode at $40; SB is the curve
; of BIAS, computed exactly as fz_one computes the curve of a silent input.
fzmode:
        move    x:(r7+$40),x0
        move    x0,x:(r7+$2f)
        move    x0,a
        tst     a
        beq     fzsust
        move    #>$010000,y0
        cmp     y0,a
        beq     fzvint
; CLIP
        move    #>$03988d,x0
        move    x0,x:(r7+$31)
        move    #>$133333,x0
        move    x0,x:(r7+$32)
        move    #>$000000,x0
        move    x0,x:(r7+$33)
        move    #>$020000,x0
        move    x0,x:(r7+$38)
        move    #>$3a0000,x0
        move    x0,x:(r7+$39)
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
        bra     fzcurve
fzsust:
        move    #>$01a17f,x0
        move    x0,x:(r7+$31)
        move    #>$400000,x0
        move    x0,x:(r7+$32)
        move    #>$000000,x0
        move    x0,x:(r7+$33)
        move    x0,x:(r7+$3b)
        move    x0,x:(r7+$3d)
        move    x0,x:(r7+$3e)
        move    #>$018000,x0
        move    x0,x:(r7+$38)
        move    #>$308000,x0
        move    x0,x:(r7+$39)
        move    #>$50c91c,x0
        move    x0,x:(r7+$3a)
        move    #>$0c265f,x0
        move    x0,x:(r7+$3c)
        bra     fzcurve
fzvint:
        move    #>$00ba37,x0
        move    x0,x:(r7+$31)
        move    #>$400000,x0
        move    x0,x:(r7+$32)
        move    #>$266666,x0
        move    x0,x:(r7+$33)
        move    #>$000000,x0
        move    x0,x:(r7+$3b)
        move    #>$010000,x0
        move    x0,x:(r7+$38)
        move    #>$180000,x0
        move    x0,x:(r7+$39)
        move    #>$413817,x0
        move    x0,x:(r7+$3a)
        move    #>$13952f,x0
        move    x0,x:(r7+$3c)
        move    #>$2ac83e,x0
        move    x0,x:(r7+$3d)
        move    #>$244f28,x0
        move    x0,x:(r7+$3e)
fzcurve:
        move    x:(r7+$33),a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$32),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        move    a,x:(r7+$34)
        rts

; Six glides, then N = 1 - m. Straight-line, one rts.
fz_glide:
        move    x:(r7+$20),a
        move    x:(r7+$21),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$21)
        move    x:(r7+$22),a
        move    x:(r7+$23),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$23)
        move    x:(r7+$24),a
        move    x:(r7+$25),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$25)
        move    x:(r7+$26),a
        move    x:(r7+$27),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$27)
        move    x:(r7+$28),a
        move    x:(r7+$29),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$29)
        move    x:(r7+$2a),a
        move    x:(r7+$2b),x0
        sub     x0,a
        asr     #6,a,a
        add     x0,a
        move    a1,x:(r7+$2b)
        move    #>$7fffff,a
        move    x:(r7+$2b),x0
        sub     x0,a
        move    a,x:(r7+$47)
        rts

; SUST, one channel: in x:(r0), state block at r5; out in a (the caller's
; store limits it to full scale). Straight-line, one rts.
fz_sust:
; Dry, then half scale.
        move    x:(r0),a
        move    a,x:(r5+$a)
        asr     #1,a,a
        move    a1,x1
; Input high-pass: s += HPK (h - s), hp = h - s.
        move    x:(r5+$0),b
        move    x:(r5+$1),b0
        move    x1,a
        move    x:(r5+$0),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$31),y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x1
; Band-limit before the curve: s += KB (hp - s), lp = s.
        move    x:(r5+$2),b
        move    x:(r5+$3),b0
        move    x1,a
        move    x:(r5+$2),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$23),y1
        mac     x0,y1,b
        move    b1,x:(r5+$2)
        move    b0,x:(r5+$3)
        move    b1,x0
; Stage 1: gain (G x 512 at half scale), the curve on the clamp, halved.
        move    x:(r7+$21),y1
        mpy     x0,y1,a
        asl     #9,a,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$32),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        asr     #1,a,a
        move    a,x0
; Stage 2: x20 (10/256 x 512 at half scale), the same curve, quarter scale.
        move    #>$050000,y1
        mpy     x0,y1,a
        asl     #9,a,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$32),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        asr     #2,a,a
        move    a,x1
; Tone low-pass: s += KT (q - s), lp = s.
        move    x:(r5+$4),b
        move    x:(r5+$5),b0
        move    x1,a
        move    x:(r5+$4),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$25),y1
        mac     x0,y1,b
        move    b1,x:(r5+$4)
        move    b0,x:(r5+$5)
; Tone high-pass at 1.6 kHz: s += KH (q - s), hp = q - s;
; t = lp + M (hp - lp).
        move    x:(r5+$6),b
        move    x:(r5+$7),b0
        move    x1,a
        move    x:(r5+$6),y0
        sub     y0,a
        move    a,x0
        move    #>$1a1798,y1
        mac     x0,y1,b
        move    b1,x:(r5+$6)
        move    b0,x:(r5+$7)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    x:(r5+$4),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$27),y1
        mpy     x0,y1,a
        move    x:(r5+$4),y0
        add     y0,a
        move    a,x1
; DC blocker, 10 Hz: s += KD (t - s), y = t - s.
        move    x:(r5+$8),b
        move    x:(r5+$9),b0
        move    x1,a
        move    x:(r5+$8),y0
        sub     y0,a
        move    a,x0
        move    #>$002ea7,y1
        mac     x0,y1,b
        move    b1,x:(r5+$8)
        move    b0,x:(r5+$9)
        move    x1,a
        move    b1,y0
        sub     y0,a
; VOL, back to full scale (x4), limited.
        move    a,x0
        move    x:(r7+$29),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
; MIX: wet m + dry N.
        move    x:(r7+$2b),y1
        mpy     x0,y1,a
        move    x:(r5+$a),x0
        move    x:(r7+$47),y1
        mac     x0,y1,a
        rts

; VINT and CLIP, one channel: as fz_sust with the bias, one stage and a
; low-pass tone. Straight-line, one rts.
fz_one:
        move    x:(r0),a
        move    a,x:(r5+$a)
        asr     #1,a,a
        move    a1,x1
; Input high-pass.
        move    x:(r5+$0),b
        move    x:(r5+$1),b0
        move    x1,a
        move    x:(r5+$0),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$31),y1
        mac     x0,y1,b
        move    b1,x:(r5+$0)
        move    b0,x:(r5+$1)
        move    x1,a
        move    b1,y0
        sub     y0,a
        move    a,x1
; Band-limit.
        move    x:(r5+$2),b
        move    x:(r5+$3),b0
        move    x1,a
        move    x:(r5+$2),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$23),y1
        mac     x0,y1,b
        move    b1,x:(r5+$2)
        move    b0,x:(r5+$3)
        move    b1,x0
; Gain and bias, the curve, less the curve of the bias, quarter scale.
        move    x:(r7+$21),y1
        mpy     x0,y1,a
        asl     #9,a,a
        move    x:(r7+$33),x1
        add     x1,a
        move    a,x0
        move    x0,x1
        move    x0,y1
        mpy     x0,y1,b
        move    b,y1
        mpy     x0,y1,b
        move    x1,a
        sub     b,a
        move    a,y1
        move    x:(r7+$32),x0
        mpy     x0,y1,b
        move    x1,a
        add     b,a
        move    x:(r7+$34),x0
        sub     x0,a
        asr     #2,a,a
        move    a,x1
; Tone low-pass: t = lp.
        move    x:(r5+$4),b
        move    x:(r5+$5),b0
        move    x1,a
        move    x:(r5+$4),y0
        sub     y0,a
        move    a,x0
        move    x:(r7+$25),y1
        mac     x0,y1,b
        move    b1,x:(r5+$4)
        move    b0,x:(r5+$5)
        move    b1,x1
; DC blocker.
        move    x:(r5+$8),b
        move    x:(r5+$9),b0
        move    x1,a
        move    x:(r5+$8),y0
        sub     y0,a
        move    a,x0
        move    #>$002ea7,y1
        mac     x0,y1,b
        move    b1,x:(r5+$8)
        move    b0,x:(r5+$9)
        move    x1,a
        move    b1,y0
        sub     y0,a
; VOL, x4, limited; MIX.
        move    a,x0
        move    x:(r7+$29),y1
        mpy     x0,y1,a
        asl     #2,a,a
        move    a,x0
        move    x:(r7+$2b),y1
        mpy     x0,y1,a
        move    x:(r5+$a),x0
        move    x:(r7+$47),y1
        mac     x0,y1,a
        rts
