# SPDX-License-Identifier: GPL-3.0-or-later
"""Relocatable CX OSC source variants for FM take/call hooks.

The draft sources stay as the reviewed detour form. Private assembly inputs add
STOP and MIDI-gate call-ABI entries so the package can subscribe to base hooks
69-90 without replaying stock from the package. Mirrors fm_runtime.hook_callbacks.
"""
import dataclasses
import re
from pathlib import Path


def replace_exact(text, old, new, count, name):
    if text.count(old) != count:
        raise ValueError(f'{name}: source contract changed for {old!r}')
    return text.replace(old, new)


def hook_callbacks(text):
    """Private call-ABI entries; the imported source and stock tails stay untouched."""
    # Share the author's release loop. Only the detour replays stock's clear;
    # a call subscriber returns to the base, which clears once after all engines.
    start = text.index('\npo_stop:\n') + 1
    end = text.index('\n| ---- po_kill:', start)
    stop = text[start:end]
    stop = replace_exact(stop, '        lea     -16(%sp),%sp\n',
                         '        bsr     cx_hook_transport_stop\n'
                         '        jmp     0x4000b2ce\n'
                         '        .global cx_hook_transport_stop\n'
                         'cx_hook_transport_stop:\n'
                         '        lea     -16(%sp),%sp\n', 1, 'STOP callback')
    tail = stop.rfind('        jmp     0x4000b2ce')
    stop = stop[:tail] + stop[tail:].replace('        jmp     0x4000b2ce', '        rts', 1)
    text = text[:start] + stop + text[end:]
    # Keep the same register values without a 12-byte run whose only stock
    # source is now the base-owned AMP editor site.
    text = replace_exact(text,
                         'po_ampedit:\n        addi.l  #AMP_P,%d0               | displaced\n'
                         '        movea.l %d0,%a1\n',
                         'po_ampedit:\n        movea.l %d0,%a1\n'
                         '        adda.l  #AMP_P,%a1\n        move.l  %a1,%d0\n',
                         1, 'AMP editor callback')
    text += '\n        .global po_rel, po_octave\n'
    for which, note, mask in (('on', '        mvz.b   (%a3),%d0\n', 'd3'),
                              ('off', '        move.l  %d2,%d0\n', 'd4')):
        label = 'cx_hook_midi_chromatic_' + which + '_gate'
        text += f'''
        .text
        .balign 4
        .global {label}
{label}:
{note}        cmpi.l  #72,%d0
        bcs     1f
        cmpi.l  #96,%d0
        bls     9f
1:      lea     -8(%sp),%sp
        move.l  %d2,(%sp)
        movea.l 12(%sp),%a0
        move.l  %a0,4(%sp)
        moveq   #0,%d1
        btst    #8,%{mask}
        beq     2f
        mvz.b   0x80000000,%d2
        bsr     po_is_synth
        beq     8f
        bset    #8,%d1
        bra     8f
2:      moveq   #7,%d2
3:      btst    %d2,%{mask}
        beq     4f
        bsr     po_is_synth
        beq     4f
        bset    %d2,%d1
4:      subq.l  #1,%d2
        bpl     3b
8:      movea.l 4(%sp),%a0
        or.l    %d1,(%a0)
        move.l  (%sp),%d2
        lea     8(%sp),%sp
9:      rts
'''
    return text


def source_variant(name, text):
    if name == 'poly.s':
        text = hook_callbacks(text)
    return text


def port(module, sdk_root, work):
    """Return an effective manifest with CX OSC call-hook adaptations applied."""
    if module.name != 'cx-osc':
        raise ValueError('CX runtime port requires the cx-osc effective module')
    sdk_root, work = Path(sdk_root), Path(work)
    work.mkdir(parents=True, exist_ok=True)
    units = []
    for unit in module.linked:
        original = sdk_root / unit.source
        source = work / (unit.label + '.s')
        source.write_text(source_variant(original.name, original.read_text()))
        units.append(dataclasses.replace(unit, source=str(source), cave_addr=None, dram=True))
    return dataclasses.replace(module, linked=tuple(units))
