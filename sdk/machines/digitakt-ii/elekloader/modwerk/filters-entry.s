/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Added filter types (filters.c). Each entry answers an added type the base knows and otherwise replays the displaced
 * stock instructions and continues in stock. a0 and a1 are kept, as stock leaves them. */
        .text
        .even

/* Filter descriptor lookup (0x400c89c6): (type) -> 44-byte descriptor. Replays `moveq #5,%d1; move.l 4(%sp),%d0`. */
        .globl  core_filter_descriptor_entry, core_stock_filter_descriptor
core_filter_descriptor_entry:
        move.l  %a0,-(%sp)
        move.l  %a1,-(%sp)
        move.l  12(%sp),-(%sp)
        jsr     core_filter_knob_names          | the knob rows' names follow the type asked for
        addq.l  #4,%sp
        move.l  (%sp)+,%a1
        move.l  (%sp)+,%a0
        moveq   #7,%d1
        move.l  4(%sp),%d0
        cmp.l   %d1,%d0
        bcs.s   2f
        move.l  %a0,-(%sp)
        move.l  %a1,-(%sp)
        move.l  %d0,-(%sp)
        jsr     core_filter_descriptor
        addq.l  #4,%sp
        move.l  (%sp)+,%a1
        move.l  (%sp)+,%a0
        tst.l   %d0
        beq.s   1f
        rts
1:      move.l  4(%sp),%d0
2:      moveq   #5,%d1
        jmp     0x400c89cc
/* The stock lookup for a stock type, callable from C: (type) -> descriptor; clobbers d0 and d1. */
core_stock_filter_descriptor:
        moveq   #5,%d1
        move.l  4(%sp),%d0
        jmp     0x400c89cc

/* The filter-type list getter (0x40052c98; a0: the result vector): run stock, then let the base append the added
 * types. Replays `lea -12(%sp),%sp; movem.l %d2/%a2-%a3,(%sp)`. */
        .globl  core_filter_list_entry
core_filter_list_entry:
        move.l  %a0,-(%sp)
        move.l  8(%sp),-(%sp)
        bsr.s   stock_filter_list
        addq.l  #4,%sp
        move.l  %d0,-(%sp)
        move.l  4(%sp),-(%sp)
        jsr     core_filter_list_extend
        addq.l  #4,%sp
        move.l  (%sp)+,%d0
        move.l  (%sp)+,%a0
        rts
stock_filter_list:
        lea     -12(%sp),%sp
        movem.l %d2/%a2-%a3,(%sp)
        jmp     0x40052ca0

/* Sound load (0x400db492, 16 bytes): d0 holds the stored filter type byte. Stock keeps 0-5 and 0xff and turns
 * anything else into 0; the base also keeps an installed added type. Leaves d2 = 4, as the replaced code does, and
 * stores nothing itself: stock stores d0 at 0x400db4a2. */
        .globl  core_filter_kit_type_entry
core_filter_kit_type_entry:
        move.l  %a0,-(%sp)
        move.l  %a1,-(%sp)
        move.l  %d0,-(%sp)
        jsr     core_filter_kit_type
        addq.l  #4,%sp
        move.l  (%sp)+,%a1
        move.l  (%sp)+,%a0
        moveq   #4,%d2
        jmp     0x400db4a2

/* The FLTR page's filter picture (0x40074580, 8 bytes): a switch on the filter type in d4 draws types 0-5 and
 * nothing above. An added type draws as the stock type it stands for. Replays `moveq #5,%d0; cmp.l %d4,%d0;
 * bcs.w 0x4007461a` and continues at the switch, 0x40074588. Keeps d1, a0 and a1. */
        .globl  core_filter_view_entry
core_filter_view_entry:
        moveq   #7,%d0
        cmp.l   %d0,%d4
        bcs.s   1f
        move.l  %d1,-(%sp)
        move.l  %a0,-(%sp)
        move.l  %a1,-(%sp)
        move.l  %d4,-(%sp)
        jsr     core_filter_stands_for
        addq.l  #4,%sp
        move.l  (%sp)+,%a1
        move.l  (%sp)+,%a0
        move.l  (%sp)+,%d1
        tst.l   %d0
        bmi.s   1f
        move.l  %d0,%d4
1:      moveq   #5,%d0
        cmp.l   %d4,%d0
        bcs.s   2f
        jmp     0x40074588
2:      jmp     0x4007461a

/* The two filter-string lookups (type): name and short name. An added type answers from its record, others replay
 * `moveq #5,%d1; move.l 4(%sp),%d0` and continue in stock. */
        .macro  FILTER_STRING label, field, cont
        .globl  \label
\label:
        move.l  4(%sp),%d0
        moveq   #7,%d1
        cmp.l   %d1,%d0
        bcs.s   2f
        move.l  %a0,-(%sp)
        move.l  %a1,-(%sp)
        move.l  %d0,-(%sp)
        jsr     core_filter_stands_for
        addq.l  #4,%sp
        tst.l   %d0
        bmi.s   1f
        move.l  #\field,-(%sp)
        move.l  16(%sp),-(%sp)
        jsr     core_filter_string
        addq.l  #8,%sp
        move.l  (%sp)+,%a1
        move.l  (%sp)+,%a0
        rts
1:      move.l  (%sp)+,%a1
        move.l  (%sp)+,%a0
        move.l  4(%sp),%d0
2:      moveq   #5,%d1
        jmp     \cont
        .endm

        FILTER_STRING core_filter_name_entry, 0, 0x400da724
        FILTER_STRING core_filter_short_entry, 1, 0x400da74a

        .section .note.GNU-stack,"",@progbits
