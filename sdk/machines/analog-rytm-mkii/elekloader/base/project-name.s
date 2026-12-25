| SPDX-License-Identifier: GPL-2.0-or-later
| Modwerk's Analog Rytm MKII base: a loaded project keeps its own name. OS 1.74.
|
| set_name (0x4002b794) copies a name into a 16-byte field:
|
|   bool set_name(char *field, const char *src, size_t n)
|
| An empty src clears field[0] and returns 1. Otherwise it builds a sanitized copy and, when that is not empty,
| strncpy()s exactly its length into the field, with no terminator, and returns 1; an empty copy returns 0 and leaves
| the field alone. Its five other callers (0x40007546, 0x400079d4, 0x40007b92, 0x40008238, 0x40008678) clear the
| field with 0x40097c40(field, 16) first.
|
| The project load (0x4000cd2e) does not: at 0x4000cda2 it copies the loaded project's name over the current one, so
| a name shorter than the current one keeps its tail (303 ACID over NEW PROJECT reads 303 ACIDECT, and SAVE PROJECT
| AS offers that). It runs at power-on and at LOAD PROJECT only.
|
| Site 0x4000cda2: jsr set_name (6 bytes), the caller's three arguments on the stack, d3 live in the caller. No branch
| lands inside it. The field is at an odd address, so it is cleared a byte at a time.

        .equ    SET_NAME, 0x4002b794
        .equ    FIELD_MAX, 16

        .text

| In: 4(sp) field, 8(sp) src, 12(sp) n, as set_name. Out: d0 as set_name. The field's first n bytes are cleared
| before the copy and put back when set_name turns the name down, which leaves the field as stock would. An n over
| FIELD_MAX goes to set_name unchanged.
        .align  2
        .globl  mw_project_name_set
mw_project_name_set:
        lea     -24(%sp),%sp            | 0..15 the field's bytes, 16 d2, 20 a2
        movem.l %d2/%a2,16(%sp)
        move.l  28(%sp),%a2             | field
        move.l  36(%sp),%d2             | n
        cmp.l   #FIELD_MAX,%d2
        bhi.s   .Lstock
        move.l  %d2,%d0
        move.l  %a2,%a0
        move.l  %sp,%a1
1:      subq.l  #1,%d0
        bmi.s   2f
        move.b  (%a0),(%a1)+
        clr.b   (%a0)+
        bra.s   1b
2:      move.l  %d2,-(%sp)              | n
        move.l  36(%sp),-(%sp)          | src
        move.l  %a2,-(%sp)              | field
        jsr     SET_NAME
        lea     12(%sp),%sp
        tst.b   %d0
        bne.s   .Ldone
        move.l  %sp,%a1
3:      subq.l  #1,%d2
        bmi.s   .Ldone
        move.b  (%a1)+,(%a2)+
        bra.s   3b
.Ldone:
        movem.l 16(%sp),%d2/%a2
        lea     24(%sp),%sp
        rts
.Lstock:
        movem.l 16(%sp),%d2/%a2
        lea     24(%sp),%sp
        jmp     SET_NAME
