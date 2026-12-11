| SPDX-License-Identifier: GPL-3.0-or-later
        .section .run,"ax"

        .globl mw_syntakt_draw_hook
mw_syntakt_draw_hook:
        move.l 8(%sp),-(%sp)
        move.l 8(%sp),-(%sp)
        jsr mw_syntakt_stock_draw
        addq.l #8,%sp
        lea -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        .ifdef MW_REPRODUCE_MWH4
        move.l 24(%sp),-(%sp)          | historical MWH4 probe order
        move.l 24(%sp),-(%sp)
        .else
        | Stock drawAll receives (controller, bitmap). The module ABI
        | receives (bitmap, controller, api). Push controller first.
        move.l 20(%sp),-(%sp)
        move.l 28(%sp),-(%sp)
        .endif
        jsr mw_syntakt_main_draw
        lea 8(%sp),%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea 16(%sp),%sp
        rts

        .macro input_hook name, dispatch, stock
        .globl \name
\name:
        lea -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l 24(%sp),-(%sp)          | event, then brain
        move.l 24(%sp),-(%sp)
        jsr \dispatch
        lea 8(%sp),%sp
        tst.l %d0
        bne.s 1f
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea 16(%sp),%sp
        jmp \stock
1:      lea 16(%sp),%sp
        rts
        .endm

        input_hook mw_syntakt_key_hook, mw_syntakt_main_key, mw_syntakt_stock_key
        input_hook mw_syntakt_enc_hook, mw_syntakt_main_enc, mw_syntakt_stock_enc

        .globl modwerk_events_code, modwerk_events_code_end, mw_syntakt_settings_hook
modwerk_events_code:
mw_syntakt_settings_hook:
        lea -16(%sp),%sp
        movem.l %d0-%d1/%a0-%a1,(%sp)
        move.l %a2,-(%sp)
        jsr mw_syntakt_settings_build
        addq.l #4,%sp
        movem.l (%sp),%d0-%d1/%a0-%a1
        lea 16(%sp),%sp
        movea.l (%a2),%a0             | stock menu finalisation
        pea 2.w
        jmp mw_syntakt_settings_resume
modwerk_events_code_end:

| The stock std::string return slot arrives in a0 and must also come back in d0.
        .globl mw_syntakt_settings_label
mw_syntakt_settings_label:
        pea mw_syntakt_string_allocator
        pea mw_syntakt_settings_title
        move.l %a0,-(%sp)
        jsr mw_syntakt_string_ctor
        move.l (%sp),%d0
        lea 12(%sp),%sp
        rts
