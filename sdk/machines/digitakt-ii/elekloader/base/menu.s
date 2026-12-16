| SPDX-License-Identifier: GPL-2.0-or-later
| menu.c's call into stock's make-child (MW_MAKE_CHILD), which returns its shared_ptr through the hidden pointer in
| a0: mw_make_child(out, parent, view) wraps a page's view and wires NO back to parent.

        .text
        .globl  mw_make_child
mw_make_child:
        movea.l 4(%sp), %a0
        move.l  12(%sp), -(%sp)
        move.l  12(%sp), -(%sp)
        jsr     MW_MAKE_CHILD
        addq.l  #8, %sp
        rts

| The STATUS view's draw (slot 4 of its +0x38 vtable): as stock's thunks, from the view to its menu, then the draw.
        .globl  mw_status_draw_view
mw_status_draw_view:
        moveq   #-56, %d0
        add.l   %d0, 4(%sp)
        jmp     mw_status_draw
