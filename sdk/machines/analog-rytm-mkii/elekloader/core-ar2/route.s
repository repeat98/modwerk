| SPDX-License-Identifier: GPL-2.0-or-later
| Analog Rytm core (Modwerk): the routes' low bytes, sound field bytes 3..7 (store.c).
|
| A live sound's four velocity routes (+0x70) and four aftertouch routes (+0x8c) are each an amount word, its high
| byte the amount, and a destination byte. Stock only ever writes the low byte as 0 and saves only the high byte,
| so the core keeps sound fields there: bytes 3..6 in the velocity routes' and byte 7 in the first aftertouch
| route's. These hooks hide the low bytes from stock's readers (the engine copies and the menus) and keep them
| through stock's writers (the menus' amount, setRoute) and the menus' resets. Field byte 7 is stored in the stored
| sound's +0x65, the low byte of the LFO destination's word, which stock saves as 0 and never loads: the last two
| hooks keep it through stock's edit save of that word.

        .irp name, VEL_PUSH_RET, VEL_GET_RET, VEL_SET_RET, VEL_ROUTE_RET, AT_ROUTE_RET, SOUND_CHANGED, ROUTE_DEFAULTS, AT_PUSH_RET, AT_GET_RET, AT_SET_RET, AT_DEFAULTS, EDIT_LIST_RET, EDIT_ONE_RET
        .ifndef \name
        .error "route.s: \name is not defined for this machine"
        .endif
        .endr

        .section .run, "ax"

| st_vel_push: stock copies the amount word at 112(a1) to the engine's copy at 1216(a0). The copy gets it without
| its low byte. d3 is free here: stock sets it again right after.
        .globl st_vel_push
st_vel_push:
        move.w 112(%a1), %d3
        andi.l #0xff00, %d3
        move.w %d3, 1216(%a0)
        jmp VEL_PUSH_RET

| st_at_push: the same for the aftertouch routes' copy: stock copies the amount word at 140(a2) to (a0) and moves
| d0 to a1, once a route. d3 is free here: stock restores it at the routine's end.
        .globl st_at_push
st_at_push:
        move.w 140(%a2), %d3
        andi.l #0xff00, %d3
        move.w %d3, (%a0)
        movea.l %d0, %a1
        jmp AT_PUSH_RET

| st_vel_get, st_at_get: a menu's getAmount, from here to its exit, reads the word without its low byte.
        .macro get_amount name, resume
        .globl \name
\name:
        lea 0(%a3,%a3.l*2), %a0
        addq.l #4, %sp
        mvs.w 0(%a0,%d0.l), %d0
        andi.l #0xffffff00, %d0
        jmp \resume
        .endm

        get_amount st_vel_get, VEL_GET_RET
        get_amount st_at_get, AT_GET_RET

| st_vel_set, st_at_set: a menu's setAmount stores d1 at (a0, d0). The low byte already there stays, read and
| written with interrupts masked. Leaves d0 = SOUND_CHANGED with the condition codes of that move, as stock does.
        .macro set_amount name, resume
        .globl \name
\name:
        lea -12(%sp), %sp
        movem.l %d2-%d4, (%sp)
        move.w %sr, %d4
        move.w #0x2700, %sr
        mvz.b 1(%a0,%d0.l), %d3
        move.l %d1, %d2
        andi.l #0xff00, %d2
        or.l %d3, %d2
        move.w %d2, 0(%a0,%d0.l)
        move.w %d4, %sr
        movem.l (%sp), %d2-%d4
        lea 12(%sp), %sp
        move.l #SOUND_CHANGED, %d0
        jmp \resume
        .endm

        set_amount st_vel_set, VEL_SET_RET
        set_amount st_at_set, AT_SET_RET

| st_vel_route, st_at_route: setRoute copies the amount word from (a1) to (a0, d0); only its high byte goes, so
| the low byte stays.
        .macro set_route name, resume
        .globl \name
\name:
        move.b (%a1), 0(%a0,%d0.l)
        lea 19(%fp), %a1
        jmp \resume
        .endm

        set_route st_vel_route, VEL_ROUTE_RET
        set_route st_at_route, AT_ROUTE_RET

| st_vel_defaults(routes), st_at_defaults(routes): a menu's reset calls stock's route defaults on the sound's
| routes (+0x70, +0x8c; the aftertouch menu through a pointer it is given); the four low bytes are put back after
| it, with interrupts masked around both.
        .macro route_defaults name, stock
        .globl \name
\name:
        move.l 4(%sp), %d0
        bne.s 1f
        jmp \stock
1:      lea -16(%sp), %sp
        movem.l %d2-%d4/%a2, (%sp)
        movea.l %d0, %a2
        move.w %sr, %d4
        move.w #0x2700, %sr
        moveq #0, %d2
        move.b 1(%a2), %d2
        lsl.l #8, %d2
        move.b 4(%a2), %d2
        lsl.l #8, %d2
        move.b 7(%a2), %d2
        lsl.l #8, %d2
        move.b 10(%a2), %d2
        move.l %a2, -(%sp)
        jsr \stock
        addq.l #4, %sp
        move.l %d0, %d3
        move.b %d2, 10(%a2)
        lsr.l #8, %d2
        move.b %d2, 7(%a2)
        lsr.l #8, %d2
        move.b %d2, 4(%a2)
        lsr.l #8, %d2
        move.b %d2, 1(%a2)
        move.w %d4, %sr
        move.l %d3, %d0
        movem.l (%sp), %d2-%d4/%a2
        lea 16(%sp), %sp
        rts
        .endm

        route_defaults st_vel_defaults, ROUTE_DEFAULTS
        route_defaults st_at_defaults, AT_DEFAULTS

| st_edit_list, st_edit_one: stock's sound edit save writes one changed parameter word, d2, to the stored sound
| (a3) at its stored index (d5 in the list's loop, fp for a single id). The LFO destination's (index 36, +0x64)
| goes without its low byte, which stock has as 0 there: +0x65 is field byte 7. A byte store, so no write of the
| field is lost. d1 is free at both; d0 is the routine's result on the single id's way out.
        .macro edit_store name, index, resume
        .globl \name
\name:
        moveq #36, %d1
        cmp.l \index, %d1
        beq.s 1f
        move.w %d2, 0x1c(%a3,\index\().l*2)
        jmp \resume
1:      move.l %d2, %d1
        lsr.l #8, %d1
        move.b %d1, 0x1c(%a3,\index\().l*2)
        jmp \resume
        .endm

        edit_store st_edit_list, %d5, EDIT_LIST_RET
        edit_store st_edit_one, %fp, EDIT_ONE_RET
