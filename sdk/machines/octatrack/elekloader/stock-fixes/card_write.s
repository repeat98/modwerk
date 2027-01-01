| SPDX-License-Identifier: GPL-3.0-or-later
| No write to the card goes out with bytes missing (OS 1.40C, issue 3287).
|
| Stock's DMA write (0x40014e4c) points eDMA channel 15 at the buffer, resets the ATA controller's queue, starts both
| and sends the command. It never looks at what arrived. If the queue loses one of the first 32-byte bursts, every byte
| after it lands early and the write ends with what lies behind the buffer. Four banks from two MKIIs look like that; no
| unit has been caught doing it, so why a burst would go missing is not known.
|
| What the channel fetched is what the card took plus what is still in the queue:
|     SADDR - buffer  ==  taken + 2 * FIFO_FILL (halfwords)
| Checked twice for each write: before the command (nothing taken yet: a loss is put right by a new setup, the card sees
| none of it) and when it ends (all of it taken: a loss goes through stock's own repeat of the write, 0x40015390).
| When a write ends the controller has often taken a few halfwords more out of the queue than the card did (an MKII,
| 31 December 2026: up to 8 bytes). They are not missing. The queue loads 32 bytes at a time, so at the end only 32
| bytes or more count, and a smaller loss would pass.
| Every wait is bounded: this may run in the card's interrupt. A write that stays short after all tries goes out as on
| stock. Cards without DMA use other routines (0x40014c48) and never come here.
| Stock refuses a write of more than 255 sectors, but a request keeps its count in one byte, so 256 would arrive as 0,
| and a card takes 0 as 256. So does the check at the end. No write of 0 has been seen on a unit.
| Registers: after 0x40014f1c stock loads d1 and d3 anew, reads d0 (the SR) and d2 (kept here), and uses no address
| register; neither caller reads anything but d0 afterwards. When a command ends stock still reads d3 and d4 (kept here)
| and loads d0 anew; its interrupt handler saves d0-d4 and a0-a2 itself, and d5 is saved here.
| The counters at the end are for a test on a unit: symbols.json names them. They are in .data, not .bss, because a
| development base's MEM read (dev.c) ends before .bss.
        .text
        .globl  mw_card_start, mw_card_end

        .equ    SADDR,   0xfc0451e0
        .equ    CITER,   0xfc0451f4
        .equ    BITER,   0xfc0451fc
        .equ    CSR,     0xfc0451fe
        .equ    SERQ,    0xfc044018
        .equ    CERQ,    0xfc044019
        .equ    FILL,    0x90000020
        .equ    CONTROL, 0x90000024
        .equ    COUNT,   0x46c8656c     | the request that is running: its sectors
        .equ    BUFFER,  0x46c8656e     | and its buffer
        .equ    ALARM,   16             | halfwords: stock's level for a new burst
        .equ    LOOKS,   400            | readings before a check gives up
        .equ    SURE,    24             | readings above 0 in a row before a loss is believed
        .equ    BURST,   32             | bytes: the least the queue can lose
        .equ    SETUPS,  8              | new setups for one write
        .equ    REPEATS, 3              | repeats of one write

| Before the command, for 0x40014f16 (movew %sr,%d0; movew #0x2700,%sr). Stack: d2, d3, return, LBA, count, buffer,
| callback.
mw_card_start:
        addq.l  #1,mw_card_writes
        clr.l   -(%sp)
1:      move.l  24(%sp),%d1
        bsr.w   missing
        tst.l   %d0
        beq.s   9f
        bmi.s   8f
        addq.l  #1,mw_card_lost_start
        move.l  %d0,mw_card_last
        addq.l  #1,(%sp)
        moveq   #SETUPS,%d1
        cmp.l   (%sp),%d1
        blt.s   7f
        movea.l 24(%sp),%a0
        bsr.w   new_setup
        bra.s   1b
7:      addq.l  #1,mw_card_gave_up
        bra.s   9f
8:      addq.l  #1,mw_card_unsure
9:      addq.l  #4,%sp
        move.w  %sr,%d0
        move.w  #0x2700,%sr
        jmp     0x40014f1c

| When a command ends, for 0x4001541e (bnew 0x400155f4; braw 0x400155ee): the flags still hold "is it 0xCA".
mw_card_end:
        beq.s   1f
        jmp     0x400155f4
1:      tst.l   %d4                     | an error: stock's own business
        bne.s   9f
        mvz.b   COUNT,%d1
        bne.s   2f
        move.l  #256,%d1                | 0 sectors: the card takes 256
2:      moveq   #9,%d0
        lsl.l   %d0,%d1
        add.l   BUFFER,%d1
        bsr.s   missing
        tst.l   %d0
        bmi.s   8f
        moveq   #BURST,%d1
        cmp.l   %d1,%d0
        blt.s   6f
        addq.l  #1,mw_card_lost_end
        move.l  %d0,mw_card_last
        addq.l  #1,repeats
        moveq   #REPEATS,%d1
        cmp.l   repeats,%d1
        blt.s   7f
        jmp     0x40015390              | stock sends the same write again
7:      addq.l  #1,mw_card_gave_up
        bra.s   9f
6:      lsr.l   #1,%d0                  | all of it went out: note what was left over
        lea     mw_card_left,%a0
        addq.l  #1,(%a0,%d0.l*4)
        bra.s   9f
8:      addq.l  #1,mw_card_unsure
9:      clr.l   repeats
        jmp     0x400155ee

| d1: where the channel would stand with an empty queue. Answers the bytes missing:
| 0 none, over 0 lost, -1 no steady reading. A burst on its way reads as under 0.
missing:
        lea     -16(%sp),%sp
        movem.l %d2-%d5,(%sp)
        lea     SADDR,%a0
        lea     FILL,%a1
        move.l  #LOOKS,%d3
1:      moveq   #SURE,%d4
2:      subq.l  #1,%d3
        bmi.s   7f
        move.l  (%a0),%d0
        mvz.b   (%a1),%d2
        cmp.l   (%a0),%d0
        bne.s   1b
        mvz.b   (%a1),%d5
        cmp.l   %d5,%d2
        bne.s   1b
        moveq   #ALARM,%d5
        cmp.l   %d5,%d2
        blt.s   1b
        sub.l   %d1,%d0
        sub.l   %d2,%d0
        sub.l   %d2,%d0
        beq.s   9f
        bmi.s   1b
        subq.l  #1,%d4
        bne.s   2b
        bra.s   9f
7:      moveq   #-1,%d0
9:      movem.l (%sp),%d2-%d5
        lea     16(%sp),%sp
        rts

| Stock's setup in separate steps, a0: the buffer. The queue is out of its reset, and
| that write has landed, before it may ask for data.
new_setup:
        moveq   #15,%d0
        move.b  %d0,CERQ
        move.l  #1000,%d1
1:      move.w  CSR,%d0
        btst    #6,%d0                  | a burst still running
        beq.s   2f
        subq.l  #1,%d1
        bne.s   1b
2:      move.b  CONTROL,%d0
        moveq   #0x4d,%d1
        and.l   %d1,%d0
        move.b  %d0,CONTROL
        move.b  CONTROL,%d0
        move.l  %a0,SADDR
        moveq   #16,%d1
        move.w  %d1,CITER
        move.w  %d1,BITER
        bset    #7,%d0
        move.b  %d0,CONTROL
        move.b  CONTROL,%d0
        move.b  CONTROL,%d0
        moveq   #0x22,%d1
        or.l    %d1,%d0
        move.b  %d0,CONTROL
        move.b  CONTROL,%d0
        moveq   #15,%d0
        move.b  %d0,SERQ
        rts

        .data
        .balign 4
repeats:            .space 4
mw_card_writes:     .space 4            | writes checked
mw_card_lost_start: .space 4            | losses found before the command
mw_card_lost_end:   .space 4            | losses found at the end
mw_card_gave_up:    .space 4            | writes let through short after all tries
mw_card_unsure:     .space 4            | no steady reading: left as stock
mw_card_last:       .space 4            | bytes missing at the last loss
mw_card_left:       .space 64           | writes that ended with 0, 2, 4 ... 30 bytes left over
