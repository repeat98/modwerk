#!/usr/bin/env python3
"""TUNED COMB held to its own 0.1.0 engine, sample for sample. No firmware, not hardware.

    python3 -B verify_against_0_1_0.py [held] [moving] [split] [start] [memory] [cost]     (all: a few minutes)

Modwerk's tool, not part of Bryan T's module. 0.1.0's tuned_comb.asm is read from this repository's git history
(its SHA-256 is checked) and both engines run in dsp_host on dsp_gate's synthetic image, as stress.py's does.

held    settings held from the start: every note's extremes, both polarities, LP open to closed, FINE, MIX 0 to
        127, on FX1 and FX2 bases and both cores, silence, noise, full scale: bit-identical once the start is over
        (LEAD frames of silence lead each render in).
moving  knobs that jump or glide every frame, unsplit: bit-identical.
split   a trig at every position 1..15. Knobs held: bit-identical. Moving: 0.1.0 solved the pitch in both of the
        frame's calls; this engine solves in the main call only, so one move lands at most one frame later (16
        samples, 0.36 ms), and with LP closed a move the frame after another two (32, 0.73 ms). Bit-identical to
        0.1.0 with only that changed. Held with LP closed: the settled delay is within SETTLED/4096 of a sample of
        0.1.0's (its walk stops within 8/4096 of the target, from wherever the split left it).
start   sound from the first sample: which settings differ from 0.1.0 at all, for how long and by how much; eight
        copies that start in one frame, their dearest frame in instructions; state memory from two seeds.
cost    the dearest frame of moving knobs, split and unsplit, and of the start: at most DECLARED instructions a sample.
memory  the words of the slot's buffer the lines touch: 0 .. 3,071 on FX1 and FX2 bases, the 3,072 declared.
"""
import hashlib
import math
import pathlib
import random
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import stress as T  # noqa: E402  (its harness lookup, table and sine addresses, buffer bases)
import tuned_comb_ref as R  # noqa: E402

G = T.G
OLD = ("6cd91d38670b1f6fc505884c0721ee7ed850857a", "64ad2fa9481ed1341568317c79acb3149c330b48b435c1f5e61bfbd2ce1efd3b")
G.STATE_X = (0x6000, T.SINE_AT - 0x6000)        # two_seeds fills the state blocks, not the sine above them
APART = ("-r7", "1,2,3,4,5,6,7,8", "-audio", "9000")   # eight copies: state below the sine, audio off the dispatcher's words
FX1, FX2, FX2B = 0x1000, 0x4000, 0x30000
DATA = ((G.P, T.TABLE_AT, R.TABLE),
        (G.X, T.SINE_AT, [round(math.sin(2 * math.pi * i / 1024) * (G.Q - 1)) & 0xffffff for i in range(1024)]))
DECLARED = 215                      # instructions a sample the package declares (octamod.module.json)
SETTLED = 16                        # 4096ths of a sample: twice the walk's dead zone
LEAD = 32 * 16                      # silence before the sound: the start is over
RND = random.Random(20261226)


def old_source():
    path = "sdk/octatrack/modules/tuned-comb/tuned_comb.asm"
    r = subprocess.run(["git", "-C", str(HERE), "show", f"{OLD[0]}:{path}"], capture_output=True)
    if r.returncode or hashlib.sha256(r.stdout).hexdigest() != OLD[1]:
        sys.exit(f"[FAIL] 0.1.0's tuned_comb.asm is not in this clone's history (git fetch --unshallow): {r.stderr.decode()[-200:]}")
    return r.stdout.decode()


def main_call_only(text):
    """0.1.0 that solves in a frame's main call only: a split's first call (a = 0) goes on with the last solve."""
    head = "        move    x:(r7+$37),a\n        tst     a\n        bne     tq58_b"
    dry = "proc:\n"
    assert text.count(head) == 1 and text.count("\n" + dry) == 1
    # a free slot keeps the call's flag past the start of proc
    return text.replace("\n" + dry, "\n" + dry + "        move    a,x:(r7+$3f)\n").replace(
        head, "        move    x:(r7+$3f),a\n        tst     a\n        bne     tqmain\n"
              "        move    x:(r7+$09),a\n        tst     a\n        bne     tq42_kept\ntqmain:\n" + head)


def assemble(source, work, name):
    p = work / f"{name}.asm"
    p.write_text(source)
    return G.assemble(p, work, replace={"#>$fab1e0": f"#>${T.TABLE_AT:x}"}, name=name)


def image(asm, base, extra=(), name=None):
    bases = base if isinstance(base, (list, tuple)) else [base] * 8
    return asm.image(extra=(*DATA, *extra),
                     x={0x256 + 2 * k: b for k, b in enumerate(bases)}, name=name or f"{asm.blob.stem}.{bases[0]:x}.mem")


def sound(n, kind, lead=LEAD):
    if kind == "silence":
        return [0] * n, [0] * n
    if kind == "full scale":        # both rails, L against R
        l = [G.Q - 1 if (i // 37) % 2 else -G.Q for i in range(n - lead)]
        return [0] * lead + l, [0] * lead + [-G.Q if v > 0 else G.Q - 1 for v in l]
    r = random.Random(7)
    env = lambda i: 0.5 * math.exp(-(i % 1400) / 500)
    l = [int(G.Q * env(i) * r.uniform(-1, 1)) for i in range(n - lead)]
    return [0] * lead + l, [0] * lead + [int(G.Q * 0.4 * math.sin(i * 0.031)) for i in range(n - lead)]


class Pair:
    """Both engines over the same instances; `same` names the first sample that differs."""

    def __init__(self, work, g):
        self.work, self.g = work, g
        old = old_source()
        self.new, self.old = assemble((HERE / "tuned_comb.asm").read_text(), work, "new"), assemble(old, work, "old")
        self.old_main = assemble(main_call_only(old), work, "oldmain")
        for a in (self.new, self.old, self.old_main):
            for b in (FX1, FX2, FX2B):
                image(a, b)

    def run(self, asm, insts, base=FX1, **kw):
        return G.run(asm, insts, image=self.work / f"{asm.blob.stem}.{base:x}.mem", tag=asm.blob.stem, **kw)

    def same(self, name, insts, base=FX1, old=None, **kw):
        """Each instance alone (one table entry's buffer is one instance's)."""
        bad = []
        for k, i in enumerate(insts):
            a, b = self.run(self.new, [i], base, **kw).outputs[0], self.run(old or self.old, [i], base, **kw).outputs[0]
            for ch in (0, 1):
                d = next((n for n, (x, y) in enumerate(zip(a[ch], b[ch])) if x != y), None)
                if d is not None:
                    bad.append(f"case {k} {'LR'[ch]} from sample {d} ({a[ch][d]} for {b[ch][d]}), knobs {list(i.knobs)}")
        self.g(name, not bad, f"{len(insts)} renders" + (f"; {len(bad)} differ: {bad[0]}" if bad else ", 0 samples differ"))


def knob_sets():
    k = [(p, f, lp, fb, 0, m) for p in (0, 26, 95) for lp in (0, 60, 127) for fb in (0, 63, 64, 65, 96, 127)
         for f, m in ((64, 127),)]
    return k + [(26, 0, 90, 100, 0, 64), (50, 127, 126, 30, 0, 1), (95, 127, 0, 0, 0, 64), (26, 64, 127, 96, 0, 0), (0, 0, 127, 127, 0, 127)] + \
        [tuple(RND.randrange(c) for c in T.COUNTS[:4]) + (0, RND.randrange(128)) for _ in range(12)]


def walk(blocks, kind, seed):
    r = random.Random(seed)
    lock = [r.randrange(c) for c in T.COUNTS[:4]] + [0, r.randrange(30, 128)]
    rows = {}
    for b in range(blocks):
        if b >= LEAD // 16 and (kind == "jumps" or b % 23 == 0):     # held while either engine starts
            lock = [r.randrange(c) for c in T.COUNTS[:4]] + [0, r.randrange(30, 128)]
        v = list(lock)
        if kind == "LFOs":
            v[2] = 90 if b < LEAD // 16 else max(0, min(127, int(70 + 55 * math.sin(b / 19 + seed))))
            v[3] = v[3] if b < LEAD // 16 else max(0, min(127, int(v[3] + 20 * math.sin(b / 7))))
        if kind == "LP open":
            v[2] = 127
        rows[b] = v
    return rows


def held(pr):
    n = 6000
    s = sound(n, "noise")
    sets = [G.Instance(*s, knobs=k) for k in knob_sets()]
    pr.same("held: FX1, core 0", sets, FX1)
    pr.same("held: FX2 block 1, core 1", [G.Instance(*s, knobs=i.knobs, core=1) for i in sets[::3]], FX2)
    pr.same("held: FX2 block 2, core 0", sets[1::3], FX2B)
    pr.same("held: full scale, both rails", [G.Instance(*sound(n, "full scale"), knobs=i.knobs) for i in sets[::2]])
    pr.same("held: silence", [G.Instance(*sound(n, "silence"), knobs=i.knobs) for i in sets[::6]])
    quiet = pr.run(pr.new, [G.Instance(*sound(n, "silence"), knobs=(26, 64, 60, 127, 0, 127))]).outputs[0]
    pr.g("silence in, silence out", not any(quiet[0]) and not any(quiet[1]))


def moving(pr):
    n = 16 * 700
    s = sound(n, "noise")
    for kind in ("jumps", "steps", "LFOs", "LP open"):
        pr.same(f"moving, unsplit: {kind}", [G.Instance(*s, rows=walk(700, kind, k)) for k in range(4)])
    pr.same("moving, unsplit: full scale, FX2, core 1",
            [G.Instance(*sound(n, "full scale"), rows=walk(700, "LFOs", k), core=1) for k in range(3)], FX2)


def split(pr):
    n = 16 * 260
    s = sound(n, "noise")
    ks = [(26, 64, 127, 96, 0, 127), (40, 90, 70, 110, 0, 100), (95, 0, 0, 20, 0, 64)]
    pr.same("held, a trig at 1 .. 15", [G.Instance(*s, knobs=k, split=sp) for sp in range(1, 16) for k in ks])
    pr.same("moving, a trig at 1 .. 15: 0.1.0 solving in the main call only",
            [G.Instance(*s, rows=walk(260, kind, sp), split=sp) for sp in range(1, 16) for kind in ("jumps", "steps", "LFOs")],
            old=pr.old_main)
    late = []
    for sp in range(1, 16):     # one move of each knob: the first sample the two engines differ from a held render
        for slot, to, lp in ((0, 40, 100), (1, 100, 100), (2, 60, 100), (3, 20, 100), (0, 40, 127), (3, 20, 127)):
            base = [26, 64, lp, 96, 0, 127]
            moved = list(base)
            moved[slot] = to
            i = G.Instance(*s, rows={0: base, 100: moved}, split=sp)
            h = G.Instance(*s, rows={0: base}, split=sp)
            at = []
            for asm in (pr.old, pr.new):
                a, b = pr.run(asm, [i]).outputs[0], pr.run(asm, [h]).outputs[0]
                at.append(next(k for k in range(n) if a[0][k] != b[0][k] or a[1][k] != b[1][k]))
            late.append((at[1] - at[0], sp, slot))
    pr.g("a knob move lands at most one frame after 0.1.0's", 0 <= min(late)[0] and max(late)[0] <= 16,
         f"{min(late)[0]} .. {max(late)[0]} samples (at most {max(late)[0] / 44.1:.2f} ms), {len(late)} moves")
    late = []
    for sp in range(1, 16):     # the same behind a move of FB in the frame before, LP closed: that frame's steps read no knobs
        for slot, to in ((0, 40), (1, 100), (2, 60)):
            held, first = [26, 64, 100, 96, 0, 127], [26, 64, 100, 105, 0, 127]
            second = list(first)
            second[slot] = to
            i = G.Instance(*s, rows={0: held, 100: first, 101: second}, split=sp)
            h = G.Instance(*s, rows={0: held, 100: first}, split=sp)
            at = [G.first_difference(*(pr.run(asm, [x]).outputs[0] for x in (i, h))) for asm in (pr.old, pr.new)]
            late.append(at[1] - at[0])
    pr.g("a move the frame after another, LP closed: at most two frames after 0.1.0's", 0 <= min(late) and max(late) <= 32,
         f"{min(late)} .. {max(late)} samples (at most {max(late) / 44.1:.2f} ms), {len(late)} moves")
    r, apart = random.Random(9), []
    for _ in range(100):
        k, at = tuple(r.randrange(c) for c in (96, 128, 127, 128)) + (0, 127), []
        for asm in (pr.new, pr.old):
            track = pr.work / "track.txt"
            pr.run(asm, [G.Instance([0] * 960, knobs=k, split=1 + _ % 15)], extra=("-track", "1", "-trackout", track))
            at.append(int(track.read_text().split()[-1]))
        apart.append(abs(at[0] - at[1]))
    pr.g("held, LP closed, a trig at 1 .. 15: the delay settles where 0.1.0's does", max(apart) <= SETTLED,
         f"{sum(map(bool, apart))} of {len(apart)} settings apart, at most {max(apart)}/4096 of a sample")


def start(pr):
    n = 9600
    s = sound(n, "noise", 0)
    for name, k, bound in (("the defaults with MIX 127", (26, 64, 127, 96, 0, 127), 0), ("C5, LP open", (50, 64, 127, 96, 0, 127), 0)):
        a, b = pr.run(pr.new, [G.Instance(*s, knobs=k)]).outputs[0], pr.run(pr.old, [G.Instance(*s, knobs=k)]).outputs[0]
        d = sum(x != y for x, y in zip(a[0] + a[1], b[0] + b[1]))
        pr.g(f"start: {name}: bit-identical from the first sample", d <= bound, f"{d} samples differ")
    worst = (-200.0, None)
    for k in knob_sets():
        a, b = pr.run(pr.new, [G.Instance(*s, knobs=k)]).outputs[0], pr.run(pr.old, [G.Instance(*s, knobs=k)]).outputs[0]
        e = max(max(abs(x - y) for x, y in zip(a[c][:n], b[c][:n])) for c in (0, 1)) / G.Q
        p = max(max(map(abs, a[0])), max(map(abs, a[1]))) / G.Q
        pr.g.ok_peak = max(getattr(pr.g, "ok_peak", 0), p)
        if e:
            worst = max(worst, (20 * math.log10(e), k))
    pr.g("start: any setting stays bounded", pr.g.ok_peak <= 1.0, f"the most any sample differs from 0.1.0: {worst[0]:.1f} dBFS at knobs {worst[1]}")
    # eight copies that start in one frame
    eight = [T.BASES[k] for k in range(8)]
    img = {a.blob.stem: image(a, eight, name=f"{a.blob.stem}.eight.mem") for a in (pr.new, pr.old)}
    rows = [G.Instance(*[c[:16 * 40] for c in s], knobs=(95, 127, 0, 0, 0, 64)) for _ in range(8)]
    peak = {a.blob.stem: G.run(a, rows, image=img[a.blob.stem], tag="e", extra=APART).meter for a in (pr.new, pr.old)}
    pr.g("start: eight copies in one frame", peak["new"] < 8 * 300, f"dearest frame {peak['new']:.0f} instructions a sample, 0.1.0 {peak['old']:.0f}")
    out = G.run(pr.new, rows, image=img[pr.new.blob.stem], tag="e", extra=APART)
    lone = G.run(pr.new, rows[:1], image=img[pr.new.blob.stem], tag="l", extra=APART).outputs[0]
    pr.g("eight copies in one core play as one does", all(o == lone for o in out.outputs[1:] + out.outputs[:1]))
    pr.g.two_seeds("state from two seeds, five copies, trig at 5", pr.new,
                   [G.Instance(*[c[:16 * 300] for c in s], knobs=k, split=5) for k in knob_sets()[::13][:5]],
                   extra=DATA, x={0x256 + 2 * k: b for k, b in enumerate(eight)})


def cost(pr):
    r, n = random.Random(5), 3000
    s = [c[:16 * n] for c in sound(16 * n, "noise", 0)]
    edge = (0, 1, 24, 62, 63, 64, 65, 95, 126, 127)
    kinds = {"all jump": lambda: [r.randrange(c) for c in T.COUNTS[:4]], "edges": lambda: [min(95, r.choice(edge))] + [r.choice(edge) for _ in range(3)],
             "LP nearly open": lambda: [r.randrange(96), r.randrange(128), r.randrange(100, 128), r.choice(edge)]}
    peaks = {}
    for kind, draw in kinds.items():
        rows = {b: draw() + [0, 100] for b in range(n)}
        for sp in (None, 1, 8, 15):
            peaks[f"{kind}, split {sp or 0}"] = pr.run(pr.new, [G.Instance(*s, rows=rows, split=sp)]).meter
    worst = max(peaks, key=peaks.get)
    pr.g(f"the dearest frame executes at most {DECLARED} instructions a sample", peaks[worst] <= DECLARED, f"{peaks[worst]:.2f} ({worst})")
    peak = max(pr.run(pr.new, [G.Instance(*[c[:16 * 12] for c in s], knobs=k, split=sp)]).meter for k in knob_sets()[::3] for sp in (None, 1, 15))
    pr.g("the start's frames execute no more", peak <= DECLARED, f"{peak:.2f}")


def memory(pr):
    n = 16 * 700
    s = sound(n, "noise", 0)
    r = random.Random(3)
    for base, lo, hi in ((FX1, 0, 3072), (FX2, 0, 3072), (FX2B, 0, 3072)):
        outs, touched = [], None
        for seed in (0x5a5a5a, 0x3c96e1):       # the slot and what lies round it, garbage; two fills
            fill = G.garbage(seed, 0x1000 + 0x80)
            img = image(pr.new, base, extra=((G.Y, base - 0x80, fill),), name="m.mem")
            dump = pr.work / "y.bin"
            q = G.run(pr.new, [G.Instance(*s, rows=walk(700, "jumps", 5), split=7)], image=img, tag="m",
                      extra=("-dumpy", f"{base - 0x80:x},{base + 0x1000:x},{dump}"))
            outs.append(q.outputs[0])
            raw = dump.read_bytes()
            w = len(raw) // (0x1000 + 0x80)
            y = [int.from_bytes(raw[i * w:i * w + w], "little") & 0xffffff for i in range(0x1000 + 0x80)]
            t = {i - 0x80 for i, (p, v) in enumerate(zip(y, fill)) if p != v & 0xffffff}
            touched = t if touched is None else touched | t
        pr.g(f"base {base:#x}: the lines are words {lo} .. {hi - 1}", (min(touched), max(touched)) == (lo, hi - 1),
             f"written: {min(touched)} .. {max(touched)}")
        pr.g(f"base {base:#x}: nothing outside them, and no word before it is written, is heard", outs[0] == outs[1],
             "two fills of the slot and 128 words before it, one sound")


def main():
    parts = {"held": held, "moving": moving, "split": split, "start": start, "memory": memory, "cost": cost}
    want = sys.argv[1:] or list(parts)
    G.require_tools(HERE)
    g = G.Gates("tuned-comb against 0.1.0")
    if "start" not in want:
        g = G.Gates("tuned-comb against 0.1.0", two_seeds_waiver="the start part runs it")
    with G.workdir("tuned-comb-0.1.0-") as tmp:
        pr = Pair(pathlib.Path(tmp), g)
        g("the new source keeps clear of the assembler's traps", not G.trap_problems(pr.new), "; ".join(G.trap_problems(pr.new)))
        for p in want:
            parts[p](pr)
    g.finish()


if __name__ == "__main__":
    main()
