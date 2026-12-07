| SPDX-License-Identifier: MIT
| SPDX-FileCopyrightText: 2026 jonathanwardle1992-beep
|
| TEMPO LFO: two audio LFO SETUP destinations (OS 1.40C), contributed to the base
| table ot_lfo_pmtr_dest as two records in a row (MODWERK_LFO_PMTR_MORE).
|   TSND (index 39): the running tempo swings around the tempo you see, which
|                    stays put.
|   TMPO (index 40): the tempo you see swings around a centre (the tempo when TMPO
|                    first moves it, or after a hand turn) and stays where the LFO
|                    leaves it, saved with the project. Nothing while PTN is on.
| Full depth swings half the centre either way, within 30..300 BPM.
|
| The base resolves the LFO destination and stores the word (mw_lfo_pmtr_store);
| these after_store routines read the swing from it. Does not own track speed
| (TSPD, index 34) or ev_audio_step.
|
| Assembled -mcpu=54455 (ColdFire): no dbra, no movem predec, lsr.l not lsr.w,
| shifts by more than 8 through a register.

        .text
        .global tm_on_store, tm_on_set_store, tm_bpm_w, tm_set_w, tm_lfo_pmtr

        .equ    TEMPO_PMTR,     39          | TSND
        .equ    SET_PMTR,       40          | TMPO
        .equ    PROJECT_TEMPO,  0x80000020  | the setting the TEMPO page shows (BPM x 24)
        .equ    PROJECT_SAVED,  0x100b1480  | stock's copy of it beside the project
        .equ    TEMPO_TARGET,   0x80001814  | stock's setter writes this and +4
        .equ    PROJECT_BPM24,  0x8000181c  | the running tempo (BPM x 24)
        .equ    PTN_TEMPO,      0x80000024  | non-zero: the TEMPO page is on PTN
        .equ    SEED,           0x4000      | an LFO word's centre (64 in the high byte)
        .equ    BPM24_MIN,      720
        .equ    BPM24_MAX,      7200

| ---- the swing: stock's LFO pass adds depth x wave onto the stored word and
| clamps it to 0..0x7f00 (0x4000d05a-0x4000d07a). These words start at the
| centre, 0x4000, and go back to it after every store, so each store carries one
| LFO's swing, never a sum of past ones. d1 = swing, -0x4000..0x3f00.
tm_take_swing:
        move.w  (%a0),%d1
        ext.l   %d1
        move.w  #SEED,(%a0)
        subi.l  #SEED,%d1
        rts

| ---- d0 = centre BPM24, d1 = swing -> d1 = BPM24, centre +/- half of itself at
| full depth, clamped 720..7200 (30..300 BPM).
tm_swing_bpm24:
        move.l  %d2,-(%sp)
        muls.l  %d0,%d1                 | <= 7200 * 0x4000, fits
        moveq   #15,%d2
        asr.l   %d2,%d1
        add.l   %d0,%d1
        cmpi.l  #BPM24_MIN,%d1
        bge.s   1f
        move.l  #BPM24_MIN,%d1
1:      cmpi.l  #BPM24_MAX,%d1
        ble.s   2f
        move.l  #BPM24_MAX,%d1
2:      move.l  (%sp)+,%d2
        rts

| ---- TSND after_store (C ABI: word pointer on stack; rts): the running tempo
| swings around the tempo you see; the setting stays put.
tm_on_store:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  20(%sp),%a0             | word (4 frame + 16 saved)
        lea     tm_bpm_w,%a1
        cmpa.l  %a1,%a0
        blo.s   .tm_done
        lea     16(%a1),%a1
        cmpa.l  %a1,%a0
        bhs.s   .tm_done
        bsr.w   tm_take_swing
        move.l  (PROJECT_TEMPO).l,%d0
        bsr.w   tm_swing_bpm24
        move.l  %d1,(PROJECT_BPM24).l
.tm_done:
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
        rts

| ---- TMPO after_store: the tempo you see swings around a centre: the setting
| when TMPO first moves it, and again whenever it was turned by hand (it no
| longer holds what TMPO wrote last). Written as stock's setter (0x4009c708)
| writes it, plus the running word so it is heard at once, without the setter's
| UI message: that queue has no room check and an LFO can store every frame.
| Nothing while the TEMPO page is on PTN.
tm_on_set_store:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  20(%sp),%a0             | word (4 frame + 16 saved)
        lea     tm_set_w,%a1
        cmpa.l  %a1,%a0
        blo.s   .ts_done
        lea     16(%a1),%a1
        cmpa.l  %a1,%a0
        bhs.s   .ts_done
        bsr.w   tm_take_swing
        tst.b   (PTN_TEMPO).l           | PTN tempo: the project's setting is not the one playing
        bne.s   .ts_done
        move.l  (PROJECT_TEMPO).l,%d0
        cmp.l   (tm_last).l,%d0
        beq.s   1f
        move.l  %d0,(tm_center).l       | turned by hand, or the first store
1:      move.l  (tm_center).l,%d0
        bsr.w   tm_swing_bpm24
        cmp.l   (PROJECT_TEMPO).l,%d1
        beq.s   .ts_done                | unchanged: write nothing
        move.l  %d1,(tm_last).l
        move.w  %sr,%d0
        move.w  #0x2700,%sr             | as stock's setter: the words together
        move.l  %d1,(PROJECT_TEMPO).l
        move.l  %d1,(PROJECT_SAVED).l
        move.l  %d1,(TEMPO_TARGET).l
        move.l  %d1,(TEMPO_TARGET+4).l
        move.l  %d1,(PROJECT_BPM24).l
        move.w  %d0,%sr
.ts_done:
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea     16(%sp),%sp
        rts

        .data
        .align 2
tm_lbl_tempo:
        .asciz  "TSND"
        .align 2
tm_lbl_set:
        .asciz  "TMPO"
        .align 2
| struct modwerk_lfo_pmtr_dest { index, flags, label, words, after_store }, two in a
| row: MODWERK_LFO_PMTR_MORE (0x8000) on the first says the second follows (a
| package contributes once to the table).
tm_lfo_pmtr:
        .word   TEMPO_PMTR
        .word   0x8001                  | MODWERK_LFO_PMTR_AUDIO | MODWERK_LFO_PMTR_MORE
        .long   tm_lbl_tempo
        .long   tm_bpm_w
        .long   tm_on_store
tm_lfo_pmtr_set:
        .word   SET_PMTR
        .word   1                       | MODWERK_LFO_PMTR_AUDIO
        .long   tm_lbl_set
        .long   tm_set_w
        .long   tm_on_set_store

        .align 2
tm_bpm_w:
        .word   SEED, SEED, SEED, SEED, SEED, SEED, SEED, SEED
tm_set_w:
        .word   SEED, SEED, SEED, SEED, SEED, SEED, SEED, SEED

        .bss
        .align 2
tm_center:
        .space  4
tm_last:
        .space  4
