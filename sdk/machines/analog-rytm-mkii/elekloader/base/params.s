| SPDX-License-Identifier: GPL-2.0-or-later
| Modwerk's Rytm base: the sites of mw_param_stores (params.c, include/modwerk/params.h). OS 1.74.
|
| The setter and the reader (8 bytes each: their frame's lea and movem) go to params.c first and run stock's body
| when no module answers. The three calls of param_container_index (6 bytes each) in the picker and the page's knob
| release, and the LFO destination list constructor's call of its builder, keep their callers' stack as it was:
| each id or argument is read where the original call found it, and each gate jumps back to the instruction after
| the call it replaced. Calls to params.c keep d2-d7 and a2-a6, which is all the callers keep across the original
| calls.

        .equ    MW_PS_SET_BODY,     0x400a9074    | after the setter's lea -40 / movem d2-d7/a2
        .equ    MW_PS_READ_BODY,    0x400a8e6e    | after the reader's lea -16 / movem d2/a2/fp
        .equ    MW_PS_SAME_RET,     0x40039d38    | the picker: is the open list this knob's?
        .equ    MW_PS_NEW_RET,      0x40039da0    | the picker: a new list
        .equ    MW_PS_KNOB_RET,     0x4003a5f8    | the knob release: confirm or cancel the open list
        .equ    MW_PS_LIST_BUILD,   0x400aa280    | the destination list's builder
        .equ    MW_PS_LIST_RET,     0x4004aecc

        .text

| 0x400a906c: param_set_value(set, id, value, track, rec, notify).
        .globl  mw_pstore_set_gate
        .balign 2
mw_pstore_set_gate:
        move.l  16(%sp), -(%sp)                 | track
        move.l  16(%sp), -(%sp)                 | value
        move.l  16(%sp), -(%sp)                 | id
        move.l  16(%sp), -(%sp)                 | set
        jsr     mw_pstore_write
        lea     16(%sp), %sp
        tst.l   %d0
        beq.s   1f
        move.l  12(%sp), %d0                    | taken: stock returns the value it stored
        rts
1:      lea     -40(%sp), %sp                   | displaced
        movem.l %d2-%d7/%a2, (%sp)              | displaced
        jmp     MW_PS_SET_BODY

| 0x400a8e66: param_set_read(set, id) -> the value in 8.8.
        .globl  mw_pstore_read_gate
        .balign 2
mw_pstore_read_gate:
        subq.l  #4, %sp                         | the answer
        pea     (%sp)
        move.l  16(%sp), -(%sp)                 | id
        move.l  16(%sp), -(%sp)                 | set
        jsr     mw_pstore_read
        lea     12(%sp), %sp
        tst.l   %d0
        beq.s   1f
        move.l  (%sp)+, %d0
        rts
1:      addq.l  #4, %sp
        lea     -16(%sp), %sp                   | displaced
        movem.l %d2/%a2/%fp, (%sp)              | displaced
        jmp     MW_PS_READ_BODY

| 0x40039d32: the picker's jsr param_container_index, the turned knob's id at (sp).
        .globl  mw_pstore_same_gate
        .balign 2
mw_pstore_same_gate:
        move.l  (%sp), -(%sp)
        jsr     mw_pstore_cidx
        addq.l  #4, %sp
        jmp     MW_PS_SAME_RET

| 0x40039d9a: the picker's jsr param_container_index before it creates a list, the id at (sp).
        .globl  mw_pstore_new_gate
        .balign 2
mw_pstore_new_gate:
        move.l  (%sp), -(%sp)
        jsr     mw_pstore_new
        addq.l  #4, %sp
        jmp     MW_PS_NEW_RET

| 0x4003a5f2: the page's knob event, jsr param_container_index with the knob's id at (sp); its release reads the
| answer (kept at -20(fp)).
        .globl  mw_pstore_knob_gate
        .balign 2
mw_pstore_knob_gate:
        move.l  (%sp), -(%sp)
        jsr     mw_pstore_cidx
        addq.l  #4, %sp
        jmp     MW_PS_KNOB_RET

| 0x4004aec6: the list view constructor's jsr to the builder. Its frame: 8(fp) the view, 20(fp) the container
| index the list is for, 32(fp) the list's kind, -88(fp) the vector (begin, end) the builder fills. The stack
| cleanup after the call is stock's, at the return.
        .globl  mw_pstore_list_gate
        .balign 2
mw_pstore_list_gate:
        jsr     MW_PS_LIST_BUILD                | displaced
        lea     -16(%sp), %sp
        movem.l %d0-%d1/%a0-%a1, (%sp)
        move.l  20(%fp), -(%sp)                 | index
        move.l  32(%fp), -(%sp)                 | kind
        move.l  -88(%fp), -(%sp)                | the vector
        move.l  8(%fp), -(%sp)                  | the view
        jsr     mw_pstore_filter
        lea     16(%sp), %sp
        movem.l (%sp), %d0-%d1/%a0-%a1
        lea     16(%sp), %sp
        jmp     MW_PS_LIST_RET
