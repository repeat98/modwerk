| SPDX-License-Identifier: GPL-2.0-or-later
| The base's proxy rows for runtime packages' SETTINGS rows (runtime-rows.c). Each callback pushes its index and asks
| mw_proxy_target for the package's own callback: while the package is the same live install it runs with every
| register and argument as stock passed them; once it is gone, label writes an empty string and the rest return.
| ColdFire-safe: no predecrement movem.

        .text
| The entry the loader writes into a package's raise_mw_additem (events.json): a label, not an alias, so the base's
| image resolves it within the base.
        .globl  modwerk_raise_mw_additem
modwerk_raise_mw_additem:
        jmp     mw_runtime_additem

        .macro  proxy slot, callback
mw_proxy_\slot\()_\callback:
        move.l  #(\slot * 4 + \callback), -(%sp)
        bra.w   mw_proxy_common
        .endm

        .irp    s, 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
        proxy   \s, 0
        proxy   \s, 1
        proxy   \s, 2
        proxy   \s, 3
        .endr

| Stack: index, return address, stock's arguments. mw_proxy_target's answer replaces the index and rts goes there.
mw_proxy_common:
        lea     -16(%sp), %sp
        movem.l %d0-%d1/%a0-%a1, (%sp)
        move.l  16(%sp), -(%sp)
        jsr     mw_proxy_target
        addq.l  #4, %sp
        move.l  %d0, 16(%sp)
        movem.l (%sp), %d0-%d1/%a0-%a1
        lea     16(%sp), %sp
        rts                             | the package's callback, every register and the stack as stock left them

| A gone package's label: an empty string into the storage a0 names, as a row's label callback writes its own.
        .globl  mw_proxy_empty_label
mw_proxy_empty_label:
        link    %a6, #-4
        move.l  %d2, -(%sp)
        move.l  %a0, %d2
        pea     -1(%a6)
        pea     .Lempty
        move.l  %d2, -(%sp)
        jsr     fw_str_new
        lea     12(%sp), %sp
        move.l  %d2, %d0
        move.l  -8(%a6), %d2
        unlk    %a6
        rts

| A gone package's select, draw or change.
        .globl  mw_proxy_nothing
mw_proxy_nothing:
        moveq   #0, %d0
        rts

        .section .rodata
        .balign 4
        .globl  mw_proxy_rows
mw_proxy_rows:
        .irp    s, 0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15
        .long   mw_proxy_\s\()_0, mw_proxy_\s\()_1, mw_proxy_\s\()_2, mw_proxy_\s\()_3
        .endr
.Lempty:
        .byte   0
