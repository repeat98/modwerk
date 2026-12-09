| SPDX-License-Identifier: MIT
| Copyright (C) 2026 bgeorge77
|
| PICKUP FREE-LOOP (TMPO GRAB/OFF + TSTR OFF on stock PICKUP Page 2 SRC SETUP):
|   - Slot A: TMPO (GRAB / OFF, default GRAB) — stops Pickup from hijacking project BPM
|     and records the actual project BPM into AED:ATTR's ORIGINAL TEMPO.
|   - Slot E: TSTR gains OFF (OFF / AUTO / NORM / BEAT, default AUTO) — lets explicit
|     TSTR = OFF play 100% raw & unstretched and skip tempo overdub aborts cleanly,
|     while keeping TSTR = AUTO 100% stock.
|
| Leaves stock PICKUP 100% intact (buttons, LEDs, screen, audio, overdub,
| GAIN, OP, LEN, DIR, QREC/QPL).

        .text
        .global tmpo_fmt
        .global pt_rec_tempo
        .global pt_sync_tempo
        .global pt_dub_check
        .global pt_tstr_clamp

        .equ    CUR_BANK,   0x46c82456  | u32: active bank pointer
        .equ    CUR_PART,   0x100b14cf  | u8:  active Part index (0..3)
        .equ    PART_OFF,   0x8ed80     | working Parts offset in bank
        .equ    PART_STRIDE, 6322       | 0x18b2 bytes per Part
        .equ    TEMPO24,    0x80001814  | u32: project tempo * 24
        .equ    SET_TEMPO,  0x4009c708  | stock set_tempo24(bpm24)
        .equ    SET_SAMPLE_TEMPO, 0x40099090 | stock set_sample_tempo(ss, bpm24, bars)
        .equ    SPRINTF,    0x40013a08  | stock sprintf(buf, fmt, ...)

| Helper: d0 = track (0..7) -> d0 = 1 if PICKUP track has TMPO == OFF, else 0.
| Preserves d1-d7 and a0-a6.
pt_is_off:
        lea     -12(%sp),%sp
        movem.l %d1-%d2/%a0,(%sp)
        moveq   #7,%d1
        cmp.l   %d1,%d0
        bhi.s   .po_no
        movea.l (CUR_BANK).l,%a0
        move.l  %a0,%d1
        cmpi.l  #0x40000000,%d1
        bcs.s   .po_no
        cmpi.l  #0x47f00000,%d1
        bcc.s   .po_no
        mvz.b   (CUR_PART).l,%d1
        andi.l  #3,%d1
        move.l  #PART_STRIDE,%d2
        mulu.l  %d2,%d1
        adda.l  %d1,%a0
        adda.l  #PART_OFF,%a0           | a0 = current working Part
        mvz.b   0x22(%a0,%d0.l),%d1     | track machine type (4 = PICKUP)
        moveq   #4,%d2
        cmp.l   %d2,%d1
        bne.s   .po_no
        move.l  %d0,%d1
        moveq   #30,%d2
        mulu.l  %d2,%d1                 | 30 * track
        adda.l  #0x1f2,%a0              | 0x1da + 24 = PICKUP Page 2 slot A (TMPO)
        tst.b   (%a0,%d1.l)             | 0 = GRAB, nonzero = OFF
        beq.s   .po_no
        moveq   #1,%d0
        bra.s   .po_out
.po_no:
        moveq   #0,%d0
.po_out:
        movem.l (%sp),%d1-%d2/%a0
        lea     12(%sp),%sp
        rts

| Detour 1: 0x40095f6e (10 bytes: tstl %d4; beqs 0x40095f86; movel 0x114(%a2),20(%sp))
| Runs at end of recorder_finish_tempo(slot, length, arg3, sync_tempo).
pt_rec_tempo:
        move.l  20(%sp),%d0             | slot (128..135 = R1..R8)
        subi.l  #128,%d0                | track = slot - 128
        bsr.w   pt_is_off
        tst.l   %d0
        beq.s   .rec_stock
        move.l  24(%sp),%d0             | length in samples
        moveq   #64,%d1
        cmp.l   %d0,%d1
        bge.s   .rec_len_ok
        moveq   #64,%d0                 | d0 = min(length, 64)
.rec_len_ok:
        move.l  %d0,-(%sp)
        move.l  (TEMPO24).l,%d0
        move.l  %d0,-(%sp)
        move.l  %a2,-(%sp)
        jsr     (SET_SAMPLE_TEMPO).l    | sets 0x114 (bpm24), ratio table, bars, 0x128=0
        lea     12(%sp),%sp
        jmp     (0x40095f86).l          | skip set_tempo24, return cleanly
.rec_stock:
        tst.l   %d4                     | displaced
        beq.s   .rec_done               | displaced
        move.l  0x114(%a2),20(%sp)      | displaced
        jmp     (0x40095f78).l          | -> restore & jmp SET_TEMPO
.rec_done:
        jmp     (0x40095f86).l          | -> restore & rts

| Detour 2: 0x4000527a (10 bytes: movel 0x114(%a2),-(%sp); jsr 0x4009c708)
| Runs inside pickup_sync_tempo(track) with a1 = track, a2 = SampleSettings*.
pt_sync_tempo:
        move.l  %a1,%d0                 | track (0..7)
        bsr.w   pt_is_off
        tst.l   %d0
        beq.s   .sync_stock
        moveq   #64,%d0
        move.l  %d0,-(%sp)
        move.l  (TEMPO24).l,%d0
        move.l  %d0,-(%sp)
        move.l  %a2,-(%sp)
        jsr     (SET_SAMPLE_TEMPO).l    | align SampleSettings BPM & AED:ATTR to project tempo
        lea     8(%sp),%sp              | pop 2 of 3 args, keep 1 longword for caller cleanup
        jmp     (0x40005284).l          | skip jsr SET_TEMPO
.sync_stock:
        move.l  0x114(%a2),-(%sp)       | displaced
        jsr     (SET_TEMPO).l           | displaced
        jmp     (0x40005284).l

| Detour 3: 0x40006c92 (10 bytes: addal #0x800049fe,%a1; tstw (%a1); bnes 0x40006cb2)
| Runs every frame during Pickup playback/overdub before the abort-overdub check.
pt_dub_check:
        adda.l  #0x800049fe,%a1         | displaced
        tst.b   0x1c(%a5)               | live Page 2 slot E: raw TSTR == 0 (OFF)?
        beq.s   .dc_tstr_off            | yes -> skip nudge & bpm24 checks
        tst.w   (%a1)                   | displaced: tempo nudge == 0?
        bne.s   .dc_abort               | displaced: if != 0 -> abort
        jmp     (0x40006c9c).l          | continue to stock bpm24 + PTCH checks
.dc_tstr_off:
        jmp     (0x40006ca8).l          | skip nudge & bpm24, still check PTCH == 0x4000
.dc_abort:
        jmp     (0x40006cb2).l          | stock abort path ("P%d DUB ABORTED")

| Detour 4: 0x40007d9c (12 bytes: cmpl %d0,%d2; bnes +8; tstl %d1; bnes +4; moveb #2,%d1)
| Allow only raw track TSTR==OFF (0) to stay OFF; keep TSTR==AUTO (1) + buffer OFF clamped to NORM (2).
pt_tstr_clamp:
        cmp.l   %d0,%d2                 | machine == PICKUP (4)?
        bne.s   .tc_done
        tst.l   %d1                     | effective TSTR == 0?
        bne.s   .tc_done
        move.l  %a0,-(%sp)              | preserve live %a0 (used at 0x40007dc4)
        movea.l -72(%fp),%a0            | live Page 2 params pointer (loaded at 0x40007d7c)
        tst.b   0x1c(%a0)               | raw track TSTR == 0 (OFF)?
        movea.l (%sp)+,%a0              | restore %a0 (movea does not alter CCR flags)
        beq.s   .tc_done                | raw TSTR == OFF -> keep d1 = 0 (OFF)
        moveq   #2,%d1                  | raw TSTR == AUTO + buffer OFF -> stock clamp to NORM (2)
.tc_done:
        jmp     (0x40007da8).l

| Page 2 slot A formatter: void tmpo_fmt(char *buf, int raw)
tmpo_fmt:
        move.l  8(%sp),%d0
        lea     .l_grab(%pc),%a0
        tst.l   %d0
        beq.s   .tf_print
        lea     .l_off(%pc),%a0
.tf_print:
        move.l  %a0,8(%sp)
        jmp     (SPRINTF).l

.l_grab: .asciz "GRAB"
.l_off:  .asciz "OFF"
        .balign 2
