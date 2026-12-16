| SPDX-License-Identifier: MIT
| SPDX-FileCopyrightText: 2026 Hteah
|
| trigmode.s -- TRACK TRIG MODE: each audio track keeps its own CHROMATIC /
| SLOTS / SLICES trig mode, saved with the project.
|
| Hteah's module from Hteah/ot-mods, as octabam carries it at ad1523f2
| (upstream/modules/track-trig-mode/trigmode.s; PR preparation and gate by
| 8thmyth). Modwerk keeps the code and changes only how the project file
| reaches it: the three project-file detours became the base's ev_project_*
| take hooks, the load detour became ev_bank_load / ev_bank_loaded, and the
| SCALE QUANTIZER shim is gone (the takers below only claim what is theirs,
| so a quantizer module after them keeps its own lines).
|
| The trig mode is the long 0x460d16f0 (0 TRACKS, 1 CHROMATIC, 2 SLOTS,
| 3 SLICES, 4 QUICK MUTE, 5 DELAY CONTROL). Stock keeps one for every track
| and saves none. TM_NV holds one byte per audio track: 1..3, or 0 = not
| set yet (the track takes whatever mode is showing); any other value reads
| as 0. TM_NV is battery RAM (CS1, sdk/machines/octatrack/battery-ram.json):
| a power-up restores the project from CS1 without parsing project.work
| (27 Oct 2026, on the MKI: the modes were saved, and gone after a power
| cycle, while they lived in DRAM).
|
| Module-local guarded sites (no base hook covers them):
| tm_up / tm_down (FUNC + UP / DOWN, 0x40051f88 / 0x40051f18, the store of
|          the new mode): a step between CHROMATIC / SLOTS / SLICES is kept
|          for the current track. TRACKS, QUICK MUTE and DELAY CONTROL stay
|          global. A step out of a global mode lands on the track's own mode
|          and writes nothing; a track with none keeps the pick.
| tm_trk   (audio track select 0x40083bf8, after the track is stored): if
|          the mode showing is 1..3 and the new track has one, show it.
|
| Base hooks (runtime.json):
| ev_bank_load / ev_bank_loaded: when the load's bank read called from
|          0x40084d60 (project load and power-up) returns, the current
|          track's own mode is shown (was the detour at 0x40084d66).
| ev_project_write: the claim writes "#TRIG_MODES=dddddddd" among the
|          settings lines and declines, so the next taker or stock writes on.
| ev_project_load: the claim forgets every mode on an applying parse and
|          declines, so a project without the line starts all unset.
| ev_project_line: claims only the "#TRIG_MODES=" line and reads it.
|
| Audio tracks only: every hook is gated on 0x80000012 == 0 (MIDI tracks
| not shown; stock's own test). In MIDI mode 0x80000000 holds the MIDI track.

        .set    TM_NV,     0x100f85e8   | CS1, 8 bytes (battery-ram.json)
        .set    TMODE,     0x460d16f0   | trig mode 0..5
        .set    UI_TRACK,  0x100b14cc   | current track (CS1 mirror of 0x80000000)
        .set    MIDI_MODE, 0x80000012   | nonzero: MIDI tracks shown
        .set    DRAW_MODE, 0x4004581c   | trig-mode label + trig LEDs
        .set    TRK_PREP,  0x40097460   | displaced call in the track select
        .set    TRK_JOIN,  0x40083c40
        .set    UP_JOIN,   0x40051f8e
        .set    DOWN_JOIN, 0x40051f1e
        .set    LOAD_CALLER, 0x40084d66 | return address of the load's bank read
        .set    MLIST,     0x46c7d330   | the mode list: top, offset, cursor, rows, count
        .set    WRITE,     0x400166b8   | (file, buf, len) -> < 0 on error
        .set    LINE_NEXT, 0x40088224   | parser: on to the next line
| A take hook's claim runs inside the base's dispatcher: 28 bytes of saved
| registers and the claim's return address lie between it and the site's
| stack (sdk/machines/octatrack/elekloader/runtime_events.s; verify.py
| checks it).
        .set    TAKE_FRAME, 32

        .text
        .globl  tm_up, tm_down, tm_trk
        .globl  tm_ev_bank_load, tm_ev_bank_loaded
        .globl  tm_take_write, tm_take_load, tm_take_line

| ---- 0x40051f88 / 0x40051f18: FUNC + UP / DOWN stores the new mode ----------
| Displaced: movel %a0@,0x460d16f0. d0/d1/a1 are free here.
tm_up:
        bsr.s   tm_pick
        jmp     UP_JOIN

tm_down:
        bsr.s   tm_pick
        jmp     DOWN_JOIN

tm_pick:
        movel   TMODE,%d1               | the mode before the step
        movel   %a0@,TMODE
        tstl    MIDI_MODE
        bne.w   9f
        movel   TMODE,%d0
        bsr.w   tm_pt                   | the new mode per track?
        bne.w   9f                      | global: not kept
        movel   %d1,%d0
        bsr.w   tm_pt
        beq.s   5f                      | per track to per track: keep it
        moveq   #0,%d1
        moveb   UI_TRACK,%d1
        bsr.w   tm_own
        beq.s   5f                      | out of a global mode, no own mode yet
        movel   %d1,TMODE               | out of a global mode: the track's own
        movel   %d2,%sp@-
        lea     MLIST,%a1
        movel   %a1@,%d0                | top
        cmpl    %d0,%d1
        bge.s   1f
        movel   %d1,%d0                 | above the window: it starts there
1:      movel   %d0,%d2
        addl    %a1@(12),%d2            | top + rows
        cmpl    %d2,%d1
        blt.s   2f
        movel   %d1,%d0
        subl    %a1@(12),%d0
        addql   #1,%d0                  | below it: it ends there
2:      movel   %d0,%a1@
        movel   %d1,%a1@(8)
        subl    %d0,%d1
        movel   %d1,%a1@(4)
        movel   %sp@+,%d2
        rts
5:      movel   TMODE,%d0
        moveq   #0,%d1
        moveb   UI_TRACK,%d1
        lea     TM_NV,%a1
        moveb   %d0,%a1@(0,%d1:l)
9:      rts

| tm_pt: d0 = a mode -> Z set when it is CHROMATIC / SLOTS / SLICES.
tm_pt:
        subql   #1,%d0
        cmpil   #2,%d0
        bhi.s   1f
        cmpl    %d0,%d0                 | Z
        rts
1:      moveq   #1,%d0                  | Z clear
        rts

| tm_own: d1 = track -> d1 = its own mode 1..3, or 0 (Z set). Uses a1.
tm_own:
        lea     TM_NV,%a1
        moveb   %a1@(0,%d1:l),%d1
        andil   #0xff,%d1
        cmpil   #3,%d1
        bls.s   1f
        moveq   #0,%d1                  | not a mode: battery RAM never written
1:      tstl    %d1
        rts

| ---- 0x40083c3a: audio track select, d2 = the new track ---------------------
| Displaced: jsr 0x40097460.
tm_trk:
        jsr     TRK_PREP
        tstl    MIDI_MODE
        bne.s   9f
        movel   TMODE,%d0
        moveq   #1,%d1
        cmpl    %d1,%d0
        blt.s   9f
        moveq   #3,%d1
        cmpl    %d1,%d0
        bgt.s   9f
        movel   %d2,%d1
        bsr     tm_own
        beq.s   9f                      | not set: keep what is showing
        cmpl    %d1,%d0
        beq.s   9f
        movel   %d1,TMODE
        jsr     DRAW_MODE
9:      jmp     TRK_JOIN

| ---- ev_bank_load (mask, caller) / ev_bank_loaded: the load's bank read ------
| Only the read called at 0x40084d60 (a project load and the power-up) counts,
| as the octabam detour after that call did. The screen is redrawn after the
| load, so only the mode is set here. C convention: d0/d1/a0/a1 free.
tm_ev_bank_load:
        lea     tm_caller,%a0
        movel   %sp@(8),%a0@
        rts

tm_ev_bank_loaded:
        lea     tm_caller,%a0
        movel   %a0@,%d0
        clrl    %a0@
        cmpil   #LOAD_CALLER,%d0
        bne.s   9f
        tstl    MIDI_MODE
        bne.s   9f
        moveq   #0,%d1
        moveb   UI_TRACK,%d1
        bsr     tm_own
        beq.s   9f
        movel   %d1,TMODE
9:      moveq   #0,%d0
        rts

| ---- ev_project_write: the writer's settings lines, d3 = the file -----------
| A claim, not an entry: it writes the line and answers 0, so the site goes on
| to the next taker or stock. Keeps d2-d7/a2-a6.
tm_wr_claims:
        lea     tm_text+12,%a0          | after "#TRIG_MODES="
        moveq   #0,%d1
1:      movel   %d1,%sp@-
        bsr     tm_own
        addil   #'0',%d1
        moveb   %d1,%a0@+
        movel   %sp@+,%d1
        addql   #1,%d1
        moveq   #8,%d0
        cmpl    %d0,%d1
        blt.s   1b
        pea     tm_text_end-tm_text
        pea     tm_text
        movel   %d3,%sp@-
        jsr     WRITE                   | an error shows on stock's next write
        lea     %sp@(12),%sp
        moveq   #0,%d0
        rts

| ---- ev_project_load: the parser (file, apply), its frame already made -------
| The site's 1476(sp) is the apply flag. Answers 0: stock or the next taker runs.
tm_ld_claims:
        tstl    %sp@(1476+TAKE_FRAME)
        beq.s   1f
        clrl    TM_NV
        clrl    TM_NV+4
1:      moveq   #0,%d0
        rts

| ---- ev_project_line: a line read; d3 = the line -----------------------------
| The claim takes only "#TRIG_MODES="; any other line goes to the next taker
| or stock.
tm_ln_claims:
        moveal  %d3,%a0
        lea     tm_text,%a1
        moveq   #11,%d1                 | "#TRIG_MODES=" is 12 characters
1:      moveb   %a0@+,%d0
        cmpb    %a1@+,%d0
        bne.s   8f
        subql   #1,%d1
        bge.s   1b
        moveq   #1,%d0
        rts
8:      moveq   #0,%d0
        rts

| The entry, with the site's registers and stack: %sp@(58) nonzero = a checking
| parse (apply nothing). a0/a1 are kept: the stock path below is not read for
| them.
tm_line:
        lea     %sp@(-8),%sp
        moveml  %a0-%a1,%sp@
        moveal  %d3,%a0
        lea     %a0@(12),%a0            | the claim matched "#TRIG_MODES="
        tstl    %sp@(58+8)
        bne.s   7f
        lea     TM_NV,%a1
        moveq   #7,%d1
2:      moveq   #0,%d0
        moveb   %a0@+,%d0
        subil   #'0',%d0
        cmpil   #3,%d0
        bhi.s   7f                      | short or bad line: keep what was read
        moveb   %d0,%a1@+
        subql   #1,%d1
        bge.s   2b
7:      moveml  %sp@,%a0-%a1
        lea     %sp@(8),%sp
        jmp     LINE_NEXT               | a comment either way

| The take records (struct modwerk_take {claims, entry}).
tm_take_write:
        .long   tm_wr_claims, 0
tm_take_load:
        .long   tm_ld_claims, 0
tm_take_line:
        .long   tm_ln_claims, tm_line

        .data
tm_caller:                              | ev_bank_load's caller, until ev_bank_loaded
        .long   0
tm_text:                                | tm_wr_claims writes the digits in place
        .ascii  "#TRIG_MODES=00000000\r\n"
tm_text_end:
