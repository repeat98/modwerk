| SPDX-License-Identifier: GPL-3.0-or-later
| Control All Config for Model:Cycles OS 1.13 on Modwerk's base: leave single tracks out of
| Control All.
|
| Holding [TRACK] and turning a knob changes that parameter on all six tracks. The OS does it in
| five places, each a fixed loop over tracks 0..5. Each loop here first asks cac_skip whether
| track t is left out; if so the loop moves on to the next track without touching it. These five
| sites only this module patches; they are declared in build.json.
|
| [TRACK] + [TRIG 1-6] toggles whether track 1-6 follows Control All (ev_key). While [TRACK] is
| held, TRIG 1-6 light for the tracks that follow (ev_key_leds). The gesture counts where the OS
| opens its track selection: [TRACK] held without [FUNC] and without [PATTERN]. The active track
| always follows, so the knob never seems dead. The choice lives in RAM only: after power-on
| every track follows again, as in stock.

        | OS 1.13 routines the loops' skip test calls (C convention: d0-d1/a0-a1 scratch)
        .equ    OS_PROJECT,        0x400cf866   | Project singleton (core: fw_project)
        .equ    OS_PROJECT_TRACKS, 0x4000eb90   | project -> its track selection (fw_project_tracks)
        .equ    OS_ACTIVE_TRACK,   0x40012412   | track selection -> active track 0..5 (fw_selection_active)

        | fw_key_held's logical codes; 3 is PATTERN, as the OS's own track-selection test asks it
        .equ    KEY_FUNC,          1
        .equ    KEY_TRACK,         2
        .equ    KEY_PATTERN,       3

        | Key events (ev_key's ev)
        .equ    EV_CODE,           12           | 2 TRACK, 16..31 TRIG 1..16
        .equ    EV_FLAGS,          16           | bit 0 down, bit 3 repeat, bit 5 long

        .equ    LED_OFF,           1            | fw_led_set states
        .equ    LED_ON,            2

        .section .bss
cac_mask:  .space 1                     | bit t: track t is left out of Control All
cac_held:  .space 1                     | bit t: the press of TRIG t+1 went to this module
cac_dirty: .space 1                     | the LEDs changed: ask for an LED frame
        .balign 2

        .section .run, "ax"

| d0 = track 0..5 -> d0 = 1 if Control All leaves it alone, else 0. Keeps d2-d7/a2-a6.
cac_skip:
        moveq   #0, %d1
        move.b  cac_mask, %d1
        btst    %d0, %d1
        beq.s   1f
        move.l  %d0, -(%sp)
        jsr     OS_PROJECT
        move.l  %d0, -(%sp)
        jsr     OS_PROJECT_TRACKS
        move.l  %d0, (%sp)
        jsr     OS_ACTIVE_TRACK
        addq.l  #4, %sp
        move.l  (%sp)+, %d1
        cmp.l   %d0, %d1
        beq.s   1f                      | the active track always follows
        moveq   #1, %d0
        rts
1:      moveq   #0, %d0
        rts

| Each site replaces the first 6 bytes of its loop body with "jmp cac_loopN". The moved
| instructions run here when the track follows; otherwise the counter steps on, as at the end
| of the stock loop.

| ParameterPageView::controlAll 0x4001d6e4: a turned knob, delta on every track (counter d2).
        .globl  cac_loop1
cac_loop1:
        move.l  %d2, %d0
        bsr.w   cac_skip
        tst.l   %d0
        bne.s   2f
        move.l  (%a2), %a0              | moved from 0x4001d6f8
        move.l  124(%a0), %a3
        jmp     0x4001d6fe
2:      addq.l  #1, %d2
        moveq   #6, %d0
        cmp.l   %d2, %d0
        bne.s   cac_loop1
        jmp     0x4001d754

| ParameterPageView 0x4001d590: one value on every track, e.g. LFO depth (counter d2).
        .globl  cac_loop2
cac_loop2:
        move.l  %d2, %d0
        bsr.w   cac_skip
        tst.l   %d0
        bne.s   2f
        move.l  (%a2), %a0              | moved from 0x4001d5a2
        move.l  %d3, -(%sp)
        move.l  %d2, -(%sp)
        jmp     0x4001d5a8
2:      addq.l  #1, %d2
        moveq   #6, %d0
        cmp.l   %d2, %d0
        bne.s   cac_loop2
        jmp     0x4001d5d8

| ParameterPageView::setLFO 0x4001eaa2: LFO destination on every track (counter a3).
        .globl  cac_loop3
cac_loop3:
        move.l  %a3, %d0
        bsr.w   cac_skip
        tst.l   %d0
        bne.s   2f
        move.l  (%a2), %a0              | moved from 0x4001ebd2
        pea     0x20
        jmp     0x4001ebd8
2:      addq.l  #1, %a3
        moveq   #6, %d0
        cmp.l   %a3, %d0
        bne.s   cac_loop3
        jmp     0x4001ebfe

| 0x4001ac4a: [TRACK] + [PUNCH]/[GATE] toggles it on every track (counter d2).
        .globl  cac_loop4
cac_loop4:
        move.l  %d2, %d0
        bsr.w   cac_skip
        tst.l   %d0
        bne.s   2f
        move.l  %d2, -(%sp)             | moved from 0x4001ac7a
        move.l  %d3, -(%sp)
        jsr     (%a2)
        jmp     0x4001ac80
2:      addq.l  #1, %d2
        moveq   #6, %d0
        cmp.l   %d2, %d0
        bne.s   cac_loop4
        jmp     0x4001ac8a

| MACHINES 0x400a2712: the machine on every track (counter d2, d4 walks 12-byte records).
        .globl  cac_loop5
cac_loop5:
        move.l  %d2, %d0
        bsr.w   cac_skip
        tst.l   %d0
        bne.s   2f
        move.l  %d2, -(%sp)             | moved from 0x400a2798
        move.l  %d5, -(%sp)
        jsr     (%a4)
        jmp     0x400a279e
2:      addq.l  #1, %d2
        add.l   #12, %d4
        moveq   #6, %d0
        cmp.l   %d2, %d0
        bne.s   cac_loop5
        jmp     0x400a27e2

| -> d0 nonzero when [TRACK] is held without [FUNC] and [PATTERN]: where the OS opens its track
| selection. C convention.
cac_track_view:
        pea     KEY_TRACK
        jsr     fw_key_held
        addq.l  #4, %sp
        tst.l   %d0
        beq.s   1f
        pea     KEY_FUNC
        jsr     fw_key_held
        addq.l  #4, %sp
        tst.l   %d0
        bne.s   2f
        pea     KEY_PATTERN
        jsr     fw_key_held
        addq.l  #4, %sp
        tst.l   %d0
        bne.s   2f
        moveq   #1, %d0
        rts
2:      moveq   #0, %d0
1:      rts

| ev_key: int cac_key(void *brain, void *ev); nonzero takes the event.
| TRIG 1-6 toggle a track while the track selection is open. Their releases (and repeats) are
| taken only when the press was, so a key pressed before [TRACK] still gets its release.
        .globl  cac_key
cac_key:
        move.l  %d2, -(%sp)
        move.l  12(%sp), %a0            | ev
        move.l  EV_CODE(%a0), %d2
        moveq   #KEY_TRACK, %d1
        cmp.l   %d1, %d2
        bne.s   1f
        clr.b   cac_held                | [TRACK]: start again
        bra.s   9f
1:      moveq   #16, %d1
        sub.l   %d1, %d2                | TRIG 1..6 -> 0..5
        moveq   #5, %d1
        cmp.l   %d1, %d2
        bhi.s   9f
        move.l  EV_FLAGS(%a0), %d1
        btst    #0, %d1
        beq.s   5f                      | release
        andi.l  #0x28, %d1
        bne.s   6f                      | repeat or long press
        bsr.w   cac_track_view
        tst.l   %d0
        beq.s   9f                      | not in the track selection: stock's
        moveq   #0, %d1
        move.b  cac_mask, %d1
        bchg    %d2, %d1
        move.b  %d1, cac_mask
        moveq   #0, %d1
        move.b  cac_held, %d1
        bset    %d2, %d1
        move.b  %d1, cac_held
        moveq   #1, %d1
        move.b  %d1, cac_dirty
        bra.s   8f
5:      moveq   #0, %d1
        move.b  cac_held, %d1
        bclr    %d2, %d1
        beq.s   9f                      | the press went elsewhere
        move.b  %d1, cac_held
        bra.s   8f
6:      moveq   #0, %d1
        move.b  cac_held, %d1
        btst    %d2, %d1
        beq.s   9f
8:      moveq   #1, %d0
        move.l  (%sp)+, %d2
        rts
9:      moveq   #0, %d0
        move.l  (%sp)+, %d2
        rts

| ev_tick: void cac_tick(void *ctrl). After a toggle, ask for an LED frame.
        .globl  cac_tick
cac_tick:
        tst.b   cac_dirty
        beq.s   1f
        clr.b   cac_dirty
        movea.l 4(%sp), %a0
        moveq   #1, %d0
        move.b  %d0, 0x21(%a0)
1:      rts

| ev_key_leds: void cac_leds(void *mgr). While the track selection is open, TRIG 1-6 light for
| the tracks that follow Control All and stay dark for the others.
        .globl  cac_leds
cac_leds:
        bsr.w   cac_track_view
        tst.l   %d0
        beq.s   9f
        move.l  %d2, -(%sp)
        moveq   #0, %d2
1:      moveq   #0, %d1
        move.b  cac_mask, %d1
        moveq   #LED_ON, %d0
        btst    %d2, %d1
        beq.s   2f
        moveq   #LED_OFF, %d0
2:      move.l  %d0, -(%sp)             | state
        move.l  %d2, %d0
        addq.l  #1, %d0                 | LED n is TRIG n
        move.l  %d0, -(%sp)
        move.l  16(%sp), -(%sp)         | mgr (above the two pushes, the saved d2 and the return)
        jsr     fw_led_set
        lea     12(%sp), %sp
        addq.l  #1, %d2
        moveq   #6, %d0
        cmp.l   %d2, %d0
        bne.s   1b
        move.l  (%sp)+, %d2
9:      rts
