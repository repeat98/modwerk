# SPDX-License-Identifier: GPL-3.0-or-later
"""The switchable UAC2 output on one 20-channel source ring.

All layouts use the same aligned tracks, Main and Cue. The package publishes
only complete descriptor profiles. The base latches one while detached.
"""
import hashlib
import struct
import runpy
from types import SimpleNamespace
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE_SHA = 'c1f39d2a21870cb5596c487388c61a1be1b9e35ec6860a9eb305268eca2287a8'


def checked(text, old, new):
    if text.count(old) != 1:
        raise ValueError('Configurable audio seam changed: ' + old[:64])
    return text.replace(old, new)


def configure_source(text):
    # Use the existing per-sample POST_WORD and gain history for either stem
    # layout. The independently timed Main and Cue writes below are shared.
    for marker in ('| d2 = the stem', '    | The gain history', '| ==== TRACKS POST', '    .balign 4\npost_hidx:'):
        old = '.if USB_LAYOUT == LAYOUT_TRACKS_POST\n' + marker
        text = checked(text, old, '.if 1\n' + marker)
    # The twenty-channel producer becomes Modwerk's: each block writes only the pairs the setting routes, in the
    # stream's own layout, and at high speed straight into the ring the packets are sent from (after Bryan T's
    # USB OUT speedup: no copy, transfer descriptors in on-chip SRAM).
    start = text.index('audio_frame_shim_body:\n')
    end = text.index('.endif\n    | ---- EP3, owned by this context alone')
    if text.count('audio_frame_shim_body:\n') != 1 or 'MAIN and CUE, channels 17-20' not in text[start:end]:
        raise ValueError('Configurable audio producer changed.')
    text = text[:start] + PRODUCER + text[end:]
    text = checked(text, '    tstb    usbaudio_alt\n    bnes    .Lproduce', '''    tstb    mwua_off
    beqs    .Loutput_on
    addql   #8,aud_produced
    addql   #8,aud_produced
    bra     .Loutput_idle
.Loutput_on:
    tstb    usbaudio_alt
    bnes    .Lproduce''')
    text = checked(text, '    moveq   #1,%d0\n    moveb   %d0,aud_closed', '.Loutput_idle:\n    moveq   #1,%d0\n    moveb   %d0,aud_closed')
    # Initialize only the transmitted words while OFF, for every width and
    # speed. The first producing block on resume clears the old ring cushion.
    text = checked(text, '    moveal  %a3,%a1\n    movel   %d4,%d3', '''    moveal  %a3,%a1
    tstb    mwua_off
    beq     .Laudio_copy
    bsr     mwua_packet_bytes
    lsrl    #2,%d6
.Lzero_packet:
    clrl    %a1@+
    subql   #1,%d6
    bne     .Lzero_packet
    bra     .Lcopied
.Laudio_copy:
    movel   %d4,%d3''')
    # Full speed copies its 8-byte ring: the stereo sum, or its one pair. At high speed the packet is the ring
    # itself; a run past its end continues in the spill frames after it, copied from its start just now.
    start = text.index('    beqs    .Lcopy_fs\n')
    end = text.index('.Lcopy_fs:\n', start)
    if 'bsr     audio_copy80' not in text[start:end]:
        raise ValueError('Configurable audio packet reader changed.')
    text = text[:start] + '''    beq     .Lcopy_fs
    mvzb    mwua_pairs,%d2
    lsll    #3,%d2                  | bytes a frame
    movel   %d1,%d5
    mulu.l  %d2,%d5
    lea     aud_ring+UNCACHED,%a3
    addal   %d5,%a3                 | a3 = the packet, in the ring
    cmpl    %d0,%d3
    bls     .Lcopied                | n <= frames to the end
    subl    %d0,%d3
    mulu.l  %d2,%d3
    lsrl    #2,%d3                  | longs past the end
    lea     aud_ring+UNCACHED,%a1
    movel   #AUD_FRAMES,%d5
    mulu.l  %d2,%d5
    moveal  %a1,%a2
    addal   %d5,%a2                 | the spill
1:  movel   %a1@+,%a2@+
    subql   #1,%d3
    bne     1b
    bra     .Lcopied
''' + text[end:]
    start = text.index('    movel   %d4,%d6\n', text.index('\n.Lcopied:'))
    end = text.index('6:  | ---- the dTD:', start)
    text = text[:start] + '    bsr mwua_packet_bytes\n' + text[end:]
    # A full-speed sourced pair needs the same delay as the high-speed ring.
    text = checked(text, '    tstb    aud_hs\n    beq     97f', '    tstb aud_hs\n    bne 96f\n    tstb mwua_fs_sum\n    bne 97f\n96:')
    cap = '    movel   #(0x60000000+(PKT_MAX_HS<<16)),%d0'
    text = checked(text, cap, '''    mvzb mwua_pairs,%d0
    moveq #96,%d1
    mulu.l %d1,%d0
    swap %d0
    oril #0x60000000,%d0''')
    # The ring holds frames of the stream's width, reached only through the uncached alias: whole cache lines,
    # so no line it shares with a cached neighbour can be written back over it.
    text = checked(text, '''    MUL_SLOT %d3, %d4
    lea     aud_ring,%a0
    addal   %d3,%a0
    moveq   #SLOT_BYTES/4-1,%d4
''', '''    mvzb    mwua_pairs,%d4
    lsll    #3,%d4
    mulu.l  %d4,%d3
    lea     aud_ring+UNCACHED,%a0
    addal   %d3,%a0
    lsrl    #2,%d4
    subql   #1,%d4
''')
    text = checked(text, '    clrl    %a0@\n    addql   #1,%d0\n    subql   #1,%d1\n    bpls    1b\n    rts\n', '''    clrl    %a0@
    addql   #1,%d0
    subql   #1,%d1
    bpls    1b
    movel   aud_produced,%d0        | every pair starts at this block
    lea     mwua_written,%a0
    moveq   #9,%d1
3:  movel   %d0,%a0@+
    subql   #1,%d1
    bpls    3b
    rts
''')
    text = checked(text, 'aud_ring:          .space AUD_FRAMES*SLOT_BYTES  | 1024 x 20 ch (16 OUT TRACKS, 4 OUT MAIN CUE), 24 in 4 B LE\n',
                   '''    .balign 16
aud_ring:          .space (AUD_FRAMES+AUD_SPILL)*SLOT_BYTES  | frames of the stream's width, then the spill
''')
    text = checked(text, '    oril    #0x80,%d1               | ACTIVE (no IOC: completions buy nothing)\n    movel   %d1,%a0@(4)\n',
                   '''    oril    #0x80,%d1               | ACTIVE (no IOC: completions buy nothing)
    nop                             | the packet's stores reach memory before the token (dTDs in SRAM)
    movel   %d1,%a0@(4)
''')
    text += '''
    .text
mwua_packet_bytes:                 | d4 frames; d6 result, d1 scratch
    movel %d4,%d6
    lsll #3,%d6
    tstb aud_hs
    beqs 1f
    mvzb mwua_pairs,%d1
    mulu.l %d1,%d6
1:  rts
''' + COLUMN
    return text


# The producer (Modwerk). Each frame is written in the stream's own layout: at high speed every routed pair into
# the ring the packets are read from, through the uncached alias; at full speed the stereo sum or the one routed
# pair into the 8-byte ring, which is copied. MAIN and CUE keep their block of lag (packet_readiness).
PRODUCER = '''audio_frame_shim_body:
    mvzb    mwua_post,%d0
    bsr     post_frame
    movel   RB_PREV,%d0
    movel   %d0,%d2
    cmpl    usbaudio_lastbank,%d2
    bnes    .Lbank_ok
    addql   #1,usbaudio_bankdup
.Lbank_ok:
    movel   %d2,usbaudio_lastbank
    lsll    #8,%d0
    lsll    #2,%d0                  | prev * 1024
    addil   #RB_BASE,%d0
    movel   %d0,mwua_bank           | this bank's track 1, frame 0
    movel   PORTSC1,%d0             | the port's speed, as before: re-enumerating at full speed refills its ring
    andil   #0x0c000000,%d0
    cmpil   #0x08000000,%d0
    bne     .Lfs_produce
    lea     aud_ring+UNCACHED,%a3
    mvzb    mwua_pairs,%d7
    lsll    #3,%d7                  | d7 = bytes a frame
    moveq   #0,%d6
.Lhs_pair:
    lea     mwua_routes,%a0
    mvzb    %a0@(0,%d6:l),%d0
    bsr     mwua_column
    addql   #1,%d6
    mvzb    mwua_pairs,%d0
    cmpl    %d0,%d6
    bcs     .Lhs_pair
    bra     .Lproduced
.Lfs_produce:
    tstb    mwua_fs_sum
    bne     .Lfs_sum
    lea     aud_sum,%a3
    moveq   #8,%d7
    moveq   #0,%d6
    mvzb    mwua_fs_pair,%d0
    bsr     mwua_column
    bra     .Lproduced
.Lfs_sum:
    | The eight tracks' stereo sum in 24-bit units, saturated, at the current frame.
    movel   aud_produced,%d4
    movel   %d4,%d0
    addil   #16,%d0
    movel   %d0,mwua_written
    andil   #AUD_FRAMES-1,%d4
    lsll    #3,%d4
    lea     aud_sum,%a3
    addal   %d4,%a3
    moveal  mwua_bank,%a2
    lea     post_gtab,%a4
    moveq   #SUM_SHIFT,%d1
    moveal  #0x7fffff,%a5           | SAT24 bounds
    moveal  #-0x800000,%a6
    moveq   #15,%d6
1:  moveal  %a2,%a0
    moveq   #0,%d5
    moveq   #0,%d3
    moveq   #RB_TRACKS-1,%d7
    tstb    mwua_post
    beq     3f
2:  POST_WORD %a4@, 0
    movel   %d2,%d0
    asrl    %d1,%d0
    addl    %d0,%d5
    POST_WORD %a4@+, 4
    movel   %d2,%d0
    asrl    %d1,%d0
    addl    %d0,%d3
    lea     %a0@(128),%a0
    subql   #1,%d7
    bpl     2b
    bra     4f
3:  movel   %a0@,%d2
    asrl    %d1,%d2
    addl    %d2,%d5
    movel   %a0@(4),%d2
    asrl    %d1,%d2
    addl    %d2,%d3
    lea     %a0@(128),%a0
    subql   #1,%d7
    bpl     3b
4:  movel   %d5,%d2
    SAT24   %d2
    movel   usbaudio_lastsamp,%d0   | srcjump: steps over 800 << 8 in the summed L
    subl    %d2,%d0
    bpls    5f
    negl    %d0
5:  cmpil   #(800<<8),%d0
    bcss    6f
    addql   #1,usbaudio_srcjump
6:  movel   %d2,usbaudio_lastsamp
    movel   %d2,%d0
    lsll    #8,%d0
    byterev %d0
    movel   %d0,%a3@+
    movel   %d3,%d0
    SAT24   %d0
    lsll    #8,%d0
    byterev %d0
    movel   %d0,%a3@+
    lea     %a2@(8),%a2
    subql   #1,%d6
    bpl     1b
.Lproduced:
    movel   aud_produced,%d4
    addil   #16,%d4
    movel   %d4,aud_produced
    bsr     post_emac_leave
'''

COLUMN = '''
| One pair's 16 frames of this block: source d0 (0-7 a track, 8 MAIN, 9 CUE, else silence), pair d6, frame bytes
| d7, ring a3. A track's word is its top 24 bits (PRE, or by its POST gain), little-endian. Keeps d6, d7 and a3.
.set AUD_SPILL, 12
.set SRAM_EP3_DTDS, 0x800079c0      | EP3 IN's four dTDs in on-chip SRAM (the stock OS's static use ends at 0x80007874)
mwua_column:
    movel   aud_produced,%d4        | the block's first frame
    subal   %a4,%a4                 | no gain
    cmpil   #8,%d0
    bcc     .Lcol_bus
    movel   %d0,%d1
    lsll    #7,%d1
    moveal  mwua_bank,%a0
    addal   %d1,%a0                 | track t, frame 0
    tstb    mwua_post
    beq     .Lcol_slot
    lea     post_gtab,%a4
    lsll    #2,%d0
    addal   %d0,%a4                 | its gains, [frame][track]
    bra     .Lcol_slot
.Lcol_bus:
    lea     MAIN_CUE_BASE,%a0
    subil   #16*MAIN_CUE_LAG_BLOCKS,%d4
    cmpil   #9,%d0
    bhi     .Lcol_silence
    bne     .Lcol_slot              | MAIN
    lea     %a0@(MAIN_CUE_CUE_OFF),%a0
    tstb    MASTER_TRACK_ON
    beq     .Lcol_slot
    addil   #16*CUE_MASTER_LAG_BLOCKS,%d4
    bra     .Lcol_slot
.Lcol_silence:
    addil   #16*MAIN_CUE_LAG_BLOCKS,%d4
    subal   %a0,%a0
.Lcol_slot:
    | Frames a moved source skipped (its lag changed) are cleared: no lap-old audio goes out.
    lea     mwua_written,%a1
    movel   %a1@(0,%d6:l:4),%d1
    movel   %d4,%d2
    subl    %d1,%d2
    ble     .Lcol_go
    cmpil   #64,%d2
    bhi     .Lcol_go
    movel   %d6,%d5
    lsll    #3,%d5
.Lcol_clear:
    movel   %d1,%d3
    andil   #AUD_FRAMES-1,%d3
    mulu.l  %d7,%d3
    addl    %d5,%d3
    clrl    %a3@(0,%d3:l)
    clrl    %a3@(4,%d3:l)
    addql   #1,%d1
    subql   #1,%d2
    bne     .Lcol_clear
.Lcol_go:
    movel   %d4,%d1
    addil   #16,%d1
    movel   %d1,%a1@(0,%d6:l:4)
    andil   #AUD_FRAMES-1,%d4       | a block never wraps: 16 divides the ring
    mulu.l  %d7,%d4
    moveal  %a3,%a1
    addal   %d4,%a1
    movel   %d6,%d1
    lsll    #3,%d1
    addal   %d1,%a1                 | a1 = the pair in the block's first frame
    moveq   #15,%d5
    movel   %a0,%d0
    beq     .Lcol_zero
    movel   %a4,%d0
    bne     .Lcol_post
.Lcol_pre:
    movel   %a0@+,%d2
    clrb    %d2
    byterev %d2
    movel   %d2,%a1@
    movel   %a0@+,%d2
    clrb    %d2
    byterev %d2
    movel   %d2,%a1@(4)
    addal   %d7,%a1
    subql   #1,%d5
    bpl     .Lcol_pre
    rts
.Lcol_post:
    POST_WORD %a4@, 0
    clrb    %d2
    byterev %d2
    movel   %d2,%a1@
    POST_WORD %a4@, 4
    clrb    %d2
    byterev %d2
    movel   %d2,%a1@(4)
    lea     %a0@(8),%a0
    lea     %a4@(32),%a4
    addal   %d7,%a1
    subql   #1,%d5
    bpl     .Lcol_post
    rts
.Lcol_zero:
    clrl    %a1@
    clrl    %a1@(4)
    addal   %d7,%a1
    subql   #1,%d5
    bpl     .Lcol_zero
    rts
    .bss
    .balign 4
mwua_bank:    .space 4              | this block's bank, track 1, frame 0
mwua_written: .space 4*10           | per pair: the frame after the last one written
'''


def source(root, module, layout, functions, load, sine_curve, package_hooks, *, usb_input=None):
    path = root / 'sdk/octatrack/modules' / module / 'layouts/usbaudio.s'
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA:
        raise ValueError('Review the licensed multi-layout producer before adapting it.')
    post = load('usb_post', HERE.parent / 'elekloader/usb_post.py')
    text = functions.packet_readiness(functions.audio_source(raw.decode()))
    text = functions.audio_storage_source(text)
    text = checked(text, '    .include "remix.inc"', functions.audio_include(layout) + post.include(sine_curve(post)))
    text = configure_source(text)
    text = package_hooks(text)
    # EP3 IN's transfer descriptors live in on-chip SRAM: no uncached SDRAM access per check or queue.
    text = checked(text, '''    movel   #(aud_dtds+UNCACHED+31),%d0
    andil   #0xffffffe0,%d0
    movel   %d0,mwua_dtds           | the controller keeps bits 31:5 of a dTD pointer
''', '')
    text = checked(text, 'mwua_dtds:  .long 0 ', 'mwua_dtds:  .long SRAM_EP3_DTDS ')
    text = checked(text, 'aud_dtds:          .space NSLOT*32+32               | EP3 IN dTDs, one per queue slot\n', '')
    text = checked(text, '    jsr     audio_frame_shim', '    jsr mwua_begin_frame\n    jsr     audio_frame_shim')
    # Reuse the licensed fixed-clock SET_CUR handler as an ev_usb_control
    # callback. d2 is callee-saved and carries the verified request length.
    start = text.index('.Lctrl_set:\n')
    end = text.index('.Lctrl_stock:\n', start)
    set_cur = text[start:end].replace('jmp     SETIFACE_DONE', 'bra     .Lclock_answered').replace('.Lctrl_stock', '.Lclock_reject')
    set_cur = checked(set_cur, 'movel   #0x00408080,%d0', 'movel   #0x00048080,%d0')
    text = text[:start] + set_cur + '''.Lclock_answered:
    moveq #1,%d0
    bra .Lclock_return
.Lclock_reject:
    moveq #0,%d0
.Lclock_return:
    movel %sp@+,%d2
    rts
''' + text[end:]
    text = checked(text, '    beq     .Lctrl_set', '    beq     .Lctrl_stock')
    text = checked(text, '    movel   EP0_BUF,%d0', '''    movel   EP0OUT_DTD+4,%d0
    andil   #0x7fff0068,%d0         | reject a short or failed clock write
    bne     1f
    movel   EP0_BUF,%d0''')
    text = checked(text, '.Lmwc_class:\n', '''.Lmwc_class:
    cmpil #0x21,%d0
    bne .Lclock_get
    tstb SETUP_WVALH-1
    bne .Lmwc_no
    tstb 0x46c8ce0f
    bne .Lmwc_no
    movel %d2,%sp@-
    mvzb 0x46c8ce0e,%d2
    bra .Lctrl_set
.Lclock_get:
''')
    text = checked(text, 'mwua_bus_end: ', 'mwua_bus_end:\n    clrb uac2_set_pending\n    | ')
    if usb_input:
        text = checked(text, '.set USB_IN, 0\n', '.set USB_IN, 1\n')
        text = usb_input.package_source(text)
    return text


def records(root, module, supported, functions, usb, function_block, descriptor_records, *, usb_input=None):
    descriptors = SimpleNamespace(**runpy.run_path(str(root / 'sdk/octatrack/modules' / module / 'layouts/descriptors.py')))
    keys = [supported[i] for i in (0,1,3,4,0)]
    names = ('mwua_fs','mwua_hs','mwua_other_fs','mwua_other_hs')
    speeds = ((False, False),(True, False),(False, True),(True, True))
    rows = []
    for hs, other in speeds:
        blocks = [function_block(functions, usb, descriptors, key, hs, other) for key in keys]
        if hs:
            # The Outbox profile has four stereo outputs, 12 frames per poll.
            records = [bytearray(r) for r in descriptor_records(blocks[-1])]
            for r in records:
                if r[:3] == bytes([17,0x24,2]): r[8] = 8
                if r[:3] == bytes([16,0x24,1]): r[10] = 8
                if r[:3] == bytes([7,5,0x83]): struct.pack_into('<H',r,4,12*8*4)
            blocks[-1] = b''.join(records)
        rows.append(blocks)
    if usb_input:
        profiles = []
        for (hs, other), output_only in zip(speeds, rows):
            def block(key, name):
                return function_block(functions, usb, descriptors, key, hs, other, audio_input=name)
            blocks = usb_input.descriptor_profiles(keys, output_only, block)
            profiles.append([(3 if hs and i >= len(keys) else 2, value) for i, value in enumerate(blocks)])
        return usb_input.records(names, profiles), max(len(value) for row in profiles for _, value in row)

    length = len(rows[0][0])
    if any(len(b) != length for row in rows for b in row):
        raise ValueError('USB profiles must have equal descriptor lengths.')
    lines = ['.data','.balign 4','mwua_function:', '.long 2,36', f'.short 2,{length}', '.long 0x00080000',
             '.long '+','.join(names), '.short 5', '.global mwua_requested,mwua_active', 'mwua_requested: .byte 0','mwua_active: .byte 0']
    for name, blocks in zip(names, rows):
        lines.append(name+':')
        for block in blocks: lines.append('.byte '+','.join(map(str,block)))
    return '\n'.join(lines)+'\n', length
