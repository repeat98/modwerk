; ---------------------------------------------------------------------------
; TAPEHEAD -- Octamod DSP insert, port of JClones_TapeHead.jsfx (MIT,
; Copyright (c) 2026 JClones): a small analog-tape saturation. A 2-state
; coupled recursion (not a biquad -- derivation below) drives two cubic
; "smoothstep" waveshapers plus a fixed-gain term, summed and trimmed.
;
; Written in octabam (12 Sep 2026; passed `make check REMIX=tapehead_test`
; and was heard on a unit). Ported to the Octamod SDK 2 Oct 2026, when the
; code was first RUN against the float JSFX reference (standalone dsp_host,
; one instance, 16-frame blocks; verify.py). That run found three defects,
; all fixed here:
;
;   1. Every branchless MIN stage computed M+HI-|M-HI| without the final
;      /2, so it returned 2*min. Smoothstep therefore ran at twice the drive
;      and evaluated past |v| = 1, where 1.5v - 0.5v^3 folds back; the y3
;      output clamp passed 2*y3. Fixed: `asr #$1,b,b` after each of the six
;      min stages. (An octabam note had suspected it by algebra.)
;   2. |g3|*y3c reaches 1.16, and was stored to r7 at full scale, where the
;      store limits it to 0.99999. Now the HALF is stored and doubled in the
;      accumulator just before the subtract.
;   3. COLOR compared the raw word with 1, but page-1 values arrive as
;      value<<16 (docs/remixer/HARNESS.md; miniverb's RATE decodes the same
;      way), so MEDIUM selected BRIGHT. It now compares with $010000.
;
; Measured after the fixes (verify.py): worst peak error 4.7e-4 against the
; float JSFX over COLOR x DRIVE {0,36,127} x TRIM {0,18,127} x impulse,
; step and 220 Hz-12 kHz tones at -2 dBFS. Before them: 1.6.
;
; 2 Oct 2026, after the hardware listen ("saturates less than the JSFX"):
; the arithmetic was right, the LEVEL was not. The unit applies AMP VOL as
; (v/127)^2 BEFORE the FX chain, so at the default VOL 64 a 0 dBFS sample
; reaches this module at 0.254 FS, -11.9 dB below what the JSFX sees in a
; DAW. TapeHead is level-dependent, so DRIVE 36 measured 22 dB less THD
; than the JSFX on the same sample. Fixed by INPUT_GAIN (note 5). Its 12
; words were paid back in the recursion: each multiply-and-add is one `mac`
; (exactly the old mpy + add/sub) and y1n/y3 go to y1 from the accumulator
; instead of being reloaded from the word just stored. Output bit-identical.
;
; Disassembled (dsp56kDisassemble): every `mpy y1,y0` / `x0,y1` / `x1,y0`
; and every other operand pair used below decodes as signed, so the
; polynomials' negative coefficients in y0 are safe.
; The knob squares are `mpy x0,x0`: the two `mpy x0,x1` octabam had there
; encoded as mpysu, which the Octamod build refuses unless audited. No
; mpysu remains; verify.py pins that.
;
; 26 Dec 2026, for the DSP's cycles: one loop body renders the left channel's
; block, then the right one's, without a bsr or a branch inside; the parameters
; and constants are read with parallel moves along r4. The min/max stages went:
; the accumulator's own limiter clamps v and y3 at the same bounds. Output
; bit-identical to the code before (verify.py holds it to that code's
; arithmetic). The sample loop is straight-line.
;
; WHY THIS SHAPE (read before touching the constants):
;
; 1. TapeHead's y1/y2 state is NOT naturally bounded to +/-1, same class of
;    problem as Inflator's TPT integrator (see inflator.asm's own header).
;    Measured (not assumed): for ANY input sequence bounded by +/-1, the
;    exact worst-case |y1|/|y2| is the L1 norm of each state's impulse
;    response (computed analytically per Color, in octabam's sim_tapehead_fixed.py
;    own header) -- 1.40 to 1.46 for y1, 1.40 to 1.95 for y2. Storing state
;    at HALF (Inflator's own Km1 fix) would leave only ~2% headroom against
;    the worst case -- too tight to trust without hardware to check it on.
;    This module stores y1/y2 (and the transient y3) at QUARTER instead
;    (headroom shift 2, true range to just under +/-4, ~2x the measured
;    worst case), and folds that /4 factor straight through the recursion
;    algebraically:
;        Y1[n] = Y1[n-1] + k2*Y2[n-1]
;        Y3[n] = k1*Y1[n] + Y2[n-1] - Xs[n]      (Xs = x/4, the ONLY extra
;                                                  step -- x itself is never
;                                                  needed unshifted again)
;        Y2[n] = Y2[n-1] + k3*Y3[n]
;    identical in form to the JSFX's own un-scaled recursion, because every
;    term on both sides of every line carries the same /4 factor and
;    cancels. No per-term undo-shift inside the recursion itself -- only at
;    the three points something derived from the state has to become an
;    mpy operand or leave the sample loop (drive_k into smoothstep(),
;    g3 into the output sum, trim_k at the very end).
;
; 2. Every mpy below follows this project's confirmed-by-testing
;    convention (Inflator's onepole/waveshape headers; CLAUDE.md's mpy
;    trap): the operand that can be NEGATIVE goes first; a guaranteed
;    non-negative magnitude goes second. k3 and g3 are FIXED constants
;    that are ALWAYS negative here (not sometimes-negative data, always --
;    g3 doesn't even depend on any knob), so their MAGNITUDE is what's
;    stored and multiplied (second operand), with the known sign applied
;    afterward as a SUBTRACT instead of an add. This makes every mpy safe
;    regardless of which specific register pair turns out to encode signed
;    vs. mpysu, because the second operand is never negative at runtime.
;    the polynomials are the exception: their coefficients (y0) are
;    negative for several fitted terms, which is safe because `mac y1,y0`
;    disassembles as a SIGNED mac (see the header).
;
; 3. v1 scope, deliberate (not a bug worked around -- same character as
;    Inflator's CLIP=on-only decision):
;      - Clip is always effectively ON. The JSFX's "Clip: off" mode lets
;        internal values run past +/-1 for a softer feel; this hardware's
;        Q1.23 format cannot represent that at all (same reasoning as
;        Inflator's CLIP knob), so v1 doesn't expose the "off" position.
;        Because Clip=on is *also* the JSFX's own default, this changes
;        nothing about the default sound.
;      - The JSFX's input clip and output clip are both LIMITING moves
;        (`move a,x0` from an accumulator whose extension is in use
;        saturates to +/-1, Inflator's own "LIMITING move"), applied at
;        the JSFX's scale, i.e. to 4x and to y before the /4 of note 5.
;      - Drive and Trim are exposed as smooth 128-position knobs (poly6
;        fits over the knob fraction) rather than the JSFX's 10/22-step
;        integer sliders -- a deliberate UI choice, not a limitation: the
;        underlying formula and range are unchanged, only the granularity,
;        matching how Inflator/Fattener both turn their own knobs into
;        continuous 128-value quantities. Color stays a genuine 3-way
;        select (a different fixed filter frequency per position, not a
;        continuous quantity).
;
; 4. Constants from gen_constants.py's math (not hand-typed) --
;    Color's K2/K3_MAG are exact (SR=44100, only 3 possible settings, no
;    runtime sin() on this chip); DRIVE16/TRIM_K are degree-5 poly6 fits
;    over the knob fraction (t = raw/128, no shift needed -- "value<<16
;    already IS value/128 in Q1.23", per inflator.asm's own header); K1
;    and G3_MAG_HALF are single fixed constants with no knob dependence
;    at all (K1=5/7 always; g3 depends only on K1 and a fixed 1.4 pivot
;    that's constant because this project's SR is always under 88.2 kHz).
;
; 5. INPUT_GAIN = 4 (+12.04 dB), fixed. The module computes
;        out = JSFX(4x) / 4
;    so a 0 dBFS sample at the default AMP VOL 64 (0.254 FS here) drives
;    the tape model as a 0 dBFS sample drives the JSFX (1.016 vs 1.0), and
;    the /4 after it keeps the JSFX's wet/dry level relation. A power of two,
;    so it costs shifts, not a multiply: the /4 headroom of note 1 absorbs
;    the x4 on the way in. Above VOL 64 a full-scale sample reaches the
;    JSFX's input clip, as a sample hotter than 0 dBFS would in a DAW; AMP
;    VOL is therefore a second drive control. Character's TAPE took the same lesson (+12 dB DRV drive,
;    23 Sep 2026, "much too subtle" on the unit).
;
; r7 memory map (12 words):
;   $00  L y1, $01 L y2, $02 R y1, $03 R y2   (persistent, true/4)
;   $04-$0b, per block, in the order the sample loop reads them:
;   $04 K2, $05 K1, $06 |K3|, $07 DRIVE16, $08 HI (+1 true, /4 scale),
;   $09 |g3|/2, $0a the g3 term (per-sample scratch), $0b TRIM_K
; ---------------------------------------------------------------------------

; Constants inlined directly at every use site -- this assembler rejects
; `equ` (see inflator.asm's own header for why). Kept here as a lookup
; table since the raw hex means nothing on its own:
;   Color NORMAL (2100 Hz): K2=$2627A2  K3_MAG=$356AB0
;   Color MEDIUM (3680 Hz): K2=$425882  K3_MAG=$5CE250
;   Color BRIGHT (5000 Hz): K2=$5944C4  K3_MAG=$7CF9E0
;   K1 (5/7, fixed)              = $5B6DB6
;   G3_MAG_HALF (|g3|/2, fixed)  = $4A23CF
;   DRIVE16 poly6 (headroom shift 0): p0=$066576 p1=$0EE664 p2=$0F580E
;                                     p3=$1342CD p4=$FCB5F2 p5=$0B61C8
;   TRIM_K poly6 (headroom shift 2, asl #2 after the polynomial):
;                                     p0=$1665E5 p1=$C9EFD6 p2=$407484
;                                     p3=$CFA940 p4=$167522 p5=$FB15DA
;   Y3-for-output upper clamp (true/4 scale): +1/4=$1FFFFF
; All from gen_constants.py's math.

; ---------------------------------------------------------------------------
init:
        move    #0,a
        move    a,x:(r7+$0)
        move    a,x:(r7+$1)
        move    a,x:(r7+$2)
        move    a,x:(r7+$3)
        rts

; ---------------------------------------------------------------------------
proc:
; ---- once per call: COLOR -> K2/|K3|, DRIVE and TRIM -> DRIVE16/TRIM_K, each
; a degree-5 polynomial by powers of t = raw/128. r4 lays the loop's words out
; in the order the loop reads them. ----
        move    #>$ffffff,m0
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        lua     (r7+$4),r4
        move    x:(r6+$2),a             ; COLOR, value<<16
        move    #>$2627A2,x0            ; NORMAL
        move    #>$356AB0,y0
        tst     a
        beq     tpcol
        move    #>$425882,x0            ; MEDIUM
        move    #>$5CE250,y0
        cmp     #>$010000,a
        beq     tpcol
        move    #>$5944C4,x0            ; BRIGHT
        move    #>$7CF9E0,y0
tpcol:
        move    x0,x:(r4)+              ; K2
        move    #>$5B6DB6,x0
        move    x0,x:(r4)+              ; K1
        move    y0,x:(r4)+              ; |K3|
        move    x:(r6+$0),x0
        move    #>$066576,a
        mpy     x0,x0,b         #>$0EE664,y0
        mac     y0,x0,a         #>$0F580E,y0
        move    b,y1                    ; t^2
        mpy     x0,y1,b
        mac     y1,y0,a         #>$1342CD,y0
        move    b,y1                    ; t^3
        mpy     x0,y1,b
        mac     y1,y0,a         #>$FCB5F2,y0
        move    b,y1                    ; t^4
        mpy     x0,y1,b
        mac     y1,y0,a         #>$0B61C8,y0
        move    b,y1                    ; t^5
        mac     y1,y0,a
        move    #>$1FFFFF,x0
        move    a,x:(r4)+               ; DRIVE16
        move    x0,x:(r4)+              ; HI = +1 true, /4 scale
        move    #>$4A23CF,x0
        move    x0,x:(r4)+              ; |g3|/2
        move    (r4)+
        move    x:(r6+$1),x0
        move    #>$1665E5,a
        mpy     x0,x0,b         #>$C9EFD6,y0
        mac     y0,x0,a         #>$407484,y0
        move    b,y1                    ; t^2
        mpy     x0,y1,b
        mac     y1,y0,a         #>$CFA940,y0
        move    b,y1                    ; t^3
        mpy     x0,y1,b
        mac     y1,y0,a         #>$167522,y0
        move    b,y1                    ; t^4
        mpy     x0,y1,b
        mac     y1,y0,a         #>$FB15DA,y0
        move    b,y1                    ; t^5
        mac     y1,y0,a
        asl     #$2,a,a
        move    #>$2,n0
        move    a,x:(r4)                ; TRIM_K
        lua     (r7+$4),r4
        move    #>$6,n4
        move    r7,r5
        lua     (r0)+,r1                ; the right channel

        do      #2,>tpchan
        do      n7,>tpsmp
        move    x:(r0),b
        asl     #$2,b,b                 ; 4x (INPUT_GAIN)
        move    x:(r5)+,a       b,y0    ; y1; clip(4x), a limiting move
        tfr     y0,b            x:(r5)-,x0      ; y2
        asr     #$2,b,b                 ; Xs = clip(4x)/4
        move    x:(r4)+,x1      b,y0    ; K2; Xs
        mac     x1,x0,a         x:(r4)+,y1      ; y1n = y1 + k2 y2; K1
        tfr     x0,a            a,x1    ; x1 = y1n
        mac     y1,x1,a         x:(r4)+,y1      ; |K3|
        sub     y0,a            x:(r4)+,y0      ; y3 = k1 y1n + y2 - Xs; DRIVE16
        mpy     x1,y0,b         x1,x:(r5)+      ; P1 = y1n DRIVE16; keep y1n
        tfr     x0,a            a,x0    ; x0 = y3
        mac     -x0,y1,a        b,y1    ; y2n = y2 - |k3| y3; y1 = P1, 24 bits
        tfr     x0,b            x:(r4)+,x0      ; HI
        cmp     x0,b            a,x1    ; x1 = y2n
        tgt     x0,b                    ; y3c = min(y3, HI); the limiter does the lower side
        mpy     x1,y0,a         x1,x:(r5)-      ; P2 = y2n DRIVE16; keep y2n
        asl     #$2,b,b
        tfr     y1,a            a,x1    ; a = P1, x1 = P2, 24 bits
        asl     #$6,a,a
        tfr     x1,b            x:(r4)+,x0      b,y1    ; |g3|/2; y1 = clip(y3)
        asl     #$6,b,b
        mpy     x0,y1,a         a,x0    ; g3 term, half; x0 = v1 = clip(64 P1)
        mpy     x0,x0,b         b,y0    ; v1^2; y0 = v2
        mpy     y0,y0,a         a,x:(r4)+       ; v2^2; keep the g3 term
        move    b,y1
        mpy     x0,y1,b         a,x1    ; v1^3
        mpy     x1,y0,a                 ; v2^3
        tfr     x0,b            b,y1
        sub     y1,b            a,x1
        tfr     y0,a
        sub     x1,a
        asr     b
        add     x0,b            x:(r4)-,y1      ; s1 = 1.5 v1 - 0.5 v1^3; TRIM_K
        asr     a               x:(r4)-n4,x0    ; the g3 term
        add     y0,a            b,x1    ; s2; x1 = s1
        tfr     x1,b
        sub     x0,b            a,y0    ; y0 = s2
        sub     x0,b
        add     y0,b                    ; s1 + s2 - |g3| y3c
        asr     #$2,b,b
        move    b,x0
        mpy     x0,y1,a
        asl     #$2,a,a                 ; y
        move    a,x0                    ; clip(y), a limiting move
        tfr     x0,a
        asr     #$2,a,a                 ; /4: undo INPUT_GAIN
        move    a,x:(r0)+n0
tpsmp:
        move    r1,r0
        move    (r5)+
        move    (r5)+
tpchan:
        rts
