| SPDX-License-Identifier: GPL-3.0-or-later
| Every base (base.json's add): the Digitakt II link's receive site (link.c). The development parts are in link-dev.s.

        .section .run, "ax"

| ---- stock's SysEx router, OS 1.17 0x40120006 (MIDI task) -------------------------
| The site is the router's lea SYSEX_TABLE,a3 (6 bytes), with the message in a1, its length in d1 and the source in
| d2 (2 or 4 USB, 8 or 16 DIN), as the router reads them (0x4011ffda). mw_link_rx copies the link's own messages into
| its ring; every register comes back as it was and stock routes the message as before, so the site only observes.
        .globl  mw_link_router
mw_link_router:
        lea     -16(%sp), %sp
        movem.l %d0-%d1/%a0-%a1, (%sp)
        move.l  %d2, -(%sp)             | source
        move.l  %d1, -(%sp)             | length
        move.l  %a1, -(%sp)             | message
        jsr     mw_link_rx
        lea     12(%sp), %sp
        movem.l (%sp), %d0-%d1/%a0-%a1
        lea     16(%sp), %sp
        lea     SYSEX_TABLE, %a3        | the instruction the site replaced
        rts

| The boot site, OS 1.17 0x4000053e (the same 8 bytes as the Rytm's 0x400008c6): stock's
| two calls (jsr 0x4000045c: .data to SRAM; jsr 0x400004b2: clear 0x40312000-0x47e28470,
| the staged upload included), the gate first: every base takes the set identity there, a development base also its RAM boot. The second's rts returns to the padding.
        .globl  mw_boot_site
mw_boot_site:
        jsr     mw_boot_gate
        jsr     mw_boot_data            | 0x4000045c
        jmp     mw_boot_bss             | 0x400004b2
