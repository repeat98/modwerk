| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk's Model:Cycles base: the machine switches' sites (switches.c, base.json), OS 1.13. Each keeps the registers
| the code after it reads; the C it calls keeps d2-d7/a2-a6.

        .text
        .extern mw_switch_press, mw_switch_leds, mw_switch_mach, mw_params_saved, mw_params_loaded, mw_fallback_saved, mw_fallback_loaded
        .extern mw_sample_saved, mw_sample_loaded, mw_sample_converted, mw_sample_read

| 0x4001ac4a (6 bytes, jmp): the function PUNCH's and GATE's presses call, (view, parameter) at 4(sp) and 8(sp). A
| switch flipped: back to the press's caller; else its first two instructions and on into stock's body.
        .globl  mw_switch_press_site
mw_switch_press_site:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     mw_switch_press
        addq.l  #8,%sp
        tst.l   %d0
        beq.s   1f
        rts
1:      lea     -12(%sp),%sp
        moveq   #1,%d1
        jmp     0x4001ac50

| 0x4001cc86 (6 bytes, jsr): MainScreenView's LED method, d2 PUNCH, d0 GATE, d4 the selected track. Leaves d5 GATE's
| state and d0's byte 0xff when PUNCH's LED is off, as stock's three instructions; d2 is written right after.
        .globl  mw_switch_leds_site
mw_switch_leds_site:
        move.l  %d2,-(%sp)
        move.l  %d0,-(%sp)
        move.l  %d4,-(%sp)
        jsr     mw_switch_leds
        lea     12(%sp),%sp
        move.l  %d0,%d5
        andi.l  #2,%d5
        andi.l  #1,%d0
        seq     %d0
        rts

| 0x4001ca1e (6 bytes, jsr): MainScreenView's MACHINES case, d3 the event, a3 stock's fresh-press test, a2 the view.
| Back with d0 for stock's tst.b d0, or to the handler's end with the press taken.
        .globl  mw_switch_mach_site
mw_switch_mach_site:
        move.l  %d3,-(%sp)
        jsr     (%a3)
        addq.l  #4,%sp
        moveq   #0,%d1
        move.b  %d0,%d1
        move.l  %a2,-(%sp)
        move.l  %d3,-(%sp)
        move.l  %d1,-(%sp)
        jsr     mw_switch_mach
        lea     12(%sp),%sp
        moveq   #2,%d1
        cmp.l   %d1,%d0
        beq.s   1f
        rts
1:      addq.l  #4,%sp
        jmp     0x4001c2a8

| The sound record functions (8 bytes each, jmp): save version 2 (0x4005afa0) and 1 (0x4005b054) take (record,
| sound), load (0x4005aecc) takes (sound, record). Each runs stock's body with a copy of its arguments and returns
| through mw_after_save or mw_after_load, which carry the switches (k 32, sound +84) to record slot 18 (+64) or back,
| P1 .. P4 with their destinations (params.c), an added machine as CHORD for stock (fallback.c) and the sample's id
| (sample.c, k 27 <-> the record's +96), when the function
| did its work (d0's byte; 0 for a null pointer, or a record of another version on a load). d0 is kept for the caller.
        .globl  mw_switch_save2, mw_switch_save1, mw_switch_load
mw_switch_save2:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_after_save
        lea     -12(%sp),%sp
        movem.l %a2-%a4,(%sp)
        jmp     0x4005afa8
mw_switch_save1:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_after_save
        lea     -12(%sp),%sp
        movem.l %a2-%a4,(%sp)
        jmp     0x4005b05c
mw_switch_load:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_after_load
        lea     -12(%sp),%sp
        movem.l %a2-%a4,(%sp)
        jmp     0x4005aed4

| 0x4005cbec (8 bytes, jmp): stock's converter of a sound record from version 1 to 2, (new record, old record), from
| 0x4005d600 and from the two loops that convert a kit (100 bytes a record). It writes the new record's +4 .. +95 only.
| When it did its work (d0's byte), sample.c puts stock's end mark at the new record's +96. d0 is kept for the caller.
        .globl  mw_switch_convert
mw_switch_convert:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_after_convert
        lea     -16(%sp),%sp
        movem.l %d2/%a2-%a4,(%sp)
        jmp     0x4005cbf4

mw_after_convert:
        tst.b   %d0
        beq.s   1f
        move.l  %d0,-(%sp)
        move.l  4(%sp),-(%sp)           | the new record
        jsr     mw_sample_converted
        addq.l  #4,%sp
        move.l  (%sp)+,%d0
1:      addq.l  #8,%sp
        rts

| 0x400a2a28 (8 bytes, jmp): stock's reader of a preset file into a record's buffer, (buffer, entry {inode, id, size,
| -}), from 0x400a3052 only. It copies 112 bytes into the buffer whatever the file's length. When it did its work (d0 0),
| sample.c puts stock's end mark at +96 of a file too short to hold it. d0 is kept for the caller.
        .globl  mw_switch_read
mw_switch_read:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_after_read
        link.w  %fp,#-224
        movem.l %d2-%d7/%a2-%a3,(%sp)
        jmp     0x400a2a30

mw_after_read:
        tst.l   %d0
        bne.s   1f
        move.l  %d0,-(%sp)
        move.l  8(%sp),-(%sp)           | the entry
        move.l  8(%sp),-(%sp)           | the buffer
        jsr     mw_sample_read
        addq.l  #8,%sp
        move.l  (%sp)+,%d0
1:      addq.l  #8,%sp
        rts

mw_after_save:
        tst.b   %d0
        beq.s   1f
        movea.l (%sp),%a0               | the record
        movea.l 4(%sp),%a1              | the sound
        move.w  84(%a1),%d1
        move.w  %d1,64(%a0)
        move.l  %d0,-(%sp)
        move.l  8(%sp),-(%sp)           | the sound
        move.l  8(%sp),-(%sp)           | the record
        jsr     mw_params_saved         | params.c: P1 .. P4 and their destinations
        addq.l  #8,%sp
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     mw_fallback_saved       | fallback.c: an added machine saved as CHORD for stock
        addq.l  #8,%sp
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     mw_sample_saved         | sample.c: the sample's id over stock's end mark
        addq.l  #8,%sp
        move.l  (%sp)+,%d0
1:      addq.l  #8,%sp
        rts

mw_after_load:
        tst.b   %d0
        beq.s   1f
        movea.l (%sp),%a1               | the sound
        movea.l 4(%sp),%a0              | the record
        move.w  64(%a0),%d1
        move.w  %d1,84(%a1)
        clr.w   20(%a1)                 | k 0, where stock's load put slot 18
        move.l  %d0,-(%sp)
        move.l  8(%sp),-(%sp)           | the record
        move.l  8(%sp),-(%sp)           | the sound
        jsr     mw_params_loaded        | params.c: P1 .. P4 and their destinations
        addq.l  #8,%sp
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     mw_fallback_loaded      | fallback.c: the added machine back
        addq.l  #8,%sp
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     mw_sample_loaded        | sample.c: k 27, the number of the record's id
        addq.l  #8,%sp
        move.l  (%sp)+,%d0
1:      addq.l  #8,%sp
        rts
