#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""The post-FX mixer (post.asm) on two DSP interpreters that share its words of Y, against a bit-exact model.

  python3 -B sdk/drafts/bus-track/post_gate.py

Runs sdk/tests/resident_engines_native.cpp, the two-core bench of Sidechain's key phase: whole calls interleave in the
dispatcher's order, the second core starting some frames apart and running some track slots early or late. No firmware
is read. What this cannot see: the base's chain at site 2, calls overlapping on the two cores, the panel and a unit.
"""
from pathlib import Path
import random
import re
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT / 'sdk/octatrack/tools')]
import dsp_gate as G  # noqa: E402

ORG, ST, WINDOW, WORDS = 0x1000, 0x3700, (0x33d00, 0x3bd00), 136
REC, FX = 0x900, 0x940                        # T7's two parameter records
TRACKS = ((4, 5, 6, 7), (0, 1, 2, 3))          # core 0 is T5-T8, core 1 T1-T4
SKEWS = (-3.5, -2.5, -1.5, -0.5, 0, 0.5, 1.5, 2.5, 3.5)  # in track slots, of four a frame
WALK = (-1.5, -0.5, 0.5, 1.5, 0.5, -0.5)       # a skew that moves by a track slot every frame
KEPT = 'r0 r2 r4 r5 r6 r7 n0 n2 n3 n4 n5 n6 n7 m0 m1 m2 m3 m4 m5 m6 m7'.split()


def harness(work):
    emu = Path(G.tool('dsp_asm')).resolve().parents[3]
    exe, libs = Path(work) / 'bench', [emu / 'build/source' / p for p in
        ('dsp56kEmu/libdsp56kEmu.a', 'dsp56kBase/libdsp56kBase.a', 'asmjit/libasmjit.a', 'vtuneSdk/libvtuneSdk.a')]
    subprocess.run(['c++', '-std=c++17', '-O2', '-DDSP56300_DEBUGGER=0', '-DASMJIT_STATIC', '-I' + str(emu / 'source'),
                    '-I' + str(emu / 'source/asmjit/src'), str(ROOT / 'sdk/tests/resident_engines_native.cpp'),
                    *[str(p) for p in libs if p.is_file()], '-lpthread', '-o', str(exe)], check=True, capture_output=True)
    return exe


def source(text=None):
    text = text or (HERE / 'post.asm').read_text()
    for old, new in (('@WA@', '$%x' % WINDOW[0]), ('@WB@', '$%x' % WINDOW[1]), ('@SAVE@', '$%x' % (ST + 6)),
                     ('@ST@', '$%x' % ST), ('jmp     @CONT@', 'bra     wp02')):
        text = text.replace(old, new)
    # The site's stub: a source is called with a return of its own, which T7's engine drops.
    return 'wp01:\n        bsr     bp01\n        bra     wp02\n' + text + 'wp02:\n        nop\n        rts\n'


def signed(v):
    return v - (1 << 24) if v & 0x800000 else v


def loops(text):
    """Instructions in each DO loop, all passes: the bench counts a whole loop as the one instruction that starts it."""
    cost, lines = {}, [line.split(';')[0].rstrip() for line in text.splitlines()]
    for i, line in enumerate(lines):
        found = re.match(r'\s+do\s+#<(\$?)(\w+),>(\w+)', line)
        if found:
            passes, end = int(found[2], 16 if found[1] else 10), lines.index(found[3] + ':')
            cost[found[3]] = passes * sum(bool(body.strip()) for body in lines[i + 1:end])
    return cost


class Model:
    """What post.asm computes, call by call. Mixes are named by frame, so a slot read too soon or too late shows."""
    def __init__(self, levels):
        self.levels, self.cur, self.mix, self.sent = levels, [0] * 6, {}, [0] * 6

    def commit(self, track, n, audio):
        if track in (0, 4):
            self.mix[track // 4, n] = [0] * 32
        if track > 5:
            return
        goal, was = ((2 * self.sent[track] ** 2) >> 3) >> 24, self.cur[track]
        move = (goal - was) >> 2
        now = self.cur[track] = goal if move == 0 else was + move
        step, acc, mix = ((now - was) << 24) >> 4, was << 24, self.mix.setdefault((track // 4, n), [0] * 32)
        for i in range(32):
            if not i & 1:
                acc += step
            mix[i] = ((mix[i] << 24) + 2 * (acc >> 24) * audio[i]) >> 24

    def play(self, n):
        self.sent = [v << 16 for v in self.levels(n)]
        a, b = (self.mix.get((c, n - 2), [0] * 32) for c in (0, 1))
        return [max(-0x800000, min(0x7fffff, (x + y) * 32)) for x, y in zip(a, b)]


class Bench:
    def __init__(self, work, asm):
        self.exe, self.work, self.asm, self.serial = harness(work), Path(work), asm, 0

    def run(self, audio, levels, enable=(0, 0), skew=lambda n: 0, frames=40, regs=False, bank=lambda n: 0x2000 << (n & 1), skip=()):
        """T7's sound per frame, the model's, every call's instruction count, and the registers around bp20."""
        lanes, steps = [], []
        for core in (0, 1):
            steps += ['CORE %d' % core] + ['P %d %d' % (ORG + i, w) for i, w in enumerate(self.asm.words)]
            steps += ['X %d %d' % (0x208, FX), 'X %d %d' % (0x419, REC), 'X %d %d' % (FX + 0x1e, 0x4200), 'X %d %d' % (REC + 0x1e, 0x4200)]
            lanes.append([(4 * n + (skew(n) if core else 0) + k + part, core, call, t, n) for n in range(enable[core], frames) if (core, n) not in skip
                          for k, t in enumerate(TRACKS[core]) for part, call in ((0, 'wp01'), (0.9, 'bp20'))])
        steps += ['SHARE y %d %d' % (w, w + WORDS) for w in WINDOW]
        model, want, calls, at = Model(levels), {}, [], None
        for _, core, call, t, n in sorted(lanes[0] + lanes[1], key=lambda e: (e[0], e[1])):
            if core != at:
                steps.append('CORE %d' % core)
                at = core
            steps.append('X %d %d' % (0x420, t))
            steps.append('X %d %d' % (0x207, bank(n)))        # stock writes it at the head of each core's frame
            words = audio(t, n)
            if call == 'bp20':
                steps += ['X %d %d' % (i, w & 0xffffff) for i, w in enumerate(words)]
                if regs:
                    steps += ['R %s %s %d' % (r[0], r[1], 0x100 + i) for i, r in enumerate(KEPT) if r[0] != 'm'] + ['REGS']
                model.commit(t, n, words)
            elif t == 6:
                steps += ['X %d %d' % (REC + i, v << 16) for i, v in enumerate(levels(n))]
                want[n] = model.play(n)
            steps.append('GO %d 4000 %d' % (self.asm.syms[call], ORG))
            calls.append((call, t, n))
            if regs and call == 'bp20':
                steps.append('REGS')
            if t == 6 and call == 'wp01':
                steps.append('DUMP x 0 32')
        steps += ['CORE 0', 'DUMP x %d %d' % (REC + 0x1e, REC + 0x1f), 'DUMP x %d %d' % (FX + 0x1e, FX + 0x1f), 'SP', 'CORE 1', 'SP']
        self.serial += 1
        script = self.work / ('run%d.txt' % self.serial)
        script.write_text('\n'.join(steps) + '\n')
        out = subprocess.run([str(self.exe), str(script)], capture_output=True, text=True, timeout=120, check=True).stdout
        lines = [line.split() for line in out.splitlines()]
        ran = [line for line in lines if line[0] == 'S']
        assert len(ran) == len(calls) and all(line[2] == '1' for line in ran), 'a call did not return'
        dumps = [[signed(int(w)) for w in line[3:]] for line in lines if line[0] == 'D']
        self.flags, self.stack = [d[0] for d in dumps[-2:]], [line[1] for line in lines if line[0] == 'SP']
        self.registers = [line for line in lines if line[0] in ('G', 'AR')]
        self.cost = {}
        for (call, t, _), line in zip(calls, ran):
            self.cost[call, t] = max(self.cost.get((call, t), 0), int(line[1]))
        return dict(zip(sorted(want), dumps)), want


def main():
    G.require_tools(HERE)
    gates = G.Gates('BUS post-FX mixer', two_seeds_waiver='not an FX instance: the base zeroes its state and its shared words')
    rng = random.Random(7)
    noise = [[[rng.randrange(-0x100000, 0x100000) for _ in range(32)] for _ in range(48)] for _ in range(8)]
    play = lambda t, n: noise[t][n]  # noqa: E731
    with tempfile.TemporaryDirectory() as tmp:
        asm = G.assemble(source(), tmp, org=ORG, name='post')
        problems = G.trap_problems(asm, forms=('x0,x0', 'y1,y0'))
        gates('decodes as written, signed products only', not problems, '; '.join(problems))
        bench = Bench(tmp, asm)
        for t in range(6):
            one = [64 if k == t else 0 for k in range(6)]
            got, want = bench.run(play, lambda n, one=one: one, frames=48)
            gates(f'T{t + 1} alone at 64: the model, bit for bit', got == want)
            late = [abs(a - b) for n in range(45, 48) for a, b in zip(got[n], noise[t][n - 2])]
            gates(f'T{t + 1} is unity after its effects, 32 samples late, once the knob has landed (16 ms)', max(late) <= 32)
            quiet = lambda k, n, t=t: noise[k][n] if k == t else [0] * 32  # noqa: E731
            got, _ = bench.run(quiet, lambda n, one=one: [127 - v if v == 0 else 0 for v in one])
            gates(f'T{t + 1} at 0 is off, exactly', not any(any(b) for b in got.values()))
        got, _ = bench.run(lambda t, n: noise[t][n] if t > 5 else [0] * 32, lambda n: [127] * 6)
        gates('T7 and T8 never reach the bus', not any(any(b) for b in got.values()))
        mixed = [10, 40, 64, 90, 110, 127]
        got, want = bench.run(play, lambda n: mixed, regs=True)
        gates('all six at different levels', got == want)
        pairs = list(zip(bench.registers[::4], bench.registers[1::4], bench.registers[2::4], bench.registers[3::4]))
        names = ['%s%d' % (kind, i) for kind in 'rnm' for i in range(8)]
        broken = {name for _, a, _, b in pairs for name, x, y in zip(names, a[1:], b[1:]) if x != y and name in KEPT}
        y0 = all(int(g[4]) & 0xffffff == int(h[4]) & 0xffffff for g, _, h, _ in pairs)
        gates('after a track: r0, r2, n2, y0 and all it may not touch are kept', pairs and not broken and y0, ' '.join(sorted(broken)))
        gates("AMP's bypass bit is set in both records, other bits kept", bench.flags == [0x24200] * 2)
        gates('the stack is left as found', len(set(bench.stack)) == 1, ' '.join(bench.stack))
        locks = {0: [0] * 6, 8: [127] * 6, 9: [0, 127, 3, 64, 127, 9], 20: [0] * 6}
        got, want = bench.run(play, lambda n: locks[max(k for k in locks if k <= n)], frames=48)
        gates('locks: jumps, and back', got == want)
        held = lambda t, n: [0x100000] * 32  # noqa: E731
        got, _ = bench.run(held, lambda n: [32 if 8 <= n < 24 else 0] * 6, frames=48)
        line = [w for n in sorted(got) for w in got[n][::2]]
        gates('a jump on a held level moves in small steps', max(abs(a - b) for a, b in zip(line, line[1:])) < 0x800000 // 64)
        loud = lambda t, n: [0x7fffff if (n // 3) % 2 else -0x800000] * 32  # noqa: E731
        got, want = bench.run(loud, lambda n: [127] * 6)
        gates('six full-scale tracks limit, never wrap', got == want and max(map(max, got.values())) == 0x7fffff)
        bad, runs = [], 0
        for name, skew in [(str(s), lambda n, s=s: s) for s in SKEWS] + [('walking', lambda n: WALK[n % 6])]:
            for offset in range(-5, 6):
                enable = (max(0, -offset), max(0, offset))
                got, want = bench.run(play, lambda n: mixed, enable=enable, skew=skew, frames=40)
                runs += 1
                # The start differs by run (levels ramp once both cores run); after that every block is exact.
                if any(got[n] != want[n] for n in got if n >= max(enable) + 30):
                    bad.append('%s/%d' % (name, offset))
        gates(f'{runs} start offsets and core skews: always two blocks late, all six together', not bad, ' '.join(bad))
        # Both cores miss the same frame, or one core misses one: the marker runs on, the counters do not.
        miss = [(c, n) for c in ((0, 1), (0,), (1,)) for n in (20, 21)]
        bad = []
        for cores, gone in miss:
            got, want = bench.run(play, lambda n: mixed, frames=48, skip={(c, gone) for c in cores})
            if any(got[n] != want[n] for n in got if n >= gone + 4):
                bad.append('%s/%d' % (cores, gone))
        gates('a frame missed by one core or both: in step again within four blocks', not bad, ' '.join(bad))
        text = (HERE / 'post.asm').read_text()
        for name, old, new in (('reads one block back', 'add     #>2,b', 'add     #>3,b'),
                               ('reads the slot being filled', 'add     #>2,b', 'add     #>0,b'),
                               ('never empties the mix', 'move    a,y:(r1)+\nbp25:', 'move    y:(r1)+,a\nbp25:'),
                               ('loses a stock register', '        move    x:>@SAVE@,y0\n', ''),
                               ('make-up gain halved', 'asl     #5,a,a\n        move    a,x:(r3)+', 'asl     #4,a,a\n        move    a,x:(r3)+')):
            assert text.count(old) == 1, name
            broken = Bench.__new__(Bench)
            broken.__dict__.update(bench.__dict__, asm=G.assemble(source(text.replace(old, new)), tmp, org=ORG, name='broken'))
            got, want = broken.run(play, lambda n: mixed, regs=True)
            y0 = [int(line[4]) & 0xffffff for line in broken.registers[::2]]
            gates('caught when broken: ' + name, got != want or y0[::2] != y0[1::2])
        inner = loops(text)
        for name, level in (('open', 127), ('closed', 0)):
            bench.run(play, lambda n, level=level: [level] * 6)
            send = lambda t: inner['bp32'] if level and t < 6 else 0  # noqa: E731
            core = [sum(bench.cost['bp20', t] + send(t) for t in tracks) + inner['bp25'] for tracks in TRACKS]
            source_cost = bench.cost['wp01', 6] - 2 + inner['bp03'] + inner['bp04']  # less the test's own two steps
            print('all six %s, instructions a sample at worst: T1-T4 core %.1f; T5-T8 core %.1f, T7 as a source %.1f of it' % (
                name, core[1] / 16, (core[0] + source_cost) / 16, source_cost / 16))
        print('about %d program words a core' % (asm.syms['wp02'] - asm.syms['bp20']))
    gates.finish()


if __name__ == '__main__':
    main()
