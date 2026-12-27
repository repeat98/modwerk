# SPDX-License-Identifier: GPL-3.0-or-later
"""Relocatable FM Synth source variants for the runtime machine owner.

The imported files stay unchanged. Private assembly inputs replace fixed
page/mailbox/accessor and renderer-helper references; the composed variant also
adapts STOP and MIDI gates to call hooks. TableGrow and stock-site declarations
are deliberately retained for the package builder.
Nothing here emits a package or changes the published inventory.
"""
import dataclasses
import re
from pathlib import Path


def replace_exact(text, old, new, count, name):
    if text.count(old) != count:
        raise ValueError(f'{name}: source contract changed for {old!r}')
    return text.replace(old, new)


def source_variant(name, text, *, composition=False):
    """Guarded changes to private inputs; composed call hooks can add code."""
    if name == 'poly.s':
        text = replace_exact(text, '.set    KEYS_AT, 0x400d2cb0',
                             '.set    KEYS_AT, qz_pkey', 1, name)
        text = replace_exact(text, '.set    SCALE_AT, 0x400d2ca8',
                             '.set    SCALE_AT, qz_scale_at', 1, name)
        if composition:
            text = hook_callbacks(text)
    elif name == 'quantizer.s':
        text = replace_exact(text, '.set    KEYS_AT, 0x400d2cb0',
                             '.set    KEYS_AT, qz_pkey', 1, name)
        text = replace_exact(text, '.set    SCALE_AT, 0x400d2ca8',
                             '.set    SCALE_AT, qz_scale_at', 1, name)
        for symbol in ('qz_pkey', 'qz_pmask', 'qz_clock', 'qz_oct'):
            pattern = rf'^ *\.set +{symbol}, KEYS_AT[^\n]*\n'
            text, count = re.subn(pattern, '', text, flags=re.M)
            if count != 1:
                raise ValueError(f'{name}: mailbox alias {symbol} changed')
        # The helper block belongs to this engine, even when the shared owner
        # places its own dispatcher in the stock kind table.
        for register, count in (('%a0', 4), ('%a1', 2)):
            text = replace_exact(text, 'movea.l KIND_FLEX,' + register,
                                 'lea     sy_render,' + register, count, name)
    elif name == 'page.s':
        text = replace_exact(text, 'moveal  KIND_FLEX,%a0',
                             'lea     sy_render,%a0', 2, name)
    elif name == 'registration.s':
        text = replace_exact(text, 'jmp 1074603216', 'jmp fm_descriptor', 1, name)
        text = replace_exact(text, 'jsr 1074603216', 'jsr fm_descriptor', 1, name)
        if composition:
            # The shared owner resolves descriptors through its private PB table.
            # A pointer written into stock data would survive package removal.
            text = replace_exact(text, '\tmove.l %d0,1074618188\n', '', 1, name)
    return text


def hook_callbacks(text):
    """Private call-ABI entries; the imported source and stock tails stay untouched."""
    # Share the author's release loop. Only the detour replays stock's clear;
    # a call subscriber returns to the base, which clears once after all engines.
    start = text.index('\npo_stop:\n') + 1
    end = text.index('\n| ---- po_kill:', start)
    stop = text[start:end]
    stop = replace_exact(stop, '        lea     -16(%sp),%sp\n',
                         '        bsr     fm_hook_transport_stop\n'
                         '        jmp     0x4000b2ce\n'
                         '        .global fm_hook_transport_stop\n'
                         'fm_hook_transport_stop:\n'
                         '        lea     -16(%sp),%sp\n', 1, 'STOP callback')
    # The first jump belongs to the legacy entry; the last becomes a C return.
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
    # Detours could resolve unit-local labels; the take records live in the glue unit.
    text += '\n        .global po_rel, po_octave\n'
    for which, note, mask in (('on', '        mvz.b   (%a3),%d0\n', 'd3'),
                              ('off', '        move.l  %d2,%d0\n', 'd4')):
        label = 'fm_hook_midi_chromatic_' + which + '_gate'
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


def port(module, sdk_root, work, *, composition=False):
    """Return an effective manifest whose sources can share one runtime extent.

    Apply after the reviewed machine composition has removed shared detours and
    deduplicated the bundled quantizer. External hooks and tables keep their exact
    guards. composition=True requires a reviewed shared descriptor owner and
    refuses manifests retaining FM's standalone descriptor hooks. The caller owns
    the lifetime of work and the package's whole extent. Standalone's mutable stock
    descriptor write remains a runtime lifetime gate; this adapter does not admit it.
    """
    if module.name != 'synth':
        raise ValueError('FM runtime port requires the synth effective module')
    if composition and any(d.symbol in ('fm_tick_hook', 'fm_resolve_pb') for d in module.detours):
        raise ValueError('FM composition must own both descriptor tick and PB resolver')
    sdk_root, work = Path(sdk_root), Path(work)
    work.mkdir(parents=True, exist_ok=True)
    units = []
    for unit in module.linked:
        original = sdk_root / unit.source
        source = work / (unit.label + '.s')
        source.write_text(source_variant(original.name, original.read_text(), composition=composition))
        units.append(dataclasses.replace(unit, source=str(source), cave_addr=None, dram=True))
    return dataclasses.replace(module, linked=tuple(units))
