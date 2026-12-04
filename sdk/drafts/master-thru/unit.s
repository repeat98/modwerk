| Master Thru -- T8's PLAYBACK page while T8 is the master (OS 1.40C).
|
| Stock's page selector (0x40031e08) picks a track's page descriptor by page
| index. For page 0 (PLAYBACK) it loads the empty descriptor 0x400d2e8a and
| returns it when d2 is set, which it is exactly for track 8 with MASTER TRACK
| on (0x40031e2c..0x40031e44); otherwise it looks the page up by the track's
| machine byte. The detour replaces `move.l #0x400d2e8a,%d0` (0x40031e6a,
| six bytes): for the master it returns this module's page instead, for every
| other track it replays the move and goes on at 0x40031e70 as stock.
|
| The page is stock's THRU PLAYBACK page (0x1ca bytes from 0x400d3308; the
| selector's table points 0x38 bytes into it, at 0x400d3340, and so does what
| this returns), copied from the unit's own OS the first time it is asked for,
| as Amiga copies FLEX's (amiga.c). So INAB, VOL, INCD and VOL look, read and
| edit exactly as on a THRU track. THRU leaves slots 2 and 5 empty ("---");
| this fills them with PAN, a copy of the slot before (VOL: the centred knob,
| -64..+63 as AMP's BAL shows it, start 64), and draws the six knobs without
| stock's link marks. Slot fields as modwerk_page.h has them: name at
| 0x4e + 6s, start at 0x96 + s, then longs at 0xa2, 0xd2 (count), 0x102
| (text), 0x132 (widget), 0x162 (editor) + 4s; one nibble a slot at 0x1c6,
| slot 0 lowest: 0 not drawn, 1 a knob, 3 a knob linked to the one before
| (THRU's own word is 0x00031031).
|
| The AMP page (page 2) has the same master branch at 0x40031e7e. There the
| detour returns stock's AMP page (0x1ca bytes from 0x400d3950) with its top
| row, ATK HOLD REL, copied onto the bottom row too: the top row is the
| envelope of inputs A/B, the bottom row that of C/D (slots 12-17 of T8's
| locks), without link marks. The envelopes run in the DSP engine, on the inputs
| only; stock's AMP stage must leave the master's mix alone with these slots
| set (to be heard on a unit: TESTING.md).
|
| PAN's name ends with '>' and ATK's starts with it, so each row reads on
| from PLAYBACK into AMP: A/B on the top rows, C/D on the bottom ones.
|
| Runs only when stock asks for a page (a key press or a redraw of that
| page), never per frame. Keeps every register but d0, as the selector expects.
        .text
        .global mt_pb, mt_amp, mt_name

        .equ    STOCK_EMPTY, 0x400d2e8a     | stock's empty page for the master
        .equ    THRU_PAGE, 0x400d3308       | stock's THRU PLAYBACK page, 0x38 before its table entry
        .equ    PAGE_BYTES, 0x1ca
        .equ    LINKS, 0x00111111           | six knobs, no link marks
        .equ    BUILT, 0x4d545049           | "MTPI"
        .equ    AMP_PAGE, 0x400d3950        | stock's AMP page, 0x38 before 0x400d3988
        .equ    AMP_LINKS, 0x11111111       | six knobs, no link marks; AMP SETUP's 6-7 as stock
        .equ    MARK, 0x3e                  | '>' after PAN and before ATK
        .equ    AMP_BUILT, 0x4d544150       | "MTAP"

mt_pb:
        tst.l   %d2
        bne.s   1f
        move.l  #STOCK_EMPTY,%d0            | the instruction the detour displaced
        jmp     (0x40031e70).l              | stock: tst.l %d2 (clear), then the machine's page
1:      bsr     mt_build
        move.l  %a0,%d0
        addi.l  #0x38,%d0                   | what the selector's table points at
        jmp     (0x40031ed6).l              | stock's return with d0 = the page

| The AMP page's master branch (0x40031e7e), as mt_pb's.
mt_amp:
        tst.l   %d2
        bne.s   1f
        move.l  #STOCK_EMPTY,%d0            | the instruction the detour displaced
        jmp     (0x40031e84).l
1:      bsr     mt_build_amp
        move.l  %a0,%d0
        addi.l  #0x38,%d0
        jmp     (0x40031ed6).l

| a0 <- the AMP page, built on first use. Keeps every other register.
mt_build_amp:
        lea     -16(%sp),%sp
        movem.l %d1-%d2/%a1-%a2,(%sp)
        lea     mt_amp_page:l,%a0
        move.l  mt_amp_built:l,%d1
        cmpi.l  #AMP_BUILT,%d1
        beq.s   9f
        lea     (AMP_PAGE).l,%a1
        move.l  %a0,%a2
        move.l  #PAGE_BYTES-1,%d1
2:      move.b  (%a1)+,(%a2)+
        subq.l  #1,%d1
        bpl.s   2b
        moveq   #3,%d2                      | slot 3 <- 0, 4 <- 1, 5 <- 2
3:      bsr     mt_copy3
        addq.l  #1,%d2
        moveq   #6,%d1
        cmp.l   %d1,%d2
        bne.s   3b
        lea     0x4e(%a0),%a1               | slot 0's name, then slot 3's: > before ATK
        bsr.s   mt_atk
        lea     0x60(%a0),%a1
        bsr.s   mt_atk
        move.l  #AMP_LINKS,%d1
        bsr     mt_links
        move.l  #AMP_BUILT,%d1
        move.l  %d1,mt_amp_built:l
9:      movem.l (%sp),%d1-%d2/%a1-%a2
        lea     16(%sp),%sp
        rts

| The name at (a1) becomes >ATK. Keeps every register but a1.
mt_atk:
        move.b  #MARK,(%a1)+
        move.b  #'A',(%a1)+
        move.b  #'T',(%a1)+
        move.b  #'K',(%a1)+
        clr.b   (%a1)+
        clr.b   (%a1)
        rts

| Slot d2 becomes a copy of slot d2 - 3, name included. a0 the page.
| Keeps every register.
mt_copy3:
        lea     -12(%sp),%sp
        movem.l %d0-%d1/%a1,(%sp)
        move.l  %d2,%d0                     | name at 0x4e + 6s, from 18 bytes before
        mulu.w  #6,%d0
        lea     0x4e(%a0,%d0.l),%a1
        moveq   #6,%d1
4:      move.b  -18(%a1),(%a1)+
        subq.l  #1,%d1
        bne.s   4b
        lea     0x96(%a0),%a1               | start at 0x96 + s
        adda.l  %d2,%a1
        move.b  -3(%a1),(%a1)
        move.l  %d2,%d0                     | the five longs at 0xa2 + 4s, 0x30 apart
        lsl.l   #2,%d0
        lea     0xa2(%a0),%a1
        adda.l  %d0,%a1
        moveq   #5,%d1
5:      move.b  -12(%a1),(%a1)
        move.b  -11(%a1),1(%a1)
        move.b  -10(%a1),2(%a1)
        move.b  -9(%a1),3(%a1)
        lea     0x30(%a1),%a1
        subq.l  #1,%d1
        bne.s   5b
        movem.l (%sp),%d0-%d1/%a1
        lea     12(%sp),%sp
        rts

| The link nibbles d1 at 0x1c6 (not long-aligned: byte by byte). a0 the page.
mt_links:
        move.b  %d1,0x1c9(%a0)
        lsr.l   #8,%d1
        move.b  %d1,0x1c8(%a0)
        lsr.l   #8,%d1
        move.b  %d1,0x1c7(%a0)
        lsr.l   #8,%d1
        move.b  %d1,0x1c6(%a0)
        rts

| a0 <- the page, built on first use. Keeps every other register.
mt_build:
        lea     -16(%sp),%sp
        movem.l %d1-%d2/%a1-%a2,(%sp)
        lea     mt_page:l,%a0
        move.l  mt_built:l,%d1
        cmpi.l  #BUILT,%d1
        beq.s   9f
        lea     (THRU_PAGE).l,%a1
        move.l  %a0,%a2
        move.l  #PAGE_BYTES-1,%d1
2:      move.b  (%a1)+,(%a2)+
        subq.l  #1,%d1
        bpl.s   2b
        moveq   #2,%d2
        bsr.s   mt_pan
        moveq   #5,%d2
        bsr.s   mt_pan
        move.l  #LINKS,%d1
        bsr     mt_links
        move.l  #BUILT,%d1
        move.l  %d1,mt_built:l
9:      movem.l (%sp),%d1-%d2/%a1-%a2
        lea     16(%sp),%sp
        rts

| Slot d2 becomes PAN: a copy of slot d2 - 1 (VOL) under its own name.
| a0 the page. Keeps every register.
mt_pan:
        lea     -12(%sp),%sp
        movem.l %d0-%d1/%a1,(%sp)
        move.l  %d2,%d0                     | name at 0x4e + 6s
        mulu.w  #6,%d0
        lea     0x4e(%a0,%d0.l),%a1
        move.b  #'P',(%a1)+
        move.b  #'A',(%a1)+
        move.b  #'N',(%a1)+
        move.b  #MARK,(%a1)+
        clr.b   (%a1)+
        clr.b   (%a1)
        lea     0x96(%a0),%a1               | start at 0x96 + s
        adda.l  %d2,%a1
        move.b  -1(%a1),(%a1)
        move.l  %d2,%d0                     | the five longs at 0xa2 + 4s, 0x30 apart
        lsl.l   #2,%d0
        lea     0xa2(%a0),%a1
        adda.l  %d0,%a1
        moveq   #5,%d1
3:      move.b  -4(%a1),(%a1)
        move.b  -3(%a1),1(%a1)
        move.b  -2(%a1),2(%a1)
        move.b  -1(%a1),3(%a1)
        lea     0x30(%a1),%a1
        subq.l  #1,%d1
        bne.s   3b
        movem.l (%sp),%d0-%d1/%a1
        lea     12(%sp),%sp
        rts

        .data
| The master's machine name, where stock writes MASTER (two references,
| manifest.py): this module's master is THRU's as well.
mt_name:
        .asciz  "MASTER+THRU"
        .balign 4

        .bss
        .balign 4
mt_built:
        .space  4
mt_page:
        .space  PAGE_BYTES
        .balign 4
mt_amp_built:
        .space  4
mt_amp_page:
        .space  PAGE_BYTES
        .balign 4
