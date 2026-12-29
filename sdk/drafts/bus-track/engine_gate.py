#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""The BUS engine in the DSP interpreter, against a bit-exact model. No firmware is read.

  python3 -B sdk/drafts/bus-track/engine_gate.py

A wrapper stands in for the base: it steps the window's counter, writes each track's block to its slot (the test's
input on the chosen tracks, silence on the others, and the input on T7 and T8, which must never be heard), fills
T7's two parameter records and enters the engine as the site's stub does. What this cannot see: the real base, the
two cores' phase, stock's AMP after the exit, the panel and a unit.
"""
from pathlib import Path
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT / 'sdk/octatrack/tools')]
import dsp_gate as G  # noqa: E402

STATE, REC = 0x3700, 0x900
WRAP = r'''
init:
        clr     a
        move    #>$3700,r5
        move    #>$ffffff,m5
        do      #<7,>wq00
        move    a,x:(r5)+
wq00:
        move    a,y:>$33dff
        move    #>@SEED@,x0
        move    x0,y:>$33dfe
        rts
proc:
        move    r0,x:>$8f0
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$ffffff,m4
        move    #>$ffffff,m5
        move    #>$ffffff,m6
        move    y:>$33dff,a
        add     #<1,a
        and     #<3,a
        move    a1,x0
        move    x0,y:>$33dff
        move    #>@CNT@,x1
        move    x0,a
        add     x1,a
        move    a1,y:>$33dff
        move    x0,a
        asl     #5,a,a
        move    a1,x1
@COPIES@
        move    #>$900,r1
        do      #<6,>wq02
        move    x:(r6)+,x0
        move    x0,x:(r1)+
wq02:
        move    #>$900,x0
        move    x0,x:>$419
        move    #>$940,x0
        move    x0,x:>$208
        move    #>$4200,x0
        move    x0,x:>$91e
        move    x0,x:>$95e
        move    #>@TRACK@,x0
        move    x0,x:>$420
        move    #>$123456,a
        bsr     bt01
        move    x:>$8f0,r0
        rts
'''
EXIT = r'''
wq03:
        move    y:>$33dff,a
        and     #<3,a
        move    a1,x0
        move    x0,y:>$33dff
        move    x:>$8f0,r1
        move    #>$ffffff,m1
        move    #0,r0
        nop
@FLAGS@        do      #<$20,>wq04
        move    x:(r0)+,x0
        move    x0,x:(r1)+
wq04:
        move    x:>$8f0,r0
        rts
'''


def copies(on):
    out = ''
    for track in range(8):
        base = (0x3be00 if track < 4 else 0x33e00) + (track & 3) * 0x80
        src = 'x:(r0)+,x0' if track in on or track > 5 else '#0,x0'
        out += f'''        move    #>${base:x},a
        add     x1,a
        move    a1,r5
        move    x:>$8f0,r0
        nop
        do      #<$20,>wc{track:02d}
        move    {src}
        move    x0,y:(r5)+
wc{track:02d}:
        nop
'''
    return out


def source(on=range(6), track=6, seed=0x10000, count=0, flags=False, engine=None):
    wrap = WRAP.replace('@COPIES@', copies(set(on))).replace('@TRACK@', f'${track:x}')
    wrap = wrap.replace('@SEED@', f'${seed:x}').replace('@CNT@', f'${count:x}')
    return wrap + (engine or (HERE / 'engine.asm').read_text()).replace('@ST@', f'${STATE:x}').replace('jmp     @CONT@', 'bra     wq03') + EXIT.replace(
        '@FLAGS@', f'        move    #>{flags},r0\n' if flags else '')


def model(left, right, on, rows):
    """rows(block) -> six knob words. Bit for bit what engine.asm does, 24-bit signed out."""
    cur, out, n = [0] * 6, ([], []), len(left)
    for block in range(n // 16):
        words, mix = rows(block), [[0] * 16, [0] * 16]
        for t in range(6):
            goal, was = ((2 * words[t] * words[t]) >> 3) >> 24, cur[t]
            move = (goal - was) >> 2
            cur[t] = goal if move == 0 else was + move
            step, acc = ((cur[t] - was) << 24) >> 4, was << 24
            for i in range(16):
                acc += step
                k = (block - 2) * 16 + i
                if t in on and k >= 0:
                    for side, src in enumerate((left, right)):
                        mix[side][i] = ((mix[side][i] << 24) + 2 * (acc >> 24) * src[k]) >> 24
        for side in (0, 1):
            out[side].extend(max(-0x800000, min(0x7fffff, v << 5)) for v in mix[side])
    return out


def main():
    G.require_tools(HERE)
    gates = G.Gates('BUS engine', two_seeds_waiver='not an FX instance: its seven state words are zeroed by the base')
    n = 16 * 220
    left, right = G.noise(n, 0.12, 11), G.noise(n, 0.12, 12)
    with tempfile.TemporaryDirectory() as tmp:
        serial = [0]

        def build(**kw):
            serial[0] += 1
            work = Path(tmp) / str(serial[0])
            work.mkdir()
            return G.assemble(source(**kw), work, name='bus')

        def render(asm, l=left, r=right, knobs=(0,) * 6, rows=None):
            return G.run(asm, [G.Instance(l, r, knobs=knobs, rows=rows)])

        every = build()
        problems = G.trap_problems(every, forms=('x0,x0', 'y1,y0'))
        gates('decodes as written, signed products only', not problems, '; '.join(problems))
        for t in range(6):
            one, knobs = build(on=[t]), [0] * 6
            knobs[t] = 64
            r = render(one, knobs=knobs)
            gates.same(f'T{t + 1} alone at 64', r.outputs[0], model(left, right, {t}, lambda b, k=knobs: [v << 16 for v in k]))
            late = [0] * 32 + left[:n - 32]
            gates(f'T{t + 1} is unity, 32 samples late', all(abs(a - b) <= 32 for a, b in zip(r.outputs[0][0][1600:], late[1600:])))
            knobs = [127] * 6
            knobs[t] = 0
            r = render(one, knobs=knobs)
            gates(f'T{t + 1} at 0 is off, exactly', not any(r.outputs[0][0]) and not any(r.outputs[0][1]))
        mixed = [10, 40, 64, 90, 110, 127]
        r = render(every, knobs=mixed)
        gates.same('all six at different levels', r.outputs[0], model(left, right, set(range(6)), lambda b: [v << 16 for v in mixed]))
        rows = {0: [0] * 6, 40: [127] * 6, 41: [0, 127, 3, 64, 127, 9], 100: [0] * 6, 160: [5, 0, 127, 1, 0, 64]}
        r = render(every, rows=rows)
        want = model(left, right, set(range(6)), lambda b: [v << 16 for v in rows[max(k for k in rows if k <= b)]])
        gates.same('locks: jumps, and back to silence', r.outputs[0], want)
        gates('a closed send ends in exact silence', not any(r.outputs[0][0][16 * 159:16 * 160]))
        dc = [0x400000] * n
        r = render(every, dc, dc, rows={0: [0] * 6, 40: [32] * 6, 80: [0] * 6})
        steps = max(abs(a - b) for a, b in zip(r.outputs[0][0][16 * 39:], r.outputs[0][0][16 * 39 + 1:]))
        gates('a jump on a held level moves in small steps', steps < 0x800000 // 32, '%.4f of full scale' % (steps / 0x800000))
        loud = [0x7fffff if (i // 50) % 2 else -0x800000 for i in range(n)]
        r = render(every, loud, loud, knobs=[127] * 6)
        gates.same('six full-scale tracks limit, never wrap', r.outputs[0], model(loud, loud, set(range(6)), lambda b: [127 << 16] * 6))
        worst = r.meter
        for name, kw in (('no seed mark', {'seed': 0}), ('a wild counter', {'count': 4})):
            r = render(build(**kw), knobs=[127] * 6)
            gates(f'{name}: T7 is silent', not any(r.outputs[0][0]) and not any(r.outputs[0][1]))
        for at in ('$91e', '$95e'):  # the exit copies from this word on: word $1e of each record
            got = render(build(flags=at), knobs=[64] * 6).outputs[0][0][0]
            gates(f"AMP's bypass bit is set in the record at {at}, its other bits kept", got == 0x24200, hex(got))
        r = render(build(track=5), knobs=[127] * 6)
        gates.same("another track's audio is untouched", r.outputs[0], (left, right))
        idle = r.meter
        print('worst case %.1f instructions a sample more than another track (static wrapper cost taken off)' % (worst - idle))
    gates.finish()


if __name__ == '__main__':
    main()
