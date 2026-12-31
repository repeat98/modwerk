| Master Thru -- the master's AMP page (OS 1.40C): INAB VOL PAN / INCD VOL PAN.
|
| Stock's page selector (0x40031e08) picks a track's page descriptor by page
| index. For page 2 (AMP) it loads the empty descriptor 0x400d2e8a and returns
| it when d2 is set, which it is exactly for track 8 with MASTER TRACK on
| (0x40031e2c..0x40031e44). The detour replaces that `move.l #0x400d2e8a,%d0`
| (0x40031e7e, six bytes): for the master it returns this module's page, for
| every other track it replays the move and goes on at 0x40031e84 as stock.
|
| Why AMP and not PLAYBACK: the master's AMP slots (12-17) reach the DSP every
| frame, with locks, LFOs and scenes applied, as words 0-5 of its parameter
| record, and stock's own AMP stage leaves the master alone with them set
| (TESTING.md). PLAYBACK's never reach the DSP. So the engine (engine.asm)
| reads VOL and PAN there itself. INAB and INCD (slots 0 and 3) never reach the
| DSP, so mt_frame (below) writes them, tagged, into T8's DSP record every frame
| while MASTER TRACK is on (heard switching on an MKI development twin, 16 and 18
| December 2026). The PLAYBACK page stays stock's (empty) for the master.
|
| The page: stock's AMP page (0x1ca bytes from 0x400d3950; the selector's
| table points 0x38 bytes into it), copied from the unit's own OS the first
| time it is asked for, with slots 0-5 taken from stock's THRU PLAYBACK page
| (from 0x400d3308), so INAB, VOL, INCD and VOL look, read and edit exactly as
| on a THRU track. THRU leaves slots 2 and 5 empty ("---"); this fills them
| with PAN, a copy of the slot before (VOL: the centred knob, -64..+63, start
| 64). Six knobs without link marks; AMP SETUP's slots 6-7 as stock. Slot
| fields as modwerk_page.h has them: name at 0x4e + 6s, start at 0x96 + s,
| then longs at 0xa2, 0xd2 (count), 0x102 (text), 0x132 (widget), 0x162
| (editor) + 4s; one nibble a slot at 0x1c6, slot 0 lowest.
|
| The page code runs only when stock asks for a page (a key press or a redraw
| of that page), never per frame; mt_frame is the only per-frame code. Keeps every register but d0, as the selector expects.
        .text
        .global mt_amp

        .equ    STOCK_EMPTY, 0x400d2e8a     | stock's empty page for the master
        .equ    THRU_PAGE, 0x400d3308       | stock's THRU PLAYBACK page, 0x38 before its table entry
        .equ    PAGE_BYTES, 0x1ca
        .equ    AMP_PAGE, 0x400d3950        | stock's AMP page, 0x38 before 0x400d3988
        .equ    AMP_LINKS, 0x11111111       | six knobs, no link marks; AMP SETUP's 6-7 as stock
        .equ    AMP_BUILT, 0x4d544134       | "MTA4": the page with THRU's slots

| The AMP page's master branch (0x40031e7e).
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
        lea     -20(%sp),%sp
        movem.l %d1-%d3/%a1-%a2,(%sp)
        lea     mt_amp_page:l,%a0
        move.l  mt_amp_built:l,%d1
        cmpi.l  #AMP_BUILT,%d1
        beq     9f
        lea     (AMP_PAGE).l,%a1
        move.l  %a0,%a2
        move.l  #PAGE_BYTES-1,%d1
2:      move.b  (%a1)+,(%a2)+
        subq.l  #1,%d1
        bpl.s   2b
        moveq   #0,%d2                      | slots 0-5 from stock's THRU page
3:      bsr     mt_thru
        addq.l  #1,%d2
        moveq   #6,%d1
        cmp.l   %d1,%d2
        bne.s   3b
        moveq   #2,%d2                      | PAN in THRU's empty slots
        bsr     mt_pan
        moveq   #5,%d2
        bsr     mt_pan
        move.l  #AMP_LINKS,%d1
        bsr     mt_links
        move.l  #AMP_BUILT,%d1
        move.l  %d1,mt_amp_built:l
9:      movem.l (%sp),%d1-%d3/%a1-%a2
        lea     20(%sp),%sp
        rts

| Slot d2 becomes stock's THRU PLAYBACK slot d3, name included. a0 the page.
| Keeps every register.
mt_copy:
        lea     -20(%sp),%sp
        movem.l %d0-%d1/%d4/%a1-%a2,(%sp)
        move.l  %d2,%d0                     | name at 0x4e + 6s
        mulu.w  #6,%d0
        lea     0x4e(%a0,%d0.l),%a1
        move.l  %d3,%d4
        mulu.w  #6,%d4
        lea     (THRU_PAGE+0x4e).l,%a2
        adda.l  %d4,%a2
        moveq   #6,%d1
4:      move.b  (%a2)+,(%a1)+
        subq.l  #1,%d1
        bne.s   4b
        lea     0x96(%a0),%a1               | start at 0x96 + s
        adda.l  %d2,%a1
        lea     (THRU_PAGE+0x96).l,%a2
        adda.l  %d3,%a2
        move.b  (%a2),(%a1)
        move.l  %d2,%d0                     | the five longs at 0xa2 + 4s, 0x30 apart
        lsl.l   #2,%d0
        lea     0xa2(%a0),%a1
        adda.l  %d0,%a1
        move.l  %d3,%d4
        lsl.l   #2,%d4
        lea     (THRU_PAGE+0xa2).l,%a2
        adda.l  %d4,%a2
        moveq   #5,%d1
5:      move.b  (%a2),(%a1)
        move.b  1(%a2),1(%a1)
        move.b  2(%a2),2(%a1)
        move.b  3(%a2),3(%a1)
        lea     0x30(%a1),%a1
        lea     0x30(%a2),%a2
        subq.l  #1,%d1
        bne.s   5b
        movem.l (%sp),%d0-%d1/%d4/%a1-%a2
        lea     20(%sp),%sp
        rts

| Slot d2's name becomes the four characters in d3. a0 the page. Keeps every register.
mt_name:
        lea     -8(%sp),%sp
        movem.l %d0/%a1,(%sp)
        move.l  %d2,%d0                     | name at 0x4e + 6s
        mulu.w  #6,%d0
        lea     0x4e(%a0,%d0.l),%a1
        move.l  %d3,%d0                     | big-endian, byte by byte (no rol on ColdFire)
        lsr.l   #8,%d0
        lsr.l   #8,%d0
        lsr.l   #8,%d0
        move.b  %d0,(%a1)+
        move.l  %d3,%d0
        lsr.l   #8,%d0
        lsr.l   #8,%d0
        move.b  %d0,(%a1)+
        move.l  %d3,%d0
        lsr.l   #8,%d0
        move.b  %d0,(%a1)+
        move.b  %d3,(%a1)+
        clr.b   (%a1)+
        clr.b   (%a1)
        movem.l (%sp),%d0/%a1
        lea     8(%sp),%sp
        rts

| Slot d2 becomes stock's THRU PLAYBACK slot d2, name included. a0 the page.
| Keeps every register.
mt_thru:
        lea     -16(%sp),%sp
        movem.l %d0-%d1/%a1-%a2,(%sp)
        move.l  %d2,%d0                     | name at 0x4e + 6s
        mulu.w  #6,%d0
        lea     0x4e(%a0,%d0.l),%a1
        lea     (THRU_PAGE+0x4e).l,%a2
        adda.l  %d0,%a2
        moveq   #6,%d1
4:      move.b  (%a2)+,(%a1)+
        subq.l  #1,%d1
        bne.s   4b
        lea     0x96(%a0),%a1               | start at 0x96 + s
        adda.l  %d2,%a1
        lea     (THRU_PAGE+0x96).l,%a2
        adda.l  %d2,%a2
        move.b  (%a2),(%a1)
        move.l  %d2,%d0                     | the five longs at 0xa2 + 4s, 0x30 apart
        lsl.l   #2,%d0
        lea     0xa2(%a0),%a1
        adda.l  %d0,%a1
        lea     (THRU_PAGE+0xa2).l,%a2
        adda.l  %d0,%a2
        moveq   #5,%d1
5:      move.b  (%a2),(%a1)
        move.b  1(%a2),1(%a1)
        move.b  2(%a2),2(%a1)
        move.b  3(%a2),3(%a1)
        lea     0x30(%a1),%a1
        lea     0x30(%a2),%a2
        subq.l  #1,%d1
        bne.s   5b
        movem.l (%sp),%d0-%d1/%a1-%a2
        lea     16(%sp),%sp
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
mt_amp_built:
        .space  4
mt_amp_page:
        .space  PAGE_BYTES
        .balign 4

| ev_audio_frame_prepare (runtime.json): stock never sends INAB and INCD (AMP
| slots 0 and 3, ATK and REL) to the DSP, so while MASTER TRACK is on this puts
| them, from the current Part's working store, into T8's DSP record of this
| frame (0x80000110 + 512 f + 64*7, f at 0x800000e0), halfword 3, after
| the frame builder has copied the record (0x4000cae8) and before it is sent.
| Halfword 0 is rewritten after this hook (0x4000d4b0); 3 is not. Tagged as
| H << 8 | ~H, H = 0x80 | INAB << 3 | INCD, so the engine never takes stock's
| own value << 8 (value <= 127), left there on any frame this does not write,
| for a route. A value past 4 (stock's REL default) is off.
|
| The write is the base's: it happens only under its write lease (the trust
| row names mt_frame as the entry and this function's one Begin and one End
| call as the continuations, machine_lease_policy.py). With MASTER TRACK off
| it asks for none. A refused Begin skips the write, so that frame carries
| stock's own halfword and the engine leaves both pairs off. A failed End
| has the base cancel the controller; this only returns. The lease, 32 bytes,
| lies in this frame above Begin's and End's arguments, as the base checks.
| C convention: d0-d1/a0-a1 only (Begin and End keep the rest).
        .text
        .global mt_frame
        .type   mt_frame, @function
        .equ    MASTER_ON, 0x80000034
        .equ    CUR_PART, 0x80000003
        .equ    DBPTR, 0x46c82456
        .equ    AMP_T8, 0x8ed80 + 0x1c8             | T8's AMP slots in a Part's working store
        .equ    FRAME_F, 0x800000e0
        .equ    MASTER_THRU, 16                     | its feature (dsp-sites.json): the lease's
mt_frame:
        tst.b   MASTER_ON
        beq.w   9f                          | no write, no lease
        lea     0x80000110+0x1c0,%a0        | ot_envelope_tempo (mt_env): the base puts each track's envelope
        lea     mt_env_words,%a1            | tempo in halfword 1 while the records are sent, but on the master
        move.w  2(%a0),%d0                  | that halfword is the A/B pair's VOL, which the engine reads.
        ori.l   #1,%d0                      | Give it back as T8's word in both halves (0 would mean the
        move.w  %d0,14(%a1)                 | tempo; bit 0 is below the engine's rounding)
        move.w  0x200+2(%a0),%d0
        ori.l   #1,%d0
        move.w  %d0,16+14(%a1)
        lea     -32(%sp),%sp                | the lease
        pea     (%sp)
        pea     MASTER_THRU.w
        pea     mt_frame:l
        jsr     modwerk_controller_write_begin
        lea     12(%sp),%sp
        cmpi.l  #1,%d0
        bne.w   8f                          | refused: no write
        movea.l DBPTR,%a0
        moveq   #0,%d0
        move.b  CUR_PART,%d0
        mulu.w  #0x18b2,%d0
        adda.l  %d0,%a0
        adda.l  #AMP_T8,%a0
        move.l  FRAME_F,%d0
        moveq   #9,%d1
        lsl.l   %d1,%d0
        movea.l %d0,%a1
        adda.l  #0x80000110+0x1c0,%a1
        mvz.b   (%a0),%d0                   | INAB
        moveq   #4,%d1
        cmp.l   %d1,%d0
        bls.s   1f
        moveq   #0,%d0
1:      lsl.l   #3,%d0
        mvz.b   3(%a0),%d1                  | INCD
        cmpi.l  #4,%d1
        bls.s   2f
        moveq   #0,%d1
2:      or.l    %d1,%d0
        ori.l   #0x80,%d0                   | H = 0x80 | INAB << 3 | INCD
        move.l  %d0,%d1
        not.l   %d1
        andi.l  #0xff,%d1                   | ~H
        lsl.l   #8,%d0
        or.l    %d1,%d0
        move.w  %d0,6(%a1)                  | halfword 3: H << 8 | ~H. Stock's copy of slot 3 is
                                            | value << 8 with value <= 127: never bit 15, low byte 0
        pea     (%sp)
        jsr     modwerk_controller_write_end
        addq.l  #4,%sp
8:      lea     32(%sp),%sp
9:      rts
        .size   mt_frame, . - mt_frame

| ot_envelope_tempo's record (runtime.json): a pointer to [2][8] halfwords, a half of the track records, a track.
| Only T8's are written (mt_frame); the base clears each pair once it has sent it.
        .data
        .balign 4
        .global mt_env
        .type   mt_env, @object
        .size   mt_env, 4
mt_env:
        .long   mt_env_words
        .bss
        .balign 4
mt_env_words:
        .space  32
