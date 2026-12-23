| SPDX-License-Identifier: MIT
| The main page's MIDI arm is about to push a knob's label (0x4004e474: move.l -56(%fp),-(%sp); bra 0x4004e480).
| Here: %a4 the slot, -80(%fp) the page's descriptor, %d0/%a0 the text's place. rmp_label answers the label to push.
        .text
        .global rmp_label_site
rmp_label_site:
        lea     %sp@(-20),%sp
        moveml  %d0-%d1/%a0-%a1,%sp@
        movel   %fp@(-56),%sp@-
        movel   %a4,%sp@-
        movel   %fp@(-80),%sp@-
        jsr     rmp_label
        lea     %sp@(12),%sp
        movel   %d0,%sp@(16)
        moveml  %sp@,%d0-%d1/%a0-%a1
        lea     %sp@(16),%sp
        jmp     0x4004e480
