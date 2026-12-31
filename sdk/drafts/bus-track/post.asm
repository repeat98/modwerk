; SPDX-License-Identifier: MIT
; SPDX-FileCopyrightText: 2026 FTMusic
; ---------------------------------------------------------------------------
; The BUS machine's post-FX mixer: T1-T6 as they leave their own FX1 and FX2, at six
; levels, summed into T7's sound. The same words run on both cores; two entries.
;
;   bp20  after each track's effects, on both cores: DSP site 2 (dsp_track_commit), once it is a chain
;         (docs/OCTATRACK_POST_FX_AND_CC_HOOKS.md). T1-T6 add themselves to their core's mix.
;   bp01  T7's source: DSP site 5 (dsp_track_source). T7 plays the two cores' mixes.
;
; Each core passes one stereo mix to the other, not its tracks. A core's 136 words of Y that both cores see,
; at @WA@ (T5-T8) and @WB@ (T1-T4):
;   +0  seed mark, $10000 once this core's counter is in step     +1  counter, 0..3
;   +2  T7's six send words (at @WA@ only)                        +8  four generations of 32 words, L R L R ...
; The base zeroes them, and the state below, before it enables either entry.
;
; Timing: T7 reads both mixes two generations behind its own core's counter, so all six sends arrive
; together, 32 samples late. A counter steps at its core's first track. A new core adopts the other's, and an even count
; always goes with the first half of the host's buffer (bp42). Without that a core could settle one frame out, for good:
; the other's counter may or may not have stepped yet when it is read. The key bus's rule (resident_dsp.py, #640) reads it
; again at the third track, which is not enough when the cores run more than two track slots apart.
;
; Levels: T7's AMP words 0-5 (value << 16; locks, LFOs and scenes applied). With v = value / 128 a send is 4 v^2:
; 64 is unity, 127 +11.9 dB, 0 off, exactly. It moves a quarter of the way to its knob each block in 16 even
; steps. The mixes are kept at 1/32; the only limiting is at T7, to 24 bits.
;
; State: X:@ST@, seven words a core: six sends as they stand (4 v^2 / 32), then a scratch word.
; bp20 clobbers a, b, x0, x1, y1, r1, n1, r3 and nothing else (the site's contract). bp01, on T7, clobbers what a
; stock source does. Products are y1,y0 and x0,x0 only (signed forms, sdk/octabam/docs/TRAPS.md).
; ---------------------------------------------------------------------------
bp20:
        move    #>@WA@,x1               ; this core's words
        move    #>@WB@,y1               ; the other core's
        move    x:>$420,a               ; the track, 0..7
        cmp     #<4,a
        bge     bp21
        move    #>@WB@,x1
        move    #>@WA@,y1
        add     #<4,a
bp21:
        sub     #<4,a                   ; its place in the core, 0..3
        bne     bp30
        move    x1,r1                   ; first track: the next generation
        nop
        move    y:(r1),b
        cmp     #>$10000,b
        bne     bp22
        lua     (r1+1),r1
        nop
        move    y:(r1),b
        add     #>1,b
        and     #>3,b
        move    b1,y:(r1)
        bsr     bp42
        beq     bp24                    ; it agrees with the frame, as it does unless a frame was missed
bp22:
        bsr     bp40                    ; start, or start again, from the other core's
        bsr     bp42
        add     b,a
        and     #>3,a
        move    a1,y:(r1)
        move    x1,r1
        move    #>$10000,b
        move    b1,y:(r1)               ; only after the counter is written
bp24:
        bsr     bp45                    ; starts empty
        clr     a
        do      #<$20,>bp25
        move    a,y:(r1)+
bp25:
        nop
; ---- T1-T6 add themselves ------------------------------------------------------
bp30:
        move    x:>$420,a
        cmp     #<6,a
        bge     bp39
        move    a1,n1
        bsr     bp45                    ; r1 -> the mix being filled
        move    r1,x1
        move    #>@WA@,r1
        lua     (r1)+n1,r1
        lua     (r1+2),r1
        nop
        move    y:(r1),x0               ; T7's send for this track
        move    #>@ST@,r1
        lua     (r1)+n1,r3
        mpy     x0,x0,a                 ; v^2
        asr     #3,a,a                  ; / 8
        move    a,y1                    ; where the send is going
        move    x:(r3),b                ; where it is
        move    y1,a
        sub     b,a
        asr     #2,a,a
        move    a,x0
        move    x0,a                    ; drop a0 before the test
        tst     a
        beq     bp31                    ; within 4 LSB: land on it
        add     b,a
        move    a,y1
bp31:
        move    y1,x:(r3)               ; where it is after this block
        move    b,x0
        move    y1,a
        or      x0,a                    ; 0 now and 0 after: nothing to add
        beq     bp39
        move    y0,x:>@SAVE@            ; stock's
        move    x1,r1
        move    y1,a
        sub     b,a
        asr     #4,a,a
        move    a0,x0
        move    a1,x1                   ; x = one sample's step, 48 bits
        move    #0,r3
        nop
        do      #<$10,>bp32
        add     x,b     x:(r3)+,y0
        move    b,y1
        move    y:(r1),a
        mac     y1,y0,a x:(r3)+,y0
        move    a,y:(r1)+
        move    y:(r1),a
        mac     y1,y0,a
        move    a,y:(r1)+
bp32:
        move    x:>@SAVE@,y0
bp39:
        rts

; ---- this core's counter = the other's once that core is in step, else 0. x1 this core's words, y1 the other's
bp40:
        clr     a
        move    y1,r1
        nop
        move    y:(r1),b
        cmp     #>$10000,b
        bne     bp41
        lua     (r1+1),r1
        nop
        move    y:(r1),b
        and     #>3,b
        move    b1,a
bp41:
        move    x1,r1
        lua     (r1+1),r1
        nop
        move    a,y:(r1)
        rts

; ---- a = 1 when this core's counter disagrees with the frame's marker, else 0, and the flags say which; b = the counter,
; r1 -> it. X:$207 is $2000 and $4000 in turn: stock writes it at the head of every frame, on each core, for the half of the
; host's buffer the frame uses, and both cores get the same half in the same frame. An even generation goes with $2000.
bp42:
        move    x1,r1
        lua     (r1+1),r1
        move    x:>$207,a
        and     #>$4000,a
        asr     #14,a,a
        move    y:(r1),b
        add     b,a
        and     #>1,a
        move    a1,a                    ; drops a0, and sets the flags for the whole of a
        tst     a
        rts

; ---- r1 = the mix x1's core is filling. Keeps n1, x1 -----------------------------
bp45:
        move    x1,r1
        lua     (r1+1),r1
        nop
        move    y:(r1),b
        and     #>3,b
        move    b1,a
        asl     #5,a,a
        add     x1,a
        add     #<8,a
        move    a1,r1
        nop
        rts

; ---- T7's source ----------------------------------------------------------------
bp01:
        move    a,x:>$20e               ; the instruction the base's stub displaced
        move    x:>$420,b
        cmp     #<6,b
        beq     bp02
        rts
bp02:
        move    ssh,x0                  ; drop the site's return
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m3
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    x:>$208,r4              ; AMP's plain copy (bit 17 of word $1e), in both records it reads
        bsr     bp50
        move    x:>$419,r4
        bsr     bp50
        move    x:>$419,r0
        move    #>@WA@,r1
        move    #>@WB@,r5
        lua     (r1+2),r4
        nop
        do      #<6,>bp03               ; the sends, for both cores' tracks
        move    x:(r0)+,x0
        move    x0,y:(r4)+
bp03:
        move    #0,r3
        move    y:(r1)+,b
        cmp     #>$10000,b
        bne     bp06                    ; T7's core not in step yet
        move    y:(r5),b
        cmp     #>$10000,b
        bne     bp06                    ; nor the other
        move    y:(r1),b
        add     #>2,b
        and     #>3,b
        move    b1,a
        asl     #5,a,a                  ; two generations behind
        add     #<8,a
        move    a1,x1
        move    #>@WA@,a
        add     x1,a
        move    a1,r4
        move    #>@WB@,a
        add     x1,a
        move    a1,r5
        nop
        do      #<$20,>bp04
        move    y:(r4)+,a
        move    y:(r5)+,x0
        add     x0,a
        asl     #5,a,a
        move    a,x:(r3)+               ; limited to 24 bits here, and only here
bp04:
        bra     bp08
bp06:
        clr     a
        nop
        do      #<$20,>bp07
        move    a,x:(r3)+
bp07:
        nop
bp08:
        jmp     @CONT@                  ; the site's exit: AMP, FX1, FX2, packer

; ---- set bit 17 of word $1e of the record at r4 ----------------------------------
bp50:
        nop
        move    x:(r4+$1e),b
        or      #>$20000,b
        move    b1,x:(r4+$1e)
        rts
