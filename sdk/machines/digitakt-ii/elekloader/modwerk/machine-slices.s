/* SPDX-License-Identifier: GPL-3.0-or-later */
/* Stock asks "is this SLICE (type 6)?" with the track's own type at eight places. An added machine that stands for
 * SLICE answers yes there, so it opens SLICE's menu, takes a slice from the keys and plays the slice it was given.
 * Every other type continues as on stock. d0 holds the type at each entry. */
        .set    SLICE, 6
        .text

/* Z set: d0 is SLICE or stands for it. Keeps every register but the flags. A stock type (0-6) answers at once: two of
 * these places run in the audio frame. */
is_slice:
        cmpi.l  #SLICE,%d0
        bls.s   1f
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l  %d0,-(%sp)
        jsr     core_machine_stands_for
        addq.l  #4,%sp
        cmpi.l  #SLICE,%d0
        movem.l (%sp),%d0-%d1/%a0-%a1   /* leaves the flags */
        lea     16(%sp),%sp
1:      rts

        .macro  SLICE_ENTRY label, yes, no
        .globl  \label
\label:
        bsr.s   is_slice
        bne.s   1f
        jmp     \yes
1:      jmp     \no
        .endm

/* YES on the SRC page: the slice menu. */
        SLICE_ENTRY core_slice_menu_entry, 0x4005fcd4, 0x4005fbf4

/* A key's slice, written to the slice parameter. */
        SLICE_ENTRY core_slice_key_entry, 0x40030e26, 0x40030f90

/* The displaced instruction before the test drops the type call's argument. */
        .globl  core_slice_record_entry
core_slice_record_entry:
        addq.l  #4,%sp
        bsr.s   is_slice
        bne.s   1f
        jmp     0x40049244
1:      jmp     0x40049266

/* The audio frame, a trig that names a slice. Stock leaves 6 in d4. */
        .globl  core_slice_frame_entry
core_slice_frame_entry:
        moveq   #SLICE,%d4
        bsr.s   is_slice
        bne.s   1f
        jmp     0x4002e606
1:      jmp     0x4002e634

/* The audio frame, a new note: the start, end and loop point of its slice, for the sound chip. Stock leaves 6 in d1. */
        SLICE_ENTRY core_slice_points_entry, 0x4002ec24, 0x4002ecd8

/* How many slices the track's sample has, for the slice keys: stock answers 1 for any other machine. d2 holds the type. */
        .globl  core_slice_count_entry
core_slice_count_entry:
        move.l  %d2,%d0
        bsr.w   is_slice
        bne.s   1f
        jmp     0x4005c93c
1:      jmp     0x4005c950

/* The trig keys as slices, for GRID (4) and SLICE. */
        .globl  core_slice_lights_entry
core_slice_lights_entry:
        cmpi.l  #4,%d0
        beq.s   2f
        bsr.w   is_slice
        bne.s   1f
2:      jmp     0x4005db02
1:      jmp     0x4005da6c

/* CREATE LINEAR/RANDOM LOCKS: a trig that carries a locked sound gets a slice only if that sound is SLICE. */
        .globl  core_slice_locks_entry
core_slice_locks_entry:
        bsr.w   is_slice
        bne.s   1f
        jmp     0x4005f8fe
1:      jmp     0x4005f920
