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
| -64..+63 as AMP's BAL shows it, start 64), and links each pair's three
| knobs with stock's arrows. Slot fields as modwerk_page.h has them: name at
| 0x4e + 6s, start at 0x96 + s, then longs at 0xa2, 0xd2 (count), 0x102
| (text), 0x132 (widget), 0x162 (editor) + 4s; one nibble a slot at 0x1c6,
| slot 0 lowest: 0 not drawn, 1 a knob, 3 a knob linked to the one before
| (THRU's own word is 0x00031031).
|
| Runs only when stock asks for the page (a key press or a redraw of that
| page), never per frame. Keeps every register but d0, as the selector expects.
        .text
        .global mt_pb

        .equ    STOCK_EMPTY, 0x400d2e8a     | stock's empty page for the master
        .equ    THRU_PAGE, 0x400d3308       | stock's THRU PLAYBACK page, 0x38 before its table entry
        .equ    PAGE_BYTES, 0x1ca
        .equ    LINKS, 0x00331331           | INAB > VOL > PAN, INCD > VOL > PAN
        .equ    BUILT, 0x4d545049           | "MTPI"

mt_pb:
        tst.l   %d2
        bne.s   1f
        move.l  #STOCK_EMPTY,%d0            | the instruction the detour displaced
        jmp     (0x40031e70).l              | stock: tst.l %d2 (clear), then the machine's page
1:      bsr.s   mt_build
        move.l  %a0,%d0
        addi.l  #0x38,%d0                   | what the selector's table points at
        jmp     (0x40031ed6).l              | stock's return with d0 = the page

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
        move.l  #LINKS,%d1                  | 0x1c6, not long-aligned: byte by byte
        move.b  %d1,0x1c9(%a0)
        lsr.l   #8,%d1
        move.b  %d1,0x1c8(%a0)
        lsr.l   #8,%d1
        move.b  %d1,0x1c7(%a0)
        lsr.l   #8,%d1
        move.b  %d1,0x1c6(%a0)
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
        clr.b   (%a1)+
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

        .bss
        .balign 4
mt_built:
        .space  4
mt_page:
        .space  PAGE_BYTES
        .balign 4
