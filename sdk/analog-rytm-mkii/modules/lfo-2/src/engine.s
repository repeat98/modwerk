        | SPDX-License-Identifier: GPL-2.0-only
        | lfo-2 engine - a second LFO per track, Analog Rytm MKII OS 1.74.
        |
        | Stock's LFO (lfo_block, 0x4009e7fc) runs once an audio block from the
        | audio interrupt (0x4012101a: jsr with tempo_word pushed). For each of
        | the 13 tracks it reads the track's eight LFO settings from the live
        | parameter words 1..8 (0x8000f7aa + 84 x track: MUL, WAV, MOD and DST as
        | the high byte, SPD, FAD, SPH and DEP as 8.8 words), keeps ten longs of
        | state (0x41942554 + 40 x track), draws its random wave from a generator
        | of two longs (0x40288004), reads three per-track flag longs without
        | writing them, and adds its output x depth to the destination's live
        | word, clamped to 0..32767. Only lfo_block and its reset (0x4009e79c,
        | once at the audio engine's start) use that state and generator. The
        | live words are rebuilt every block by the same interrupt (0x40120e56),
        | before it calls lfo_block.
        |
        | LFO 2 is stock's routine called once more per block, before stock's
        | own call, on LFO 2's data: LFO 1's settings words are saved and LFO 2's
        | (lfo2_set, ui.c: 16 bytes a track, the same eight words) put in their
        | place, LFO 2's state and generator are exchanged with stock's, the
        | routine runs, and everything is put back. Its output lands in the live
        | words as stock's does. No stock instruction is copied.
        |
        | Site 0x4012101a: jsr lfo_block (6 bytes), its argument at (%sp). No
        | branch lands inside it.

        .equ    LFO_BLOCK, 0x4009e7fc
        .equ    LFO_SETTINGS, 0x8000f7aa        | track 0's words 1..8
        .equ    LIVE_TRACK, 84                  | live words, bytes a track
        .equ    LFO_STATE, 0x41942554
        .equ    LFO_RNG, 0x40288004
        .equ    TRACKS, 13
        .equ    SET_WORDS, 8
        .equ    SET_BYTES, 16
        .equ    STATE_BYTES, 40
        .equ    FADE_LEVEL, 16                  | state: the fade level, full at reset
        .equ    FADE_FULL, 0x3fffffff

        .text

        | ------------------------------------------------------------------
        | Site 0x4012101a. (%sp) the return to 0x40121020, 4(%sp) tempo_word.
        | Uses d0-d1/a0-a1, as lfo_block may.
        | ------------------------------------------------------------------
        .align  2
        .globl  lfo2_audio
lfo2_audio:
        tst.b   lfo2_ready
        bne.s   1f
        bsr.w   lfo2_init
1:      lea     LFO_SETTINGS,%a0
        lea     lfo2_saved,%a1
        bsr.w   lfo2_from_live
        lea     lfo2_set,%a0
        lea     LFO_SETTINGS,%a1
        bsr.w   lfo2_to_live
        bsr.w   lfo2_exchange
        move.l  4(%sp),-(%sp)
        jsr     LFO_BLOCK
        addq.l  #4,%sp
        bsr.w   lfo2_exchange
        lea     lfo2_saved,%a0
        lea     LFO_SETTINGS,%a1
        bsr.w   lfo2_to_live
        jmp     LFO_BLOCK

        | lfo2_init: LFO 2's state as stock's reset leaves its own: all 0 but
        | each track's fade level, full.
lfo2_init:
        lea     lfo2_state,%a0
        moveq   #TRACKS,%d0
1:      moveq   #STATE_BYTES/4,%d1
2:      clr.l   (%a0)+
        subq.l  #1,%d1
        bne.s   2b
        move.l  #FADE_FULL,%d1
        move.l  %d1,FADE_LEVEL-STATE_BYTES(%a0)
        subq.l  #1,%d0
        bne.s   1b
        moveq   #1,%d0
        move.b  %d0,lfo2_ready
        rts

        | lfo2_from_live: a0 live words 1..8 (84 bytes a track) to a1 (16 a track).
lfo2_from_live:
        moveq   #TRACKS,%d0
1:      moveq   #SET_WORDS,%d1
2:      move.w  (%a0)+,(%a1)+
        subq.l  #1,%d1
        bne.s   2b
        lea     LIVE_TRACK-SET_BYTES(%a0),%a0
        subq.l  #1,%d0
        bne.s   1b
        rts

        | lfo2_to_live: a0 (16 bytes a track) to a1 live words 1..8.
lfo2_to_live:
        moveq   #TRACKS,%d0
1:      moveq   #SET_WORDS,%d1
2:      move.w  (%a0)+,(%a1)+
        subq.l  #1,%d1
        bne.s   2b
        lea     LIVE_TRACK-SET_BYTES(%a1),%a1
        subq.l  #1,%d0
        bne.s   1b
        rts

        | lfo2_exchange: LFO 2's state and generator with stock's. Its own
        | inverse.
lfo2_exchange:
        lea     LFO_STATE,%a0
        lea     lfo2_state,%a1
        move.l  #TRACKS*STATE_BYTES/4,%d0
        bsr.s   lfo2_swap
        lea     LFO_RNG,%a0
        lea     lfo2_rng,%a1
        moveq   #2,%d0
lfo2_swap:
        move.l  (%a0),%d1
        move.l  (%a1),(%a0)+
        move.l  %d1,(%a1)+
        subq.l  #1,%d0
        bne.s   lfo2_swap
        rts

        .data
        .align  2
lfo2_rng:       .long   0x9e3779b9, 0x2545f491
        .bss
        .align  2
lfo2_state:     .space  TRACKS*STATE_BYTES
lfo2_saved:     .space  TRACKS*SET_BYTES
lfo2_ready:     .space  1
