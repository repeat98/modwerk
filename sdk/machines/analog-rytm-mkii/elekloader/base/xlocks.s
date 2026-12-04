| SPDX-License-Identifier: GPL-2.0-or-later
| Modwerk's Rytm base, a module's parameter ids as lockable knobs (xlocks.c): each
| hooked routine's first instructions (the bytes its jmp site replaces), then a
| jump to the next. Called like the stock routine. OS 1.74.
        .text
        .globl  mw_lockp_get_body, mw_lockp_set_body, mw_lockp_clear_body
        .align  2
mw_lockp_get_body:                      | 0x400a98b4, a step's lock of a parameter id
        lea     -16(%sp),%sp
        movem.l %d2-%d4/%a2,(%sp)
        jmp     0x400a98bc
mw_lockp_set_body:                      | 0x400a9926, the lock written
        lea     -20(%sp),%sp
        movem.l %d2-%d5/%a2,(%sp)
        jmp     0x400a992e
mw_lockp_clear_body:                    | 0x400a99c2, the lock removed
        lea     -16(%sp),%sp
        movem.l %d2-%d4/%a2,(%sp)
        jmp     0x400a99ca
