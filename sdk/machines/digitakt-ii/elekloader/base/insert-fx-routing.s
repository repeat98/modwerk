| SPDX-License-Identifier: GPL-3.0-or-later
| Development bases only (base.json's dev): SETTINGS > AUDIO ROUTING's second page, the SEND FX buttons. Stock's
| AudioRoutingMenuView builds each button's word as a string each time it draws: a pea of its own text, then the
| string's constructor. A site (jsr, 6 bytes) replaces each of the three peas: "DL" at 0x4009311e, "RV" at
| 0x40093130, "CH" at 0x4009313e (the tail of "TRK CH"). Each pushes what core_fx_routing_word
| (insert-fx-setup.c) gives for its send in place of stock's text, and returns as the pea would: the stack one word
| deeper. Between stock's constructor calls no scratch register is live, so d0-d1/a0-a1 are free here.

        .text
        .globl  mw_fx_routing_dl, mw_fx_routing_rv, mw_fx_routing_ch
mw_fx_routing_dl:
        move.l  #0x4023fcf4, %d0        | stock's "DL"
        moveq   #0, %d1
        bra.s   mw_fx_routing_word
mw_fx_routing_rv:
        move.l  #0x4023fcf7, %d0        | stock's "RV"
        moveq   #1, %d1
        bra.s   mw_fx_routing_word
mw_fx_routing_ch:
        move.l  #0x4024003e, %d0        | stock's "CH"
        moveq   #2, %d1
mw_fx_routing_word:
        move.l  (%sp), -(%sp)           | the return twice: the lower word becomes the pea's
        move.l  %d0, -(%sp)
        move.l  %d1, -(%sp)
        jsr     core_fx_routing_word    | (send, stock's text): the text to build
        addq.l  #8, %sp
        move.l  %d0, 4(%sp)
        rts
