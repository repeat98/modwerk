        | SPDX-License-Identifier: GPL-2.0-only
        | track-swing - a swing amount per pattern track, Analog Rytm MKII OS 1.74.
        |
        | trig_fire (0x4009aa28) reads the pattern's swing byte (pattern +0x14eb8,
        | SWING - 50, 0..30) in two places, each only for a trig whose swing bit
        | (0x0010) is set:
        |
        |   0x4009ad84  the trig's own delay: ticks * 12 * byte, in 1/600 tick
        |   0x4009ae5a  the next trig's delay, for the slide's length
        |
        | Both read it through %a2, the live pattern, with %a3 = 917 * track. Each
        | site is 14 bytes: a load of 85688 (0x14eb8), muls.w #12 of the step's
        | ticks, and mvs.b of the byte. A jmp replaces them; the stub runs the
        | multiply, takes the byte from swing_byte below and jumps back to the
        | mulsl that follows. No branch lands inside either site.
        |
        | The live-record step placement (0x4009cb2c, also called by
        | live-rec-retrig-fix) reads it twice more, for the track's current and
        | next step, each when that step's swing bit is set:
        |
        |   0x4009cbe2  the current step's time
        |   0x4009cc14  the next step's time
        |
        | There the pattern is %a0 and the track %d2; each site is 14 bytes: a
        | load of 85688 into %d1, mulsl %d4,%d0 (-24 * speed) and mvs.b of the
        | byte into %d1. No branch lands inside either.
        |
        | The value is the core-ar2 track field track_swing, 5 bits per pattern
        | track: 0 follows the pattern's SWING, 1..31 is a byte of value - 1,
        | held to stock's 0..30 (50-80 %).
        |
        | The PATTERN SWING popup's draw (SwingMenuView, 0x40067712) fills a
        | 122 x 32 bitmap of its own (%d2), draws the icon, title and value
        | into it, then the frame and the bitmap onto the screen (from
        | 0x4006783a). Site 0x40067754, just after the fill: clr.l -(sp) and
        | pea 6.w, the icon call's first two arguments. Both 0x40067754 and
        | 0x4006783a run with the same six argument longs on the stack, and
        | nothing constructed between them outlives 0x4006783a. No branch lands
        | in the function before 0x40067848.

        .equ    LIVE_TRK_SIZE, 917
        .equ    PAT_SWING, 0x14eb8
        .equ    SWING_MAX, 30
        .equ    MAIN_RESUME, 0x4009ad92
        .equ    SLIDE_RESUME, 0x4009ae68
        .equ    REC_CUR_RESUME, 0x4009cbf0
        .equ    REC_NEXT_RESUME, 0x4009cc22
        .equ    POPUP_ICON, 0x4006775a
        .equ    POPUP_FRAME, 0x4006783a

        .text

        | ------------------------------------------------------------------
        | Site 0x40067754. In: d2 the popup's bitmap. track_swing_popup_draw
        | draws SWING, PATTERN | TRACK into it and returns 1, then the frame
        | and blit follow as stock; 0 leaves stock's own drawing. d0/d1/a0/a1
        | are not live at either resume point.
        | ------------------------------------------------------------------
        .align  2
        .globl  track_swing_popup
track_swing_popup:
        move.l  %d2,-(%sp)
        jsr     track_swing_popup_draw
        addq.l  #4,%sp
        tst.l   %d0
        beq.s   1f
        jmp     POPUP_FRAME
1:      clr.l   -(%sp)                            | displaced
        pea     6.w                               | displaced
        jmp     POPUP_ICON

        | ------------------------------------------------------------------
        | Site 0x4009ad84. In: d5 the step's ticks (word, sign-extended), a2 the
        | live pattern, a3 = 917 * track. Out as stock: d5 = ticks * 12, d0 = the
        | swing byte, a0 = 85688. d1 and a1 are live past the site.
        | ------------------------------------------------------------------
        .align  2
        .globl  track_swing_main
track_swing_main:
        muls.w  #12,%d5                           | displaced
        bsr.w   swing_byte
        move.l  #PAT_SWING,%a0                    | displaced
        jmp     MAIN_RESUME

        | ------------------------------------------------------------------
        | Site 0x4009ae5a. In: d6 the step's ticks (word, sign-extended), a2 and
        | a3 as above. Out as stock: d6 = ticks * 12, d0 = the swing byte. d1, a0
        | and a1 are live past the site.
        | ------------------------------------------------------------------
        .align  2
        .globl  track_swing_slide
track_swing_slide:
        muls.w  #12,%d6                           | displaced
        bsr.w   swing_byte
        jmp     SLIDE_RESUME

        | ------------------------------------------------------------------
        | Sites 0x4009cbe2 and 0x4009cc14. In: d0 = -24, d4 the track's speed,
        | a0 the track's playing pattern, d2 the track (sign-extended). Out as
        | stock: d0 = -24 * speed, d1 = the swing byte. Everything else is live
        | past the sites.
        | ------------------------------------------------------------------
        .align  2
        .globl  track_swing_rec_cur
track_swing_rec_cur:
        muls.l  %d4,%d0                           | displaced
        bsr.s   rec_byte
        jmp     REC_CUR_RESUME

        .align  2
        .globl  track_swing_rec_next
track_swing_rec_next:
        muls.l  %d4,%d0                           | displaced
        bsr.s   rec_byte
        jmp     REC_NEXT_RESUME

        | rec_byte -> d1 = the swing byte for (a0, d2); keeps d0.
        .align  2
rec_byte:
        move.l  %d0,-(%sp)
        move.l  %d2,%d0
        bsr.s   swing_of
        move.l  %d0,%d1
        move.l  (%sp)+,%d0
        rts

        | ------------------------------------------------------------------
        | swing_byte -> d0 = the swing byte for (a2, a3 / 917), sign-extended.
        | Keeps every other register.
        | ------------------------------------------------------------------
        .align  2
swing_byte:
        move.l  %a0,-(%sp)
        move.l  %a3,%d0
        divu.w  #LIVE_TRK_SIZE,%d0                | a3 < 13 * 917: the quotient fits
        andi.l  #0xffff,%d0                       | the track
        move.l  %a2,%a0
        bsr.s   swing_of
        move.l  (%sp)+,%a0
        rts

        | ------------------------------------------------------------------
        | swing_of: in a0 the live pattern, d0 the track; out d0 = its swing
        | byte, sign-extended. Keeps every other register; core_store_get
        | clobbers d1/a0/a1.
        | ------------------------------------------------------------------
        .align  2
swing_of:
        lea     -12(%sp),%sp                      | ColdFire movem has no -(An)
        movem.l %d1/%a0-%a1,(%sp)
        move.l  %d0,-(%sp)                        | index: the track
        move.l  %a0,-(%sp)                        | item: the live pattern
        move.l  #track_swing,-(%sp)               | field
        jsr     core_store_get
        lea     12(%sp),%sp
        subq.l  #1,%d0
        bmi.s   1f                                | 0: the pattern's own SWING
        moveq   #SWING_MAX,%d1
        cmp.l   %d1,%d0
        bls.s   2f
        move.l  %d1,%d0
        bra.s   2f
1:      move.l  4(%sp),%a0                        | the pattern, as saved
        move.l  #PAT_SWING,%d0
        mvs.b   %a0@(0,%d0:l),%d0                 | stock's read
2:      movem.l (%sp),%d1/%a0-%a1
        lea     12(%sp),%sp
        rts
