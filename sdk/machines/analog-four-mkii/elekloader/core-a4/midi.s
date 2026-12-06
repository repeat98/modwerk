| SPDX-License-Identifier: GPL-2.0-or-later
| Analog Four core (Modwerk): mod parameters on MIDI in (midi.c).
|
| Stock's synth, FX and CV parameter sets share one NRPN-in and one CC-in routine, each called as
| f(set, number, value, track, flag). A jmp site (base.json) on each routine's first instructions comes here: the
| handler in midi.c gets the same five arguments and answers 1 for a mod parameter's message, which then returns 1
| to stock's caller, as stock's own handling does. Otherwise the replaced instructions run again (the routine's
| frame and its saved registers) and stock goes on at the site's end, NRPN_RET or CC_RET (mod.json defsym).

        .irp name, NRPN_RET, CC_RET
        .ifndef \name
        .error "midi.s: \name is not defined for this machine"
        .endif
        .endr

        .section .run, "ax"

| Push the caller's five arguments again (each push moves the next one to 20(sp)) and ask \handler.
        .macro ask handler
        .rept 5
        move.l 20(%sp), -(%sp)
        .endr
        jsr \handler
        lea 20(%sp), %sp
        tst.l %d0
        .endm

        .globl core_nrpn_site
core_nrpn_site:
        ask core_nrpn_in
        beq.s 1f
        moveq #1, %d0
        rts
1:      lea -20(%sp), %sp
        movem.l %d2-%d5/%a2, (%sp)
        jmp NRPN_RET

        .globl core_cc_site
core_cc_site:
        ask core_cc_in
        beq.s 1f
        moveq #1, %d0
        rts
1:      link.w %fp, #-40
        movem.l %d2-%d7/%a2-%a4, (%sp)
        jmp CC_RET
