        | SPDX-License-Identifier: GPL-2.0-only
        | lfo-2: the destination list's read and commit, Analog Rytm MKII OS 1.74.
        |
        | LFO 2's page shows stock's LFO ids 64..71, so its DST knob opens stock's
        | destination list (ModDestListView) for id 67. The picker reads the
        | current destination through param_set_read(set, id) just before it
        | builds the list (the call returning to 0x40039cd8), to place the
        | highlight, and YES (or NO, with the value it opened on) writes through
        | param_set_value(set, id, value). Both are gated at their entries: for
        | id 67 the C side answers that read, and anything while the list is open
        | over LFO 2's page (ui.c, lfo2_pick_read and lfo2_pick_set), and passes
        | otherwise, so MIDI, SOUND SETTINGS' own lists and LFO 1 reach stock as
        | before.

        |
        | A turn with a trig held (or a locker up) skips param_apply_delta, where
        | core_params answers, and edits a lock through the page view's vtable +124,
        | view_lock_delta(view, id, delta) at 0x400385f8, shared by every page view.
        | On LFO 2's page ids 64..71 are LFO 2's, whose settings take no locks, so
        | the gate refuses those there (0, stock's answer for an id it cannot
        | lock) instead of letting stock lock LFO 1.

        .equ    ID_LFO_DST, 67
        .equ    ID_LFO_FIRST, 64
        .equ    ID_LFO_LAST, 71
        .equ    PARAM_SET_READ_BODY, 0x400a8e6e
        .equ    KIT_SET_READ_BODY, 0x400a8f04
        .equ    PARAM_SET_VALUE_BODY, 0x400a9074
        .equ    VIEW_LOCK_DELTA_BODY, 0x40038600
        .equ    KNOB_VALUE_BODY, 0x40039610
        .equ    VIEW_GET_VALUE, 84              | page view vtable: page_get_value

        .text

        | Site 0x400a8e66, param_set_read's first 8 bytes.
        | (%sp) the return, 4 the parameter set, 8 the id; the value in d0.
        .align  2
        .globl  lfo2_read_gate
lfo2_read_gate:
        moveq   #ID_LFO_DST,%d0
        cmp.l   8(%sp),%d0
        bne.s   9f
        move.l  (%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     lfo2_pick_read
        addq.l  #8,%sp
        tst.l   %d0
        bmi.s   9f
        rts
9:      lea     -16(%sp),%sp                    | displaced
        movem.l %d2/%a2/%fp,(%sp)               | displaced
        jmp     PARAM_SET_READ_BODY

        | Site 0x400a8efc, the FX track's parameter set's read (its vtable
        | 0x401dcea0, +40) first 8 bytes, the same frame as param_set_read's:
        | the FX track's picker and list read id 67 here instead.
        .align  2
        .globl  lfo2_kit_read_gate
lfo2_kit_read_gate:
        moveq   #ID_LFO_DST,%d0
        cmp.l   8(%sp),%d0
        bne.s   9f
        move.l  (%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     lfo2_pick_read
        addq.l  #8,%sp
        tst.l   %d0
        bmi.s   9f
        rts
9:      lea     -16(%sp),%sp                    | displaced
        movem.l %d2/%a2/%fp,(%sp)               | displaced
        jmp     KIT_SET_READ_BODY

        | Site 0x400a906c, param_set_value's first 8 bytes.
        | (%sp) the return, 4 the parameter set, 8 the id, 12 the value (8.8).
        .align  2
        .globl  lfo2_set_gate
lfo2_set_gate:
        moveq   #ID_LFO_DST,%d0
        cmp.l   8(%sp),%d0
        bne.s   9f
        move.l  12(%sp),-(%sp)
        move.l  8(%sp),-(%sp)
        jsr     lfo2_pick_set
        addq.l  #8,%sp
        tst.l   %d0
        beq.s   9f
        rts
9:      lea     -40(%sp),%sp                    | displaced
        movem.l %d2-%d7/%a2,(%sp)               | displaced
        jmp     PARAM_SET_VALUE_BODY

        | Site 0x400385f8, view_lock_delta's first 8 bytes.
        | (%sp) the return, 4 the view, 8 the id, 12 the delta; d0 whether it locked.
        .align  2
        .globl  lfo2_lock_gate
lfo2_lock_gate:
        move.l  8(%sp),%d0
        moveq   #ID_LFO_FIRST,%d1
        cmp.l   %d1,%d0
        blt.s   9f
        moveq   #ID_LFO_LAST,%d1
        cmp.l   %d1,%d0
        bgt.s   9f
        jsr     lfo2_on_page
        tst.l   %d0
        beq.s   9f
        clr.l   %d0
        rts
9:      lea     -48(%sp),%sp                    | displaced
        movem.l %d2-%d7/%a2-%a3,(%sp)           | displaced
        jmp     VIEW_LOCK_DELTA_BODY

        | Site 0x40039608, the page view's knob value for its draw, knob_value(view,
        | id, &locked, &held): with a trig held or a locker up it answers LFO 1's
        | lock and flags it, which LFO 2's page would draw as its own. There, for
        | ids 64..71, neither flag is set and the value is the page's
        | (view->vt[84](view, id, -1), page_get_value, so core_params' get), as
        | stock answers an unlocked knob.
        .align  2
        .globl  lfo2_knob_gate
lfo2_knob_gate:
        move.l  8(%sp),%d0
        moveq   #ID_LFO_FIRST,%d1
        cmp.l   %d1,%d0
        blt.s   9f
        moveq   #ID_LFO_LAST,%d1
        cmp.l   %d1,%d0
        bgt.s   9f
        jsr     lfo2_on_page
        tst.l   %d0
        beq.s   9f
        move.l  12(%sp),%a0
        clr.b   (%a0)
        move.l  16(%sp),%a0
        clr.b   (%a0)
        move.l  4(%sp),%a0
        move.l  (%a0),%a1
        move.l  VIEW_GET_VALUE(%a1),%a1
        pea     -1.w
        move.l  12(%sp),-(%sp)                  | the id
        move.l  12(%sp),-(%sp)                  | the view
        jsr     (%a1)
        lea     12(%sp),%sp
        rts
9:      lea     -52(%sp),%sp                    | displaced
        movem.l %d2-%d3/%a2-%a5,(%sp)           | displaced
        jmp     KNOB_VALUE_BODY

        | Site 0x400af3cc, in the page reload's copy 0x400af32c(project, track,
        | ids, machine) just after the saved kit's lookup: d0 the saved kit, a3
        | the live kit, d2 the track (0..12), a5 the ids (begin, end). Stock then
        | copies each id's word from the saved kit and applies the sound. On LFO
        | 2's page the ids are the page's 64..71, LFO 1's words: lfo2_page_reload
        | brings LFO 2 back from the saved kit instead, and the copy gets no ids
        | (d5, the end, set to the begin), so LFO 1 stays. The displaced
        | instructions are d5 = the end, a1 = the begin, a4 = the saved kit; the
        | next instruction sets the flags. d0, d1 and a0 are kept.
        .align  2
        .globl  lfo2_reload_gate
lfo2_reload_gate:
        lea     -12(%sp),%sp
        movem.l %d0-%d1/%a0,(%sp)
        move.l  4(%a5),-(%sp)                   | the ids' end
        move.l  (%a5),-(%sp)                    | their begin
        move.l  %d2,-(%sp)                      | the track
        move.l  %d0,-(%sp)                      | the saved kit
        move.l  %a3,-(%sp)                      | the live kit
        jsr     lfo2_page_reload
        lea     20(%sp),%sp
        move.l  4(%a5),%d5                      | displaced
        move.l  (%a5),%a1                       | displaced
        tst.l   %d0
        beq.s   1f
        move.l  %a1,%d5
1:      movem.l (%sp),%d0-%d1/%a0
        lea     12(%sp),%sp
        move.l  %d0,%a4                         | displaced
        rts
