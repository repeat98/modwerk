; ---------------------------------------------------------------------------
; BUS COMP -- a stereo-linked bus compressor, an Octamod DSP insert.
; Original design (Andrey-Sidorkin, December 2026). manifest.py has the
; overview and generates every table constant.
;
; Insert contract: frames in place at x:(r0)/x:(r0+1), knobs from r6, state
; in this instance's r7 block ($00..$3f, cleared by init). No buffer.
;
; Per sample:
;   d    = (L + R) / 2
;   hp   = SCHP biquad(d)  (direct form I, coefficients /4; OFF is an exact wire)
;   e   += (|hp| - e) * (rising ? KATK : KREL)          the peak follower
;   G, M, S ramp towards their per-block targets (no block-rate steps)
;   y    = clip(x * G * 8)                              gain
;   w    = y + S ((z - z^3/3) / 4 - h), z = clip(4 h)    SAT drives only h = y - lo, lo = one-pole(y)
;                                                        at 150 Hz: the low end passes clean
;   w    = lo + m (h + S (driven - h))                 SAT's make-up, on the band SAT drives
;   out  = dry + M * (w - dry)                          MIX 0 = the dry word exactly
;   LCMP: lo = low-pass(x) at the SCHP frequency, per channel; x G becomes x G + (K lo) G,
;   summed in the accumulator so a hot bass does not clip before the gain (K = gL - 1, so the
;   high band passes and the low band is at gL; K 0 adds nothing). el follows |lo of (L + R)/2| (5 ms / 250 ms).
; Per block:
;   es  += (e - es) * (rising ? 0.25 s : 1.6 s)          AUTO's slow follower
;   KREL = for a note, tempo24 x its factor x 4; AUTO its own coefficient
;   lev  = REL AUTO ? max(e, es / sqrt 2) : e
;   L32  = log2(lev) / 32                                clb, normf, table
;   gr32 = max(0, L32 - thr32) * (1 - 1 / RAT)           kept at r7 $13 for a meter
;   G    = 2^(32 (mk32 - gr32 - 3/32))                   gain / 8, exp2 table, normf
;   m    = 1 + u + u^2 + u^3 (~ 1 / (1 - u)), u = S d(Lh), Lh = the last block's peak |h|, the
;          level into the saturator, d = 1 - its RMS out / in at that peak (T[SC_BASE], 3 dB steps,
;          interpolated); kept / 2 at $30 (L), $31 (R) and eased towards over 50 ms, so each
;          channel keeps its level and the image stays put
;   LCMP: av follows log2(el)/32 (2 s, held while el is 12 dB or more under it; after 2 s of that
;   it falls 1 dB a second while el is over -60 dBFS, so a quieter part is found again);
;   gL = 2^(32 (m - gr)): gr 3:1 from av - 3 dB, at most 3 dB, m its running level; K = 0 when
;   LCMP is OFF or SCHP is OFF, and fades to 0 as el falls from -60 to -66 dBFS; K ramps, its last 16 LSB snapped.
;
; Levels and gains are in log2 / 32, so -32..0 octaves fit a fraction. The
; gain is kept / 8 (18 dB of headroom for MKUP) and restored by asl #3.
;
; r7 map:
;   The sample loop walks three regions with pointers (r1 reads, r2 writes $00..$11; r3 reads
;   $12..$1e; r4 reads $1f..$23; r5 reads $05..$08 once per channel), so their order is the loop's:
;   $00 d2  $01 d1  $02 y2  $03 y1   (SCHP biquad)          $04 e
;   $05 K (run)  $06 G (run)  $07 S (run)  $08 M (run)
;   $09 L x2  $0a R x2  $0b L x1  $0c R x1  $0d L y2  $0e R y2  $0f L lo (y1)  $10 R lo (y1)
;   $11 el
;   $12 b2/4  $13 b0/4  $14 b1/4  $15 -a2/4  $16 -a1/4  $17 KATK  $18 KREL
;   $19 dK  $1a dG  $1b dS  $1c dM  $1d el attack  $1e el release
;   $1f..$23 low-pass b0/4 b2/4 b1/4 -a2/4 -a1/4
;   $24 es  $25 gr32 (the gain reduction, >= 0, for a meter)  $26 REL index (6 = AUTO)  $27 slope
;   $28 scratch count  $29 thr32  $2a mk32 - 3/32  $2b av (starts at -18 dBFS)  $2c SCHP index  $2d Ll32
;   $2e av's coefficient this block  $2f m, the make-up (gr's running level)
;   $30 SAT's make-up / 2, L and $31 R (start at 1/2: unity)
;   $32 L lo, $33 R lo (SAT's 150 Hz split)  $34 L y, $35 R y (scratch)  $36 the block's peak |h|, L and $37 R
;   $38 blocks since el was last within 12 dB of av (stops at 2 s)
;   $39 the tempo word's offset from r6 ($19 on FX1, $13 on FX2; init)
; The meter: gr32 ($25) >> 7 goes out every call through the stream (the slot record's word 2).
;
; Every mpy and mac is x0,y1 / x1,y0 / y1,y0 / x0,x0 (the signed encodings).
; Every Tcc reads the compare directly above it, with only moves between.
; The per-block part has no branches; the sample loop calls nothing.
; ---------------------------------------------------------------------------

init:
        clr     a
        move    r7,r5
        move    #>$ffffff,m5
        do      #>64,>bc_zeroend
        move    a,x:(r5)+
bc_zeroend:
        move    #>$f40a83,x0            ; -18 dBFS in log2 / 32 (manifest.py LC_START)
        move    x0,x:(r7+$2b)
        move    #>$400000,x0            ; SAT's make-up starts at unity
        move    x0,x:(r7+$30)
        move    x0,x:(r7+$31)
; Which slot: state blocks are $6100 + $100 (3 position + slot), FX1 first (as Phaser).
        move    r7,a
        move    #>$6100,x0
        sub     x0,a
        asr     #8,a,a
        move    #>3,x0
        do      #8,>bc_md
        cmp     x0,a
        blt     bc_mn
        sub     x0,a
bc_mn:
        nop
bc_md:
        nop
        move    #>$19,x0
        move    #>1,y0
        cmp     y0,a
        bne     bc_f1
        move    #>$13,x0
bc_f1:
        move    x0,x:(r7+$39)
        rts

proc:
        move    #>$ffffff,m5
        move    #>$fab1e0,r4            ; the P table (manifest.py TABLE)
; ===========================================================================
; PER BLOCK
; ===========================================================================
; ---- ATK, slot 3: KATK = T[idx] for 0..5, T[ATK7 159] for 6 (100 ms) and over --
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$5,x0
        cmp     x0,a
        move    #>$9f,x0
        tgt     x0,a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5),x0
        move    x0,x:(r7+$17)
; ---- REL, slot 4: T[6 + min(idx, 6)]. 0..5 (1/32 .. a bar) are a factor:
; coefficient = tempo24 x factor x 4, from the project tempo every block (no
; clock of our own); 6 (AUTO) is the coefficient itself.
        move    x:(r6+$4),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$6,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$26)
        add     #>$000006,a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5),x1               ; the note's factor, or AUTO's coefficient
; tempo24, clean: none or under 30 BPM is 120, over 300 is 300
        move    r6,r5
        move    x:(r7+$39),n5
        nop
        move    x:(r5+n5),b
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
        move    b1,x0
        move    x1,y1
        mpy     x0,y1,b
        asl     #$2,b,b                 ; tempo24 x factor x 4
        move    x:(r7+$26),a
        move    #>$5,x0
        cmp     x0,a
        tgt     x1,b                    ; 6: AUTO
        move    b1,x:(r7+$18)
; ---- RAT, slot 6 (r6+$c bits 16-23): slope = T[13 + min(idx, 3)] ------------------------------
        move    x:(r6+$c),a
        and     #>$7f0000,a
        asr     #$10,a,a
        move    #>$3,x0
        cmp     x0,a
        tgt     x0,a
        add     #>$00000d,a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5),x0
        move    x0,x:(r7+$27)
; ---- SCHP, slot 7 (r6+$c bits 8-15): five coefficients at T[17 + 5 idx] ----
        move    x:(r6+$c),a
        and     #>$7f00,a
        asr     #$8,a,a
        move    #>$4,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$2c)
        move    a1,x0
        asl     #$2,a,a
        add     x0,a
        add     #>$000011,a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5)+,x0
        move    x0,x:(r7+$13)
        move    p:(r5)+,x0
        move    x0,x:(r7+$14)
        move    p:(r5)+,x0
        move    x0,x:(r7+$12)
        move    p:(r5)+,x0
        move    x0,x:(r7+$16)
        move    p:(r5),x0
        move    x0,x:(r7+$15)
; ---- THRS, slot 0: thr32 = (i - 40) dBFS = i/128 * 128/192.66 - 40/192.66, at most 40 (0 dB);
; the fraction (bits 8-15) of an LFO or a scene is kept, here and in MKUP; a knob at rest has none
        move    x:(r6+$0),a
        and     #>$7fff00,a
        move    #>$280000,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        move    #>$550a97,y1
        mpy     x0,y1,a
        add     #>$e56cb1,a
        move    a,x:(r7+$29)
; ---- MKUP, slot 1: mk32 - 3/32, at most 20 (+15 dB): an LFO or a scene sends more --
        move    x:(r6+$1),a
        and     #>$7fff00,a
        move    #>$140000,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x0
        move    #>$550a97,y1
        mpy     x0,y1,a
        add     #>$f0ad96,a
        move    a,x:(r7+$2a)
; ---- AUTO's slow follower, at the block rate --------------------------------
        move    x:(r7+$24),y1            ; es
        move    x:(r7+$4),a             ; e
        sub     y1,a                    ; e - es: negative falls
        move    a,x1
        move    #>$002f85,b             ; 0.25 s
        move    #>$00076e,y0            ; 1.6 s
        tmi     y0,b
        move    b,y0
        move    y1,a
        mac     x1,y0,a
        move    a,x:(r7+$24)
; ---- the level: AUTO max(e, es / sqrt 2), otherwise e; floored at 2^-20 ----
        move    a,x0
        move    #>$5a827a,y1
        mpy     x0,y1,a
        move    a,x0
        move    x:(r7+$4),b
        cmp     x0,b
        tlt     x0,b
        move    x:(r7+$26),a
        move    #>$6,x0
        cmp     x0,a
        move    x:(r7+$4),x0
        tne     x0,b
        move    #>$000008,x0
        cmp     x0,b
        tlt     x0,b
; ---- L32 = (c + log2 m) / 32, lev = m 2^c, m in [0.5, 1) -------------------
        clb     b,a
        normf   a1,b
        move    a1,x:(r7+$28)           ; c, 0 .. -19
        move    b,a
        move    #>$400000,x0
        sub     x0,a                    ; m - 1/2, 22 bits
        move    a1,x1
        asr     #$11,a,a                ; idx 0..31
        add     #>$00002a,a             ; LOG_BASE 42
        move    a1,n5
        move    x1,a
        and     #>$1ffff,a
        asl     #$6,a,a                 ; frac
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        nop
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; log2(m) / 32
        move    x:(r7+$28),b
        asl     #$12,b,b                ; c / 32
        add     b,a                     ; L32
; ---- gr32 = max(0, L32 - thr32) * slope ------------------------------------
        move    x:(r7+$29),x0
        sub     x0,a
        move    #>$000000,x0
        tlt     x0,a
        move    a,x0
        move    x:(r7+$27),y1
        mpy     x0,y1,a
        move    a,x:(r7+$25)
; ---- g32 = mk32 - 3/32 - gr32, at least -1/2 (-96 dB) -----------------------
        move    a,x0
        move    x:(r7+$2a),a
        sub     x0,a
        move    #>$c00000,x0
        cmp     x0,a
        tlt     x0,a
; ---- G = 2^(32 g32) = 2^(f - 1) >> (15 - n), v = g32 + 1/2 = (n + f) / 32 --
        move    #>$400000,x0
        add     x0,a
        move    a,x1                    ; v in [0, 1/2)
        move    x1,a
        asr     #$12,a,a
        move    a1,x:(r7+$28)           ; n, 0..15
        move    x1,a
        and     #>$3ffff,a
        asl     #$5,a,a                 ; f
        move    a1,x1
        move    x1,a
        asr     #$12,a,a                ; idx 0..31
        add     #>$00004b,a             ; EXP_BASE 75
        move    a1,n5
        move    x1,a
        and     #>$3ffff,a
        asl     #$5,a,a                 ; the fraction between entries
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        nop
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; 2^(f - 1) in [0.5, 1]
        move    x:(r7+$28),b
        neg     b
        add     #>$00000f,b             ; 15 - n >= 0: a right shift
        normf   b1,a
; ---- the three ramps: d = (target - run) / 16 -------------------------------
        move    x:(r7+$6),x0
        sub     x0,a
        asr     #$4,a,a
        move    a,x:(r7+$1a)
; MIX, slot 8 (r6+$d bits 16-23): M = w + w/128, so 127 is within 2^-14 of 1
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a1,x0
        asr     #$7,a,a
        add     x0,a
        move    x:(r7+$8),x0
        sub     x0,a
        asr     #$4,a,a
        move    a,x:(r7+$1c)
; SAT, slot 9 (r6+$d bits 8-15): S = (w + w/128) / 2, the driven branch's share
; (at most half: the full branch at 127 was too much drive)
        move    x:(r6+$d),a
        and     #>$7f00,a
        asl     #$8,a,a
        move    a1,x0
        asr     #$7,a,a
        add     x0,a
        asr     #$1,a,a
        move    x:(r7+$7),x0
        sub     x0,a
        asr     #$4,a,a
        move    a,x:(r7+$1b)
; ---- SAT's make-up, per block and channel: m / 2 = (1 + u + u^2 + u^3) / 2, u = S d(Lh) -----
; r3 walks the peaks $36, $37; the make-ups $30, $31 are 6 under them
; Lh = log2(the last block's peak |h|) / 32, measured where SAT drives (whatever SCHP does to the
; detector); v = Lh + 8/32 in [0, 18/64): d = T[SC_BASE 140 + 64 v], interpolated
        move    #>$ffffff,m3
        lua     (r7+$36),r3
        move    #>$fffffa,n3
        do      #2,>bc_scend
        move    x:(r3),b
        move    #>$000000,x0
        move    x0,x:(r3)               ; a new block's peak
        move    #>$000008,x0
        cmp     x0,b
        tlt     x0,b                    ; floored at 2^-20
        clb     b,a
        normf   a1,b
        move    a1,x:(r7+$28)           ; c
        move    b,a
        move    #>$400000,x0
        sub     x0,a
        move    a1,x1
        asr     #$11,a,a
        add     #>$00002a,a             ; LOG_BASE 42
        move    a1,n5
        move    x1,a
        and     #>$1ffff,a
        asl     #$6,a,a
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        nop
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; log2(m) / 32
        move    x:(r7+$28),b
        asl     #$12,b,b
        add     b,a                     ; Lh
        add     #>$200000,a             ; + 8/32
        move    #>$000000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$23ffff,x0
        cmp     x0,a
        tgt     x0,a
        move    a1,x1
        asr     #$11,a,a                ; idx 0..17, 3 dB a step from -48 dB
        add     #>$00008c,a             ; SC_BASE 140
        move    a1,n5
        move    x1,a
        and     #>$1ffff,a
        asl     #$6,a,a                 ; frac
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        nop
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; d
        move    a,x0
        move    x:(r7+$7),y1           ; S
        mpy     x0,y1,a                 ; u = S d
        move    a,x0
        move    a,y1
        mpy     x0,x0,b                 ; u^2
        add     b,a
        move    b,y0
        mpy     y1,y0,b                 ; u^3
        add     b,a
        asr     #$1,a,a
        add     #>$400000,a             ; target m / 2
        move    x:(r3+n3),x0
        sub     x0,a
        move    a,x1
        move    #>$00ece9,y0            ; 50 ms at the block rate (manifest.py SC_EASE)
        move    x0,a
        mac     x1,y0,a
        move    a,x:(r3+n3)
        move    (r3)+
bc_scend:
; ---- LCMP, per block ----------------------------------------------------------
; the low-pass at the SCHP frequency, T[LP_BASE 108 + 5 idx]
        move    x:(r7+$2c),a
        move    a1,x0
        asl     #$2,a,a
        add     x0,a
        add     #>$00006c,a
        move    a1,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5)+,x0
        move    x0,x:(r7+$1f)
        move    p:(r5)+,x0
        move    x0,x:(r7+$21)
        move    p:(r5)+,x0
        move    x0,x:(r7+$20)
        move    p:(r5)+,x0
        move    x0,x:(r7+$23)
        move    p:(r5),x0
        move    x0,x:(r7+$22)
; el's attack and release, T[LC_BASE 133], T[134]
        move    #>$000085,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    p:(r5)+,x0
        move    x0,x:(r7+$1d)
        move    p:(r5),x0
        move    x0,x:(r7+$1e)
; Ll32 = log2(el) / 32, el floored at 2^-20
        move    x:(r7+$11),b
        move    #>$000008,x0
        cmp     x0,b
        tlt     x0,b
        clb     b,a
        normf   a1,b
        move    a1,x:(r7+$28)
        move    b,a
        move    #>$400000,x0
        sub     x0,a
        move    a1,x1
        asr     #$11,a,a
        add     #>$00002a,a             ; LOG_BASE 42
        move    a1,n5
        move    x1,a
        and     #>$1ffff,a
        asl     #$6,a,a
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        nop
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a
        move    x:(r7+$28),b
        asl     #$12,b,b
        add     b,a                     ; Ll32
        move    a,x:(r7+$2d)
; av += (Ll32 - av) * (rising ? T[135] : T[136]); held while Ll32 - av < T[137] (-12 dB)
        move    #>$000087,n5
        move    r4,r5
        nop
        move    (r5)+n5
        nop
        move    x:(r7+$2b),y1
        sub     y1,a
        move    a,x1
        move    p:(r5)+,b
        move    p:(r5)+,y0
        tmi     y0,b
        move    p:(r5)+,x0
        cmp     x0,a
        move    #>$000000,y0
        tlt     y0,b
        move    b,y0
        move    y1,a
        mac     x1,y0,a
        move    a,x:(r7+$2b)
; held (y0 = 0) for 2 s on end: av falls 1 dB a second while el is over -60 dBFS, so a part that is
; much quieter is found again; shorter gaps, and silence, still hold it
        move    x:(r7+$38),a
        add     #>$000001,a
        move    y0,b
        tst     b
        move    #>$000000,y1
        tne     y1,a                    ; in reach: count again
        move    #>$001588,x0            ; 2 s of blocks (manifest.py LC_WAIT)
        cmp     x0,a
        tgt     x0,a
        move    a1,x:(r7+$38)
        cmp     x0,a
        move    #>$000010,x1            ; 1 dB a second (manifest.py LC_DROP)
        move    x1,b
        tlt     y1,b
        move    x:(r7+$2d),a
        move    #>$d82309,x0            ; -60 dBFS (manifest.py LC_FLOOR)
        cmp     x0,a
        tlt     y1,b
        move    b,x0
        move    x:(r7+$2b),a
        sub     x0,a
        move    a,x:(r7+$2b)
; the low band's gain v (log2 / 32), d = Ll32 - av:
;   gr = clamp((d - T[138]) * 2/3, 0, T[139])     3:1 from 3 dB under av, at most 3 dB, at once
;   m += (gr - m) * av's coefficient               the make-up: gr's running level (2 s, held with av)
;   v  = m - gr                                    so the bass keeps its level, and a note never
;                                                  starts on a boost (m moves slowly)
        move    y0,x:(r7+$2e)           ; this block's coefficient, 0 while av holds
        move    a,x0
        move    x:(r7+$2d),a
        sub     x0,a
        move    p:(r5)+,x0
        sub     x0,a
        move    #>$000000,x0
        tlt     x0,a
        move    a,x0
        move    #>$555555,y1
        mpy     x0,y1,a
        move    p:(r5),x0
        cmp     x0,a
        tgt     x0,a                    ; gr
        move    a,y1
        move    x:(r7+$2f),x0           ; m
        sub     x0,a
        move    a,x1
        move    x:(r7+$2e),y0
        move    x0,a
        mac     x1,y0,a
        move    a,x:(r7+$2f)
        move    a,x0
        move    #>$600000,y0            ; 3/4: the make-up is 1.5 m, since the loud notes carry the level
        mpy     y0,x0,a
        asl     #$1,a,a
        sub     y1,a                    ; v = 1.5 m - gr
        move    p:(r5),x0
        cmp     x0,a
        tgt     x0,a                    ; at most +3 dB
; gL = 2^(32 v): 2^(f - 1) at f = 32 v + 1/2 from the exp2 table is gL / sqrt 2
        asl     #$5,a,a
        move    #>$400000,x0
        add     x0,a
        move    a1,x1
        move    x1,a
        asr     #$12,a,a
        add     #>$00004b,a             ; EXP_BASE 75
        move    a1,n5
        move    x1,a
        and     #>$3ffff,a
        asl     #$5,a,a
        move    r4,r5
        move    a,x0
        move    (r5)+n5
        nop
        move    p:(r5)+,y0
        move    p:(r5),b
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; gL / sqrt 2
        move    a,x0
        move    #>$5a827a,y1
        mpy     x0,y1,a                 ; gL / 2
        move    #>$400000,x0
        sub     x0,a
        asl     #$1,a,a                 ; K = gL - 1, -0.29 .. +0.41
; K = 0 with SCHP OFF or LCMP OFF (slot 10, r6+$e bits 16-23)
        move    x:(r7+$2c),b
        tst     b
        move    #>$000000,x0
        teq     x0,a
        move    x:(r6+$e),b
        and     #>$7f0000,b
        tst     b
        teq     x0,a
; the low-pass comes to rest up to 1711 LSB off zero (SCHP 60), so K fades with el: whole from
; 2^-10 (-60 dBFS), 0 at 2^-11, or that rest would stay in the output as DC once the bass stops
        move    a,x0
        move    x:(r7+$11),b
        move    #>$001000,y0            ; 2^-11 (manifest.py LC_REST)
        move    #>$000000,y1
        sub     y0,b
        tmi     y1,b
        cmp     y0,b
        tgt     y0,b
        asl     #$b,b,b                 ; 0 .. 1
        move    b,y1
        mpy     x0,y1,b
        move    b,x1                    ; K, faded
        move    x:(r7+$11),b
        move    #>$002000,y0
        cmp     y0,b
        tlt     x1,a
; dK = (K - run) / 16; under 16 LSB the run takes K at once, so OFF lands exactly on 0
        move    a,y1
        move    x:(r7+$5),x0
        sub     x0,a
        tfr     a,b
        abs     b
        move    #>$000010,x0
        move    #>$000000,x1
        cmp     x0,b
        tlt     x1,a
        move    y1,b
        sub     a,b
        move    b,x:(r7+$5)
        asr     #$4,a,a
        move    a,x:(r7+$19)
; ===========================================================================
; PER SAMPLE
; ===========================================================================
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    r7,r1                           ; r1 reads, r2 writes the loop's state $00..$11
        move    r7,r2
        lua     (r7+$12),r3                     ; r3 reads the rates $12..$1e
        move    #>$ffffff,m4
        lua     (r7+$1f),r4                     ; r4 reads LCMP's low-pass $1f..$23
        move    #>$ffffef,n1                    ; r1, r2: $00..$11, back by 17
        move    #>$ffffef,n2
        move    #>$fffff4,n3                    ; r3: $12..$1e, back by 12
        move    #>$fffffc,n4                    ; r4: back by 4
        lua     (r7+$5),r5                      ; r5 reads K, G, S, M for each channel
        move    #>$fffffd,n5                    ; r5: back by 3
        do      n7,>bc_end
; ---- detector: d = (L + R) / 2 through the SCHP biquad; the peak follower; the ramps ---------
        move    x:(r0)+,x0                      ; L
        move    x:(r0)-,a                       ; R
        add     x0,a            x:(r1)+,x1      ; L + R; x1 = d2
        asr     a               x:(r3)+,y0      ; d; y0 = b2
        mpy     x1,y0,b         x:(r3)+,x0      a,y1    ; b2 d2; x0 = b0, y1 = d
        mac     x0,y1,b         x:(r1)+,x1      ; + b0 d; x1 = d1
        move    x:(r3)+,y0                      ; b1
        mac     x1,y0,b         x1,x:(r2)+      ; + b1 d1; d2 = d1
        move    y1,x:(r2)+                      ; d1 = d
        move    x:(r1)+,x0                      ; y2
        move    x:(r3)+,y0                      ; -a2
        mac     y0,x0,b         x:(r1)+,x1      ; - a2 y2; x1 = y1
        move    x:(r3)+,y0                      ; -a1
        mac     x1,y0,b         x1,x:(r2)+      ; - a1 y1; y2 = y1
        asl     b
        asl     b
        abs     b               b,x:(r2)+       ; |hp|; y1 = hp
        move    x:(r1)+,x0      b,y1            ; x0 = e, y1 = |hp|
        tfr     y1,a            x:(r3)+,b       ; b = KATK
        sub     x0,a            x:(r3)+,y0      ; |hp| - e: negative falls; y0 = KREL
        tmi     y0,b
        tfr     x0,a            a,x1            ; a = e, x1 = |hp| - e
        move    x:(r3)+,x0      b,y0            ; x0 = dK, y0 = the rate
        mac     x1,y0,a         x:(r1)+,b       ; e; b = K
        add     x0,b            a,x:(r2)+       ; K + dK; e stored
        move    x:(r1)+,a                       ; G
        move    x:(r3)+,x0                      ; dG
        add     x0,a            b,x:(r2)+       ; G + dG; K stored
        move    x:(r1)+,b                       ; S
        move    x:(r3)+,x0                      ; dS
        add     x0,b            a,x:(r2)+       ; S + dS; G stored
        move    x:(r1)+,a                       ; M
        move    x:(r3)+,x0                      ; dM
        add     x0,a            b,x:(r2)+       ; M + dM; S stored
        move    a,x:(r2)+                       ; M stored
; ---- LCMP's low band per channel (low-pass an octave above SCHP, L and R together), and el --------
        move    x:(r0)+,x0                      ; L
        move    x:(r0)-,x1                      ; R
        move    x:(r4)+,y0                      ; b0
        mpy     y0,x0,a         x:(r1)+,y1      ; b0 L; y1 = x2 L
        mpy     x1,y0,b         x:(r4)+,y0      ; b0 R; y0 = b2
        mac     y1,y0,a         x:(r1)+,y1      ; + b2 x2 L; y1 = x2 R
        mac     y1,y0,b         x:(r4)+,y0      ; + b2 x2 R; y0 = b1
        move    x:(r1)+,y1                      ; x1 L
        mac     y1,y0,a         y1,x:(r2)+      ; + b1 x1 L; x2 L = x1 L
        move    x:(r1)+,y1                      ; x1 R
        mac     y1,y0,b         y1,x:(r2)+      ; + b1 x1 R; x2 R = x1 R
        move    x0,x:(r2)+                      ; x1 L = L
        move    x1,x:(r2)+                      ; x1 R = R
        move    x:(r4)+,y0                      ; -a2
        move    x:(r1)+,x0                      ; y2 L
        mac     y0,x0,a         x:(r1)+,x1      ; - a2 y2 L; x1 = y2 R
        mac     x1,y0,b         x:(r1)+,x0      ; - a2 y2 R; x0 = y1 L
        move    x:(r4)+n4,y0                    ; -a1
        mac     y0,x0,a         x0,x:(r2)+      ; - a1 y1 L; y2 L = y1 L
        move    x:(r1)+,x1                      ; y1 R
        mac     x1,y0,b         x1,x:(r2)+      ; - a1 y1 R; y2 R = y1 R
        asl     a
        asl     b
        asl     a
        asl     b
        rnd     a
        rnd     b               a,x:(r2)+       ; lo L
        move    b,x:(r2)+       a,y1            ; lo R; y1 = lo L
        tfr     y1,a            b,x0            ; x0 = lo R
        add     x0,a            x:(r1)+n1,x1    ; lo L + lo R; x1 = el
        asr     a               x:(r3)+,b       ; b = el attack
        abs     a               x:(r3)+n3,y0    ; y0 = el release
        sub     x1,a
        tmi     y0,b
        tfr     x1,a            a,x1            ; a = el, x1 = |lo| - el
        move    b,y0
        mac     x1,y0,a
        move    a,x:(r2)+n2                     ; el
; ---- left (r0 at L) ------------------------------------------------------------
        move    x:(r5)+,y0                      ; K
        mpy     y1,y0,a         x:(r5)+,y0      ; K lo; y0 = G
        move    x:(r0),x1       a,y1            ; x1 = x, y1 = K lo
        mpy     x1,y0,a                         ; x G
        mac     y1,y0,a                         ; + (K lo) G: no 24-bit stop before the gain
        move    x:(r7+$32),b                   ; SAT leaves the low end alone: lo = one-pole(y) at 150 Hz
        asl     #$3,a,a
        move    a,x:(r7+$34)                    ; y = clip(x G), kept for the end
        sub     b,a                             ; h = y - lo, the part SAT drives
        move    a,x1                            ; h, in x1 to the end
        maci    #>$02b4de,x1,b                  ; lo += K (y - lo), 150 Hz (manifest.py SAT_SPLIT)
        move    b,x:(r7+$32)
        move    x:(r7+$36),x0
        tfr     x1,b
        abs     b
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r7+$36)            ; the block's peak |h| (left), for SAT's make-up
        asl     #$2,a,a
        move    a,x0                            ; z = clip(4 h): +12 dB into the saturator
        mpy     x0,x0,b                         ; z^2
        move    b,y0
        mpy     y0,x0,b                         ; z^3
        move    b,y0
        mpyi    #>$2aaaab,y0,b                  ; z^3 / 3
        tfr     x0,a            x:(r5)+,y1      ; y1 = S
        sub     b,a                             ; z - z^3/3, at most 2/3
        asr     #$2,a,a                         ; back down 12 dB: unity for small signals
        sub     x1,a                            ; driven(h) - h
        asr     a
        move    a,y0                            ; (driven - h) / 2
        mpy     y1,y0,a
        move    x:(r7+$30),y1                   ; m
        asl     a
        add     x1,a                            ; hw = h + S (driven(h) - h)
        move    a,y0
        mpy     y1,y0,a
        asl     a               x:(r5)+n5,y0    ; hw x m: SAT's make-up, on the band it drives; y0 = M
        move    x:(r7+$34),b
        add     b,a
        sub     x1,a            x:(r0),b        ; wet = lo + m hw; b = dry
        sub     b,a
        asr     a
        move    a,y1
        mpy     y1,y0,a
        asl     a
        add     b,a
        move    a,x:(r0)+                       ; out
; ---- right (r0 at R) ------------------------------------------------------------
        move    x:(r7+$10),y1                   ; lo R
        move    x:(r5)+,y0                      ; K
        mpy     y1,y0,a         x:(r5)+,y0      ; K lo; y0 = G
        move    x:(r0),x1       a,y1            ; x1 = x, y1 = K lo
        mpy     x1,y0,a                         ; x G
        mac     y1,y0,a                         ; + (K lo) G: no 24-bit stop before the gain
        move    x:(r7+$33),b                   ; SAT leaves the low end alone: lo = one-pole(y) at 150 Hz
        asl     #$3,a,a
        move    a,x:(r7+$35)                    ; y = clip(x G), kept for the end
        sub     b,a                             ; h = y - lo, the part SAT drives
        move    a,x1                            ; h, in x1 to the end
        maci    #>$02b4de,x1,b                  ; lo += K (y - lo), 150 Hz (manifest.py SAT_SPLIT)
        move    b,x:(r7+$33)
        move    x:(r7+$37),x0
        tfr     x1,b
        abs     b
        cmp     x0,b
        tlt     x0,b
        move    b,x:(r7+$37)            ; the block's peak |h| (right)
        asl     #$2,a,a
        move    a,x0                            ; z = clip(4 h): +12 dB into the saturator
        mpy     x0,x0,b                         ; z^2
        move    b,y0
        mpy     y0,x0,b                         ; z^3
        move    b,y0
        mpyi    #>$2aaaab,y0,b                  ; z^3 / 3
        tfr     x0,a            x:(r5)+,y1      ; y1 = S
        sub     b,a                             ; z - z^3/3, at most 2/3
        asr     #$2,a,a                         ; back down 12 dB: unity for small signals
        sub     x1,a                            ; driven(h) - h
        asr     a
        move    a,y0                            ; (driven - h) / 2
        mpy     y1,y0,a
        move    x:(r7+$31),y1                   ; m
        asl     a
        add     x1,a                            ; hw = h + S (driven(h) - h)
        move    a,y0
        mpy     y1,y0,a
        asl     a               x:(r5)+n5,y0    ; hw x m: SAT's make-up, on the band it drives; y0 = M
        move    x:(r7+$35),b
        add     b,a
        sub     x1,a            x:(r0),b        ; wet = lo + m hw; b = dry
        sub     b,a
        asr     a
        move    a,y1
        mpy     y1,y0,a
        asl     a
        add     b,a
        move    a,x:(r0)+                       ; out
bc_end:
; ---- the meter: gr32 out to the ColdFire through the base's stream ----------
; (ot_dsp_effects, bc_meter.c). Word 2 of the slot's record, X:$7fb0 + 4 ((r7 >> 8) & 15), is
; its out-block's offset in this frame's host bank (X:$207), 0 without a lane; one halfword,
; gr32 >> 7 (bits 0-15: 0.003 dB a step, up to 96 dB).
        move    r7,a
        lsr     #8,a
        and     #>$f,a
        lsl     #2,a
        add     #>$7fb2,a
        move    a1,r4
        nop
        move    x:(r4),a
        tst     a
        beq     bcnolane
        move    x:>$207,x0
        add     x0,a
        move    a1,r4
        move    x:(r7+$25),a
        asr     #7,a,a
        move    a1,x:(r4)
bcnolane:
        rts
