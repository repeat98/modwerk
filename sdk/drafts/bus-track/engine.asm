; SPDX-License-Identifier: MIT
; SPDX-FileCopyrightText: 2026 FTMusic
; ---------------------------------------------------------------------------
; bt01 -- the BUS machine on T7: six sends, T1-T6, mixed into T7's sound before
; its FX1 and FX2. A member of the base's dsp_track_source chain
; (sdk/machines/octatrack/dsp-sites.json, site 5), entered with bsr for every
; track on every block, just before the track's source.
;
; Any other track: replay the displaced instruction and return, touching only b.
; The base enables the engine only while the playing Part has BUS on T7, so T7 is
; ours whenever this runs. The cores dispatch T1-T4 and T5-T8, so on core 1 no
; track matches and the same source serves both.
;
; T7: write the mix to X:0 (32 words, L R L R ...) as a stock source does, ask
; stock's two AMP passes for their plain copy (bit 17 of word $1e of both parameter
; records, as on a master track: the AMP slots hold the sends, not an envelope),
; drop the site's return and leave through the site's exit.
;
; The sends: words 0-5 of T7's record (X:$419), value << 16 with locks, LFOs and
; scenes applied, their fraction kept. With v = value / 128,
;   out = sat( sum( track * 4 v^2 ) )
; so 64 is unity, 127 is +11.9 dB and 0 is off, exactly. The sum has room for all
; six at full before the make-up; only the result is limited (to 24 bits).
; Each block a send moves a quarter of the way to its knob, in 16 even steps, and
; lands on it exactly.
;
; Pre-FX: the sends as they are before each track's effects. Post-FX is the goal (NOTES.md).
; The audio: the base's key bus (sites KEYBUS, as Ring Mod SC reads it): each core
; writes its four tracks' 32 words, after AMP and before FX1, to the shared window at
;   base + (local * 4 + gen) * $20      base Y:$3be00 (T1-T4), Y:$33e00 (T5-T8)
; with its counter gen at base-1 and its seed mark ($10000 once live) at base-2.
; All six are read two generations behind this core's counter, T5 and T6 included,
; so they arrive together, 32 samples late. Until the bus is live the sends are 0
; and T7 is silent: memory nothing writes is never read as audio.
;
; State: X:@ST@, seven words: the sends as they stand (4 v^2 / 32), then a scratch word. The base zeroes it.
; Clobbers on T7: a, b, x, y, r0-r5, n5, m0-m5 (left linear), all reloaded by stock
; after the exit or clobbered by a stock source too.
; Products are y1,y0 and x0,x0 only (signed forms, sdk/octabam/docs/TRAPS.md).
; ---------------------------------------------------------------------------
bt01:
        move    a,x:>$20e               ; the instruction the base's stub displaced
        move    x:>$420,b               ; the track being dispatched, 0..7
        cmp     #<6,b
        beq     bt02
        rts
bt02:
        move    ssh,x0                  ; drop the site's return
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m2
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    x:>$208,r4              ; the AMP bypass, in both records AMP reads
        bsr     bt40
        move    x:>$419,r4
        bsr     bt40
        move    #0,r3                   ; an empty mix
        clr     a
        do      #<$20,>bt03
        move    a,x:(r3)+
bt03:
        move    #>@ST@,r1
        move    #>$33dfe,r5             ; this core's seed mark; its counter follows
        nop
        move    y:(r5)+,b
        cmp     #>$10000,b
        bne     bt05
        move    y:(r5),b
        and     #>$fffffc,b             ; Z from b1 alone
        bne     bt05
        move    y:(r5),a                ; 0..3
        add     #<2,a
        and     #<3,a
        asl     #5,a,a
        move    a1,x1                   ; two generations behind
        move    x:>$419,r0
        move    #>$80,n5
        move    #>$3be00,a
        add     x1,a
        move    a1,r5                   ; T1's block
        add     #>$ff8000,a             ; T5's: the other window, $8000 below
        move    a1,x:(r1+$6)
        move    #>$4,y0
        bsr     bt10
        move    x:(r1+$2),r5            ; r1 has moved four sends on
        move    #>$2,y0
        bsr     bt10
; ---- make-up and limit: the mix is kept at 1/32 -----------------------------
        move    #0,r3
        nop
        do      #<$20,>bt04
        move    x:(r3),a
        asl     #5,a,a
        move    a,x:(r3)+               ; limited to 24 bits here, and only here
bt04:
        bra     bt06
bt05:                                   ; no key bus: silence, and start again from 0
        clr     a
        do      #<6,>bt07
        move    a,x:(r1)+
bt07:
        nop
bt06:
        jmp     @CONT@                  ; the site's exit: AMP, FX1, FX2, packer

; ---- y0 tracks from Y:(r5), a window slot $80 apart: controls X:(r0)+, state X:(r1)+
bt10:
        do      y0,>bt19
        move    x:(r0)+,x0
        mpy     x0,x0,a                 ; v^2
        asr     #3,a,a                  ; / 8
        move    a,y1                    ; where the send is going
        move    x:(r1),b                ; where it is
        move    y1,a
        sub     b,a
        asr     #2,a,a
        move    a,x0
        move    x0,a                    ; drop a0 before the test
        tst     a
        beq     bt11                    ; within 4 LSB: land on it
        add     b,a
        move    a,y1
bt11:
        move    y1,x:(r1)+              ; where it is after this block
        move    b,x0
        move    y1,a
        or      x0,a                    ; Z from a1: 0 now and 0 after
        beq     bt18
        move    y1,a
        sub     b,a
        asr     #4,a,a
        move    a0,x0
        move    a1,x1                   ; x = one sample's step, 48 bits
        move    #0,r3
        move    #0,r2
        move    r5,r4
        nop
        do      #<$10,>bt17
        add     x,b
        move    b,y1
        move    x:(r3)+,a       y:(r4)+,y0
        mac     y1,y0,a
        move    a,x:(r2)+       y:(r4)+,y0
        move    x:(r3)+,a
        mac     y1,y0,a
        move    a,x:(r2)+
bt17:
        nop
bt18:
        move    (r5)+n5
        nop
        nop
bt19:
        rts

; ---- set bit 17 of word $1e of the record at r4 ------------------------------
bt40:
        nop
        move    x:(r4+$1e),b
        or      #>$20000,b
        move    b1,x:(r4+$1e)
        rts
