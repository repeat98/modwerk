| SPDX-License-Identifier: GPL-3.0-or-later
| Modwerk EP2 IN. RX has acknowledged exactly the two bits in its snapshot.
| A later OUT completion stays pending for the next pass through the bounded
| receiver. The vendor poll still owns the displaced instruction.
usbmidi_isr_shim:
    btst    #18,%d0
    beqs    1f
    lea     %sp@(-16),%sp
    moveml  %d1-%d2/%a0-%a1,%sp@
    clrb    usbmidi_tx_busy
    bsr     usbmidi_tx_kick
    moveml  %sp@,%d1-%d2/%a0-%a1
    lea     %sp@(16),%sp
1:  jmp     modwerk_ep0_poll_shim

| A slot has one length byte and up to 255 raw MIDI bytes. Keep a sender's
| message together even if it would just straddle two slots. A longer SysEx
| starts on a fresh slot so each continuation begins on an event boundary.
| At most 15 slots wait. The sixteenth stays stable under the unmasked encoder.
| The existing reset and disk paths clear the queue count at usbmidi_up+4.
.set MW_TX_WAIT, 15
.set MW_TX_STRIDE, 256
.set MW_TX_BYTES, MW_TX_STRIDE-1
.set MW_TX_MASK, (MW_TX_WAIT+1)*MW_TX_STRIDE-1
    .bss
    .balign 4
mw_tx_slots: .space MW_TX_MASK+1
    .text
    .balign 4
    .global usbmidi_up, usbmidi_tx_busy, usbmidi_tx_drops
usbmidi_up:         .byte 0
usbmidi_tx_busy:    .byte 0
mw_tx_head:         .word 0
usbmidi_tx_acc_len: .word 0
    .balign 4
usbmidi_tx_drops:   .long 0

| d0 = length, a0 = sender's bytes. Interrupts serialize both senders.
usbmidi_tx_append:
    tstl    %d0
    ble     .Ltx_return
    lea     %sp@(-8),%sp
    moveml  %d4-%d5,%sp@
    movew   %sr,%d1
    movew   #0x2700,%sr
    tstb    usbmidi_up
    beq     .Ltx_done
    mvzw    usbmidi_tx_acc_len,%d4
    movel   %d4,%d2
    lsll    #8,%d2
    mvzw    mw_tx_head,%d3
    addl    %d3,%d2                | offset just past the last waiting slot
    tstl    %d4
    beqs    .Ltx_reserve
    subil   #MW_TX_STRIDE,%d2
    andil   #MW_TX_MASK,%d2
    lea     mw_tx_slots,%a1
    addal   %d2,%a1
    mvzb    %a1@,%d3
    movel   %d3,%d5
    addl    %d0,%d5
    cmpil   #MW_TX_BYTES,%d5
    bhi     .Ltx_next
    moveb   %d5,%a1@+
    addal   %d3,%a1
    movel   %d0,%d5
    bras    .Ltx_copy
.Ltx_next:
    addil   #MW_TX_STRIDE,%d2
.Ltx_reserve:
    moveq   #MW_TX_WAIT,%d5
    subl    %d4,%d5
    mulu    #MW_TX_BYTES,%d5       | reject the whole send before its first byte
    cmpl    %d5,%d0
    bhis    .Ltx_drop
.Ltx_slot:
    andil   #MW_TX_MASK,%d2
    lea     mw_tx_slots,%a1
    addal   %d2,%a1
    addil   #MW_TX_STRIDE,%d2
    addql   #1,%d4
    movel   %d0,%d5
    cmpil   #MW_TX_BYTES,%d5
    blss    1f
    movel   #MW_TX_BYTES,%d5
1:  moveb   %d5,%a1@+
.Ltx_copy:
    subl    %d5,%d0
2:  moveb   %a0@+,%a1@+
    subql   #1,%d5
    bnes    2b
    tstl    %d0
    bnes    .Ltx_slot
    movew   %d4,usbmidi_tx_acc_len
    moveml  %sp@,%d4-%d5
    lea     %sp@(8),%sp
    movew   %d1,%sr
    bras    usbmidi_tx_kick
.Ltx_drop:
    addql   #1,usbmidi_tx_drops
.Ltx_done:
    moveml  %sp@,%d4-%d5
    lea     %sp@(8),%sp
    movew   %d1,%sr
.Ltx_return:
    rts

| Take one slot on an idle endpoint. A completion starts the next one.
usbmidi_tx_kick:
    movew   %sr,%d1
    movew   #0x2700,%sr
    tstb    usbmidi_tx_busy
    bnes    9f
    mvzw    usbmidi_tx_acc_len,%d0
    beqs    9f
    subql   #1,%d0
    movew   %d0,usbmidi_tx_acc_len
    moveq   #1,%d2
    moveb   %d2,usbmidi_tx_busy
    mvzw    mw_tx_head,%d0
    lea     mw_tx_slots,%a0
    addal   %d0,%a0
    addil   #MW_TX_STRIDE,%d0
    andil   #MW_TX_MASK,%d0
    movew   %d0,mw_tx_head
    mvzb    %a0@+,%d0
    movew   %d1,%sr
    movel   %a0,%sp@-
    movel   %d0,%sp@-
    jsr     ENCODER
    addql   #8,%sp
    rts
9:  movew   %d1,%sr
    rts
