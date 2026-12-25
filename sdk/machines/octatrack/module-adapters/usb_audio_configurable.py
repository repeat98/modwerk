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


def pre_high_speed():
    """Adapt sambanks/octabam #1515 to the configurable 20-word ring.

    a1 is the speed flag. Only the full-speed fallback consumes the stereo
    sums in d5 and d3. At high speed these and d0/d2 are free through MAIN.
    """
    lines = ['    movel   %a1,%d0', '    beq     .Lstems_sum']
    regs = ('%d0', '%d2', '%d3', '%d5')
    for pair in range(4):
        for reg, offset in zip(regs, (0, 4, 128, 132)):
            lines.append(f'    movel   %a0@({256 * pair + offset}),{reg}')
        for op in ('clrb', 'byterev'):
            lines.extend(f'    {op:<8}{reg}' for reg in regs)
        lines.append(f'    moveml  %d0/%d2/%d3/%d5,%a3@({16 * pair})')
    lines += ['    lea     %a3@(64),%a3', '    bra     .Lstems_done', '.Lstems_sum:']
    return '\n'.join(lines) + '\n'


def configure_source(text, *, fast_pre=False):
    # Use the existing per-sample POST_WORD and gain history for either stem
    # layout. The independently timed Main and Cue writes below are shared.
    for marker in ('| d2 = the stem', '    | The gain history', '| ==== TRACKS POST', '    .balign 4\npost_hidx:'):
        old = '.if USB_LAYOUT == LAYOUT_TRACKS_POST\n' + marker
        text = checked(text, old, '.if 1\n' + marker)
    # The gain history's eight-track pass cost every frame of every layout about 2.6 points of the frame interrupt
    # with no stream (owner's MKII, 26 November 2026). It serves the POST tap
    # alone, so it runs only while that is on; turning POST on starts from the history of when it was last on,
    # settled within four frames. mwua_begin_frame sets mwua_post before this shim, so it holds for the frame.
    text = checked(text, '''    moveq   #0,%d0                  | state only, no per-sample table
    bsr     post_frame
    bsr     post_emac_leave
''', '''    tstb    mwua_post
    beqs    .Lpost_gate_idle
    moveq   #0,%d0                  | state only, no per-sample table
    bsr     post_frame
    bsr     post_emac_leave
.Lpost_gate_idle:
''')
    text = checked(text, 'audio_frame_shim_body:\n', '''audio_frame_shim_body:
    tstb    mwua_post
    beqs    .Lpost_gate_body
    moveq   #1,%d0
    bsr     post_frame
    lea     post_gtab,%a0
    movel   %a0,mwua_gain
.Lpost_gate_body:
''')
    start = text.index('    moveq   #RB_TRACKS-1,%d7\n2:  movel   %a0@,%d2')
    end = text.index('    bpl     2b\n', start) + len('    bpl     2b\n')
    loop = text[start:end]
    post = loop.replace('2:  movel   %a0@,%d2', '2:  POST_WORD %a4@, 0').replace('movel   %a0@(4),%d2', 'POST_WORD %a4@+, 4')
    text = text[:start] + '''    tstb    mwua_post
    beq     .Lpre_words
    movel   %a4,%sp@-
    moveal  mwua_gain,%a4
''' + post + '''    movel   %a4,mwua_gain
    moveal  %sp@+,%a4
    bra     .Lstems_done
.Lpre_words:
    | No packet needs a track word (MAIN, MAIN + CUE): the sixteen stores a frame are skipped.
    | mwua_begin_frame decides it once a frame; after a change that starts sending a track without a
    | reconnect (TRACK 8 from MAIN), mwua_tracks_stale sends that track silent for one ring lap, so the
    | packets never carry the ring's track words from before.
    tstb    mwua_no_tracks
    beqs    .Lstems_store
    lea     %a3@(64),%a3            | past the slot's track words, left as they were
    bra     .Lstems_done
.Lstems_store:
''' + (pre_high_speed() if fast_pre else '') + loop + '.Lstems_done:\n' + text[end:]
    # A packet that is one run of consecutive ring words (MAIN, MAIN + CUE, TRACK 8, the sixteen tracks) is
    # copied at high speed as the built-in copies it: mwua_begin_frame sets mwua_run_words (2, 4 or 16) and
    # mwua_run_off, and the packet copy moves those words alone (owner's MKII, 27 November 2026: MAIN + CUE's
    # recording cost 4 points more through the routed C copy; 30 November 2026, Windows: MAIN's 17.9 points
    # of the frame interrupt fell to 6.6 with this and the skipped track stores).
    text = checked(text, '    movel   %d4,aud_produced\n.endif\n', '''    movel   %d4,aud_produced
    tstb    mwua_post
    beqs    .Lpost_gate_done
    bsr post_emac_leave
.Lpost_gate_done:
.endif
''')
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
    # Full speed has room for one pair. Track layouts retain their stereo sum.
    # Buses, T8 and the first Outbox pair come from the aligned source ring.
    text = checked(text, '    beqs    .Lcopy_fs\n', '''    bnes    .Lwide_ring
    tstb    mwua_fs_sum
    bne     .Lcopy_fs
.Lwide_ring:
''')
    text = text.replace('    bsr     audio_copy80', '    bsr     mwua_route')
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
mwua_route:                        | a0 dTD, a3 buffer, a5 wrap, a6 slot
    tstb mwua_tracks_stale         | tracks stored again less than a lap ago: the copy that sends them silent
    bnes 3f
    tstb aud_hs
    beqs 1f
    tstb mwua_direct
    bne audio_copy80
    tstb mwua_run_words
    bne mwua_copy_run
    moveq #0,%d1
    bras 2f
1:  moveq #1,%d1
2:  movel %a0,%sp@-
    movel %d1,%sp@-
    movel %d0,%sp@-
    movel %a2,%sp@-
    movel %a1,%sp@-
    bsr mwua_copy
5:  moveal %sp@,%a1
    movel %sp@(8),%d4
    lea %sp@(16),%sp
    moveal %sp@+,%a0
    bsr mwua_packet_bytes
    addal %d6,%a1
    rts
3:  moveq #0,%d1
    tstb aud_hs
    bnes 4f
    moveq #1,%d1
4:  movel %a0,%sp@-
    movel %d1,%sp@-
    movel %d0,%sp@-
    movel %a2,%sp@-
    movel %a1,%sp@-
    bsr mwua_copy_fresh
    bras 5b
mwua_copy_run:                     | d0 frames from a2 to a1: mwua_run_words words of each slot from byte
    mvzb mwua_run_off,%d1          | mwua_run_off (clobbers d1-d4, as audio_copy16 does at the same call)
    addal %d1,%a2
    tstl %d0
    beqs 9f
    mvzb mwua_run_words,%d1
    subql #4,%d1
    beqs 4f
    bmis 2f
1:  moveml %a2@,%d1-%d4            | the sixteen track words: 64 bytes a frame
    moveml %d1-%d4,%a1@
    moveml %a2@(16),%d1-%d4
    moveml %d1-%d4,%a1@(16)
    moveml %a2@(32),%d1-%d4
    moveml %d1-%d4,%a1@(32)
    moveml %a2@(48),%d1-%d4
    moveml %d1-%d4,%a1@(48)
    lea %a2@(80),%a2
    lea %a1@(64),%a1
    subql #1,%d0
    bnes 1b
    rts
2:  moveml %a2@,%d1-%d2            | one pair: 8 bytes a frame
    moveml %d1-%d2,%a1@
    lea %a2@(80),%a2
    addql #8,%a1
    subql #1,%d0
    bnes 2b
    rts
4:  moveml %a2@,%d1-%d4            | two pairs: 16 bytes a frame
    moveml %d1-%d4,%a1@
    lea %a2@(80),%a2
    lea %a1@(16),%a1
    subql #1,%d0
    bnes 4b
9:  rts
    .bss
    .balign 4
mwua_gain: .space 4
'''
    return text


def source(root, module, layout, functions, load, sine_curve, package_hooks, *, usb_input=None, fast_pre=False):
    path = root / 'sdk/octatrack/modules' / module / 'layouts/usbaudio.s'
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != SOURCE_SHA:
        raise ValueError('Review the licensed multi-layout producer before adapting it.')
    post = load('usb_post', HERE.parent / 'elekloader/usb_post.py')
    text = functions.packet_readiness(functions.audio_source(raw.decode()))
    text = functions.audio_storage_source(text)
    text = checked(text, '    .include "remix.inc"', functions.audio_include(layout) + post.include(sine_curve(post)))
    text = configure_source(text, fast_pre=fast_pre)
    text = package_hooks(text)
    text = checked(text, '    jsr     audio_frame_shim', '    jsr mwua_begin_frame\n    jsr     audio_frame_shim')
    # At rest the hook returns before it saves a register: no stream asked for, none to tear down, the idle
    # bookkeeping done (aud_closed) and no POST gain history to follow. It cost 0.6 points of the frame interrupt
    # every block with no computer streaming (owner's MKII, 30 November 2026). The first block a host asks for
    # takes the whole path, mwua_begin_frame's snapshot first.
    text = checked(text, '''mwua_frame:                         | ev_usb_frame: the producer, which uses every register
    lea     %sp@(-44),%sp
''', '''mwua_frame:                         | ev_usb_frame: the producer, which uses every register
    tstb    usbaudio_alt
    bnes    .Lmwua_frame_work
    tstb    aud_running
    bnes    .Lmwua_frame_work
    tstb    mwua_post
    bnes    .Lmwua_frame_work
    tstb    aud_force
    bnes    .Lmwua_frame_work
    tstb    aud_closed
    beqs    .Lmwua_frame_work
    moveq   #0,%d0                  | at rest
    rts
.Lmwua_frame_work:
    lea     %sp@(-44),%sp
''')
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
        text = output_trim(input_trim(usb_input.package_source(text)))
    return text


def input_trim(text):
    """Absorb the drift between the host's clock and the unit's on the input stream.

    The host sends the input stream as an adaptive endpoint, on its own clock.
    Before each block goes to the DSP, usb_audio_input_trim.c may rewrite it from
    17 or 15 ring frames; the reader then starts one frame later or earlier.
    Its count goes out as a sixteenth long of vendor request 0x56."""
    text = checked(text, '5:  mvzb    usb_inputs,%d4\n', '''5:  movel   %a1,%sp@-
    mvzb    usb_inputs,%d1
    movel   %d1,%sp@-
    movel   %d0,%sp@-               | the fill before this block
    movel   in_consumed,%sp@-
    pea     in_ring
    jsr     mwua_input_trim
    lea     %sp@(16),%sp
    addl    %d0,in_consumed         | 1: a frame absorbed, -1: one repeated
    moveal  %sp@+,%a1
    mvzb    usb_inputs,%d4
''')
    text = checked(text, '    clrb    in_prefill\n', '''    clrb    in_prefill
    moveq   #1,%d1
    moveb   %d1,mwua_trim_fresh     | a new cushion: settle again
''')
    text = checked(text, 'in_partial:   .long 0 ', '''in_partial:   .long 0
    .global mwua_trims
mwua_trims:   .long 0               | drift trims: absorbed << 16 | repeated
    | ''')
    text = checked(text, '    moveq   #14,%d0\n.Linput_counters:', '    moveq   #15,%d0\n.Linput_counters:')
    return checked(text, '    moveal  #SRAM_REPLY,%a0\n    moveq   #60,%d0\n', '    moveal  #SRAM_REPLY,%a0\n    moveq   #64,%d0\n')


def output_trim(text):
    """Send the recording on the host's clock while the host plays into the unit (#2263).

    The input stream is adaptive, on the host's clock. With the recording on the unit's crystal (the rate
    servo), macOS runs both in one I/O cycle and its output buffer slid against what it sent until it sent
    stale buffers: a buzz at its buffer's rate after about three minutes. So while EP3 OUT is up
    (in_running), each packet takes the nominal 11.025 frames a poll and usb_audio_output_trim.c absorbs the
    producer's drift in the ring. With nothing played in, the servo runs as before. The trims go out as a
    sixteenth long of vendor request 0x55."""
    text = checked(text, '''    bnes    .Lsrv_done              | ring, send nominal: the bring-up burst's
''', '''    bnes    .Lsrv_done              | ring, send nominal: the bring-up burst's
    tstb    in_running              | the host plays in: nominal, on its clock
    bnes    .Lsrv_done              | (usb_audio_output_trim.c holds the ring)
''')
    text = checked(text, '''    movel   %d2,usbaudio_lastfill
''', '''    movel   %d2,usbaudio_lastfill
    tstb    in_running
    beqs    .Lmwua_trimmed
    movel   %a0,%sp@-
    movel   %d4,%sp@-               | n
    movel   %d2,%sp@-               | the fill before this packet
    movel   usbaudio_consumed,%sp@-
    pea     aud_ring
    jsr     mwua_output_trim
    lea     %sp@(16),%sp
    moveal  %sp@+,%a0
    addl    %d0,usbaudio_consumed   | 1: a frame absorbed, -1: one repeated
.Lmwua_trimmed:
''')
    text = checked(text, 'aud_produced:      .long 0          | producer frame count\n', '''aud_produced:      .long 0          | producer frame count
    .global mwua_out_trims
mwua_out_trims:    .long 0          | recording drift trims: absorbed << 16 | repeated
''')
    return checked(text, '    lea     usbaudio_consumed,%a0\n    moveq   #60,%d0\n', '    lea     usbaudio_consumed,%a0\n    moveq   #64,%d0\n')


# The imported layouts (layouts/descriptors.py, pinned in sdk/imports/usb-audio-outbox-7b2984c8.json) declare the input
# stream's EP3 OUT asynchronous and mark EP3 IN as its implicit-feedback source. Windows' usbaudio2 supports neither
# (Code 10 with INPUTS on, reported on Windows 10 on 24 November 2026, reproduced on Windows 11 on 25 November).
# From 0.4.1 the package declares EP3 OUT adaptive and leaves EP3 IN a plain asynchronous data endpoint, as with
# INPUTS OFF; usb_audio_input_trim.c absorbs the drift. The upstream file stays exact.
IMPLICIT_FEEDBACK_IN = bytes([7, 5, 0x83, 0x25])
ASYNCHRONOUS_OUT = bytes([7, 5, 0x03, 0x05])


def adaptive_input(block):
    """An input profile's descriptors with EP3 OUT adaptive (0x09) and EP3 IN no longer implicit feedback (0x05).
    At full speed the profile carries no input stream, so neither endpoint is there."""
    marks = block.count(IMPLICIT_FEEDBACK_IN), block.count(ASYNCHRONOUS_OUT)
    if marks == (0, 0):
        return block
    if marks != (1, 1):
        raise ValueError('The input profile no longer has exactly one EP3 IN and one EP3 OUT endpoint descriptor.')
    return block.replace(IMPLICIT_FEEDBACK_IN, bytes([7, 5, 0x83, 0x05])).replace(ASYNCHRONOUS_OUT, bytes([7, 5, 0x03, 0x09]))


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
                return adaptive_input(function_block(functions, usb, descriptors, key, hs, other, audio_input=name))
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
