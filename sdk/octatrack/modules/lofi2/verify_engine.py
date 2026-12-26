#!/usr/bin/env python3
"""LOFI2's engine against the one it replaced (0.1.1), sample for sample, in dsp_host. No firmware is read.

    python3 verify_engine.py        # from anywhere, with a built vendor tree; under a minute

The reference is the author's own source of 0.1.1, upstream/modules/lofi2/lofi2.asm, unchanged. Both engines
render the cases below, eight copies at once, four a core, and every 24-bit output sample must be equal; the
first difference is named. Each case runs twice, the state memory filled from two seeds before init: a word
read before it is written would show. The signals are integer noise, squares and clicks up to full scale.

  extremes   RING, DOWN and UP with each knob at 0 and at 127, the others halfway
  corners    RING, DOWN and UP with every knob at 0 or 127, drawn at random
  splits     a trig at every position 1..15 in each mode, the knobs moving every few blocks
  switching  MODE and RNGE changing while it plays, the other knobs drawn anew
  fractions  whole knob words, with the bits an LFO leaves under a step
  levels     silence, a full-scale square, and noise that stops: the tail
  short      13-sample blocks

And: every instruction decodes as written, no unsigned product, no rep (the assembler traps); the dearest
block, with a trig in it, MODE changing and BRR gliding to 0, executes no more than DECLARED instructions a sample.
What this cannot see: the composed image, the real dispatcher, cycles on the chip, the sound on a unit.
"""
import pathlib
import random
import sys

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in HERE.parents if (p / "octatrack/tools/dsp_gate.py").exists())
sys.path[:0] = [str(HERE), str(SDK / "octatrack/tools"), str(SDK / "octabam/tools")]
import dsp_gate as G  # noqa: E402
from manifest import MODULE  # noqa: E402

DECLARED = 221
BLOCKS = 160
N = 16 * BLOCKS
# slot: FREQ MIX FDBK SRR BRR LPF RNGE - MODE - AMPH -
KNOBS = (0, 1, 2, 3, 4, 5, 10)
REFERENCE = HERE / "upstream/modules/lofi2/lofi2.asm"
REFERENCE_SHA256 = "bcd479e7426a27176e57bab5f4f0bb1d32f53dac3a9c58bcc462820946c930ac"


def draw(rnd, k):
    """An integer 0..k-1 (random() alone: the same in every Python)."""
    return int(rnd.random() * k)


def signal(kind, seed, n=N):
    if kind == "noise":
        return G.noise(n, .5, seed)
    if kind == "loud":
        return G.noise(n, .999, seed)
    if kind == "square":
        return [G.Q - 1 if (i // (7 + seed % 60)) % 2 else -G.Q for i in range(n)]
    if kind == "clicks":
        return [(G.Q - 1 if i % 194 else -G.Q) if i % 97 == 0 else 0 for i in range(n)]
    if kind == "stops":
        return G.burst(n // 4, n, .9, seed)
    return [0] * n


def row(mode, value=64, rnge=1, **at):
    r = [value] * 12
    r[6], r[8] = rnge, mode
    for slot, v in at.items():
        r[int(slot[1:])] = v
    return r


def moving(rnd, mode, switch=False):
    rows, b = {0: [draw(rnd, 128) for _ in range(12)]}, 0
    while b < BLOCKS:
        r = list(rows[b])
        for slot in KNOBS:
            if rnd.random() < .4:
                r[slot] = draw(rnd, 128) if rnd.random() < .5 else max(0, min(127, r[slot] + draw(rnd, 7) - 3))
        rows[b] = r
        b += 1 + draw(rnd, 12)
        rows[b] = list(r)
    for k, r in rows.items():
        r[6], r[8] = (draw(rnd, 2), draw(rnd, 3)) if switch and k % 3 == 0 else (1, mode)
    return rows


def groups():
    """{name: ([Instance], knob words, frames a block)}"""
    rnd, out = random.Random(20261226), {}
    kinds = ("noise", "loud", "square", "clicks")

    def inst(k, **kw):
        kind = kw.pop("kind", kinds[k % 4])
        return G.Instance(signal(kind, 2 * k), signal(kind, 2 * k + 1), **kw)

    out["extremes"] = [inst(k, knobs=row(m, **{f"s{s}": v})) for k, (m, s, v) in
                       enumerate((m, s, v) for m in range(3) for s in KNOBS for v in (0, 127))], None, 16
    out["corners"] = [inst(k, knobs=row(k % 3, rnge=draw(rnd, 2), **{f"s{s}": 127 * draw(rnd, 2) for s in KNOBS}))
                      for k in range(24)], None, 16
    out["splits"] = [inst(k, rows=moving(rnd, m), split=sp) for k, (m, sp) in
                     enumerate((m, sp) for m in range(3) for sp in range(1, 16))], None, 16
    out["switching"] = [inst(k, rows=moving(rnd, 0, switch=True), split=draw(rnd, 16)) for k in range(16)], None, 16
    out["fractions"] = [inst(k, knobs=row(k % 3)) for k in range(24)], \
        [(k, s, draw(rnd, 128) << 16 | draw(rnd, 256) << 8) for k in range(24) for s in KNOBS], 16
    out["levels"] = [inst(k, kind=kind, knobs=row(m, v)) for k, (m, kind, v) in
                     enumerate((m, kind, v) for m in range(3) for kind in ("silence", "square", "stops")
                               for v in (64, 127))], None, 16
    out["short"] = [inst(k, rows=moving(rnd, k % 3)) for k in range(12)], None, 13
    return out


def render(asm, case, seed):
    insts, words, frames = case
    table = (G.P, 0x3000, list(MODULE.dsp.ptable))
    image = asm.image(extra=[table, (G.X, G.STATE_X[0], G.garbage(seed, G.STATE_X[1]))])
    out = []
    for at in range(0, len(insts), 8):
        batch = insts[at:at + 8]
        for k, i in enumerate(batch):
            i.core = k // 4
        pw = [(k - at, s, w) for k, s, w in words or () if at <= k < at + 8]
        out += G.run(asm, batch, image=image, dirty=seed, frames=frames, pwords=pw or None).outputs
    return out


def assemble(source, work, name):
    return G.assemble(source, work, replace={"$fab1e0": "$3000"}, name=name)


def dearest(asm):
    """The host meter's worst block: every knob where it costs most, MODE changing, a trig at 1..15; BRR held
    at its dearest, and BRR at 0 while its step still glides there (two more tests a call)."""
    left, right = G.noise(N, .5, 1), G.noise(N, .5, 2)
    image, worst = asm.image(extra=[(G.P, 0x3000, list(MODULE.dsp.ptable))]), 0
    dear = [MODULE.dear.get(p.name.decode(), 0) if p.name else 0 for p in MODULE.params] + [0] * 12
    for mode, other in ((1, 2), (2, 1), (0, 2)):
        for brr in (dear[4], 0):
            a, b = dear[:12], dear[:12]
            a[8], b[8], b[4] = mode, other, brr
            rows = {0: a, 40: b, 80: a, 120: b}
            for split in range(1, 16):
                worst = max(worst, G.run(asm, [G.Instance(left, right, rows=rows, split=split)], image=image).meter)
    return worst


def main():
    G.require_tools()
    gate = G.Gates("LOFI2 engine")
    with G.workdir() as tmp:
        work = pathlib.Path(tmp)
        gate("the reference is 0.1.1's source", G.sha256(REFERENCE) == REFERENCE_SHA256)
        old, asm = assemble(REFERENCE, work, "old"), assemble(HERE / "lofi2.asm", work, "new")
        problems = G.trap_problems(asm, forms=None)
        gate("every instruction decodes as written, no unsigned product, no rep", not problems, "; ".join(problems[:5]))
        cases = groups()
        gate.two_seeds("the state memory's contents before init change nothing", asm, cases["splits"][0][:8],
                       extra=[(G.P, 0x3000, list(MODULE.dsp.ptable))])
        for name, case in cases.items():
            for k, seed in enumerate(G.SEEDS):
                got, want = render(asm, case, seed), render(old, case, seed)
                bad = [i for i in range(len(want)) if got[i] != want[i]]
                gate(f"{name}: {len(want)} renders identical to 0.1.1, state from seed {k + 1}", not bad)
                if bad:
                    gate.same(f"{name}: copy {bad[0]}", got[bad[0]], want[bad[0]])
        worst = dearest(asm)
        gate(f"the dearest block: at most {DECLARED} instructions a sample", worst <= DECLARED, f"{worst:.2f}")
    gate.finish()


if __name__ == "__main__":
    main()
