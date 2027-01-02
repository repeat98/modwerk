| SPDX-License-Identifier: MIT
| Draft adapters for the unreleased CTRL SETUP take hooks.
| A claim runs 32 bytes below the original site's stack.

        .text
        .align  2

        .macro  setup_claim name, page, target
\name:
        move.l  40(%sp),-(%sp)
        move.l  40(%sp),-(%sp)
        pea     \page
        jsr     \target
        lea     12(%sp),%sp
        rts
        .endm

        setup_claim nrpn_c1_turn_claim, 1, nrpn_device_turn
        setup_claim nrpn_c2_turn_claim, 2, nrpn_device_turn
        setup_claim nrpn_c1_press_claim, 1, nrpn_device_press
        setup_claim nrpn_c2_press_claim, 2, nrpn_device_press

        .macro  text_claim name, page
\name:
        move.l  %d6,-(%sp)
        move.l  %d4,-(%sp)
        pea     \page
        jsr     nrpn_device_text
        lea     12(%sp),%sp
        move.l  %d0,nrpn_text_cell
        rts
        .endm

        text_claim nrpn_c1_text_claim, 1
        text_claim nrpn_c2_text_claim, 2

nrpn_value_claim:
        move.l  44(%sp),-(%sp)
        move.l  44(%sp),-(%sp)
        move.l  44(%sp),-(%sp)
        jsr     nrpn_device_send_value
        lea     12(%sp),%sp
        rts

nrpn_value_entry:
        rts

| These hooks take the callback before its stock prologue.
nrpn_setup_entry:
        rts

nrpn_c1_text_entry:
        lea     nrpn_text_table,%a0
        jmp     0x4003fb38
nrpn_c2_text_entry:
        lea     nrpn_text_table,%a0
        jmp     0x4003f612

        .data
        .align  2
        .globl  nrpn_c1_turn_hook, nrpn_c2_turn_hook
        .globl  nrpn_c1_press_hook, nrpn_c2_press_hook
        .globl  nrpn_c1_text_hook, nrpn_c2_text_hook
        .globl  nrpn_value_hook
nrpn_c1_turn_hook:
        .long   nrpn_c1_turn_claim, nrpn_setup_entry
nrpn_c2_turn_hook:
        .long   nrpn_c2_turn_claim, nrpn_setup_entry
nrpn_c1_press_hook:
        .long   nrpn_c1_press_claim, nrpn_setup_entry
nrpn_c2_press_hook:
        .long   nrpn_c2_press_claim, nrpn_setup_entry
nrpn_c1_text_hook:
        .long   nrpn_c1_text_claim, nrpn_c1_text_entry
nrpn_c2_text_hook:
        .long   nrpn_c2_text_claim, nrpn_c2_text_entry
nrpn_value_hook:
        .long   nrpn_value_claim, nrpn_value_entry
nrpn_text_table:
        .space  508
nrpn_text_cell:
        .long   0
