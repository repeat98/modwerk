# SPDX-License-Identifier: GPL-3.0-or-later
"""FM Synth's controller for the base that hosts its DSP engine: poly.s with its call to the sender, and the sender."""
from dataclasses import replace
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent


def sender(folder, out):
    """dsp/send.c as ColdFire assembly."""
    subprocess.run(['m68k-elf-gcc', '-mcpu=5475', '-msoft-float', '-O2', '-ffreestanding', '-fno-builtin', '-fno-common',
                    '-fno-jump-tables', '-fno-asynchronous-unwind-tables', '-fno-ident', '-fomit-frame-pointer', '-I', HERE,
                    '-S', 'send.c', '-o', out], cwd=Path(folder) / 'dsp', check=True)


def with_sender(poly):
    return '        .set    FM_DSP, 1\n' + poly + '\n        .global po_voices, po_clock\n'


def port(module, sdk_root, work):
    units = {u.label: u for u in module.linked}
    poly = [u for u in module.linked if Path(u.source).read_text().count('\nsy_render:\n') == 1]
    if module.name != 'synth' or len(poly) != 1 or 'fm_send' in units:
        raise ValueError('Unexpected FM Synth controller input')
    work = Path(work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    source, send = work / 'poly.s', work / 'send.s'
    source.write_text(with_sender(Path(poly[0].source).read_text()))
    sender(Path(sdk_root) / 'modules/synth', send)
    return replace(module, linked=tuple(replace(u, source=str(source)) if u is poly[0] else u for u in module.linked) + (
        replace(poly[0], label='fm_send', source=str(send), cpu='5475', stock_copies=(), exports=(), defsyms=(), include=None, reference=None),))
