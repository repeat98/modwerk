| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk's Model:Cycles base: the machine table's sites in the middle of stock routines (machines.c, base.json),
| OS 1.13. Each keeps the registers the code after it reads; the C helpers they call keep d2-d7/a2-a6. The routines
| the base replaces whole (the descriptor objects, the records, a descriptor's machine) are machines.c's own.

        .text
        .extern mw_selectable, mw_machines_installed, mw_knob_tab
        .extern mw_wheel_step, mw_marks_draw, mw_machine_sprite, mw_desc_row

| 0x400147a4 (8 bytes): the machine setter (0x4001477e) takes d2 only if one can pick it, as stock takes 0 .. 5.
| d0, d1 and a0 are free there.
        .globl  mw_setter_gate
mw_setter_gate:
        cmp.l   #13,%d2
        bhi.s   1f
        lea     mw_selectable,%a0
        tst.b   (%a0,%d2.l)
        beq.s   1f
        jmp     0x400147ac
1:      jmp     0x40014876

| 0x400148aa (10 bytes, jsr): the MACHINES wheel, d0 the current machine and d5 the turn; back with d0 the machine
| to set, as stock's clamp to 0 .. 5 leaves it. d1, a0 and a1 are free.
        .globl  mw_wheel
mw_wheel:
        move.l  %d5,-(%sp)
        move.l  %d0,-(%sp)
        jsr     mw_wheel_step
        addq.l  #8,%sp
        rts

| 0x400a26a2 (10 bytes): the MACHINES card's position marks, d2 the bitmap and d3 the machine. Without an added
| machine, stock's loop as it was; with one, mw_marks_draw, then on after the loop.
        .globl  mw_marks
mw_marks:
        tst.b   mw_machines_installed
        bne.s   1f
        moveq   #80,%d4
        clr.l   %d5
        lea     0x40070c4e,%a2
        jmp     0x400a26ac
1:      move.l  %d3,-(%sp)
        move.l  %d2,-(%sp)
        jsr     mw_marks_draw
        addq.l  #8,%sp
        jmp     0x400a26f2

| 0x400a2638 (6 bytes): the MACHINES card's picture and icon, d3 the machine, d2 the bitmap; the name's draw left its
| 28 bytes of arguments. A slot no module fills draws neither. Leaves a2 the draw and d4 the icon, as stock does.
        .globl  mw_drum_icons
mw_drum_icons:
        lea     28(%sp),%sp
        clr.l   -(%sp)
        clr.l   -(%sp)
        move.l  %d3,-(%sp)
        jsr     mw_machine_sprite
        lea     12(%sp),%sp
        lea     0x40071da4,%a2
        tst.l   %d0
        beq.s   9f
        pea     0x1
        pea     0x17
        pea     0x20
        move.l  %d0,-(%sp)
        move.l  %d2,-(%sp)
        jsr     (%a2)
        lea     20(%sp),%sp
        clr.l   -(%sp)
        pea     0x1
        move.l  %d3,-(%sp)
        jsr     mw_machine_sprite
        lea     12(%sp),%sp
        move.l  %d0,%d4
        pea     0x1
        pea     0x22
        pea     0x60
        move.l  %d4,-(%sp)
        move.l  %d2,-(%sp)
        jsr     (%a2)
        lea     20(%sp),%sp
9:      jmp     0x400a2680

| 0x400a4dc4 (6 bytes): a track's small icon, d2 the machine, a0 the view; back at the sprite's push with d0.
        .globl  mw_small_icon
mw_small_icon:
        lea     10(%a0),%a0
        move.l  %a0,-(%sp)
        move.l  16(%fp),-(%sp)
        pea     0x1
        pea     0x2
        move.l  %d2,-(%sp)
        jsr     mw_machine_sprite
        lea     12(%sp),%sp
        jmp     0x400a4dec

| 0x4001b68c (6 bytes): the main screen's icon, d0 the machine in 8.8.
        .globl  mw_main_icon
mw_main_icon:
        asr.l   #8,%d0
        pea     0x1
        pea     0x1
        move.l  %d0,-(%sp)
        jsr     mw_machine_sprite
        lea     12(%sp),%sp
        jmp     0x4001b6ac

| 0x400a40a2 and 0x400a4fac (6 bytes each): the preset dialogs' track icons, d0 the machine.
        .globl  mw_preset_icon_a, mw_preset_icon_b
mw_preset_icon_a:
        pea     0x1
        pea     0x2
        move.l  %d0,-(%sp)
        jsr     mw_machine_sprite
        lea     12(%sp),%sp
        jmp     0x400a40c2
mw_preset_icon_b:
        pea     0x1
        pea     0x2
        move.l  %d0,-(%sp)
        jsr     mw_machine_sprite
        lea     12(%sp),%sp
        jmp     0x400a4fcc

| 0x4005a340 (6 bytes): the boot's row builder (0x4005a274), d2 the descriptor and d5 its machine field. A field of
| 7 or more names a group (stock's path); else an added slot's knob joins that slot's row. a0 stays; d0, d1, a1 free.
        .globl  mw_builder_row
mw_builder_row:
        moveq   #6,%d0
        cmp.l   %d5,%d0
        bcs.s   2f
        move.l  %a0,-(%sp)
        move.l  %d5,-(%sp)
        move.l  %d2,-(%sp)
        jsr     mw_desc_row
        addq.l  #8,%sp
        movea.l (%sp)+,%a0
        move.l  %d0,%d5
        jmp     0x4005a384
2:      jmp     0x4005a346

| 0x4005a8f0 (6 bytes): a CC's descriptor, d1 its knob (0 .. 5 machine knobs) and d0 the machine: machines 0 .. 13
| read the CC rows, as stock reads 0 .. 5.
        .globl  mw_cc_bounds
mw_cc_bounds:
        moveq   #5,%d2
        cmp.l   %d1,%d2
        bcs.s   1f
        moveq   #13,%d2
        cmp.l   %d0,%d2
        bcs.s   2f
        jmp     0x4005a8fa
1:      jmp     0x4005a928
2:      jmp     0x4005a91c

| 0x4001e8da (8 bytes, jsr): a knob's descriptor, d0 the machine (36(sp) past our return address) and a1 stock's
| table machine -> record (104(a2)); an added slot reads the base's. Past the machines, KICK's. a0 stays.
        .globl  mw_knob_vec
mw_knob_vec:
        move.l  36(%sp),%d0
        movea.l 104(%a2),%a1
        moveq   #13,%d1
        cmp.l   %d0,%d1
        bcc.s   1f
        moveq   #0,%d0
        rts
1:      moveq   #6,%d1
        cmp.l   %d1,%d0
        blt.s   2f
        lea     mw_knob_tab,%a1
2:      rts
