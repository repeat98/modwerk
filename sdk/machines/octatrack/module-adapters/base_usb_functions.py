# SPDX-License-Identifier: GPL-3.0-or-later
"""Private base-owned USB composition, using the existing authored functions.

The vendor function keeps interface 1. MIDI moves to 2/3 and optional audio
to 4/5, with endpoint numbers, class entities and speed-specific packets
unchanged. This is preparation, not hot module or public base admission.
"""
import hashlib
import struct

AUDIO_LAYOUTS = {
    'USB AUDIO OUT TRACKS MAIN CUE': 0,
    'USB AUDIO OUT TRACKS': 1,
    'USB AUDIO OUT MASTER': 2,
    'USB AUDIO OUT MAIN CUE': 3,
    'USB AUDIO OUT MAIN': 4,
    'USB AUDIO OUT TRACKS POST': 5,
}
MIDI_IAD = bytes([8, 11, 1, 2, 1, 0, 0, 0])
# These are the existing USB MIDI manifest's guarded, non-shared sites. The
# base owns ISR, configuration pointers/clamps, reset and the EP0 responder.
MIDI_DETOURS = (
    (0x4001d9ca, 6, '65ff3635f24fa02328d135abf8590188c4ae5f1a399f6747c196a9f1c8b4f2db', 'usbmidi_rx_setcfg_shim'),
    (0x40010bc8, 8, 'ba7573adceae0b4d98e7fca043628b41525f9bf3ec50663e051c89a57a79cb35', 'usbmidi_send_shim'),
    (0x400108b0, 6, '48904c9ab44972c2a8aad8d9544735e58fe9a7e98b8ad8ddbff57f5abc16274b', 'usbmidi_prio_shim'),
    (0x4001daec, 6, 'effa769bdedb0e393f0b05f3920eb7cc91977b77c87f424480b99748334893aa', 'usbmidi_clrfeat_shim'),
)


def records(data):
    """Parse complete authored descriptor records; never repair invalid input."""
    if not isinstance(data, bytes) or len(data) > 4095:
        raise ValueError('USB descriptors must be bounded authored bytes.')
    offset = 0
    while offset < len(data):
        if len(data) - offset < 2 or data[offset] < 2 or data[offset] > len(data) - offset:
            raise ValueError('An authored USB descriptor is incomplete.')
        yield data[offset:offset + data[offset]]
        offset += data[offset]


def configuration(base, descriptors, high_speed, other_speed=False, audio=None, *, audio_input=None):
    """Join MSC/vendor/MIDI and an explicitly chosen audio layout.

    `base` and `descriptors` are trusted modules from the same pinned repository
    snapshot. The caller records source identities and keeps generated output
    private. USB MIDI is always the declared dependency of an audio function.
    """
    if type(high_speed) is not bool or type(other_speed) is not bool or audio is not None and audio not in AUDIO_LAYOUTS:
        raise ValueError('Choose an explicit supported USB output layout and speed.')
    if audio_input is not None and (not audio or audio_input not in descriptors.IN_LAYOUT):
        raise ValueError('USB audio input requires a supported input and output layout.')
    original = descriptors.audio_config(high_speed, other_speed, audio, with_in=audio_input) if audio else descriptors.midi_config(high_speed, other_speed)
    interface_end = 3 if not audio else 6 if high_speed and audio_input else 5
    source = list(records(original))
    native_base = list(records(base.configuration(high_speed, other_speed, False)))
    if (not source or source[0][:2] != bytes([9, 7 if other_speed else 2])
            or struct.unpack_from('<H', source[0], 2)[0] != len(original)
            or source[0][4] != interface_end
            or len(native_base) != 5 or native_base[-1] != bytes([9, 4, 1, 0, 0, 255, 77, 1, 0])
            or source[1:4] != native_base[1:4]):
        raise ValueError('The shared MSC or vendor descriptor contract changed.')
    body = list(source[1:4]) + [native_base[-1]]
    tail = source[4:]
    if audio:
        if tail[0] != MIDI_IAD:
            raise ValueError('The authored MIDI function association changed.')
    else:
        tail.insert(0, MIDI_IAD)
    current = None
    interfaces = set()
    associations = []
    for record in tail:
        value = bytearray(record)
        if value[1] == 11:
            if len(value) != 8 or (value[2], value[3]) not in ((1, 2), (3, interface_end - 3)):
                raise ValueError('An unreviewed USB association was added.')
            value[2] += 1
            associations.append(value[2])
        elif value[1] == 4:
            if len(value) != 9 or value[2] not in range(1, interface_end):
                raise ValueError('An unreviewed USB interface was added.')
            current = value[2]
            interfaces.add(current)
            value[2] += 1
        elif value[1] == 0x24 and current == 1:
            if record != bytes([9, 0x24, 1, 0, 1, 9, 0, 1, 2]):
                raise ValueError('The authored MIDI collection reference changed.')
            value[8] = 3
        body.append(bytes(value))
    if interfaces != set(range(1, interface_end)) or associations != ([2, 4] if audio else [2]):
        raise ValueError('The composed USB functions are incomplete.')
    body = b''.join(body)
    header = bytearray(source[0])
    struct.pack_into('<H', header, 2, 9 + len(body))
    header[4] += 1
    return bytes(header) + body


def audio_source(text):
    """Only interface constants change; the authored audio implementation stays."""
    for name, original, updated in [('UAC2_AC_IFACE', 3, 4), ('UAC2_AS_IFACE', 4, 5)]:
        before = '.set %s,  %d ' % (name, original)
        if text.count(before) != 1:
            raise ValueError('The authored audio interface declaration changed.')
        text = text.replace(before, '.set %s,  %d ' % (name, updated))
    return text



def packet_readiness(text):
    """Fence the 20-channel packet reader behind its delayed MAIN/CUE writes.

    The raw producer counter and card implementation stay unchanged.
    Counter subtraction is modulo 2**32, including a running stream's wrap.
    """
    for declaration in ('.set MAIN_CUE_LAG_BLOCKS, 1', '.set CUE_MASTER_LAG_BLOCKS,  2'):
        if text.count(declaration) != 1:
            raise ValueError('USB profile producer lag changed; review packet and startup bounds.')
    seam = 'audio_cushion_zero:\n'
    if text.count(seam) != 1:
        raise ValueError('USB profile cushion seam changed.')
    packet, cushion = text.split(seam)
    read = '    movel   aud_produced,%d0'
    zero = '    moveq   #AUD_TARGET-1,%d1'
    start = '0:  subil   #AUD_TARGET,%d0'
    if packet.count(read) != 3 or cushion.count(zero) != 1 or cushion.count(start) != 1:
        raise ValueError('USB profile readiness seams changed.')
    packet = packet.replace(read, '    MW_AUDIO_READY')
    # A master CUE write can land up to two blocks ahead of the current
    # cursor. Clear that bounded fresh-start gap as well as the cushion.
    # The HS reader starts one block earlier after applying its watermark.
    cushion = cushion.replace(start, '''0:
.if USB_LAYOUT == LAYOUT_TRACKS_MAIN_CUE
    subil   #AUD_TARGET+16,%d0
.else
    subil   #AUD_TARGET,%d0
.endif''')
    cushion = cushion.replace(zero, '''.if USB_LAYOUT == LAYOUT_TRACKS_MAIN_CUE
    moveq   #AUD_TARGET+16+32-1,%d1
.elseif USB_LAYOUT == LAYOUT_MAIN_CUE
    moveq   #AUD_TARGET+32-1,%d1
.else
    moveq   #AUD_TARGET-1,%d1
.endif''')
    macro = '''
| Packet-side watermark only: MAIN/CUE trail the tracks by one block at HS.
.macro MW_AUDIO_READY
    movel   aud_produced,%d0
.if USB_LAYOUT == LAYOUT_TRACKS_MAIN_CUE
    tstb    aud_hs
    beq     97f
    subil   #16*MAIN_CUE_LAG_BLOCKS,%d0
97:
.endif
.endm
'''
    return macro + packet + seam + cushion


# One ENDPTCOMPLETE read per interrupt (#1284): usbmidi_rx_isr_shim reads it, clears both EP2 bits it saw and keeps
# them in usbmidi_rx_seen; usbmidi_isr_shim takes its EP2 IN bit from there instead of reading the register again. A
# second read could find an EP2 OUT completion that landed after the first, clear it and decode it down the 64-byte
# path, with neither the receiver's room check nor its error check.
MIDI_ONE_READ = (
    '    movel   EPCOMPLETE,%d0\n'
    '    andil   #0x00040004,%d0\n'
    '    beqs    9f\n'
    '    movel   %d0,EPCOMPLETE          | w1c the EP2 bits\n',
    '    movel   usbmidi_rx_seen,%d0     | Modwerk: the EP2 bits usbmidi_rx_isr_shim read and cleared, #1284\n'
    '    andil   #0x00040000,%d0         | only EP2 IN: the receiver took EP2 OUT\n'
    '    beqs    9f\n')
# The transmit queue keeps a burst (#1284): the 256-byte accumulator dropped every message past it while one transfer
# was in flight, so the end of a SysEx dump or a dense run of notes never reached the host. Modwerk's own queue: a ring
# of length-prefixed whole messages, of which each transfer encodes as many as fit in the 256 bytes it always encoded.
MIDI_TX_OLD_START, MIDI_TX_OLD_END = '| ---- TX coalescing queue', '| ---- midi_send entry hook'
MIDI_TX_OLD_SHA256 = '8fd21975732b10f2be245e73aea6ade71c1837670cbc7b044f825c093edc5360'  # the authored queue it replaces
MIDI_TX = r"""| ---- TX queue (Modwerk, base_usb_functions.py; replaces the accumulator) --
| Both senders append complete MIDI messages to a ring of TX_RING bytes, each
| behind its length (two bytes, high first). A kick, whenever EP2 IN is free,
| moves as many whole messages as fit in TX_CAP bytes into snd and encodes them
| as one transfer, as before; the EP2 IN completion kicks again. So a burst
| longer than one transfer waits in the ring instead of losing its end (#1284).
| A message longer than TX_CAP, or one the ring has no room for, is dropped
| whole and counted in usbmidi_tx_drops. usbmidi_tx_acc_len is the ring's bytes
| in use, lengths included: clearing it empties the ring whatever the read
| index holds (usbmidi_rx_bus_end clears it at usbmidi_up + 4).
.set TX_CAP, 256                    | raw MIDI bytes one transfer encodes
.set TX_RING, 4096                  | a power of two
.set TX_MASK, TX_RING-1

| usbmidi_tx_append(len=%d0, buf=%a0): queue one complete message, then
| kick. Masks interrupts around the ring. Trashes %d0-%d3/%a0-%a1.
usbmidi_tx_append:
    tstl    %d0
    bles    9f                      | nothing to queue
    cmpil   #TX_CAP,%d0
    bgts    7f                      | longer than one transfer: drop, count
    movew   %sr,%d2
    movew   #0x2700,%sr
    mvzw    usbmidi_tx_acc_len,%d1  | bytes in use
    movel   %d1,%d3
    addl    %d0,%d3
    addql   #2,%d3                  | in use with this message and its length
    cmpil   #TX_RING,%d3
    bgts    6f                      | no room: drop, count
    movew   %d3,usbmidi_tx_acc_len
    mvzw    usbmidi_tx_head,%d3
    addl    %d3,%d1
    andil   #TX_MASK,%d1            | the write index: head + in use
    lea     usbmidi_tx_acc,%a1
    movel   %d0,%d3
    lsrl    #8,%d3
    moveb   %d3,%a1@(0,%d1:l)       | the length, high byte
    addql   #1,%d1
    andil   #TX_MASK,%d1
    moveb   %d0,%a1@(0,%d1:l)       | low byte
5:  addql   #1,%d1
    andil   #TX_MASK,%d1
    moveb   %a0@+,%d3
    moveb   %d3,%a1@(0,%d1:l)
    subql   #1,%d0
    bnes    5b
    movew   %d2,%sr
    bra     usbmidi_tx_kick
6:  movew   %d2,%sr
7:  addql   #1,usbmidi_tx_drops
9:  rts

| usbmidi_tx_kick: if EP2 IN is free and the ring holds a message, move whole
| messages into snd, TX_CAP bytes at most, and encode snd as one transfer.
| Masks only the move; the encode runs unmasked on the stable snd buffer
| (tx_busy serialises kicks). Trashes %d0-%d2/%a0-%a1, as before.
usbmidi_tx_kick:
    lea     %sp@(-16),%sp
    moveml  %d3-%d6,%sp@
    movew   %sr,%d5
    movew   #0x2700,%sr
    tstb    usbmidi_tx_busy
    bnew    8f
    mvzw    usbmidi_tx_acc_len,%d0  | bytes in use
    tstl    %d0
    beqw    8f                      | nothing queued
    mvzw    usbmidi_tx_head,%d1     | the read index
    lea     usbmidi_tx_acc,%a0
    lea     usbmidi_tx_snd,%a1
    moveq   #0,%d2                  | bytes in snd
1:  mvzb    %a0@(0,%d1:l),%d3
    lsll    #8,%d3
    movel   %d1,%d4
    addql   #1,%d4
    andil   #TX_MASK,%d4
    moveb   %a0@(0,%d4:l),%d3       | d3 = the next message's length
    movel   %d2,%d6
    addl    %d3,%d6
    cmpil   #TX_CAP,%d6
    bgts    5f                      | it goes in the next transfer
    movel   %d6,%d2
    subl    %d3,%d0
    subql   #2,%d0                  | in use without it
2:  addql   #1,%d4
    andil   #TX_MASK,%d4
    moveb   %a0@(0,%d4:l),%d6
    moveb   %d6,%a1@+
    subql   #1,%d3
    bnes    2b
    addql   #1,%d4
    andil   #TX_MASK,%d4
    movel   %d4,%d1                 | the read index past it
    tstl    %d0
    bnes    1b                      | another message
5:  movew   %d1,usbmidi_tx_head
    movew   %d0,usbmidi_tx_acc_len
    moveq   #1,%d6
    moveb   %d6,usbmidi_tx_busy     | claim the transfer (reg -> abs)
    movew   %d2,usbmidi_tx_snd_len  | remember length for the encode
    movew   %d5,%sr                 | encode with interrupts restored
    moveml  %sp@,%d3-%d6
    lea     %sp@(16),%sp
    mvzw    usbmidi_tx_snd_len,%d0
    lea     usbmidi_tx_snd,%a0
    movel   %a0,%sp@-               | buf
    movel   %d0,%sp@-               | len
    jsr     ENCODER
    addql   #8,%sp
    rts
8:  movew   %d5,%sr
    moveml  %sp@,%d3-%d6
    lea     %sp@(16),%sp
    rts

"""
MIDI_TX_DATA = (
    'usbmidi_tx_drops:   .long 0\n'
    'usbmidi_tx_acc:  .space TX_CAP\n'
    'usbmidi_tx_snd:  .space TX_CAP\n'
    '    .balign 2\n',
    'usbmidi_tx_drops:   .long 0\n'
    'usbmidi_tx_head:    .word 0         | Modwerk: the ring\'s read index\n'
    '    .bss                            | the ring and snd hold nothing at a start: not in the image\n'
    '    .balign 4\n'
    'usbmidi_tx_acc:  .space TX_RING\n'
    'usbmidi_tx_snd:  .space TX_CAP\n'
    '    .text\n'
    '    .balign 2\n')


def midi_source(text):
    """The MIDI ISR delegates its stock tail to the base's vendor poll owner, takes the EP2 bits the receiver read, and
    queues with Modwerk's transmit ring (#1284)."""
    before = '    jmp     0x4001e60c'
    if text.count(before) != 1:
        raise ValueError('The authored MIDI ISR continuation changed.')
    text = text.replace(before, '    jmp     modwerk_ep0_poll_shim')
    for old, new in (MIDI_ONE_READ, MIDI_TX_DATA):
        if text.count(old) != 1:
            raise ValueError('The authored MIDI ISR or transmit queue changed.')
        text = text.replace(old, new)
    if text.count(MIDI_TX_OLD_START) != 1 or text.count(MIDI_TX_OLD_END) != 1:
        raise ValueError('The authored MIDI transmit queue changed.')
    start, end = text.index(MIDI_TX_OLD_START), text.index(MIDI_TX_OLD_END)
    if hashlib.sha256(text[start:end].encode()).hexdigest() != MIDI_TX_OLD_SHA256:
        raise ValueError('The authored MIDI transmit queue changed.')
    return text[:start] + MIDI_TX + text[end:]


# The UART0 ISR (0x400106ec) stamps each DIN 0xF8 into CLK_T and the delta into CLK_DT, as the receiver stamps a USB
# one, and both feed one FIFO, framer and clock handler (0x40005a48): with a clock on each the handler reads double the
# tempo, the project saves it, and the sequencer steps on both. mw_usb_clk_stamp is the receiver's last stamp, so a
# CLK_T that differs from it is DIN's. DIN owns the clock while its last tick is younger than the handler's resync gap
# (1,881,600 DTCN0 counts, 167 ms: cmpil at 0x40005a96); a longer gap restarts the handler's ring, so the first USB
# tick taken after DIN stops starts a fresh tempo.
CLOCK_GUARD = '''
| ---- USB clock gives way to DIN clock (Modwerk, base_usb_functions.py) -----
| mw_usb_clock_yields: a2 = the event, at SR 0x2700. Z clear (d0 = 1) when it
| is clock, start, continue, stop or song position and DIN is clocking: the
| event is then dropped and counted. Uses d0-d1.
.set MW_CLOCK_GAP,  1881600         | DTCN0 counts: the clock handler's resync gap
.set MW_CLOCK_SYNC, 0x1d04          | bit (status - 0xF0) for F2, F8, FA, FB, FC
    .global mw_usb_clock_dropped
mw_usb_clock_yields:
    mvzb    %a2@(1),%d1
    subil   #0xf0,%d1
    bcss    9f                      | below 0xF0: not a system message
    movel   #MW_CLOCK_SYNC,%d0
    btst    %d1,%d0
    beqs    9f
    movel   CLK_T,%d0
    cmpl    mw_usb_clk_stamp,%d0
    beqs    9f                      | the last tick stamped was USB's (or none)
    movel   DTCN0,%d1
    subl    %d0,%d1                 | age of DIN's last tick, modulo 2^32
    cmpil   #MW_CLOCK_GAP,%d1
    bcss    8f
    movel   %d0,mw_usb_clk_stamp    | DIN stopped: a DTCN0 wrap must not make its old tick young again
9:  moveq   #0,%d0
    rts
8:  addql   #1,mw_usb_clock_dropped
    moveq   #1,%d0
    rts
    .balign 4
mw_usb_clk_stamp:     .long 0       | DTCN0 at the last 0xF8 the receiver stamped
mw_usb_clock_dropped: .long 0       | USB events dropped while DIN clocked
'''


# USB events and DIN bytes reach one FIFO and one stock framer (0x40092bf4). Its running status, its "second data byte
# pending" flag and the half-received message at its buffer's write index belong to the framer, not to either input. A
# USB event always carries its status byte, so it became the status DIN's later data bytes were read with: a DAW's USB
# program change between a DIN sender's running-status notes turned every later DIN data byte into a program change,
# each one a pattern change. So a USB channel or two- or three-byte system common event (CIN 2, 3, 8-14) is framed on
# its own: DIN's bytes first, then DIN's state saved with interrupts masked (the UART holds any byte that comes), the
# event enqueued and framed, and DIN's state put back, its half-received message at the new write index. Realtime
# bytes never touch the running status. A USB SysEx spans packets and is left as it was. A DIN SysEx the event cuts
# is dropped whole (running status 0), as stock drops it, but its tail can no longer play as notes.
DIN_STATE = '''
| ---- A USB message keeps DIN's running status (Modwerk, base_usb_functions.py) --
.set MW_RS,         0x46100b70      | the framer's running status
.set MW_PEND,       0x46100b74      | nonzero: a three-byte message waits for its second data byte
.set MW_SXLEN,      0x46100b6c      | data bytes of the SysEx being framed
.set MW_WIDX,       0x46100b5c      | the message buffer's write index
.set MW_MSGS,       0x46100b84      | the framer's message buffer
| mw_usb_din_hold: d0 = the event's CIN, at the SR the ISR entered with. For a
| channel or system common event: DIN's bytes framed, interrupts masked, DIN's
| state saved; it returns at SR 0x2700. Else nothing. Uses d0-d1/a0-a1.
mw_usb_din_hold:
    cmpil   #2,%d0
    bcss    9f
    cmpil   #3,%d0
    blss    1f
    cmpil   #8,%d0
    bcss    9f
    cmpil   #14,%d0
    bhis    9f
1:  tstl    FIFO_COUNT
    beqs    2f
    bsr     usbmidi_rx_run_framer
    bras    1b
2:  movew   #0x2700,%sr
3:  tstl    FIFO_COUNT              | a DIN byte from before the mask
    beqs    4f
    bsr     usbmidi_rx_run_framer
    bras    3b
4:  lea     mw_din_saved,%a0
    movel   MW_RS,%d0
    movel   %d0,%a0@
    movel   MW_PEND,%d0
    movel   %d0,%a0@(4)
    movel   MW_WIDX,%d0
    lea     MW_MSGS,%a1
    moveb   %a1@(0,%d0:l),%d1
    moveb   %d1,%a0@(8)
    moveb   %a1@(1,%d0:l),%d1
    moveb   %d1,%a0@(9)
    moveq   #1,%d0
    moveb   %d0,mw_din_held_event
    rts
9:  clrb    mw_din_held_event
    rts

| mw_usb_din_resume: at SR 0x2700, after the event's bytes (or its drop). The
| event framed, then DIN's state back. Uses d0-d1/a0-a1.
mw_usb_din_resume:
    tstb    mw_din_held_event
    beqs    9f
    clrb    mw_din_held_event
1:  tstl    FIFO_COUNT
    beqs    2f
    bsr     usbmidi_rx_run_framer
    bras    1b
2:  lea     mw_din_saved,%a0
    movel   %a0@,%d0
    cmpil   #0xf0,%d0
    bnes    3f
    moveq   #0,%d0                  | a DIN SysEx the event cut: dropped whole
    movel   %d0,MW_SXLEN
3:  movel   %d0,MW_RS
    movel   %a0@(4),%d1
    movel   %d1,MW_PEND
    beqs    9f
    movel   MW_WIDX,%d0             | the half-received message, at the new index
    lea     MW_MSGS,%a1
    moveb   %a0@(8),%d1
    moveb   %d1,%a1@(0,%d0:l)
    moveb   %a0@(9),%d1
    moveb   %d1,%a1@(1,%d0:l)
9:  rts

    .balign 4
mw_din_saved:       .long 0, 0      | running status, pending flag
                    .byte 0, 0      | the half-received message's status and first data byte
mw_din_held_event:  .byte 0
    .balign 2
'''

# Stock's dormant USB MIDI buffers lie inside its USB DISK MODE read buffer (0x4ecb8000): the encoder writes each
# packet at 0x4ecc8000 and the receive dTD lands at 0x4ecc9000, 64 and 68 KB into it. While a computer reads the card,
# a clock or note packet then overwrites the first word of a block it is reading: the card holds the right bytes, the
# computer's copy does not, and a card backup or a copied project is silently damaged. While DISK MODE is open the
# base holds USB MIDI: the sender stays busy (what is queued is dropped at the end, a stale clock is worth nothing),
# EP2 is flushed and the receiver is not primed again. usbmidi_up is left alone: it is what the attach watchdog reads
# as "the host configured the unit". A SET_CONFIGURATION during DISK MODE clears the sender's busy flag, so the next
# tick holds again.
DISK_HOLD = '''
| ---- USB MIDI rests while USB DISK MODE is open (Modwerk, base_usb_functions.py)
| void mw_usb_midi_disk(int open): ep0.c's 60 Hz tick, with DISK MODE's state.
    .global mw_usb_midi_disk, mw_usb_midi_held, mw_usb_midi_disk_holds
mw_usb_midi_disk:
    movel   %sp@(4),%d0
    lea     %sp@(-16),%sp
    moveml  %d2-%d5,%sp@
    movew   %sr,%d4
    tstl    %d0
    beqs    5f
    movew   #0x2700,%sr
    tstb    mw_usb_midi_held
    beqs    1f
    tstb    usbmidi_tx_busy
    bnes    8f                      | held, and not configured again since
1:  moveq   #1,%d0
    moveb   %d0,mw_usb_midi_held
    moveb   %d0,usbmidi_tx_busy     | the sender never starts the encoder
    clrw    usbmidi_up+4            | usbmidi_tx_acc_len (usbmidi_rx_bus_end's offset)
    addql   #1,mw_usb_midi_disk_holds
    movew   %d4,%sr
    bsr     usbmidi_rx_ep2_flush
    bras    9f
5:  tstb    mw_usb_midi_held
    beqs    9f
    movew   #0x2700,%sr
    clrb    mw_usb_midi_held
    tstb    usbmidi_up
    beqs    8f                      | not configured: SET_CONFIGURATION brings EP2 up
    clrw    usbmidi_up+4            | what queued during DISK MODE is stale
    clrb    usbmidi_tx_busy
    mvzb    usbmidi_rx_state,%d0
    beqs    6f
    bsr     usbmidi_rx_prime        | high speed: the 512-byte dTD
    bras    8f
6:  pea     RX_BUF                  | full speed: the firmware's own 64-byte prime
    jsr     EP2_RX_PRIME
    addql   #4,%sp
8:  movew   %d4,%sr
9:  moveml  %sp@,%d2-%d5
    lea     %sp@(16),%sp
    rts
mw_usb_midi_held:       .byte 0
    .balign 4
mw_usb_midi_disk_holds: .long 0     | how often DISK MODE held USB MIDI
'''


# One ENDPTCOMPLETE read per interrupt (#1284, MIDI_ONE_READ above): the receiver's ISR clears both EP2 bits it read, at
# once, and keeps them for usbmidi_isr_shim; its own EP2 OUT clear goes.
RECEIVER_ONE_READ = (
    ('usbmidi_rx_isr_shim:\n    lea     %sp@(-36),%sp\n    moveml  %d1-%d5/%a0-%a3,%sp@\n',
     'usbmidi_rx_isr_shim:\n    lea     %sp@(-36),%sp\n    moveml  %d1-%d5/%a0-%a3,%sp@\n'
     '    clrl    usbmidi_rx_seen         | Modwerk: nothing read yet (#1284)\n'),
    ('    movel   EPCOMPLETE,%d0\n    btst    #2,%d0\n',
     '    movel   EPCOMPLETE,%d0\n'
     '    andil   #EP2_BITS,%d0\n'
     '    beqs    12f\n'
     '    movel   %d0,usbmidi_rx_seen     | for usbmidi_isr_shim: it reads ENDPTCOMPLETE no more\n'
     '    movel   %d0,EPCOMPLETE          | w1c the EP2 bits read, once\n'
     '12: btst    #2,%d0\n'),
    ('2:  moveq   #4,%d1\n    movel   %d1,EPCOMPLETE          | w1c EP2 OUT\n', '2:\n'),
)
RECEIVER_ONE_READ_SITES = tuple(old for old, _ in RECEIVER_ONE_READ)
RECEIVER_SEEN = '''
| ---- One ENDPTCOMPLETE read (Modwerk, base_usb_functions.py, #1284) --------
    .global usbmidi_rx_seen
    .balign 4
usbmidi_rx_seen:  .long 0           | the EP2 bits this interrupt read and cleared
'''


def receiver_source(text):
    """The shared USB MIDI receiver, with USB clock and transport giving way while DIN clocks, a USB message keeping
    DIN's running status, and USB MIDI resting in DISK MODE. The import stays exact."""
    stamp, fits = '    movel   %d1,CLK_T\n', '6:  moveq   #0,%d2\n'
    held, enqueued = '    beqs    5f\n4:  movew   #0x2700,%sr\n', '    blts    7b\n    movew   %d5,%sr\n'
    gate = '    tstb    usbmidi_up\n    beqw    9f\n'
    # The decoder's loop grows past a short branch's reach: its two loop branches become word branches.
    loop_in, loop_back = '    bles    8f\n    movew   %sr,%d5\n', '    bgts    3b\n8:  rts\n'
    if any(text.count(line) != 1 for line in (stamp, fits, held, enqueued, gate, loop_in, loop_back) + RECEIVER_ONE_READ_SITES) \
            or 'mw_usb_' in text or 'usbmidi_rx_seen' in text:
        raise ValueError('The authored USB MIDI receiver changed; review the DIN clock guard, running status and disk hold.')
    for old, new in RECEIVER_ONE_READ:
        text = text.replace(old, new)
    text = text.replace(loop_in, '    blew    8f\n    movew   %sr,%d5\n').replace(loop_back, '    bgtw    3b\n8:  rts\n')
    text = text.replace(stamp, stamp + '    movel   %d1,mw_usb_clk_stamp\n')
    text = text.replace(held, '    beqs    5f\n    bsrw    mw_usb_din_hold\n4:  movew   #0x2700,%sr\n')
    text = text.replace(enqueued, '    blts    7b\n    bsrw    mw_usb_din_resume\n    movew   %d5,%sr\n')
    text = text.replace(gate, gate + '    tstb    mw_usb_midi_held        | DISK MODE: EP2 rests\n    bnew    9f\n')
    return text.replace(fits, '''6:  bsrw    mw_usb_clock_yields
    beqs    10f
    bsrw    mw_usb_din_resume
    movew   %d5,%sr                 | DIN is clocking: drop the event
    bras    5f
10: moveq   #0,%d2
''') + RECEIVER_SEEN + DIN_STATE + DISK_HOLD + CLOCK_GUARD


def audio_include(key):
    if key not in AUDIO_LAYOUTS:
        raise ValueError('Choose an explicit supported USB output layout.')
    return '| base-owned USB output, without an input function\n.set USB_LAYOUT, %d\n.set USB_IN, 0\n' % AUDIO_LAYOUTS[key]


DMA_BLOCK_SHA256 = {
    '0cef06f0a138ebb8026a3bad9a847a0befac64d0da961561f3fe8fe3c5ebf35c',
    '3eaf6de20d102ef734621d904b480d7fbb5efb10d1fed13fc823e892ce0f37e3',  # licensed selected-layout source's trailing alignment
}


def audio_storage_source(text):
    """Move only authored zero rings and EP3 DMA buffers to base-cleared BSS for bounded RAM boot.

    The exact zero-only source blocks are guarded. Initial state and the UAC2
    replies EP0 sends remain in data; no buffer size, layout or initialization changes.
    A fresh native link resolves every ring reference at its new address.
    """
    before, after = '.if SLOT8_LAYOUT\naud_ring:', 'usbaudio_alt:'
    if text.count(before) != 1 or text.count(after) != 1:
        raise ValueError('The authored audio ring allocation changed.')
    start, end = text.index(before), text.index(after)
    if end <= start or hashlib.sha256(text[start:end].encode()).hexdigest() != 'c49848cdec9742ad5f730deb34bf70e609e3578b33bc6dc32f5f7318a4882c73':
        raise ValueError('The authored zero-only audio ring block changed.')
    text = text[:start] + '    .bss\n    .balign 4\n' + text[start:end] + '    .data\n' + text[end:]
    # The EP3 dTDs and packets the controller DMAs: reached only through the uncached alias, which the boot clear
    # also writes, and audio_dtds_clear zeroes the dTDs at every EP3 start and stop. Same size, alignment and order.
    dma = '    .balign 32\naud_dtds:'
    if text.count(dma) != 1 or hashlib.sha256(text[text.index(dma):].encode()).hexdigest() not in DMA_BLOCK_SHA256:
        raise ValueError('The authored zero-only audio DMA block changed.')
    return text.replace(dma, '    .bss\n' + dma)


# The frame interrupt's block, where usbaudio.s's producer sits when USB Audio is linked in (usb_base.py
# AUDIO_DETOURS): `clrl 0x46104d4e`, rejoining at +6. A base that takes a module's USB function owns it instead and
# raises ev_usb_frame there (usb_function.c).
FRAME_DETOUR = (0x4000d9a0, 6, '37a52c3300cbe2e0b5453bac91ed193defe49493058e8a287b2f9a1c47a325b9', 'modwerk_usb_frame_shim')
FRAME_SHIM = '''
| The frame interrupt's block: ev_usb_frame, then the displaced clear.
    .text
    .balign 2
    .global modwerk_usb_frame_shim
modwerk_usb_frame_shim:
    lea     %sp@(-16),%sp
    moveml  %d0-%d1/%a0-%a1,%sp@
    jsr     modwerk_usb_function_frame
    moveml  %sp@,%d0-%d1/%a0-%a1
    lea     %sp@(16),%sp
    clrl    0x46104d4e
    jmp     0x4000d9a6
'''
SLOT = 512  # a configuration with room for the function a module adds behind it (elekloader/usb_function.c)


def header(base, descriptors, audio=None):
    """What usb_function.c knows of the base's own configuration: its bytes and its interfaces."""
    blob = configuration(base, descriptors, True, False, audio)
    return ('#define MODWERK_USB_CFG_BYTES %du\n#define MODWERK_USB_CFG_INTERFACES %du\n' % (len(blob), blob[4]))


def assembly(base, descriptors, audio=None, slots=False):
    """One ISR chain and page-contained tables, including a 259-byte config.

    With `slots`, each configuration sits at the start of a 512-byte slot. Its clamp uses the live length
    for the speed it describes. usb_function.c rewrites the lengths when a function joins, changes or leaves.

    Audio -> bounded MIDI receive -> MIDI transmit -> vendor EP0 poll -> stock.
    Without audio the same chain starts at MIDI receive. Each configuration
    fits wholly in a page; alignment grows with its length rather than using
    the old development base's 256-byte limit.
    """
    blobs = {name: configuration(base, descriptors, high, other, audio)
             for name, high, other in [('modwerk_cfg_fs', False, False),
                                      ('modwerk_cfg_hs', True, False),
                                      ('modwerk_cfg_os_fs', False, True),
                                      ('modwerk_cfg_os_hs', True, True)]}
    lengths = {len(blob) for blob in blobs.values()}
    if len(lengths) != 1:
        raise ValueError('USB configurations must share a single guarded clamp length.')
    # These sites belong to the base once. End MIDI's old session before
    # the audio/stock reset tails; SET_CONFIGURATION also flushes EP2 before
    # its queue heads are rewritten. Neither endpoint may retain old traffic.
    tails = dict(base.AUDIO_TAILS if audio else base.STOCK_TAILS)
    if audio:
        for name in ('reset_tail', 'session_end_tail'):
            tails[name] = 'jsr     usbmidi_rx_bus_end\n    ' + tails[name]
    else:
        tails.update(reset_tail='jmp     usbmidi_rx_reset_shim',
                     session_end_tail='jmp     usbmidi_rx_sessend_shim')
    length = lengths.pop()
    text = base.ASSEMBLY.format(length=length, **tails)
    if slots:
        if length > SLOT:
            raise ValueError('A USB configuration outgrows its slot.')
        constant = '    .set modwerk_cfg_len, %d\n' % length
        if text.count(constant) != 1:
            raise ValueError('The base USB clamp template changed.')
        text = text.replace(constant, '')
        for request, resume, full, high in (
            (1, 0x4001d864, 'fs', 'hs'), (2, 0x4001d8a2, 'hs', 'fs'),
        ):
            before = f"""modwerk_usb_clamp{request}:
    movel   %d2,%d1
    cmpil   #modwerk_cfg_len,%d1
    blss    1f
    movel   #modwerk_cfg_len,%d1
1:  jmp     {resume:#x}
"""
            # Stock reads these same PORTSC speed bits in the continuation
            # and overwrites d0 there. OTHER_SPEED describes the opposite speed.
            after = f"""modwerk_usb_clamp{request}:
    movel   modwerk_cfg_len_{full},%d1
    movel   0xfc0b0184,%d0
    andil   #0x0c000000,%d0
    cmpil   #0x08000000,%d0
    bnes    1f
    movel   modwerk_cfg_len_{high},%d1
1:  cmpl    %d2,%d1
    blss    2f
    movel   %d2,%d1
2:  jmp     {resume:#x}
"""
            if text.count(before) != 1:
                raise ValueError('The base USB clamp template changed.')
            text = text.replace(before, after)
        if not audio:  # code first: the slots and tables follow it
            text += FRAME_SHIM
        for speed in ('fs', 'hs'):
            symbol = 'modwerk_cfg_len_' + speed
            text += f'    .balign 4\n    .global {symbol}\n{symbol}:\n    .long {length}\n'
        text += ('    .global modwerk_cfg_native\nmodwerk_cfg_native:\n    .short %d\n    .byte %d, %d\n'
                 % (length, blobs['modwerk_cfg_fs'][4], int(audio is not None)))
        for name, blob in blobs.items():
            text += '    .balign %d\n    .global %s\n%s:\n    .byte %s\n    .space %d\n' % (
                SLOT, name, name, ', '.join('0x%02x' % byte for byte in blob), SLOT - len(blob))
        blobs = {}
    blobs.update(modwerk_device=base.device(True), modwerk_bos=base.bos(), modwerk_msos20=base.msos20())
    for name, blob in blobs.items():
        alignment = max(64, 1 << (len(blob) - 1).bit_length())
        if alignment > 4096:
            raise ValueError('A USB table would cross its transfer descriptor page.')
        text += '    .balign %d\n    .global %s\n%s:\n    .byte %s\n' % (
            alignment, name, name, ', '.join('0x%02x' % byte for byte in blob))
    return text


def sites(base, image_at, audio=None, slots=False):
    """Guard the original sites once and reject overlapping ownership.

    Returned stock spans are private build inputs, never publication data.
    The receive SET_CONFIGURATION shim selects the bounded high-speed receive
    path; its tail runs the unchanged authored endpoint initialization.
    """
    if audio is not None and audio not in AUDIO_LAYOUTS:
        raise ValueError('Choose an explicit supported USB output layout.')
    out = base.sites(image_at, bool(audio))
    isr = [site for site in out if int(site['addr'], 16) == 0x4001e606]
    if len(isr) != 1 or isr[0]['target'] != ('audio_isr_shim' if audio else 'modwerk_ep0_poll_shim'):
        raise ValueError('The base USB ISR ownership contract changed.')
    if not audio:
        isr[0]['target'] = 'usbmidi_rx_isr_shim'
    for address, length, digest, target in MIDI_DETOURS:
        stock = image_at(address, length)
        if len(stock) != length or hashlib.sha256(stock).hexdigest() != digest:
            raise ValueError('USB MIDI site at %#x is not the guarded native source.' % address)
        out.append(dict(addr=hex(address), stock=stock.hex(), op='jmp', target=target))
    if slots and not audio:
        address, length, digest, target = FRAME_DETOUR
        stock = image_at(address, length)
        if len(stock) != length or hashlib.sha256(stock).hexdigest() != digest:
            raise ValueError('The frame block site at %#x is not the guarded native source.' % address)
        out.append(dict(addr=hex(address), stock=stock.hex(), op='jmp', target=target))
    spans = sorted((int(site['addr'], 16), len(bytes.fromhex(site['stock']))) for site in out)
    if any(address + size > following for (address, size), (following, _) in zip(spans, spans[1:])):
        raise ValueError('USB functions claim overlapping base sites.')
    return out
