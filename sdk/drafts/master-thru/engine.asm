; ---------------------------------------------------------------------------
; mt01 -- Master Thru's engine: the live inputs into the master (T8 with MASTER
; TRACK on), before its AMP, FX1 and FX2. Core 0 (payload A) only, a member of
; the base's dsp_track_source chain (dsp-sites.json site 5), entered with bsr
; for every track on every block, just before the track's source.
;
; Any other track: replay the displaced instruction and return, so the next
; member and then the stock source run. Clobbers only b and r4 there (the
; site's contract allows b, r4, x0).
;
; The master: bit 18 of word $1e of its parameter record (X:$419) is set only
; while MASTER TRACK is on, and sends T8 down stock's raw path, which copies the
; 32 words of the master's mix (X:(X:$209), L R L R ...) to X:0. This engine
; does that copy itself and adds, per sample,
;   L += A*kAL + B*kBL + C*kCL + D*kDL      R += A*kAR + B*kBR + C*kCR + D*kDR
; then drops the site's return and leaves through the site's exit. The raw path
; leaves X:$20b alone, and so does this.
;
; The controls: the master's AMP slots, words 0-5 of its parameter record (each
; value << 16, with locks, LFOs and scenes applied and stock's smoothing): words
; 1-2 VOL and PAN of the A/B pair, 4-5 those of the C/D pair. Stock never sends
; slots 0 and 3 (INAB, INCD), so mt_frame (unit.s) writes both modes into word 3
; every frame, tagged: H << 16 | ~H << 8, H = $80 | INAB << 3 | INCD. Without the
; tag (a frame it did not write: stock's own value << 16, value <= 127) both pairs
; are off. On the master, stock's AMP stage does not read word 3: bit 17 of word
; $1e is set there, and the AMP routines after the exit take their plain copy
; (MKI, 21 December 2026). In the block the inputs are C D A B: the A/B pair is
; words 2-3, the C/D pair words 0-1 (heard on the MKI). The eight coefficients
; come from the modes, VOLs and PANs every block. Tables at X:@TAB@ (this
; feature's region, initial words):
;   +$000 VOL[128]  gain, unity at 64 (see engine.py for the curve and scale)
;   +$080 T[129]    balance, one table for both sides: R = T[PAN], L = T[128 - PAN];
;                   0 (stored 64) is centre, both sides unity
;   +$108 the eight coefficients this block (kAL kAR kBL kBR kCL kCR kDL kDR)
;
; The inputs (A B C D a sample, 64 words a block) are where the mixdown read
; them: X:$202, less $140 while X:$437 is set, wrapped at $8100 by $240; a
; block never wraps (64-aligned).
;
; Registers on the master path: a, b, x0, x1, y0, y1, r0, r1, r3, r4, r5,
; m0, m1, m3, m4, m5, all reloaded by stock after the exit; the m registers are
; left linear, as the stock continuation expects. n4 and n5 are kept.
; ---------------------------------------------------------------------------

mt01:
        move    a,x:>$20e               ; the instruction the base's stub displaced
mt00:
        move    x:>$419,r4              ; this track's parameter record
        nop
        move    x:(r4+$1e),b
        btst    #$12,b                  ; the master's raw path: ours (not brset: this dsp_asm
        bcs     mt02                    ; writes its target absolute, not PC-relative)
        rts
mt02:
        move    ssh,x0                  ; drop the site's return
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    r4,r0                   ; the controls, words 0-5
        clr     a                       ; the modes, tagged by mt_frame (unit.s): H << 16 | ~H << 8,
        move    x:(r4+$3),x1            ; H = $80 | INAB << 3 | INCD. Anything else (stock's own
        move    x1,a1                   ; value << 16, or nothing written this frame) keeps the last
        lsr     #8,a                    ; valid modes
        move    a1,b
        and     #>$ff,b                 ; ~H
        lsr     #8,a
        move    a1,x0                   ; H
        eor     x0,b
        cmp     #>$ff,b
        bne     mt06
        move    x0,b
        cmp     #>$80,b
        blt     mt06
        and     #>$7,b                  ; INCD
        move    b1,y1
        move    x0,a
        lsr     #3,a
        and     #>$7,a                  ; INAB
        lsl     #8,a
        add     y1,a
        move    a1,y0                   ; INAB << 8 | INCD
        move    y0,x:>@LAST@             ; kept for a frame without a valid tag
        bra     mt07
mt06:
        move    x:>@LAST@,y0             ; no valid tag (an LFO or lock on AMP slot 3 rewrites halfword 3 after
mt07:                                   ; mt_frame, or nothing written): the last modes, 0 until the first
        move    y0,a
        asr     #8,a,a
        move    a1,r3                   ; INAB
        move    #>@COEF4@,r1        ; the top row (words 0-2) to the block's words 2-3:
        bsr     mt10                    ; input A there (heard on the unit, 16 December 2026)
        move    y0,a
        and     #>$ff,a
        move    a1,r3                   ; INCD
        move    #>@COEF@,r1         ; the bottom row (words 3-5) to words 0-1: input C
        bsr     mt10
        move    x:>$202,b               ; the inputs, as the mixdown finds them
        move    x:>$437,a
        tst     a
        beq     mt03
        move    #>$140,x1
        sub     x1,b
mt03:
        cmp     #>$8100,b
        bge     mt04
        move    #>$240,x1
        add     x1,b
mt04:
        move    b,r1
        move    x:>$209,r0              ; the master's mix
        move    #$0,r3                  ; the source's output, X:0
        move    #>@COEF@,r5
        move    #>$7,m5                 ; the coefficients, modulo 8 (8-aligned)
        do      #<$10,mt05
        move    x:(r0)+,a               ; the mix, L
        move    x:(r0)+,b               ; R
        move    x:(r1)+,x0              ; A
        move    x:(r5)+,y0              ; kAL
        mac     y0,x0,a         x:(r5)+,y0      ; kAR
        mac     y0,x0,b         x:(r1)+,x0      ; B
        move    x:(r5)+,y0              ; kBL
        mac     y0,x0,a         x:(r5)+,y0      ; kBR
        mac     y0,x0,b         x:(r1)+,x0      ; C
        move    x:(r5)+,y0              ; kCL
        mac     y0,x0,a         x:(r5)+,y0      ; kCR
        mac     y0,x0,b         x:(r1)+,x0      ; D
        move    x:(r5)+,y0              ; kDL
        mac     y0,x0,a         x:(r5)+,y0      ; kDR
        mac     y0,x0,b
        move    a,x:(r3)+               ; limited to 24 bits, as a source sample
        move    b,x:(r3)+
mt05:
        move    #>$ffffff,m5
        jmp     @CONT@                  ; the site's exit: AMP, FX1, FX2, packer

; One pair: its mode, VOL and PAN at X:(r0)+ (three words), its four
; coefficients to X:(r1)+ (first input L, R, second input L, R).
mt10:
        move    (r0)+                   ; its first word: not the mode (r3 has it)
        bsr     mt20                    ; VOL
        move    #>@TAB@,b
        add     a,b
        move    b,r5
        nop
        move    x:(r5),y1               ; gain
        bsr     mt20                    ; PAN
        move    #>@PANL@,b          ; L: T[128 - PAN]
        sub     a,b
        move    b,r5
        move    #>@PANR@,b          ; R: T[PAN]
        add     a,b
        move    b,r4
        nop
        move    x:(r5),x0
        mpy     x0,y1,a                 ; gL (x0,y1: the signed form, TRAPS.md)
        move    x:(r4),x0
        mpy     x0,y1,b                 ; gR
        move    a,x0                    ; x0 = gL
        move    b,x1                    ; x1 = gR
        clr     a
        move    r3,b                    ; the mode
        cmp     #>$1,b
        beq     mt11
        cmp     #>$2,b
        beq     mt12
        cmp     #>$3,b
        beq     mt13
        cmp     #>$4,b
        beq     mt14
        move    a,x:(r1)+               ; off (and any other value)
        move    a,x:(r1)+
        move    a,x:(r1)+
        move    a,x:(r1)+
        rts
mt11:
        move    x0,x:(r1)+              ; stereo: first left, second right
        move    a,x:(r1)+
        move    a,x:(r1)+
        move    x1,x:(r1)+
        rts
mt12:
        move    x0,x:(r1)+              ; the first, mono
        move    x1,x:(r1)+
        move    a,x:(r1)+
        move    a,x:(r1)+
        rts
mt13:
        move    a,x:(r1)+               ; the second, mono
        move    a,x:(r1)+
        move    x0,x:(r1)+
        move    x1,x:(r1)+
        rts
mt14:
        move    x0,x:(r1)+              ; their sum, mono
        move    x1,x:(r1)+
        move    x0,x:(r1)+
        move    x1,x:(r1)+
        rts

; The next control at X:(r0)+ as 0..127 in a: rounded to the nearest step
; (stock's smoothing leaves a fraction below bit 16) and held in range.
mt20:
        move    x:(r0)+,a
        move    #>$8000,b
        add     b,a
        asr     #16,a,a
        tst     a
        bge     mt21
        clr     a
mt21:
        cmp     #>$7f,a
        ble     mt22
        move    #>$7f,a
mt22:
        rts
