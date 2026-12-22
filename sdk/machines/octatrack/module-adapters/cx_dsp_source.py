# SPDX-License-Identifier: GPL-3.0-or-later
"""CX OSC's controller for the base that hosts its DSP engine: poly.s with a call to the sender, and the sender. The
author's standalone/poly.s stays as it is: the call goes in here."""
from dataclasses import replace
from pathlib import Path

from fm_dsp_source import sender

STATE = 'po_clock, sy_cxparm, sy_foldq, sy_foldtarget, sy_mixq, sy_pwmq'
CALL = '''
sy_mono:
        move.l  %a3,-(%sp)
        move.l  %a2,-(%sp)
        move.l  60(%sp),-(%sp)          | the track, 52(%sp) before the two above
        jsr     cx_dsp_frame
        lea     12(%sp),%sp
        tst.l   %d0
        bne     sy_done
        lea     16(%a2),%a1             | 0: sy_mono renders, with the registers it came with
'''


def with_sender(poly):
    if poly.count('\nsy_mono:\n') != 1:
        raise ValueError('CX OSC\'s mono renderer moved: review where its DSP sender is called')
    return poly.replace('\nsy_mono:\n', CALL) + '\n        .global ' + STATE + '\n'


def port(module, sdk_root, work):
    sdk_root = Path(sdk_root)  # its units' sources are relative to it
    poly = [u for u in module.linked if '\nsy_mono:\n' in (sdk_root / u.source).read_text()]
    if module.name != 'cx-osc' or len(poly) != 1 or any(u.label == 'cx_send' for u in module.linked):
        raise ValueError('Unexpected CX OSC controller input')
    work = Path(work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    source, send = work / 'poly.s', work / 'send.s'
    source.write_text(with_sender((sdk_root / poly[0].source).read_text()))
    sender(sdk_root / 'modules/cx-osc', send)
    return replace(module, linked=tuple(replace(u, source=str(source)) if u is poly[0] else u for u in module.linked) + (
        replace(poly[0], label='cx_send', source=str(send), cpu='5475', stock_copies=(), exports=(), defsyms=(), include=None, reference=None),))
