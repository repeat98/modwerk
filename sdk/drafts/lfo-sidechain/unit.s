| LFO SIDECHAIN -- TRIG values TR1..TR8 on the audio tracks' LFOs: another
| track's trigs start the LFO, one cycle a hit.
|
| Stored TRIG values (the Part's byte, never renumbered: projects carry them):
|   0..7    stock
|   8..15   TR1..TR8
|   16..47  reserved for AU1..AU8 with a sensitivity, 16 + 4 x track + (0..3)
|   above 51 never: stock's mode record for some of them sends the LFO loop's
|   write outside the LFO's own state when the module is gone
|
| The frame builder first sets every audio track's trig flags for the frame
| (0x80004858 + 8 x track), then runs the LFO loop, so a source above or below
| the LFO's own track is read in the frame of its trig. A TR value runs as
| stock's ONE with the source track's flags in place of its own.

        .text
        .global lc_fire, lc_format, lc_in_use

        .equ    TRIG_FLAGS, 0x80004858          | 8 bytes a track
        .equ    TRIG_MASKS, 0x80006284          | a long a mode: which flags start it
        .equ    ONE, 3
        .equ    FIRST, 8
        .equ    COUNT, 8

| 0x4000cf88, 16 bytes, once an LFO a frame. In: a2 the page record, d2 the
| LFO, a4 the track's flags. Out, as stock leaves them at 0x4000cf98: d3 the
| mode, fp its mask, d0 the flags. a0 is free: stock loads it at 0x4000d01e.
lc_fire:
        mvz.b   (0x27,%a2,%d2.l),%d3
        move.l  %a4,%a0
        moveq   #FIRST,%d0
        cmp.l   %d0,%d3
        bcc.s   2f
1:      move.l  #TRIG_MASKS,%fp
        lea     (%fp,%d3.l*4),%fp
        mvz.b   (%a0),%d0
        jmp     (0x4000cf98).l
2:      subq.l  #FIRST,%d3
        cmp.l   %d0,%d3                         | d0 = 8 = COUNT
        bcc.s   3f
        lea     (TRIG_FLAGS).l,%a0
        lsl.l   #3,%d3
        adda.l  %d3,%a0
        moveq   #ONE,%d3
        bra.s   1b
3:      moveq   #0,%d3                          | not a value of this version: FREE
        bra.s   1b

| The TRIG label (0x4003bdd8, both LFO pages): f(char *out, int value) writes
| one line at out and a second at out + 5, empty here. Others replay the two
| displaced instructions.
lc_format:
        move.l  8(%sp),%d0
        subq.l  #FIRST,%d0
        moveq   #COUNT,%d1
        cmp.l   %d1,%d0
        bcc.s   1f                              | unsigned: below 8 and above 15
        move.l  4(%sp),%a0
        move.b  #'T',(%a0)+
        move.b  #'R',(%a0)+
        addi.l  #'1',%d0
        move.b  %d0,(%a0)+
        clr.b   (%a0)+
        clr.b   1(%a0)
        rts
1:      move.l  %a2,-(%sp)
        move.l  8(%sp),%a2
        jmp     (0x4003bdde).l

| ev_in_use: 1 while an audio LFO of the project is on a TR value. The current
| bank's Parts are read at every call; all the banks' Parts, working and saved,
| one a call. It answers 0 only after a whole pass found none.
        .equ    BANK_PTR, 0x46c82456
        .equ    BANKS, 0x400e21e0
        .equ    BANK_BYTES, 0x9b340
        .equ    PART_TRIG, 0x8ed80 + 780        | bank to the long that ends in Part 1's first 3 TRIGs
        .equ    PART_BYTES, 0x18b2
        .equ    PARTS, 128                      | 16 banks x 4 working and 4 saved

lc_in_use:
        move.l  %d2,-(%sp)
        move.l  (BANK_PTR).l,%d0
        beq.s   1f
        move.l  %d0,%a0
        adda.l  #PART_TRIG,%a0
        moveq   #4,%d2
0:      bsr.s   part
        bne.s   3f
        lea     (PART_BYTES-240,%a0),%a0
        subq.l  #1,%d2
        bne.s   0b
1:      move.l  (at).l,%d0
        addq.l  #1,%d0
        andi.l  #PARTS-1,%d0
        move.l  %d0,(at).l
        moveq   #7,%d1
        and.l   %d0,%d1
        move.l  #PART_BYTES,%d2
        muls.l  %d2,%d1
        lsr.l   #3,%d0
        move.l  #BANK_BYTES,%d2
        muls.l  %d2,%d0
        add.l   %d1,%d0
        addi.l  #BANKS+PART_TRIG,%d0
        move.l  %d0,%a0
        bsr.s   part
        bne.s   3f
        move.l  (left).l,%d0
        beq.s   4f                              | a whole pass without one: rest
        subq.l  #1,(left).l
        bra.s   4f                              | d0 is not 0: still in use
3:      move.l  #PARTS,%d0
        move.l  %d0,(left).l
4:      move.l  (%sp)+,%d2
        rts

| a0 that long in a Part (LFO 3's MULT, then the track's three TRIGs): nonzero
| (d0, and the flags) when one of the Part's 24 TRIGs is 8 or more. When none
| is, a0 is left 240 on (8 tracks x 30 bytes).
part:   moveq   #8,%d1
1:      move.l  (%a0),%d0
        andi.l  #0x00f8f8f8,%d0
        bne.s   2f
        lea     30(%a0),%a0
        subq.l  #1,%d1
        bne.s   1b
        moveq   #0,%d0
2:      rts

        .balign 4
at:     .long   0                               | the Part the pass is at
left:   .long   PARTS                           | calls until a whole pass found none
