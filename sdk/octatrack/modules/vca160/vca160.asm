; SPDX-License-Identifier: MIT
; SPDX-FileCopyrightText: 2026 Sam Banks (octabam; MaMarko's VCA160)
; SPDX-FileCopyrightText: 2026 Nathaniel Pawelczyk (the key bus reader, after RINGMOD SC's)
; ---------------------------------------------------------------------------
; VCA160 -- a VCA compressor after a 1976 true-RMS compressor/limiter, a
; per-track insert. MaMarko's (braikomarko-hub) module from octabam
; (sambanks/octabam modules/vca160 at ad1523f2, MIT, LICENSE); the code there
; was written with Claude. upstream/ holds those files unchanged.
;
; Modwerk's changes: KEY reads the Modwerk base's key bus (dsp-sites.json
; feature 8, "keybus"; the reader follows RINGMOD SC's, npp1993) and takes the
; block mean square of the key's 32 words here, where octabam read KEYBUS's
; precomputed word at X:$37f68 + track. The sum is KEYBUS's own (sum of the
; squares >> 5), so the model is unchanged. Until the bus is live on this core
; KEY acts as OFF. The rest is upstream's generated source, its constants
; inlined (no generate_asm.py here).
;
; Insert contract: frames in place at x:(r0)/x:(r0+n0), knobs from r6,
; state in this instance's r7 block. Reads, never writes, the key bus.
;
; ---- the 160 (schematic + manual; modules/vca160/README.md) -----------------
;   ms   = (L^2 + R^2)/2, or KEY's block mean square from the key bus
;   S   += alpha (ms - S)            the RMS 208: tau = 34.7 ms (125 dB/s)
;   L    = log2 S / 32               clb + normf + LOG (transient's form)
;   over = L - T                     THRESHOLD, in mean-square bits / 32
;   oe   = max(over, 0)              HARD; OVER: (over + W/2)^2/(2W) inside the knee
;   g    = -oe k/2 + OUT             COMPRESSION k (ratio 1/(1 - k)); amplitude
;                                    bits / 32, clamped to -16 .. +4 bits
;   wet  = x 2^g                     the VCA: EXP mantissa, normf by the exponent
;   out  = dry + MIX (wet - dry)
; Below threshold at OUT 0 dB, g = 0 exactly and the wet path is bit-exact.
;
; ---- r7 slots ---------------------------------------------------------------
; per block: $00 T/32  $01 k/2  $02 OUT bits/32  $03 OverEasy flag  $04 KEY flag
;   $05 KEY's block mean square  $06 MIX
; persistent, zeroed at init: $07 S high  $08 S low (48 bits)
; per sample scratch: $09 the shift count  $0a wet L  $0b wet R
;
; Every mpy and mac is x0,y1 / -x0,y1 / x0,x0 (the signed encodings). Every
; Tcc reads the tst or cmp directly above it with only moves between. No
; branch in the sample loop.
; ---------------------------------------------------------------------------

init:
        clr     a
        move    a,x:(r7+$07)            ; the detector, empty
        move    a,x:(r7+$08)
        rts

proc:
        move    #>$ffffff,m1            ; the key bus read is linear
        move    #>$ffffff,m5
        move    #>$fab1e0,r4            ; the P table: LOG, EXP
; ===========================================================================
; PER BLOCK
; ===========================================================================
; ---- THRS: T/32 = THLO + x THSPAN (x = knob * 128/127, below 1.0) ------------
        move    x:(r6+$0),a
        and     #>$7fffff,a
        move    a,x0
        move    #>$010204,y1
        mac     x0,y1,a
        move    a,x0                    ; x
        move    #>$427046,y1
        move    #>$bd8fba,a
        mac     x0,y1,a
        move    a,x:(r7+$00)            ; T/32
; ---- RATI: k/2, 0 .. 0.496 over 0..100, then 0.5 .. 1.0 over 101..127 -------
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    a,x0                    ; w = knob/128
        move    #>$5143bf,y1
        mpy     x0,y1,b                 ; the 160: k/2 = w K1
        move    b,y0
        move    #>$640000,y1
        sub     y1,a                    ; w - 100/128
        move    a,x0
        move    #>$4bda13,y1
        mpy     x0,y1,a                 ; (w - 100/128) K2/4
        asl     #$2,a,a
        add     #>$400000,a             ; the 160A: 1/2 + (w - 100/128) K2
        move    a,x1
        move    x:(r6+$1),a
        and     #>$7fffff,a
        move    #>$640000,y1
        cmp     y1,a                    ; w - 100/128
        move    x1,a                    ; (moves keep the flags)
        tle     y0,a                    ; w <= 100/128: the 160's k
        move    a,x:(r7+$01)            ; k/2 (limited below 1.0)
; ---- OUT: amplitude bits/32 = (w - 1/2) OUTK ---------------------------------
        move    x:(r6+$2),a
        and     #>$7fffff,a
        sub     #>$400000,a
        move    a,x0
        move    #>$1ac8e1,y1
        mpy     x0,y1,a
        move    a,x:(r7+$02)
; ---- KNEE (page 2, slot 6: x:(r6+$c) bits 16-23): 1 = OverEasy ---------------
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    a1,x:(r7+$03)           ; 0 = HARD, anything else = OVER
; ---- MIX: value/128, 127 pinned to full scale ----------------------------------
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    #$7f,x0                 ; (short immediate: bits 23-16)
        cmp     x0,a
        move    #>$7fffff,x0
        teq     x0,a
        move    a,x:(r7+$06)
; ---- KEY: OFF, or T1..T8 -> that track's block mean square from the key bus ---
; The base's tap copies every track's 32 words (16 frames, L R) as they enter
; FX1, every block: this core's bus at Y:$7e00 + track*$40; the other core's
; in the shared window, base + (index*4 + gen)*$20 (base $33e00 from tracks
; 5-8, $3be00 from tracks 1-4), read two generations behind this core's
; counter (docs/OCTATRACK_PACKAGE_DSP_HOOKS.md, "The reader contract is
; generic"). X:$420, the track being dispatched, says which core this is.
; The bus is live once this core's seed mark (base-2) holds exactly $10000
; and its counter (base-1) is 0..3; until then KEY is OFF. A KEY of 0 or
; above 8 is OFF too (a Part saved with another effect here can hold any byte).
; The mean square is the whole block's, from the slot's start, in both calls
; of a split block: KEYBUS's word, sum(w^2) >> 5.
        clr     b
        move    b,x:(r7+$04)            ; off unless everything below holds
        move    b,x:(r7+$05)
        move    x:(r6+$3),a
        and     #>$7f0000,a
        asr     #$10,a,a                ; KEY 0..127 (Z: nothing reaches a0)
        beq     vkoff
        sub     #<9,a
        bge     vkoff
        add     #<8,a                   ; t = KEY - 1, 0..7
        move    a1,y1
        move    x:>$420,b               ; the track being dispatched, 0..7
        and     #<4,b
        move    b1,x1                   ; this core's half: 4 (tracks 5-8) or 0
        move    x1,a
        asl     #$d,a,a
        move    a1,y0                   ; $8000 on the 5-8 core, else 0
        move    #>$3bdfe,a
        sub     y0,a
        move    a1,r1                   ; this core's seed mark; its counter follows
        move    y:(r1)+,b
        cmp     #>$10000,b
        bne     vkoff
        move    y:(r1),b
        and     #>$fffffc,b             ; Z from b1 alone
        bne     vkoff
        move    y1,a
        and     #<4,a
        cmp     x1,a
        bne     vkwin
        move    y1,a                    ; same core: this core's bus
        asl     #6,a,a
        add     #>$7e00,a
        bra     vksum
vkwin:
        move    y:(r1),b                ; other core: this core's generation counter
        add     #<2,b
        and     #<3,b
        move    b1,x0
        move    y1,a
        and     #<3,a
        asl     #2,a,a                  ; the key's index on its core, times 4
        add     x0,a
        asl     #5,a,a
        add     #>$33e00,a
        add     y0,a
vksum:
        move    a1,r1                   ; the key's 32 words
        clr     a
        do      #32,>vkdone
        move    y:(r1)+,x0
        mac     x0,x0,a
vkdone:
        asr     #5,a,a
        move    a,x:(r7+$05)            ; the block mean square, limited
        move    #>$000001,x0
        move    x0,x:(r7+$04)           ; KEY on
vkoff:
        move    #$1,n0                  ; (short immediate, stock's own form)
; ===========================================================================
; THE SAMPLE LOOP
; ===========================================================================
        do      n7,>dbc_end
; ---- ms: (L^2 + R^2)/2, or KEY's word ----------------------------------------------
        move    x:(r0),x0
        mpy     x0,x0,a
        move    x:(r0+n0),x0
        mac     x0,x0,a
        asr     #$1,a,a
        move    a,x1                    ; ms, limited below 1.0
        move    x:(r7+$04),b
        move    x:(r7+$05),x0
        tst     b
        move    x1,a
        tne     x0,a                    ; KEY on: the bus word
; ---- the RMS detector: S += alpha (ms - S), 48 bits ------------------------------
        move    x:(r7+$07),y0
        sub     y0,a                    ; ms - S
        move    a,x0
        move    #>$001561,y1
        mpy     x0,y1,b
        move    y0,a                    ; S, still in y0 (a0 = 0, as the load)
        move    x:(r7+$08),a0
        add     b,a                     ; S'
        move    #>$000001,x0            ; the floor: one LSB of the high word
        cmp     x0,a                    ; (-69 dB, under every threshold)
        tlt     x0,a
        move    a1,x:(r7+$07)
        move    a0,x:(r7+$08)
; ---- L = log2 S / 32 ------------------------------------------------------------------
        clb     a,b
        normf   b1,a                    ; the mantissa m in [0.5, 1)
        move    b1,x:(r7+$09)           ; the exponent, parked
        move    r4,r5
        sub     #>$400000,a
        asl     #$1,a,a                 ; u = 2 (m - 1/2)
        move    a1,x1
        asr     #$12,a,a                ; idx = bits 22..18
        move    a1,n5
        move    x1,a
        and     #>$3ffff,a
        asl     #$5,a,a                 ; frac
        move    (r5)+n5
        move    a,x0
        move    p:(r5)+,y0              ; LOG[i]
        move    p:(r5),b                ; LOG[i+1]
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; log2(m)/32
        move    x:(r7+$09),b
        asl     #$12,b,b                ; e/32
        add     b,a                     ; L
; ---- over, the knee -----------------------------------------------------------------
        move    x:(r7+$00),x0
        sub     x0,a                    ; over = L - T
        move    a,x1                    ; over
; OverEasy: d = over + W/2 clamped to [0, W], soft = d^2/(2W)
        move    #>$06a4d4,x0
        add     x0,a
        move    #0,x0
        tmi     x0,a                    ; d < 0: 0
        move    #>$0d49a8,x0
        cmp     x0,a
        tgt     x0,a                    ; d > W: W
        move    a,x0
        mpy     x0,x0,a                 ; d^2
        move    a,x0
        move    #>$4d104d,y1
        mpy     x0,y1,a
        asl     #$3,a,a                 ; d^2 / (2W)
        move    a,y0
        move    x1,a
        move    #>$06a4d4,x0
        cmp     x0,a                    ; over - W/2
        move    y0,a                    ; inside or below the knee: the curve
        tgt     x1,a                    ; above it: over itself
        move    a,y0                    ; OverEasy's oe
; HARD: max(over, 0)
        move    x1,b
        move    #0,x0
        tst     b
        tmi     x0,b
        move    b,x0                    ; HARD's oe
        move    x:(r7+$03),a
        tst     a
        move    x0,a
        tne     y0,a                    ; KNEE OVER: OverEasy's
; ---- g = -oe k/2 + OUT, clamped -------------------------------------------------------
        move    a,x0
        move    x:(r7+$01),y1
        mpy     -x0,y1,a
        move    x:(r7+$02),x0
        add     x0,a
        move    #>$c00000,x0
        cmp     x0,a
        tlt     x0,a
        move    #>$100000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x1                    ; g, amplitude bits / 32
; ---- 2^g: n = floor(32 g), the EXP mantissa 2^f / 2 -----------------------------------
        move    r4,r5
        asr     #$12,a,a                ; n
        move    a1,b
        add     #$1,b
        neg     b                       ; -(n + 1): normf's count
        move    b1,x:(r7+$09)
        move    x1,a
        and     #>$3ffff,a              ; 32 g - n, as 18 bits
        move    a1,x1
        move    x1,a
        asr     #$d,a,a                 ; idx = top 5 bits
        add     #>$000021,a
        move    a1,n5
        move    x1,a
        and     #>$1fff,a
        asl     #$a,a,a                 ; frac
        move    (r5)+n5
        move    a,x0
        move    p:(r5)+,y0              ; EXP[i]
        move    p:(r5),b                ; EXP[i+1]
        move    y0,a
        sub     a,b
        move    b,y1
        mpy     x0,y1,a
        add     y0,a                    ; 2^f / 2, in [0.5, 1]
        move    a,y1                    ; the VCA's gain mantissa
; ---- the VCA, both channels -------------------------------------------------------------
        move    x:(r7+$09),b            ; the count, a clean load
        move    x:(r0),x0
        mpy     x0,y1,a
        normf   b1,a                    ; x 2^(n+1)
        move    a,x:(r7+$0a)            ; wet L, limited
        move    x:(r0+n0),x0
        mpy     x0,y1,a
        normf   b1,a
        move    a,x:(r7+$0b)            ; wet R
; ---- MIX, per channel ---------------------------------------------------------------------
        move    x:(r7+$06),y1
        move    x:(r0),b                ; dry L
        move    x:(r7+$0a),a
        sub     b,a
        asr     #$1,a,a
        move    a,x0
        mpy     x0,y1,a
        asl     #$1,a,a
        add     b,a
        move    a,x:(r0)+
        move    x:(r0),b                ; dry R
        move    x:(r7+$0b),a
        sub     b,a
        asr     #$1,a,a
        move    a,x0
        mpy     x0,y1,a
        asl     #$1,a,a
        add     b,a
        move    a,x:(r0)+
dbc_end:
        nop
        rts
