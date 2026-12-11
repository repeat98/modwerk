| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk's Model:Cycles base: the sites that keep an added machine out of what the stock OS reads (fallback.c), OS
| 1.13: a pattern's p-lock file. Each takes the first 8 bytes of a stock function (lea -n(sp),sp ; movem.l ...,(sp)),
| runs its body with a copy of its arguments and returns through a second half that calls fallback.c when the function
| did its work (d0's byte), d0 kept. The C keeps d2-d7/a2-a6.

        .text
        .extern mw_fallback_locks_saved, mw_fallback_locks_loaded

| 0x4005b95c (8 bytes, jmp): the full save of a pattern's p-locks, (file, ram).
        .globl  mw_fallback_save_all
mw_fallback_save_all:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_fallback_after_save
        lea     -32(%sp),%sp
        movem.l %d2-%d4/%a2-%fp,(%sp)
        jmp     0x4005b964

| 0x4005ba90 (8 bytes, jmp): the update of one p-lock row, (file, ram, -, k, track). Its body may end in the full save
| (braw 0x4005b95c, which this file takes too); both second halves then run, and the second gives the same file.
        .globl  mw_fallback_save_one
mw_fallback_save_one:
        move.l  20(%sp),-(%sp)
        move.l  20(%sp),-(%sp)
        move.l  20(%sp),-(%sp)
        move.l  20(%sp),-(%sp)
        move.l  20(%sp),-(%sp)
        pea     mw_fallback_after_one
        lea     -36(%sp),%sp
        movem.l %d2-%d7/%a2-%a4,(%sp)
        jmp     0x4005ba98

| 0x4005b766 (8 bytes, jmp): the load of a pattern's p-locks, (ram, file).
        .globl  mw_fallback_load
mw_fallback_load:
        move.l  8(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        pea     mw_fallback_after_load
        lea     -32(%sp),%sp
        movem.l %d2-%d5/%a2-%a5,(%sp)
        jmp     0x4005b76e

mw_fallback_after_save:
        tst.b   %d0
        beq.s   1f
        move.l  %d0,-(%sp)
        move.l  8(%sp),-(%sp)           | ram
        move.l  8(%sp),-(%sp)           | file
        jsr     mw_fallback_locks_saved
        addq.l  #8,%sp
        move.l  (%sp)+,%d0
1:      addq.l  #8,%sp
        rts

mw_fallback_after_one:
        tst.b   %d0
        beq.s   1f
        move.l  %d0,-(%sp)
        move.l  8(%sp),-(%sp)           | ram
        move.l  8(%sp),-(%sp)           | file
        jsr     mw_fallback_locks_saved
        addq.l  #8,%sp
        move.l  (%sp)+,%d0
1:      lea     20(%sp),%sp
        rts

mw_fallback_after_load:
        tst.b   %d0
        beq.s   1f
        move.l  %d0,-(%sp)
        move.l  8(%sp),-(%sp)           | file
        move.l  8(%sp),-(%sp)           | ram
        jsr     mw_fallback_locks_loaded
        addq.l  #8,%sp
        move.l  (%sp)+,%d0
1:      addq.l  #8,%sp
        rts
