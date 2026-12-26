#!/usr/bin/env python3
"""Master Thru's engine, host checks (no firmware): it assembles, every instruction decodes as written with signed
products only (dsp_gate.trap_problems, TRAPS.md), it relocates as one unit (the same words at two origins but for
whole addresses), it leaves through exactly one long branch to the site's exit, and its tables are what engine.py
says. Needs dsp_asm and the disassembler (the modwerk-source-tools image, or octabam's vendor build).

  python3 -B sdk/drafts/master-thru/engine_gate.py
"""
import json
from pathlib import Path
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(HERE), str(ROOT / 'sdk/octatrack/tools'), str(ROOT / 'sdk/machines/octatrack/module-adapters')]
import dsp_gate as G  # noqa: E402
import engine  # noqa: E402
import hook_engines  # noqa: E402

TAB = 0x6000  # a placeholder: the region comes from dsp-sites.json once the feature is in the ledger
SITE = next(s for s in json.loads((ROOT / 'sdk/machines/octatrack/dsp-sites.json').read_text())['sites']
            if s['name'] == 'dsp_track_source')
CONT = int(SITE['exit']['A'], 16)


def dsp_asm(text, origin, work):
    a = G.assemble(text, work, org=origin, name='u%x' % origin)
    return a.words, a.syms


def main():
    for name in ('dsp_asm', 'dsp_disasm'):  # no render here, so no dsp_host
        G.tool(name, HERE)
    gates = G.Gates('master-thru engine', two_seeds_waiver='not an FX instance: it keeps no state between blocks')
    text = engine.text(TAB, CONT)
    with tempfile.TemporaryDirectory() as work:
        asm = G.assemble(text, work, name='engine')
        problems = G.trap_problems(asm, forms=('x0,y1', 'y0,x0'))
        gates('decodes as written, signed products only', not problems, '; '.join(problems))
        lowered = hook_engines.resident_dsp.assemble_authored(text, 0x2000, work, lambda t, o, w: dsp_asm(t, o, w))
        words, relocations, labels = hook_engines._unit(text, work, lambda t, o, w: dsp_asm(t, o, w))
        gates('begins with its entry mt01', labels.get('mt01') == 0, str(labels.get('mt01')))
        a, _ = hook_engines.resident_dsp.ENGINE_ORIGINS
        exits = [r & 0x7fff for r in relocations if r & 0x8000 and (words[r & 0x7fff] + (r & 0x7fff) - 1) & 0xffffff == CONT]
        gates('one long branch to the exit', len(exits) == 1 and words[exits[0] - 1] == hook_engines.BRA_LONG,
              str(exits))
        others = [r for r in relocations if r & 0x7fff not in exits]
        gates('no other whole address moves with the origin', not [r for r in others if r & 0x8000], str(others))
        gates('fits a packaged engine (at most 2,048 words)', len(words) <= 2048, '%d words' % len(words))
        print('%d words, %d relocations, exit at word %s; lowered at $2000: %d words' %
              (len(words), len(relocations), exits, len(lowered[0])))
    init = engine.init()
    gates('initial words: VOL, PANL, PANR, eight coefficients', len(init) == 0x188, str(len(init)))
    gates('VOL -64 is silent, 0 is the master\'s scale', init[0] == 0 and init[64] == 0x200000)
    gates('PAN 0 is unity on both sides', init[0x80 + 64] == init[0x100 + 64] == engine.ONE)
    k = engine.coefficients([1 << 16, 64 << 16, 64 << 16, 4 << 16, 0, 64 << 16])
    gates('stereo A B at unity, C+D at VOL -64 silent', k == [0x1fffff, 0, 0, 0x1fffff, 0, 0, 0, 0], str(k))
    gates.finish()


if __name__ == '__main__':
    main()
