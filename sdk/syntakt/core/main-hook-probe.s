| SPDX-License-Identifier: GPL-3.0-or-later
        .text
        .globl mw_probe_tick, mw_probe_draw, mw_probe_key, mw_probe_enc, mw_probe_settings
mw_probe_tick:
        movea.l 4(%sp),%a0
        move.w 2(%a0),%d0
        addq.l #1,%d0
        move.w %d0,2(%a0)
        rts
mw_probe_draw:
        movea.l 12(%sp),%a0
        bset #0,1(%a0)
        rts
mw_probe_key:
        movea.l 12(%sp),%a0
        bset #1,1(%a0)
        | The fixture uses a null event to exercise the handled return.
        moveq #0,%d0
        tst.l 8(%sp)
        bne.s 1f
        moveq #1,%d0
1:
        rts
mw_probe_enc:
        movea.l 12(%sp),%a0
        bset #2,1(%a0)
        moveq #0,%d0
        tst.l 8(%sp)
        bne.s 1f
        moveq #1,%d0
1:
        rts
mw_probe_settings:
        movea.l 4(%sp),%a0
        tst.l 12(%sp)
        bne.s 1f
        bset #3,1(%a0)
        rts
1:      bset #4,1(%a0)
        rts
