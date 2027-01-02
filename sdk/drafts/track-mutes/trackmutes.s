| SPDX-License-Identifier: MIT
| SPDX-FileCopyrightText: 2026 jonathanwardle1992-beep
| trackmutes -- TRACK MUTES: OFF/ON, and the T1-T8 mute/select swap.
|
| The setting is one ot_settings record (PROJ > MODWERK > SETTINGS,
| events.json ot_settings): TRACK MUTES, OFF or ON. The base keeps the
| choice through a power cycle under the label and calls tm_choose after
| every change of the installed modules, so this module stores nothing in
| battery RAM and grows no PERSONALIZE table. LIVE is 0 (OFF, stock T
| select / FUNC+T mute) until the base applies ON.
|
| FUNC+REC1/REC2 open recorder buffers via 0x4002ff84. Creating that
| overlay jsr's 0x40033970 (returns MIDI_MODE) and skips the page when
| MIDI is on. While TRACK MUTES is ON, that one site continues so
| FUNC+REC1/2 still open from the MIDI TRACKS page. Empty leaves the
| stock jsr in place. 0.1.25 hooked the pickup toggle 0x4003234c; that
| is not FUNC+REC.
|
| Stock double-tap T jmp's 0x40083ab4 (event 3) which may jsr 0x40083208,
| set 0x460fab40, bra 0x400836d8 or fall toward 0x40044920 (MIDI UI).
| 0.1.27-0.1.28 called that whole handler; sample list died and MIDI went
| dark. 0.1.29 jsr's 0x400791e4 after FUNC+T has already selected, and
| never enters 0x40083ab4.
|
| Stock 0x4007c428 (from FUNC+T mute and QUICK MUTE) forces T8 mute from
| T1-T7 when MASTER is on, and always clears bit 15. 0.1.29 eor's T1-T8
| mute bits without that coupling so T8 still mutes in MASTER mode.
|
| 0.1.29 opened 0x400791e4 on every second FUNC+T (no timer) and re-ran
| TRACK_PAGES on hold. On T8 with MASTER that overlay is the MASTER TRACK
| title and it sits on AMP/LFO/FX1/FX2; stock only draws it on SRC.
| 0.1.30: select on press only, stock-like double-tap window, and never
| create that overlay for T8 in MASTER mode.
|
| FUNC+T selects with stock's own function, 0x40083bf8 (track 0-7 as a
| long): it leaves the old track, stores the new one, rebinds the sample
| and redraws the page and AED. 0.1.x and 0.2.0 carried a copy of it that
| wrote the track into 0x80000003 (the current Part, 0-3), passed two
| words from the wrong table to 0x4006de34 and passed 0x40043728 a track
| whose upper bytes were not cleared. Do not copy it again.
|
| The double-tap follows stock 0x40083ab4: nothing while 0x460d10d0 or
| 0x460d10d4 is set; close an open sample list; with AED open, close AED
| and stop; else open the list.

    .equ CUE_LATCH,    0x460d168c
    .equ CUE_KEYB,     0x46c7dce1
    .equ FUNC_ROW,     0x46100b1d
    .equ MIDI_MODE,    0x80000012
    .equ MASTER_ON,    0x80000034
    .equ MUTE_WORD,    0x80000008
    .equ MUTE_SHADOW,  0x100b14d4
    .equ MUTE_MIDI_W,  0x8000000c
    .equ MUTE_MIDI_SH, 0x100b14d8
    .equ TRACK_CONT,   0x40040256
    .equ FUNC_CONT,    0x40083e02
    .equ MUTE_LED,     0x40033e3c
    .equ AFTER_UI,     0x4001529c
    .equ UI_CONT,      0x40052284
    .equ QM_LED,       0x4007e998
    .equ T_ROW,        0x46100b1a
    .equ TRIG_ROW,     0x46100b18
    .equ TRIG_MODE,    0x460d16f0
    .equ TRIG_STOCK,   0x400501d8
    .equ QM_MUTE,      0x4003d29c
    .equ REC_CREATE,   0x4002fece
    .equ REC_MIDI,     0x40033970
    .equ SAMP_HAS,     0x40077a8c
    .equ SAMP_PREP,    0x400789e4
    .equ SAMP_LIST,    0x400791e4
    .equ SEL_TRACK,    0x40083bf8
    .equ DT_HOLD1,     0x460d10d0
    .equ DT_HOLD2,     0x460d10d4
    .equ DT_RESET,     0x40033e20
    .equ AED_OPEN,     0x4006dbcc
    .equ AED_CLOSE,    0x4006dd18
    .equ WINDOW,       5

    .text

| d0 = LIVE (0 OFF, 1 ON), flags set.
tm_load:
    move.l  LIVE,%d0
    rts

| void tm_choose(unsigned choice): 0 OFF, 1 ON. Anything else is OFF.
| Called on the UI task by the base: short, draws nothing. A change drops
| any half-gathered chord so the first press after it starts afresh.
    .global tm_choose
tm_choose:
    moveq   #0,%d0
    moveq   #1,%d1
    cmp.l   4(%sp),%d1
    bne.b   ch_store
    moveq   #1,%d0
ch_store:
    cmp.l   LIVE,%d0
    beq.b   ch_rts
    move.l  %d0,LIVE
    clr.b   tm_acc
    clr.b   tm_chord
    clr.b   tm_wait
    clr.b   tm_held
    clr.l   tm_qacc
    clr.l   tm_qchord
    clr.l   tm_qheld
    clr.b   tm_qwait
ch_rts:
    rts

tm_cue_down:
    tst.l   CUE_LATCH
    bne.b   cd_yes
    tst.b   CUE_KEYB
cd_yes:
    rts

tm_func_down:
    moveq   #0,%d0
    move.b  FUNC_ROW,%d0
    btst    #5,%d0
    rts

| 0x40040250  Press only; hold/release eaten when ON.
    .global tm_track_key
tm_track_key:
    move.l  8(%sp),%d0
    cmpi.l  #1,%d0
    beq.b   tk_press
    tst.l   LIVE
    beq.w   tk_stock
    move.l  4(%sp),%d1
    cmpi.l  #0x10,%d1
    bcs.w   tk_stock
    cmpi.l  #0x17,%d1
    bhi.w   tk_stock
    rts
tk_press:
    bsr.w   tm_load
    tst.l   %d0
    beq.w   tk_stock
    bsr.w   tm_cue_down
    bne.w   tk_stock
    move.l  4(%sp),%d1
    cmpi.l  #0x10,%d1
    bcs.w   tk_stock
    cmpi.l  #0x17,%d1
    bhi.w   tk_stock
    bsr.w   tm_func_down
    bne.b   tk_eaten
    move.l  4(%sp),%d1
    subi.l  #0x10,%d1
    moveq   #1,%d0
    asl.l   %d1,%d0
    moveq   #0,%d1
    move.b  tm_acc,%d1
    or.l    %d0,%d1
    moveq   #0,%d0
    move.b  T_ROW,%d0
    or.l    %d0,%d1
    move.b  %d1,tm_acc
tk_eaten:
    rts
tk_stock:
    move.l  %d2,-(%sp)
    move.l  8(%sp),%d1
    jmp     TRACK_CONT

| 0x40083dfc  FUNC+T: select. FUNC+double-tap T: stock sample slot list.
    .global tm_func_track
tm_func_track:
    move.l  %d2,-(%sp)
    bsr.w   tm_load
    tst.l   %d0
    beq.w   ft_stock
    move.l  12(%sp),%d0
    tst.l   %d0
    beq.w   ft_eaten
    move.l  8(%sp),%d1
    cmpi.l  #0x10,%d1
    bcs.w   ft_stock
    cmpi.l  #0x17,%d1
    bhi.w   ft_stock
    cmpi.l  #1,%d0
    bne.w   ft_eaten
    move.l  tm_tapk,%d0
    cmp.l   %d1,%d0
    bne.w   ft_new
    moveq   #20,%d2
    cmp.l   tm_tapt,%d2
    blt.w   ft_new
    moveq   #-1,%d0
    move.l  %d0,tm_tapk
    clr.l   tm_tapt
    tst.l   MIDI_MODE
    bne.w   ft_eaten
    move.l  %d1,%d2
    subi.l  #0x10,%d2
    cmpi.l  #7,%d2
    bne.b   ft_samp
    tst.b   MASTER_ON
    bne.w   ft_eaten
ft_samp:
    tst.l   DT_HOLD1
    bne.b   ft_eaten
    tst.l   DT_HOLD2
    bne.b   ft_eaten
    jsr     SAMP_HAS
    tst.l   %d0
    beq.b   ft_aed
    jsr     SAMP_PREP
    jsr     DT_RESET
ft_aed:
    jsr     AED_OPEN
    tst.l   %d0
    beq.b   ft_list
    jsr     AED_CLOSE
    jsr     DT_RESET
    bra.b   ft_eaten
ft_list:
    jsr     SAMP_LIST
    bra.b   ft_eaten
ft_new:
    move.l  %d1,tm_tapk
    clr.l   tm_tapt
    subi.l  #0x10,%d1
    move.l  %d1,-(%sp)
    jsr     SEL_TRACK
    addq.l  #4,%sp
ft_eaten:
    move.l  (%sp)+,%d2
    rts
ft_stock:
    move.l  8(%sp),%d2
    jmp     FUNC_CONT

| 0x40060cfc
    .global tm_trig
tm_trig:
    tst.l   LIVE
    beq.w   tg_stock
    move.l  TRIG_MODE,%d0
    cmpi.l  #4,%d0
    bne.w   tg_stock
    move.l  8(%sp),%d0
    cmpi.l  #1,%d0
    bne.w   tg_stock
    bsr.w   tm_cue_down
    bne.w   tg_stock
    bsr.w   tm_func_down
    bne.w   tg_stock
    move.l  4(%sp),%d1
    cmpi.l  #15,%d1
    bhi.w   tg_stock
    moveq   #1,%d0
    asl.l   %d1,%d0
    move.l  tm_qacc,%d1
    or.l    %d0,%d1
    move.l  %d1,tm_qacc
    rts
tg_stock:
    jmp     TRIG_STOCK

| 0x4002fec8  jsr 0x40033970. Stock skips recorder-buffer UI when MIDI
| mode is on. Return 0 and continue the create/open path.
    .global tm_rec_midi
tm_rec_midi:
    bsr.w   tm_load
    tst.l   %d0
    beq.b   rc_stock
    jsr     REC_MIDI
    clr.l   %d0
    jmp     REC_CREATE
rc_stock:
    jsr     REC_MIDI
    jmp     REC_CREATE

| 0x4005227e
    .global tm_ui
tm_ui:
    jsr     AFTER_UI
    move.l  %d0,-(%sp)
    lea     -56(%sp),%sp
    movem.l %d1-%d7/%a0-%a6,(%sp)
    move.l  tm_tapt,%d0
    cmpi.l  #1000,%d0
    bcc.b   ui_tock
    addq.l  #1,%d0
    move.l  %d0,tm_tapt
ui_tock:
    tst.l   LIVE
    beq.w   ui_out
    bsr.w   tm_cue_down
    bne.w   ui_skip
    bsr.w   tm_func_down
    bne.w   ui_skip
    moveq   #0,%d3
    move.b  tm_acc,%d3
    clr.b   tm_acc
    moveq   #0,%d0
    move.b  T_ROW,%d0
    or.l    %d0,%d3
    move.b  %d3,tm_down
    moveq   #0,%d1
    move.b  tm_wait,%d1
    bne.b   ui_wait
    tst.b   %d3
    bne.b   ui_new
    tst.b   tm_held
    beq.w   q_try
    bsr.w   tm_rearm
    bra.w   q_try
ui_new:
    moveq   #0,%d0
    move.b  tm_held,%d0
    eori.l  #0xff,%d0
    and.l   %d3,%d0
    beq.b   ui_re
    move.b  tm_down,%d0
    move.b  %d0,tm_chord
    moveq   #WINDOW,%d0
    move.b  %d0,tm_wait
    bra.w   q_try
ui_wait:
    moveq   #0,%d0
    move.b  tm_chord,%d0
    or.l    %d3,%d0
    move.b  %d0,tm_chord
    subq.l  #1,%d1
    move.b  %d1,tm_wait
    bne.w   q_try
    moveq   #0,%d1
    move.b  tm_held,%d1
    eori.l  #0xff,%d1
    and.l   %d1,%d0
    move.b  %d0,tm_new
    beq.b   ui_applied
    bsr.w   tm_apply
ui_applied:
    moveq   #0,%d0
    move.b  tm_held,%d0
    moveq   #0,%d1
    move.b  tm_chord,%d1
    or.l    %d1,%d0
    move.b  %d0,tm_held
    clr.b   tm_chord
ui_re:
    bsr.w   tm_rearm
    bra.w   q_try
ui_skip:
    clr.b   tm_acc
    clr.b   tm_chord
    clr.b   tm_wait
    moveq   #0,%d0
    move.b  tm_held,%d0
    moveq   #0,%d1
    move.b  T_ROW,%d1
    or.l    %d1,%d0
    move.b  %d0,tm_held
    bra.w   ui_out
q_try:
    move.l  TRIG_MODE,%d0
    cmpi.l  #4,%d0
    bne.w   ui_out
    move.l  tm_qacc,%d3
    clr.l   tm_qacc
    moveq   #0,%d0
    move.b  TRIG_ROW+1,%d0
    asl.l   #8,%d0
    moveq   #0,%d1
    move.b  TRIG_ROW,%d1
    or.l    %d1,%d0
    or.l    %d0,%d3
    move.l  %d3,tm_qdown
    moveq   #0,%d1
    move.b  tm_qwait,%d1
    bne.b   q_wait
    tst.l   %d3
    bne.b   q_new
    tst.l   tm_qheld
    beq.w   ui_out
    bsr.w   tm_qrearm
    bra.w   ui_out
q_new:
    move.l  tm_qheld,%d0
    eori.l  #0xffff,%d0
    and.l   %d3,%d0
    beq.b   q_re
    move.l  tm_qdown,%d0
    move.l  %d0,tm_qchord
    moveq   #WINDOW,%d0
    move.b  %d0,tm_qwait
    bra.w   ui_out
q_wait:
    move.l  tm_qchord,%d0
    or.l    %d3,%d0
    move.l  %d0,tm_qchord
    subq.l  #1,%d1
    move.b  %d1,tm_qwait
    bne.w   ui_out
    move.l  tm_qheld,%d1
    eori.l  #0xffff,%d1
    and.l   %d1,%d0
    move.l  %d0,tm_qnew
    beq.b   q_applied
    bsr.w   tm_qapply
q_applied:
    move.l  tm_qheld,%d0
    or.l    tm_qchord,%d0
    move.l  %d0,tm_qheld
    clr.l   tm_qchord
q_re:
    bsr.w   tm_qrearm
ui_out:
    movem.l (%sp),%d1-%d7/%a0-%a6
    lea     56(%sp),%sp
    move.l  (%sp)+,%d0
    jmp     UI_CONT

tm_rearm:
    moveq   #0,%d2
    move.b  T_ROW,%d2
    lea     tm_upcnt,%a0
    moveq   #0,%d3
ra_bit:
    btst    %d3,%d2
    bne.b   ra_down
    moveq   #0,%d0
    move.b  (%a0),%d0
    addq.l  #1,%d0
    move.b  %d0,(%a0)
    cmpi.l  #2,%d0
    bcs.b   ra_next
    moveq   #0,%d0
    move.b  tm_held,%d0
    bclr    %d3,%d0
    move.b  %d0,tm_held
    clr.b   (%a0)
    bra.b   ra_next
ra_down:
    clr.b   (%a0)
ra_next:
    addq.l  #1,%a0
    addq.l  #1,%d3
    cmpi.l  #8,%d3
    bcs.b   ra_bit
    rts

tm_qrearm:
    move.l  tm_qdown,%d2
    lea     tm_qupcnt,%a0
    moveq   #0,%d3
qa_bit:
    btst    %d3,%d2
    bne.b   qa_down
    moveq   #0,%d0
    move.b  (%a0),%d0
    addq.l  #1,%d0
    move.b  %d0,(%a0)
    cmpi.l  #2,%d0
    bcs.b   qa_next
    move.l  tm_qheld,%d0
    bclr    %d3,%d0
    move.l  %d0,tm_qheld
    clr.b   (%a0)
    bra.b   qa_next
qa_down:
    clr.b   (%a0)
qa_next:
    addq.l  #1,%a0
    addq.l  #1,%d3
    cmpi.l  #16,%d3
    bcs.b   qa_bit
    rts

tm_qapply:
    move.l  tm_qnew,%d2
    moveq   #0,%d3
qp_bit:
    btst    %d3,%d2
    beq.b   qp_next
    cmpi.l  #8,%d3
    bcc.b   qp_stock
    move.l  #0x100,%d0
    asl.l   %d3,%d0
    move.l  MUTE_WORD,%d1
    eor.l   %d0,%d1
    move.l  %d1,MUTE_WORD
    move.l  %d1,MUTE_SHADOW
    bra.b   qp_next
qp_stock:
    pea     1
    move.l  %d3,-(%sp)
    jsr     QM_MUTE
    addq.l  #8,%sp
qp_next:
    addq.l  #1,%d3
    cmpi.l  #16,%d3
    bcs.b   qp_bit
    pea     7
    jsr     QM_LED
    addq.l  #4,%sp
    clr.l   -(%sp)
    jsr     QM_LED
    addq.l  #4,%sp
    rts

tm_apply:
    moveq   #0,%d1
    move.b  tm_new,%d1
    asl.l   #8,%d1
    tst.l   MIDI_MODE
    bne.w   ap_midi
    move.l  MUTE_WORD,%d2
    eor.l   %d1,%d2
    move.l  %d2,MUTE_WORD
    move.l  %d2,MUTE_SHADOW
    moveq   #0,%d3
ap_aled:
    move.b  tm_new,%d1
    btst    %d3,%d1
    beq.b   ap_anext
    move.l  #0x100,%d0
    asl.l   %d3,%d0
    move.l  MUTE_WORD,%d2
    and.l   %d2,%d0
    sne     %d0
    mvsb    %d0,%d0
    neg.l   %d0
    move.l  %d0,-(%sp)
    pea     0x31
    move.l  %d3,-(%sp)
    jsr     MUTE_LED
    lea     12(%sp),%sp
ap_anext:
    addq.l  #1,%d3
    cmpi.l  #8,%d3
    bcs.b   ap_aled
    rts
ap_midi:
    move.l  MUTE_MIDI_W,%d2
    eor.l   %d1,%d2
    move.l  %d2,MUTE_MIDI_W
    move.l  %d2,MUTE_MIDI_SH
    rts

    .align 2
LIVE:
    .long   0
tm_tapk:
    .long   0xffffffff
tm_tapt:
    .long   0
tm_acc:
    .byte   0
tm_down:
    .byte   0
tm_chord:
    .byte   0
tm_new:
    .byte   0
tm_held:
    .byte   0
tm_wait:
    .byte   0
tm_upcnt:
    .byte   0,0,0,0,0,0,0,0
tm_qacc:
    .long   0
tm_qdown:
    .long   0
tm_qchord:
    .long   0
tm_qnew:
    .long   0
tm_qheld:
    .long   0
tm_qwait:
    .byte   0
tm_qupcnt:
    .byte   0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0
    .balign 2

| The PROJ > MODWERK > SETTINGS row. The base owns the list and the kept choice.
    .ifdef MODWERK_EVENTS
lbl_trackmutes:
    .asciz "TRACK MUTES"
tm_off:
    .asciz "OFF"
tm_on:
    .asciz "ON"
    .balign 4
tm_choices:
    .long   tm_off
    .long   tm_on
    .global tm_setting
tm_setting:
    .long   1               | MODWERK_SETTING_ABI
    .long   lbl_trackmutes
    .long   2               | OFF, ON: OFF is the first, so a new unit starts stock
    .long   tm_choices
    .long   tm_choose
    .long   0
    .endif
