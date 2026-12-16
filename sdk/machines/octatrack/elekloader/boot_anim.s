| SPDX-License-Identifier: GPL-3.0-or-later
| Copyright (C) 2026 Modwerk contributors
|
| At 0x400559c0 the stock boot has reset its timer and set d2 to zero. The
| choice precedes the loop target, so even a long stock intro reads it once.
| d2-d7/a2-a6 (including the window in d6) are callee-saved. Scratch registers
| are dead across the stock clear at the head of the loop.

        .section .run, "ax"
        .globl  modwerk_boot_loop
modwerk_boot_loop:
        jsr     modwerk_boot_enabled
        tst.l   %d0
        bne.s   .Ldocking
        lea     0x400135b0, %a4         | lamp level setter expected by the stock loop
        jmp     0x400559c6
.Ldocking:
        move.l  %d6, -(%sp)             | the boot window
        jsr     modwerk_boot_run
        addq.l  #4, %sp
        jmp     0x40055b7e              | the stock code after the loop; it resets every LED
