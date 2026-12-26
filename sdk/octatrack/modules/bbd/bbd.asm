; CYCLES_FORWARD_BRANCHES
; ---------------------------------------------------------------------------
; BBD -- a clocked bucket-brigade delay, one tap, as an FX2 insert.
;
; The chain, per sample (bbd_ref.py is the float model this is proven
; against; README.md has the design notes):
;   x    = (L+R)/2 + FDBK * tone(previous wet)          TONE: the tilt
;   q    = pade_tanh(x) / (LP10ms|q[n-1]| + 1e-5)       2:1 feedback compressor
;   v    = 8th-order Butterworth LP at clock/3 (q)      anti-alias
;   clock: every P samples (P = 2.15..8.61, TIME) the line shifts once:
;          the input sampled at the clock edge goes in, and the bucket that
;          went in stages-1 ticks ago comes out through the charge-transfer
;          polynomial plus white noise, and is HELD until the next tick
;   y    = 7th + 2nd order Butterworth LP at clock/3 (held)   reconstruction
;   wet  = dc_block(y) * LP10ms|dc_block(y)|             expander
;   out  = dry - k dry + g wet, both channels (MIX: g to 1 by 64, then k)
; The bucket path runs at half scale (the compressor clips at +-2).
;
; Knobs: TIME r6+0, FDBK r6+1, FRZ r6+2, TONE r6+3, FREQ r6+4, MIX r6+5,
; STGS r6+$c (page-2 slot 6, knob field), LIM r6+$d (slot 8, knob field),
; HPF r6+$e (slot 10, knob field), the stop kill's flag r6+$e bits 8-15 (hidden
; slot 11: 127, 0 while the kill holds). A STGS change fades the wet out over 16
; calls, clears the ring (256 words a call, dry) and fades back in.
;
; ---- r7 slots ($00..$79; the OS allows $00..$83) --------------------------
;   $00 ring base: the allocator's (FX2: 16,384 words) + $1000   $01 clear calls left
;   $02 fade calls left  $03 stage (knob word)  $04 ring modulo (stages-2)
;   $06 ring write pointer
;   ---- S, in the order the sample loop walks it (r2) ----
;   $07 wet/2            $08 tone 200 Hz LP    $09..$0c HPF x1 x2 y1 y2
;   $0d FRZ hold         $0e FDBK after LIM    $0f compressor average + eps
;   $10 P16 target       $11 P16 (clock period / 16, Q23)   $12 clock time / 16
;   $13 FRZ 127          $14 held bucket       $15 $16 DC blocker y1 x1
;   $17 expander avg     $18 $19 MIX's target, MIX
;   ---- once a call ----
;   $1a $1b the history banks' pointers        $1c the caller's r6
;   $20..$23 smoothed FDBK (TONE: low-minus-high, high, peak) / 8
;   $24..$27 their targets
;   $36 snap P16 to its target   $37 K   $38 K^2 (HPF's after the rotation)
;   $3b rotation   $3c..$3e FREQ bandpass b0/2 -a1/2 -a2/2
;   $40..$48 1/(2Q) table
;   $59 HPF on (0 = bypass)      $5a HPF's K, gliding
;   $60..$79 the filters' histories, two banks of 13 words (one past and two past)
;     in one modulo of 26: r1 and r3 swap banks every sample instead of moving
;     the words. A bank: tone BP in and out, AA (input, then after each of 4
;     sections), the pole's input, recon (input, then after each of 4 sections)
; A reset zeroes $07, $08 and $0d..$79 but the 1/(2Q) table, $59 and $5a; init
; zeroes everything.
; Y, all of it in one piece from +$1000 to +$204b of the slot's block, clear of
; stock's words at the head of T3's and T7's: ring at base..base+4094, and T at
; base+$1000, in the order the sample loop walks it (r5):
;   0..3 FREQ bandpass b0 -b0 -a2 -a1 (halved)   4 the 200 Hz LP
;   5..7 TONE: peak, high, low-minus-high   8..12 HPF b0 b1 b2 -a1 -a2 (halved;
;   b0 is 0 while HPF is OFF)   13 HPF's error feedback   14 15 the Pade range
;   16 27/128   17 the compressor's 10 ms   18 eps   19..38 AA, 5 a section
;   39 P's glide   40..46 the tick: v^2, DC, the noise LCG's factor, addend and
;   seed, its level, the clock's step   47..49 the real pole   50..69 recon
;   70 DC blocker   71 the expander's 10 ms   72..75 the output stage and MIX
; The clock sections are stored b1 b2 -a2 -a1 b0 (halved).
;
; Multiplies use only the canonical operand pairs (dsp_asm encodes the
; others as mpysu/macsu): x0x0 y0y0 x1x0 y1y0 x0y1 y0x0 x1y0 y1x1.
; ---------------------------------------------------------------------------

init:
        move    #>$ffffff,m4
        move    #>$ffffff,m5            ; the constants below walk with r5: no modulo left from other code
        move    r7,r4
        clr     a
        do      #$7a,>bbzero
        move    a,x:(r4)+
bbzero:
        nop
        move    x:>$213,r4
        move    x:(r4),a
        add     #>$1000,a               ; past stock's words at the head of T3's and T7's block
        move    a,x:(r7+$00)
        move    a,b                     ; T's constants, 4 on, in walk order (the map above)
        add     #>$1004,b
        move    b,r5
        move    #>$03988d,b
        move    b1,y:(r5)+
        lua     (r5+$8),r5
        move    #$00,b
        move    b1,y:(r5)+
        move    #$30,b
        move    b1,y:(r5)+
        move    #$d0,b
        move    b1,y:(r5)+
        move    #$1b,b
        move    b1,y:(r5)+
        move    #>$004a23,b
        move    b1,y:(r5)+
        move    #>$00002a,b
        move    b1,y:(r5)+
        lua     (r5+$14),r5
        move    #>$002522,b
        move    b1,y:(r5)+
        move    #>$018acc,b
        move    b1,y:(r5)+
        move    #$04,b
        move    b1,y:(r5)+
        move    #>$0cb306,b
        move    b1,y:(r5)+
        move    #>$6ef35f,b
        move    b1,y:(r5)+
        move    #>$5a5a5b,b
        move    b1,y:(r5)+
        move    #>$000a5b,b
        move    b1,y:(r5)+
        move    #$08,b
        move    b1,y:(r5)+
        lua     (r5+$17),r5
        move    #>$7fd150,b
        move    b1,y:(r5)+
        move    #>$004a23,b
        move    b1,y:(r5)+
        move    #$60,b
        move    b1,y:(r5)+
        move    #$04,b
        move    b1,y:(r5)+
        move    #$20,b
        move    b1,y:(r5)+
        move    #$80,b
        move    b1,y:(r5)+
        move    #>$10,a                 ; clear 16 x 256 words: the longest ring, 4,095
        move    a,x:(r7+$01)
        move    #>$7d8a5f,a             ; 1/(2Q), in section order, for the rotation
        move    a,x:(r7+$40)
        move    #>$6a6d99,a
        move    a,x:(r7+$41)
        move    #>$471ced,a
        move    a,x:(r7+$42)
        move    #>$18f8b8,a
        move    a,x:(r7+$43)
        move    #>$7352f3,a
        move    a,x:(r7+$45)
        move    #>$5a827a,a
        move    a,x:(r7+$46)
        move    #>$4fce84,a
        move    a,x:(r7+$47)
        move    #>$1c7b91,a
        move    a,x:(r7+$48)
        rts

proc:
        move    #>$ffffff,x0            ; r1 and r4 walk linearly until the loop,
        move    x0,m1                   ; r2 and r5 in it too
        move    x0,m2
        move    x0,m4
        move    x0,m5
; ---- the stop-kill input: hidden slot 11 ($e bits 8-15) is 127, 0 while
; the kill holds: cut to dry and clear now, no fade; again while it holds
        move    x:(r6+$e),a
        and     #>$007f00,a
        bne     bblive
        move    x:(r7+$01),a
        tst     a
        bne     bblive
        move    #>$10,a
        move    a,x:(r7+$01)
        clr     a
        move    a,x:(r7+$02)
bblive:
; ---- clearing: dry, 256 ring words a call; the one before last builds the
; nine clock sections (bbnine), the last resets -------------------------------
        move    x:(r7+$01),a
        tst     a
        beq     bbrun
        sub     #>$1,a
        move    a,x:(r7+$01)
        move    a,b
        asl     #$8,a,a
        move    x:(r7+$00),x0
        add     x0,a
        move    a,r4
        move    #>$ffffff,m4
        clr     a
        do      #$100,>bbwipe           ; do, not rep: interrupts stay serviced
        move    a,y:(r4)+
bbwipe:
        move    #>$1,x0
        cmp     x0,b
        beq     bbnine
        tst     b
        bne     bbdry
        move    r7,r4
        move    a,x:(r7+$07)
        move    a,x:(r7+$08)
        move    #>$d,n4
        move    (r4)+n4
        do      #$33,>bbwipx
        move    a,x:(r4)+
bbwipx:
        move    #>$20,n4
        move    (r4)+n4                 ; $60: the two history banks
        do      #$1a,>bbwipz
        move    a,x:(r4)+
bbwipz:
        lua     (r4-$19),r4
        move    r4,x:(r7+$1a)
        lua     (r4+$c),r4
        move    r4,x:(r7+$1b)
        move    #>$040000,a             ; poly(0): the DC every bucket carries, already
        move    a,x:(r7+$14)            ; through the reconstruction and the DC blocker,
        move    a,x:(r7+$16)            ; so a reset starts quiet
        lua     (r4+$7),r4              ; $74: the second bank's reconstruction half
        do      #$6,>bbwipr
        move    a,x:(r4)+
bbwipr:
        lua     (r4-$13),r4
        do      #$6,>bbwipq
        move    a,x:(r4)+
bbwipq:
        nop
        move    #>$40002a,a             ; warm start: the compressor's average = 1, + eps
        move    a,x:(r7+$0f)
        move    #>$100000,a             ; TONE flat: high gain 1/8
        move    a,x:(r7+$22)
        move    a,x:(r7+$26)
        move    #>$1,a
        move    a,x:(r7+$36)
        move    x:(r7+$00),a
        move    a,x:(r7+$06)
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    #>$010000,x0
        cmp     x0,a
        tgt     x0,a
        move    a,x:(r7+$03)
        move    a,b
        move    #>$3fe,a                ; 1024 stages: modulo 1022 (1023 buckets)
        tst     b
        move    #>$ffe,x0
        tne     x0,a                    ; 4096: modulo 4094
        move    a,x:(r7+$04)
bbdry:
        rts
; the call before the reset: TIME's clock at its target, as the snap will set
; it, and all nine sections for it (in a dry call, so they never share a block
; with the sample loop); the snap call then follows the clock on one section
bbnine:
        move    x:(r6),a
        and     #>$7f0000,a
        move    a,x0
        move    #>$34162c,y1
        mpy     x0,y1,a
        move    #>$113a00,x0
        add     x0,a
        move    a,x:(r7+$11)
        move    #>$1,a
        move    a,x:(r7+$36)
        bra     bbsnapped

bbrun:
; ---- STGS: a change fades out, then clears ---------------------------------
        move    x:(r6+$c),a
        and     #>$7f0000,a
        move    #>$010000,x0
        cmp     x0,a
        tgt     x0,a
        move    x:(r7+$03),x0
        cmp     x0,a
        beq     bbsame
        move    x:(r7+$02),b
        tst     b
        bne     bbsame
        move    #>$10,b
        move    b,x:(r7+$02)
bbsame:
        move    x:(r7+$02),b
        tst     b
        beq     bbnofade
        sub     #>$1,b
        move    b,x:(r7+$02)
        bne     bbfading
        move    #>$10,b
        move    b,x:(r7+$01)
bbfading:
        clr     a
        bra     bbmixdone
bbnofade:
; MIX: 127 is the wet alone, every other value value/128
        move    x:(r6+$5),a
        and     #>$7f0000,a
        move    #>$7f0000,x0
        cmp     x0,a
        bne     bbmixdone
        move    #>$7fffff,a
bbmixdone:
        move    a,x:(r7+$18)
        move    x:(r6+$1),a
        and     #>$7f0000,a
        move    a,x:(r7+$24)
; ---- TONE: u = |value-64|/64, gains / 8 from cubic fits of 10^(+-0.45u) ----
        move    x:(r6+$3),a
        and     #>$7f0000,a
        move    #>$400000,x0
        sub     x0,a
        move    a,b                     ; sign of value-64
        abs     a
        asl     a
        move    a,x0                    ; u (127 apart: 1.0 saturates)
        move    #>$04e6be,y0
        mpy     y0,x0,a
        add     #>$076111,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$10ca1e,a
        move    a,y0
        mpy     y0,x0,a
        move    a,y1                    ; pg = (10^(0.45u) - 1) / 8
        move    #>$fe252d,y0
        mpy     y0,x0,a
        add     #>$0802ab,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$ef836f,a
        move    a,y0
        mpy     y0,x0,a
        move    a,x1                    ; pc = (10^(-0.45u) - 1) / 8
        tst     b
        blt     bbtneg
        move    #>$100000,a             ; treble: high = 1 + pg, low = 1 + pc
        add     y1,a
        move    a,x:(r7+$26)
        move    x1,a
        sub     y1,a
        move    a,x:(r7+$25)
        clr     a
        move    a,x:(r7+$27)
        bra     bbtdone
bbtneg:
        move    #>$100000,a             ; low-mid peak: flat plus pg * bandpass
        move    a,x:(r7+$26)
        clr     a
        move    a,x:(r7+$25)
        move    y1,x:(r7+$27)
bbtdone:
; ---- FDBK and TONE glide 1/16 a call (~256 samples); MIX glides per sample
        move    x:(r7+$24),a
        move    x:(r7+$20),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    a,x:(r7+$20)
        move    x:(r7+$25),a
        move    x:(r7+$21),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    a,x:(r7+$21)
        move    x:(r7+$26),a
        move    x:(r7+$22),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    a,x:(r7+$22)
        move    x:(r7+$27),a
        move    x:(r7+$23),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    a,x:(r7+$23)
; ---- FRZ h = value/128: below 127 the input fades out of the line by h and
; FDBK goes h of the way up to sustain, (127/128) / TONE's peak gain, never
; down (an oscillating loop keeps its FDBK and LIM its level); into y1 for
; LIM. At 127 the line loops its own buckets exactly
        move    x:(r6+$2),a
        and     #>$7f0000,a
        move    a,x:(r7+$0d)
        clr     b
        move    #>$1,x1
        move    #>$7f0000,x0
        cmp     x0,a
        teq     x1,b
        move    b,x:(r7+$13)
        move    x:(r7+$21),a            ; (low - high) / 8
        move    x:(r7+$22),b            ; high / 8
        add     b,a                     ; low / 8
        cmp     b,a
        tlt     b,a
        move    x:(r7+$23),x0           ; peak / 8
        add     x0,a
        move    a,x0                    ; G / 8 = (max(low, high) + peak) / 8, 1/8..0.36
        move    #>$0fe000,a             ; (127/128) / 8
        andi    #$fe,ccr
        do      #$18,>bbfrzdv           ; do, not rep: stock never holds interrupts off
        div     x0,a
bbfrzdv:
        move    a0,y0                   ; sustain
        move    x:(r7+$20),b            ; FDBK
        move    y0,a
        sub     b,a
        move    #0,y0
        tst     a
        tlt     y0,a                    ; never down
        move    a,y0
        move    x:(r7+$0d),x0           ; h
        mpy     y0,x0,a
        add     b,a
        move    a,y1                    ; FDBK + h max(0, sustain - FDBK)
; ---- LIM (page-2 slot 8, $d's knob field): the feedback governor. Above
; T = 2^(-3.5v/127) (0: 1, off; 127: 2^-3.5, BBD08's 96) the expander's
; envelope scales FDBK by (T/env)^2, so a self-oscillating loop settles near
; T, even dB a value.
; Halves: T/2 against $17 = env/2.
        move    x:(r6+$d),a
        and     #>$7f0000,a
        move    a,x0                    ; v/128
        move    #>$386ffc,y0            ; 3.5 * 128 / (127 * 8)
        mpy     y0,x0,a                 ; e/8, e = 3.5v/127 = 0..3.5
        bsr     bbexp2                  ; T/2 = 2^-e / 2
        move    a,x0                    ; T/2
        move    x:(r7+$17),b            ; env/2
        cmp     x0,b
        ble     bblimok
        move    b,x1
        move    x0,a                    ; a clean load: a0 = 0, T < env, so cmp left C = 0
        do      #$18,>bblimdv           ; do, not rep: stock never holds interrupts off
        div     x1,a
bblimdv:
        move    a0,x0                   ; T / env
        mpy     x0,x0,a
        move    a,x0
        mpy     x0,y1,a
        move    a,y1                    ; FDBK (T/env)^2
bblimok:
        move    y1,x:(r7+$0e)
; ---- FREQ: the bandpass at 400 * 5^(v/127) Hz, Q 1.5, unity peak: b0/2, -a1/2,
; -a2/2 from polynomials in u = v/128, gliding 1/16 a call like TONE ----------
        move    x:(r6+$4),a
        and     #>$7f0000,a
        move    a,x0                    ; u
        move    #>$0135b9,y0
        mpy     y0,x0,a
        add     #>$013040,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$01f499,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$013094,a
        move    a,y1                    ; the target
        move    x:(r7+$3c),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    x:(r7+$36),b            ; snap: straight to the target
        tst     b
        tne     y1,a
        move    a,x:(r7+$3c)
        move    #>$fb82f5,y0
        mpy     y0,x0,a
        add     #>$00c49c,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$faa62b,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$fbc05d,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$7d6790,a
        move    a,y1                    ; the target
        move    x:(r7+$3d),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    x:(r7+$36),b            ; snap: straight to the target
        tst     b
        tne     y1,a
        move    a,x:(r7+$3d)
        move    #>$026b6a,y0
        mpy     y0,x0,a
        add     #>$026080,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$03e929,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$c26131,a
        move    a,y1                    ; the target
        move    x:(r7+$3e),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    x:(r7+$36),b            ; snap: straight to the target
        tst     b
        tne     y1,a
        move    a,x:(r7+$3e)
; ---- HPF (page-2 slot 10, $e's knob field): 0 OFF, else a 2-pole Butterworth
; HPF at 400 * 20^((v-127)/126) Hz (20..400). K = 2 tan(pi 400/sr) * 2^-e / 2,
; e = log2(20) (127-v)/126, gliding 1/16 a call like FREQ; the section is
; built after the rotation
        move    x:(r6+$e),a
        and     #>$7f0000,a
        move    a,x:(r7+$59)            ; HPF on
        move    a,x0
        move    #>$7f0000,a
        sub     x0,a
        move    a,x0                    ; (127 - v) / 128
        move    #>$463f9d,y0            ; log2(20) * 128 / (126 * 8)
        mpy     y0,x0,a                 ; e/8
        bsr     bbexp2                  ; 2^-e / 2
        move    a,x0
        move    #>$074bf7,y0            ; 2 tan(pi 400 / 44100)
        mpy     y0,x0,a
        move    a,y1                    ; the target
        move    x:(r7+$5a),b
        sub     b,a
        asr     #$4,a,a
        add     b,a
        move    x:(r7+$36),b            ; snap: straight to the target
        tst     b
        tne     y1,a
        move    a,x:(r7+$5a)
; ---- TIME: P16 = A + B * value / 128 ---------------------------------------
        move    x:(r6),a
        and     #>$7f0000,a
        move    a,x0
        move    #>$34162c,y1
        mpy     x0,y1,a
        move    #>$113a00,x0
        add     x0,a
        move    a,x:(r7+$10)
        move    x:(r7+$36),b
        tst     b
        beq     bbsnapped
        move    a,x:(r7+$11)
bbsnapped:
; ---- coefficients for this call's clock: K = tan(pi / (3 P)) ---------------
        move    x:(r7+$11),x0
        move    #>$0860a9,a             ; pi / 48
        andi    #$fe,ccr
        do      #$18,>bbdivk            ; do, not rep: stock never holds interrupts off
        div     x0,a
bbdivk:
        move    a0,x0                   ; theta = pi / (48 P16)
        mpy     x0,x0,a
        move    a,y1                    ; theta^2
        move    #>$02cc9f,y0
        mpy     y1,y0,a
        add     #>$06e86f,a
        move    a,y0
        mpy     y1,y0,a
        add     #>$111111,a
        move    a,y0
        mpy     y1,y0,a
        add     #>$2aaaab,a
        move    a,y0
        mpy     y1,y0,a
        move    a,y0
        mpy     y0,x0,a
        add     x0,a                    ; K = tan(theta), series to theta^9
        move    a,x:(r7+$37)
        move    a,x0
        mpy     x0,x0,a
        move    a,x:(r7+$38)
        move    x:(r7+$00),a
        add     #>$1000,a
        move    a,r2                    ; the coefficients, for the loop
        move    #>$1,x1                 ; one section a call ...
        move    x:(r7+$36),b
        tst     b
        beq     bbrot
        clr     b
        move    b,x:(r7+$36)
        move    x:(r7+$01),a            ; ... all nine from 0 in the clear call
        sub     #>$1,a                  ; before a reset (bbnine, the one with
        bne     bbsnap1                 ; $01 = 1) ...
        move    b,x:(r7+$3b)
        move    #>$9,x1
        bra     bbrot
bbsnap1:
        move    #>$8,b                  ; ... and in the snap call after it the
        move    b,x:(r7+$3b)            ; last, so the rotation goes on from 0
; one of the nine sections follows the clock each call (all nine in 144
; samples); all nine at once in the clear call before a reset
bbrot:
        do      x1,>bbrend
        move    x:(r7+$3b),b            ; section index 0..8
        move    b,a
        asl     #$2,a,a
        add     b,a                     ; 5 words a section ...
        move    a,y0
        add     #$6,a
        move    a,x1
        move    y0,a
        move    #>$5,x0
        cmp     x0,b
        tge     x1,a                    ; ... past the pole and the tick's constants
        add     #$13,a
        move    r2,x0
        add     x0,a
        move    a,r5
        move    r7,r4                   ; (r7+$40 is past lua's +-63)
        move    #>$40,n4
        move    (r4)+n4
        move    b,n4
        move    x:(r4+n4),y1            ; 1/(2Q)
        move    #>$4,x0
        cmp     x0,b
        beq     bbrpole
        bsr     bbsect
        bra     bbrjoin
bbrpole:
        lua     (r2+$2f),r5
        bsr     bbpole
bbrjoin:
        move    x:(r7+$3b),b
        move    #>$1,x0
        add     x0,b
        move    #>$9,x0
        cmp     x0,b
        move    #>$0,x1
        tge     x1,b
        move    b,x:(r7+$3b)
bbrend:
        move    x:(r7+$01),a            ; $01 = 1: bbnine's clear call, dry, done
        sub     #>$1,a                  ; (16 when a fade ends this call: the
        bne     bbcoefs                 ; call goes on)
        rts
bbcoefs:
        lua     (r2+$8),r5
        move    x:(r7+$59),a            ; HPF OFF: a 0 for its b0, which the loop reads
        move    a,y:(r5)                ; as OFF; its section waits, unused
        tst     a
        beq     bbpreok
        move    x:(r7+$5a),a            ; HPF's section from its K: the low-pass's
        move    a,x:(r7+$37)            ; poles (bbsect), then the high-pass numerator
        move    a,x0
        mpy     x0,x0,a
        move    a,x:(r7+$38)
        move    #>$5a827a,y1            ; 1/(2Q), Q = 1/sqrt(2)
        bsr     bbsect                  ; leaves y0 = 1/(2d)
        lua     (r2+$a),r5
        move    y0,a
        neg     a       y:(r5)+,x0      ; -a2/2
        asl     a       (r5)+
        move    x0,y:(r5)
        lua     (r2+$8),r5
        move    y0,y:(r5)+              ; b0/2 = 1/(2d)
        move    a,y:(r5)+               ; b1/2 = -1/d
        move    y0,y:(r5)+              ; b2/2
bbpreok:
        move    r2,n4                   ; T, the loop's Y walk
        move    r2,r5
        move    x:(r7+$3c),a            ; FREQ's bandpass: b0/2 -b0/2 -a2/2 -a1/2
        move    a,y:(r5)+
        neg     a
        move    a,y:(r5)+
        move    x:(r7+$3e),a
        move    a,y:(r5)+
        move    x:(r7+$3d),a
        move    a,y:(r5)+
        move    (r5)+
        move    x:(r7+$23),a            ; TONE: peak, high, low - high (/ 8)
        move    a,y:(r5)+
        move    x:(r7+$22),a
        move    a,y:(r5)+
        move    x:(r7+$21),a
        move    a,y:(r5)+
; ---- the sample loop, bit-identical to 0.1.2's (verify.py's ident gates) ----
; r2 walks S (r7+$07..$19), r5 walks T (Y), r1 and r3 the two banks of filter
; histories ([n-1] and [n-2], swapped by the modulo each sample), r6 the wet
        move    x:(r7+$06),r4
        move    x:(r7+$04),m4
        move    x:(r7+$1a),r1
        move    x:(r7+$1b),r3
        move    #>$19,m1
        move    #>$19,m3
        move    #>$2,n1
        move    n1,n2
        move    #>$7,n5
        move    r6,x:(r7+$1c)
        lua     (r7+$7),r2
        move    r2,n3
        move    r2,r6
        move    n4,r5
        do      n7,>bbend
; TONE on the previous wet/2: the FREQ bandpass, the 200 Hz split
        move    x:(r2)+,x0      y:(r5)+,y0
        mpy     y0,x0,a         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,a         x0,x:(r3)+      y:(r5)+,y0
        asl     a               x:(r2),x1
        mpy     y0,x0,b
        mac     -x1,y0,b        a,x:(r3)+       y:(r5)+,y0
        add     x1,b            a,y1            ; bp
        mpy     y1,y0,a         y:(r5)+,y0
        mac     y0,x0,a         b,x1            y:(r5)+,y0
        mac     x1,y0,a         x1,x:(r2)+      y:(r5)+,y0
; mono / 8, HPF
        move    x:(r0)+,b
        move    x:(r0)-,x0
        add     x0,b            a,y1            ; T = tone / 16
        asr     #$4,b,b
        move    b,x0
        btst    #$15,y0                         ; b0/2 is over 1/4 with HPF on, 0 with it off
        bcs     bbhpin
        lua     (r2+$4),r2                      ; OFF: past its histories and coefficients
        lua     (r5+$5),r5
        bcc     bbhon                   ; always: C is still clear
bbhpin:
        mpy     y0,x0,a         x:(r2),x1       y:(r5)+,y0
        mac     x1,y0,a         x0,x:(r2)+      y:(r5)+,y0
        move    x:(r2),x0
        mac     y0,x0,a         x1,x:(r2)+      y:(r5)+,y0
        move    x:(r2)+,x1
        mac     x1,y0,a         x:(r2),x0       y:(r5)+,y0
        mac     y0,x0,a         x1,x:(r2)-
        asl     a               y:(r5),x0       ; error feedback
        move    #0,x1
        add     x,a
        move    a0,y:(r5)+
        move    a,x0
        tfr     x0,b            x0,x:(r2)+n2
bbhon:
; FRZ's input fade, FDBK, the Pade range
        move    x:(r2)+,x1
        mac     -x1,x0,b        x:(r2)+,y0
        mac     y1,y0,b
        mac     y1,y0,b         y:(r5)+,y1
        cmp     y1,b            y:(r5)+,y0
        tgt     y1,b
        cmp     y0,b            y:(r5)+,y1
        tlt     y0,b
        asl     b
        move    b,x0                            ; xs = x / 4
; the compressor: |q|/2 = |N| / D
        mpy     x0,x0,a         x:(r2),y0       ; avg + eps
        move    a,x1
        mpy     x1,x0,b
        asr     #$3,a,a
        asr     #$3,b,b
        add     x1,a
        add     y1,a
        mac     x0,y1,b                         ; N
        abs     b               a,x1
        mpy     x1,y0,a         x0,y1           ; D; y1 keeps the sign
        move    a,x0
        tfr     x0,a
        sub     #$1,a
        cmp     a,b
        tfr     a,b             ifgt            ; |N| >= D clips q at +-2
        asl     a                               ; C = 0: a is never negative
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        div     x0,b
        tfr     y1,a            x:(r2),x1       y:(r5)+,y1
        move    b0,y0
        tfr     y0,b
        tst     a
        neg     b               iflt
        mpy     y1,y0,a
        mac     -y1,x1,a        b,x0            y:(r5)+,y0
        mac     y1,y0,a
        add     x1,a            x:(r1)+,x1      y:(r5)+,y0
; anti-alias: four DF1 sections, six cycles each
        mpy     x1,y0,b         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,b         a,x:(r2)+       y:(r5)+,y0
        mac     y0,x0,b         x0,x:(r3)+      y:(r5)+,y0
        asl     b
        mpy     x1,y0,a         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,a         b,x0            y:(r5)+,y0
        mac     y0,x0,a         x0,x:(r3)+      y:(r5)+,y0
        asl     a
        mpy     x1,y0,b         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,b         a,x0            y:(r5)+,y0
        mac     y0,x0,b         x0,x:(r3)+      y:(r5)+,y0
        asl     b
        mpy     x1,y0,a         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,a         b,x0            y:(r5)+,y0
        mac     y0,x0,a         x0,x:(r3)+      y:(r5)+n5,y0
        asl     a               x:(r2)+,x0
; P glides; the bucket line ticks when the clock time passes it
        mpy     y0,x0,b         x:(r2)+,x0
        mac     -y0,x0,b        x:(r2)-,y1
        add     x0,b            a,x0            y:(r5)+,y0      ; v
        tfr     y1,a            x0,x:(r3)+
        add     y0,a            b,x:(r2)+
        cmp     y1,b            b,y1
        move    a,x:(r2)+n2
        bge     bbnotick
        sub     y1,a            x:(r2)-,y1
        tfr     a,b             x:(r2)-,y1      ; y1: FRZ 127
        sub     y0,b            a,x:(r2)+n2
        asl     #$4,b,b
        move    (r5)-n5
        move    b,y0                            ; frac: samples past the clock edge
        mpy     y0,x0,b
        add     x1,b
        mac     -x1,y0,b        y:(r4),y0       ; the input at the edge; the old bucket
        tfr     y1,a            y:(r5)+,x1
        tst     a
        tne     y0,b                            ; FRZ 127: the old bucket, exactly
        mpy     y0,y0,a
        move    b,y:(r4)+
        move    a,y1
        mpy     y1,y0,a
        asr     #$3,a,a
        tfr     y0,b            y:(r5)+,y0
        sub     a,b             y:(r5)+,x0
        mac     -y1,x1,b        y:(r5)+,y1
        add     y0,b            y:(r5)+,y0      ; v - v^2/83 - v^3/8 + 1/32; the seed
        mpy     y0,x0,a         y0,x0
        move    #0,x1
        add     x,a             y1,x0
        add     x,a             y:(r5)-,y0
        move    a0,x0
        mac     y0,x0,b         x0,y:(r5)+
        move    (r5)+
        move    b,x:(r2)                        ; the held bucket
        move    (r5)+
bbnotick:
; reconstruction: the real pole, then four DF1 sections
        move    x:(r1)+,x1      y:(r5)+,y0
        mpy     x1,y0,b         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r2)+,x0      y:(r5)+,y0
        mac     y0,x0,b         x0,x:(r3)+      y:(r5)+,y0
        asl     b
        mpy     x1,y0,a         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,a         b,x0            y:(r5)+,y0
        mac     y0,x0,a         x0,x:(r3)+      y:(r5)+,y0
        asl     a
        mpy     x1,y0,b         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,b         a,x0            y:(r5)+,y0
        mac     y0,x0,b         x0,x:(r3)+      y:(r5)+,y0
        asl     b
        mpy     x1,y0,a         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,a         x:(r1)+,x1      y:(r5)+,y0
        mac     x1,y0,a         b,x0            y:(r5)+,y0
        mac     y0,x0,a         x0,x:(r3)+      y:(r5)+,y0
        asl     a
        mpy     x1,y0,b         x:(r3)+,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r3)-,x1      y:(r5)+,y0
        mac     x1,y0,b         x:(r1)+n1,x1    y:(r5)+,y0
        mac     x1,y0,b         a,x0            y:(r5)+,y0
        mac     y0,x0,b         x0,x:(r3)+      y:(r5)+,y0
        asl     b               x:(r2)+,x1
; 10 Hz DC blocker, the expander
        mpy     x1,y0,a         x:(r2),x1
        sub     x1,a            b,x0
        add     x0,a            x0,x:(r3)+
        move    x0,x:(r2)-
        move    a,x1                            ; y / 2
        abs     a               x1,x:(r2)+n2
        move    x:(r2),y1
        sub     y1,a            y:(r5)+,y0
        tfr     y1,b
        move    a,x0
        mac     y0,x0,b         y:(r5)+,y1
        move    b,y0
        mpy     x1,y0,a         y0,x:(r2)+
        macr    x1,y0,a         x:(r2)+,x0      y:(r5)+,y0      ; wet / 2, rounded
; the output stage and MIX's glide, interleaved
        mpy     y0,x0,b         x:(r2),x0
        mac     -y0,x0,b        a,x1
        abs     a               x1,x:(r6)
        cmp     y1,a            y:(r5)+,y0
        tgt     y1,a                            ; m = min(|wet/2|, 3/4)
        add     x0,b            y:(r5)+,y1
        sub     y0,a            a,x0
        clr     a               iflt            ; e = max(0, m - 1/4)
        move    b,x:(r2)
        tfr     x0,a            x:(r2)+,b       a,y0
        mac     -y0,y0,a        n3,r2           ; m - e^2
        asl     b               n4,r5
        move    a,x0
        add     y1,b            b,y0            ; g = min(1, 2m)
        clr     b               iflt            ; k = max(0, 2m - 1)
        add     y1,b
        mpy     y0,x0,a
        mac     y0,x0,a         b,y1            ; k - 1
        tfr     x1,b            x:(r0)+,x0
        tst     b
        neg     a               iflt            ; g * limited wet
        mpy     -x0,y1,b        x:(r0)-,x0
        add     a,b
        mac     -x0,y1,a
        move    b,x:(r0)+
        move    a,x:(r0)+
bbend:
        nop
        move    r4,x:(r7+$06)
        move    r1,x:(r7+$1a)
        move    r3,x:(r7+$1b)
        move    x:(r7+$1c),r6
        move    #>$ffffff,x0
        move    x0,m4
        move    x0,m3
        move    x0,m1
        rts
; one Butterworth section's DF1 coefficients, halved, into y:(r5)+:
; y1 = 1/(2Q); K, K^2 in $37, $38
bbsect:
        move    x:(r7+$37),x0
        mpy     x0,y1,a
        move    a,x1                    ; K/(2Q)
        asr     a
        move    x:(r7+$38),b
        asr     #$2,b,b
        add     b,a
        move    #>$200000,y0
        add     y0,a
        move    a,x0                    ; d/4 = (1 + K/Q + K^2) / 4
        move    #>$100000,a
        andi    #$fe,ccr
        do      #$18,>bbdivs            ; do, not rep: stock never holds interrupts off
        div     x0,a
bbdivs:
        move    a0,y0                   ; 1 / (2d)
        move    x:(r7+$38),x0
        mpy     y0,x0,a
        move    a,y1                    ; b0/2, stored last
        move    a,b
        asl     b
        move    b,y:(r5)+               ; b1/2
        move    a,y:(r5)+               ; b2/2
        move    #>$400000,b
        sub     x1,b
        move    x:(r7+$38),a
        asr     a
        add     a,b
        move    b,x0                    ; (1 - K/Q + K^2) / 2: past 1 at high Q, fast clock
        mpy     -y0,x0,a
        asl     a
        move    a,y:(r5)+               ; -a2/2
        move    x:(r7+$38),a
        asr     a
        move    #>$400000,b
        sub     a,b
        asl     b
        move    b,x0                    ; 1 - K^2
        mpy     y0,x0,a
        asl     a
        move    a,y:(r5)+               ; -a1/2 = (1 - K^2) / d
        move    y1,y:(r5)+              ; b0/2
        rts

; the real pole's DF1 coefficients, halved, into y:(r5)+: b0/2 b1/2 -a1/2
bbpole:
        move    x:(r7+$37),a
        asr     #$2,a,a
        move    #>$200000,y0
        add     y0,a
        move    a,x0                    ; (1 + K) / 4
        move    #>$100000,a
        andi    #$fe,ccr
        do      #$18,>bbdivp            ; do, not rep: stock never holds interrupts off
        div     x0,a
bbdivp:
        move    a0,y0                   ; 1 / (2 (1 + K))
        move    x:(r7+$37),x0
        mpy     y0,x0,a
        move    a,y:(r5)+
        move    a,x1
        move    x:(r7+$37),a
        asr     a
        move    #>$400000,b
        sub     a,b
        asl     b
        move    b,x0                    ; 1 - K
        mpy     y0,x0,a
        move    a,y:(r5)+
        move    x1,y:(r5)+
        rts

; 2^-e / 2 for e/8 in a (e = 0..8): the fraction by a cubic, the integer by a shift
bbexp2:
        move    a1,b
        asr     #$14,b,b
        move    b1,x1                   ; n = the integer part of e
        asl     #$3,a,a
        and     #>$7fffff,a
        move    a1,x0                   ; f = the fraction of e
        move    #>$fd78ab,y0
        mpy     y0,x0,a
        add     #>$0ec20c,a
        move    a,y0
        mpy     y0,x0,a
        add     #>$d3c568,a
        move    a,y0
        mpy     y0,x0,a
        move    #>$3ffe57,y0
        add     y0,a                    ; 2^-f / 2
        asr     x1,a,a
        rts
