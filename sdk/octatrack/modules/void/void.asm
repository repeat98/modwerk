; ---------------------------------------------------------------------------
; VOID -- SCRAPE insert (FEED start: one-sample sat loop).
;
; Insert: x:(r0)/x:(r0+1) in place, knobs r6, state r7. No bus, no buffers.
; Stages: white → HPF/COLR → FDBK+DRV (noise only) → AM → WID → BAL vs dry
; Law: modules/void/void_ref.py
;
; BAL = this track ↔ noise always (TRCK never replaces the dry source).
; SETUP SRC ($d companion): LFO, TRCK. TRCK follows this track; quiet input
; closes the noise gate. AB, CD, EXT and the physical input tap need a later
; base feature: their code is in upstream/modules/void/void.asm.
; Law: noise' = FDBK+DRV(noise);  noise'' = noise'·uni  (AM depth always full)
;       WID stereoizes noise'';  wet = (1−BAL)·dry + BAL·noise''.
;       Dry never AM/DRV/FDBK'd — BAL=0 is always exact dry.
; WID (SETUP $d): 0 = mono (L=R=mid); >0 = 2nd white → same HPF/COLR/DRV
;   (no FDBK) → same AM; L=mid+(w/2)·side, R=mid−(w/2)·side —
;   continuous at 0→1, balanced, mono sum keeps mid (LFO AM stays audible).
;   Mid keeps the FDBK loop.
;
; Every stage runs over the whole block (at most 16 frames) in three scratch
; buffers of the instance block; only the FDBK loop goes sample by sample.
;
; P table (ptable literal): RATE +0, HPF +$81, COLOR +$102, ATTACK +$183,
;   RELEASE +$204 (129 words each).
;
; r7: $00 phase  $01 noise LCG  $02 HPF mid  $03 COLR mid
;     $04 LCG2 (side)  $05 HPF side  $06 COLR side
;     $07 dc (feedback DC tracker — high FDBK+DRV otherwise rails)
;     $08 its coefficient  $09 FDBK  $0a last − dc (what FDBK multiplies)
;     $0b env one-pole state  $0c g = WID/2
;     $0d, $1e, $2f slack a loop's first store lands in ($0d: 0.5 for the sine)
;     $0e..$1d mid  $1f..$2e side  $30..$3f AM gain
;     $40 HPF coefficient  $41 COLR coefficient  $43 table base
;
; CYCLES_FORWARD_BRANCHES
; ---------------------------------------------------------------------------

init:
        move    #>$ffffff,m5            ; the clear steps linearly, whatever ran before
        move    r7,r5
        clr     a
        do      #$c,>vdi_z
        move    a,x:(r5)+
vdi_z:
        move    #>$2a5f31,x0
        move    x0,x:(r7+$01)
        move    #>$5f1a2b,x0            ; side LCG (not mid's)
        move    x0,x:(r7+$04)
        rts

proc:
        move    #>$ffffff,x0            ; r1..r5 step linearly, whatever ran before
        move    x0,m1
        move    x0,m2
        move    x0,m3
        move    x0,m4
        move    x0,m5
        move    #>$fab1e0,x1
        move    x1,x:(r7+$43)
        move    x:(r6+$3),a             ; HPF page1 $3; table +$81 (the shifts drop the LFO's low bits)
        asr     #$10,a,a
        add     #>$000081,a
        move    x:(r6+$2),b             ; COLR page1 $2; table +$102
        add     x1,a
        asr     #$10,b,b
        move    a1,r2
        add     #>$000102,b
        add     x1,b
        lua     (r7+$0e),r3
        move    b1,r5
        move    p:(r2),x0
        move    x0,x:(r7+$40)
        lua     (r7+$01),r2
        move    p:(r5),x0
        move    x0,x:(r7+$41)
        bsr     vd_noise                ; mid
; WID = $d knob: 0 = mono; kn=127 → exact 1.0; g = w/2
        move    x:(r6+$d),a
        move    #$7f,x0
        and     x0,a
        cmp     x0,a
        move    #>$7fffff,x0
        teq     x0,a
        asr     a
        move    x:(r6+$4),b
        move    a,x:(r7+$0c)
        move    #$7f,x0
        and     x0,b
        tst     a
        move    b,y0                    ; DRV, kept in y0 to the end of the mid loop
        beq     vd_mid                  ; g = 0: the side buffer's content does not matter
        move    b,x:(r7+$2f)            ; DRV parked in the AM buffer's slack
        lua     (r7+$04),r2
        lua     (r7+$1f),r3
        bsr     vd_noise                ; side
; side: DRV, no FDBK.  u = p + 3pd clipped, soft = u − u^3/3, driven = p + d·(soft − p)
        move    x:(r7+$2f),y0
        lua     (r3-$1),r4
        move    #>$2aaaaa,x1
        move    x:(r3)+,x0
        do      n7,>vd_sdz
        mpy     y0,x0,a
        tfr     x0,b        b,x:(r4)+
        mac     y0,x0,a     a,y1
        add     b,a
        add     y1,a
        move    a,x0                    ; the limiter clips u
        mpy     x0,x0,a
        move    a,y1
        mpy     x0,y1,a
        tfr     x0,a        a,y1
        mac     -y1,x1,a
        sub     b,a
        move    a,x0
        mac     y0,x0,b     x:(r3)+,x0
vd_sdz:
        move    b,x:(r4)
vd_mid:
; mid: FDBK + DRV on mono noise only (dry stays clean through BAL), one sample at a time:
; p = noise + FDBK·(last − dc), the same DRV, then dc follows the driven sample
        move    x:(r6+$5),a
        move    #$7f,x0
        and     x0,a
        move    #>$028f5c,x1
        move    x1,x:(r7+$08)
        move    a,x:(r7+$09)
        move    a,x0                    ; FDBK
        lua     (r7+$07),r3
        lua     (r7+$0e),r4
        move    #$2,n3
        lua     (r7+$0f),r5
        move    #>$2aaaaa,x1
        move    x:(r7+$0a),y1
        move    x:(r4),b
        do      n7,>vd_mdz
        mac     x0,y1,b
        move    b,x0                    ; pre-DRV noise
        mpy     y0,x0,a
        tfr     x0,b
        mac     y0,x0,a     a,y1
        add     b,a
        add     y1,a
        move    a,x0
        mpy     x0,x0,a
        move    a,y1
        mpy     x0,y1,a
        tfr     x0,a        a,y1
        mac     -y1,x1,a
        sub     b,a
        move    a,x0
        mac     y0,x0,b     x:(r3)+,a   ; DC
        move    b,x0
        sub     a,b         x0,x:(r4)+
        move    b,y1
        tfr     x0,b        x:(r3)-,x0
        mac     x0,y1,a
        move    a,x0
        sub     x0,b        x0,x:(r3)+n3
        move    x:(r3)-n3,x0            ; FDBK
        move    x:(r5)+,b   b,y1        ; next noise; last - DC
vd_mdz:
        move    y1,x:(r7+$0a)
; AM gain → $30..$3f, applied to noise only (dry never gated). SRC = $d companion:
; LFO = oscillator, TRCK = this track's level. MODE = $c knob
        lua     (r7+$2f),r4
        move    x:(r6+$c),a
        asr     #$10,a,a
        move    a1,y1                   ; MODE 0..2
        move    x:(r6+$1),b
        asr     #$10,b,b                ; RATE; REL when SRC=TRCK
        move    x:(r7+$43),x1
        add     x1,b
        move    x:(r6+$d),a
        and     #>$007f00,a
        bne     vd_trck
        move    b1,r5
        move    x:(r7+$00),b            ; phase
        move    #$1,x0
        move    y1,a
        move    p:(r5),x1               ; step
        cmp     #$1,a
        beq     vd_sqr
        cmp     #$2,a
        beq     vd_saw
        move    #$40,y0
        lua     (r7+$0d),r3
        move    y0,x:(r7+$0d)
        move    #$80,y0
        do      n7,>vd_siz              ; SIN of the saw p: 4p(1−|p|)/2 + 1/2
        add     x1,b
        move    a,x:(r4)+
        move    b1,x0
        tfr     x0,a
        abs     a
        add     y0,a
        move    a,y1
        mpy     -x0,y1,a    x:(r3),x0
        asl     a
        add     x0,a
vd_siz:
        bra     vd_lfoz
vd_sqr:                                 ; SQR: 1 or 0 by the phase's sign
        move    #>$7fffff,y0
        move    #0,x0
        do      n7,>vd_sqz
        add     x1,b
        move    a,x:(r4)+
        move    b1,a
        tst     a
        tfr     y0,a
        tlt     x0,a
vd_sqz:
        bra     vd_lfoz
vd_saw:
        move    #$40,y0
        do      n7,>vd_saz
        add     x1,b
        move    a,x:(r4)+
        move    b1,a
        asr     a
        add     y0,a
vd_saz:
vd_lfoz:
        move    b1,x:(r7+$00)
        bra     vd_amz
; TRCK: |(L+R)/2| through an env one-pole, attack when the target rises, release when it falls
vd_trck:
        add     #>$000204,b             ; RELEASE +$204
        move    x:(r6+$c),a
        move    b1,r5
        and     #>$007f00,a             ; ATK at $c companion; ATTACK +$183
        asr     #$8,a,a
        add     #>$000183,a
        add     x1,a
        move    y1,n4                   ; MODE
        move    p:(r5),y1               ; release
        move    a1,r5
        move    r0,r1
        move    x:(r7+$0b),b
        move    p:(r5),y0               ; attack
        move    x:(r1)+,a
        move    x:(r1)+,x0
        do      n7,>vd_enz
        add     x0,a        b,x1
        asr     a           x1,x:(r4)+
        tfr     x1,b
        move    a,x0
        tfr     x0,a
        abs     a
        sub     b,a
        tfr     y1,a        a,x0        ; falling: release
        tge     y0,a                    ; rising: attack
        move    a,x1
        mac     x1,x0,b     x:(r1)+,a
        move    x:(r1)+,x0
vd_enz:
        move    b,x1
        move    x1,x:(r7+$0b)
        tfr     x1,a
        lua     (r7+$30),r5
        move    n4,b
        cmp     #$1,b
        beq     vd_soft
        cmp     #$2,b
        bne     vd_amz
        move    a,x:(r4)
        lua     (r7+$30),r4
        move    x:(r5)+,x0
        do      n7,>vd_haz              ; HARD: u²
        mpy     x0,x0,a     x:(r5)+,x0
        move    a,x:(r4)+
vd_haz:
        bra     vd_am2
vd_soft:
        move    a,x:(r4)
        lua     (r7+$2f),r4
        move    #>$7fffff,y0
        move    x:(r5)+,x0
        do      n7,>vd_soz              ; SOFT: u + u(1−u) = 2u − u²
        tfr     y0,b
        sub     x0,b        a,x:(r4)+
        tfr     x0,a
        move    b,y1
        mac     x0,y1,a     x:(r5)+,x0
vd_soz:
vd_amz:
        move    a,x:(r4)
vd_am2:
; noise'' = noise'·gain on mid and side, then L = mid + g·side, R = mid − g·side
; (mono keeps mid+LFO; w=0 → L=R=mid)
        lua     (r7+$0c),r3
        lua     (r7+$30),r2
        lua     (r7+$0e),r4
        lua     (r7+$1e),r5
        move    #>$7fffff,y0
        move    x:(r2)+,x0
        do      n7,>vd_wiz
        mpy     y0,x0,a     x:(r4),x1
        move    b,x:(r5)+
        move    x:(r5),x0   a,y1
        mpy     y1,x1,a
        mpy     x0,y1,b     x:(r3),y1
        move    a,x1
        move    b,x0
        mpy     x0,y1,b
        tfr     x1,a
        move    b,y1
        add     y1,a
        tfr     x1,b        x:(r2)+,x0
        sub     y1,b        a,x:(r4)+
vd_wiz:
        move    b,x:(r5)
; BAL: wet = (1−BAL)·dry + BAL·noise''  (per channel), as dry + 2·BAL·((noise − dry)/2):
; noise − dry spans ±2 (#2610). kn=127 → exact 1.0 (pure noise, no dry floor)
        move    x:(r6),a
        move    #$7f,x0
        and     x0,a
        cmp     x0,a
        move    #>$7fffff,x0
        teq     x0,a
        lua     (r7+$0e),r4
        move    a,y1
        lua     (r7+$1f),r5
        move    r0,r1
        move    x:(r4)+,a
        move    x:(r1)+,x1
        move    x:(r1)+,y0
        move    x:(r5)+,b
        do      n7,>vd_baz
        sub     x1,a
        sub     y0,b
        asr     a
        asr     b
        move    a,x0
        tfr     x1,a        x:(r1)+,x1
        mac     x0,y1,a
        mac     x0,y1,a     b,x0
        tfr     y0,b        x:(r1)+,y0
        mac     x0,y1,b     a,x:(r0)+
        mac     x0,y1,b     x:(r4)+,a
        move    b,x:(r0)+
        move    x:(r5)+,b
vd_baz:
        rts

; white LCG at −6 dB → HPF → COLR into x:(r3).., n7 frames; r3 kept.
; State at r2: LCG, HPF, COLR ($01 mid, $04 side)
vd_noise:
        clr     a
        move    r3,r4
        move    #>$dde6be,a0            ; 2C
        move    #>$19660d,y1
        move    x:(r2),x0
        tfr     a,b
        do      n7,>vd_lcz              ; s = A*s + C
        mac     x0,y1,b
        asr     b
        move    b0,x0
        tfr     a,b         x0,x:(r4)+
vd_lcz:
        move    x0,x:(r2)+
        move    r3,r5
        move    x:(r7+$40),y0
        lua     (r3-$1),r4
        move    x:(r2),x1
        move    x:(r5)+,b
        move    x:(r6+$3),a
        asr     #$10,a,a
        move    a1,a
        tst     a
        beq     vd_hp0
        do      n7,>vd_hpz
        asr     b
        sub     x1,b
        tfr     x1,a        a,x:(r4)+
        move    b,x0
        mac     y0,x0,a
        tfr     x0,b
        mac     -y0,x0,b    a,x1
        tfr     b,a         x:(r5)+,b
vd_hpz:
        move    a,y1
        move    y1,x:(r4)
        bra     vd_colr
vd_hp0:
        move    r3,r4                   ; HPF 0: the noise itself, the filter keeps tracking
        tfr     x1,a
        do      n7,>vd_h0z
        asr     b           a,x1
        tfr     x1,a
        move    b,y1
        sub     x1,b        y1,x:(r4)+
        move    b,x0
        mac     y0,x0,a     x:(r5)+,b
vd_h0z:
        move    a,x1
vd_colr:
        move    x1,x:(r2)+
        move    x:(r6+$2),a
        asr     #$10,a,a
        cmp     #>$7f,a
        blt     vd_col1
        move    y1,x:(r2)               ; COLR 127: open, the filter follows
        rts
vd_col1:
        move    x:(r7+$41),y0
        move    r3,r5
        lua     (r3-$1),r4
        move    x:(r2),x1
        move    x:(r5)+,b
        do      n7,>vd_coz
        sub     x1,b        x1,x:(r4)+
        tfr     x1,a
        move    b,x0
        mac     y0,x0,a     x:(r5)+,b
        move    a,x1
vd_coz:
        move    x1,x:(r4)
        move    x1,x:(r2)
        rts
