| SPDX-License-Identifier: MIT
| SPDX-FileCopyrightText: 2026 jonathanwardle1992-beep
| playstart -- PLAY START: OFF/ON, and the [PLAY] transport gate.
|
| The setting is one ot_settings record (PROJ > MODWERK > SETTINGS,
| events.json ot_settings): PLAY START, OFF or ON. The base keeps the
| choice through a power cycle under the label and calls ps_apply after
| every change of the installed modules, so this module stores nothing in
| battery RAM and pokes no PERSONALIZE table, row count or ANDY restore
| length. LIVE is 0 (OFF, stock play/pause) until the base applies ON.
|
| Stock PLAY at 0x4006181a tests 0x460d1aec, which is not zero in arranger
| mode. Arranger mode is left entirely to stock: nothing on that branch
| (0x40061822 to 0x4006185e) is patched, so ON and OFF behave alike there.
|
| In pattern mode stock polls SEQ via pea -1 / jsr 0x4009b290 and compares
| at 0x4006187c. SEQ 1 (playing) goes to the LIVE REC test at 0x40061882:
| while live recording, [PLAY] ends the recording and starts again from
| step 1 (seen on the author's MKII, the same ON or OFF);
| otherwise it pauses with jsr 0x4009f5bc at 0x4006188a. Any other SEQ
| starts with pea 0 / jsr 0x4009b964 at 0x40061892.
| With ON: playing keeps the stock LIVE REC test and its pause becomes a
| restart; paused restarts; stopped starts as on stock. A restart is
| SEQSTOP, clear TRANSPORT, jmp 0x40061892.

    .equ TRANSPORT,    0x800066a0
    .equ SEQSTOP,      0x400a10c8
    .equ PLAY_ALT_REC, 0x40061882
    .equ PLAY_ALT_START, 0x40061892
    .equ PLAY_EPI,     0x4006189c

    .text

| Z set when OFF. Preserves d0 (SEQ).
ps_enabled:
    tst.l   LIVE
    rts

| 0x4006187c  (d0 = SEQ from 0x4009b290)
    .global ps_alt
ps_alt:
    bsr.w   ps_enabled
    beq.b   pa_stock
    tst.l   %d0
    beq.b   pa_start
    moveq   #1,%d1
    cmp.l   %d0,%d1
    beq.b   pa_rec          | playing: stock LIVE REC test; ps_seqpause restarts
    jmp     ps_restart      | paused: restart from step 1
pa_stock:
    moveq   #1,%d1
    cmp.l   %d0,%d1
    bne.b   pa_start
pa_rec:
    jmp     PLAY_ALT_REC
pa_start:
    jmp     PLAY_ALT_START

| 0x4006188a  (reached only when playing and not live recording)
    .global ps_seqpause
ps_seqpause:
    bsr.w   ps_enabled
    beq.b   pq_stock
    jmp     ps_restart
pq_stock:
    jsr     0x4009f5bc
    jmp     PLAY_EPI

    .global ps_restart
ps_restart:
    jsr     SEQSTOP
    clr.l   TRANSPORT
    jmp     PLAY_ALT_START

| void ps_apply(unsigned choice): 0 OFF, 1 ON. Anything else is OFF.
    .global ps_apply
ps_apply:
    moveq   #0,%d0
    moveq   #1,%d1
    cmp.l   4(%sp),%d1
    bne.b   ap_store
    moveq   #1,%d0
ap_store:
    move.l  %d0,LIVE
    rts

    .align 2
LIVE:
    .long   0

| The PROJ > MODWERK > SETTINGS row. The base owns the list and the kept choice.
    .ifdef MODWERK_EVENTS
lbl_playstart:
    .asciz "PLAY START"
ps_off:
    .asciz "OFF"
ps_on:
    .asciz "ON"
    .balign 4
ps_choices:
    .long   ps_off
    .long   ps_on
    .global ps_setting
ps_setting:
    .long   1               | MODWERK_SETTING_ABI
    .long   lbl_playstart
    .long   2               | OFF, ON: OFF is the first, so a new unit starts stock
    .long   ps_choices
    .long   ps_apply
    .long   0
    .endif
