        | SPDX-License-Identifier: GPL-2.0-or-later
        | Modwerk's Analog Rytm MKII base: ev_params (Nathaniel Pavel), once an audio block, where every track's
        | parameter words are final for the block but for stock's LFOs (include/modwerk/params.h).
        |
        | OS 1.74's audio interrupt rebuilds the 572 parameter words (0x8000f774: 26 global words, then 42 for each
        | of 13 tracks, the effective array of track t at 0x8000f7a8 + 84 t) every block: the smoother, the slide
        | pass, the velocity and aftertouch lists and the performance matrix, then the LFOs (0x4009e7fc, called at
        | 0x4012101a with the tempo word pushed at 0x40121014), then the voices read them. The base takes the push
        | (6 bytes, `move.l 0x40287ffc,-(sp)`; the matrix's `bne` at 0x40120fc6 lands on its first byte) and runs
        | every ev_params handler there, lowest order first, before it pushes the tempo as stock did. A handler
        | adds to the words; the words are rebuilt the next block, so nothing accumulates. Stock's LFOs read their
        | own words (1..8 of a track) right after, so a handler can move an LFO's knobs too.
        |
        | Registers: from 0x40121014 on, d0-d3, a0, a1 and a4 are written before they are read on every path
        | (perf-modulation.s), and stock's LFO routine is a C function, so handlers use the C convention (d0-d1,
        | a0-a1 free, the rest kept). EMAC: stock's LFO adds into ACC0 without clearing it first and needs MACSR's
        | mode 0x20 (its fade helper checks it), so after the handlers the base sets MACSR to 0x20 and clears the
        | four accumulators. With no handler this is two instructions more than stock and a push.
        | A self-check build (LE_VERIFY) takes the same site for its own compare (perf-modulation.s, le_msv_matrix)
        | and ends there with a jump here.

        .extern ev_params

        .text
        .globl  mw_params_site
        .balign 2
| jsr from 0x40121014; returns with the tempo word pushed above the return address, as stock's push left it.
mw_params_site:
        tst.l   ev_params
        beq.s   9f
        move.l  %a2,-(%sp)
        lea     ev_params,%a2
1:      move.l  (%a2)+,%d0
        beq.s   2f
        movea.l %d0,%a0
        jsr     (%a0)
        bra.s   1b
2:      move.l  #0x20,%macsr
        movclr.l %acc0,%d0
        movclr.l %acc1,%d0
        movclr.l %acc2,%d0
        movclr.l %acc3,%d0
        movea.l (%sp)+,%a2
9:      move.l  PARAMS_TEMPO,%d0
        move.l  (%sp),-(%sp)                    | the return address moves down, the tempo goes above it
        move.l  %d0,4(%sp)
        rts
