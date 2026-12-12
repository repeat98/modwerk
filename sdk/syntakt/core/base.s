| SPDX-License-Identifier: GPL-3.0-or-later
| Install the resident image before the stock BSS clear erases the appended tail.
        .section .boot,"ax"
        .globl mw_base_boot
mw_base_boot:
        lea -12(%sp),%sp
        movem.l %d0/%a0-%a1,(%sp)
        movea.l #__run_load,%a0
        movea.l #__run_start,%a1
        move.l #__run_words,%d0
.Lcopy:
        move.l (%a0)+,(%a1)+
        subq.l #1,%d0
        bne.s .Lcopy
        move.l #__bss_words,%d0
        beq.s .Lresume
.Lclear:
        clr.l (%a1)+
        subq.l #1,%d0
        bne.s .Lclear
.Lresume:
        movem.l (%sp),%d0/%a0-%a1
        lea 12(%sp),%sp
        | Enter the stock clear with its original frame and saved registers.
        lea -16(%sp),%sp
        movem.l %d4-%d7,(%sp)
        jmp mw_stock_resume

        .section .run,"ax"
        .globl mw_samples_prepare,mw_samples_length,mw_samples_get_page,mw_samples_finish
mw_samples_prepare:
        jsr mw_stock_samples_plan
        jmp mw_stock_start_sender
mw_samples_length:
        | Preserve D1: stock uses it for the mailbox command after this site.
        move.l mw_stock_samples_length,%d2
        rts
mw_samples_get_page:
        move.l mw_stock_sender_ordinal,%d0
        move.w %d0,mw_stock_sender_index
        move.l %d0,-(%sp)
        jsr mw_stock_samples_page
        addq.l #4,%sp
        | The remaining sender instructions add this base and call native memcpy.
        subi.l #mw_stock_sender_blob,%d0
        rts
mw_samples_finish:
        | This site is after the final memcpy, before the final mailbox kick.
        jsr mw_stock_samples_release
        moveq #4,%d0
        move.l %d0,mw_stock_sender_state
        rts
