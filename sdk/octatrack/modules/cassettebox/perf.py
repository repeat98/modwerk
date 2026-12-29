#!/usr/bin/env python3
"""Cassettebox's cost, for evidence/performance.json (docs/MODULE_PERFORMANCE.md).

    python3 -B perf.py            (needs the DSP tools; a few minutes)
    python3 -B perf.py --stress   (the stress run only)

static    the words of the two loops a sample runs, `do n7,>cbpk` (the loudest input) once and `do n7,>cbcx` (a
          channel) twice: straight-line (no branch, no bsr, no nested do or rep), so every sample runs every word.
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image:
          the defaults, the dearest setting for each DECK (every artifact knob at 127, TONE 64, AGE 127, MIX 96) and
          a moving pattern (every slot swept by triangles, DECK stepped, everything jumped every 37 blocks), each
          unsplit and with a trig split at every position 1-15.
stress    eight instances on one core, then on the other, each a different signal and split on a 2,048-word buffer of
          its own, the knobs moving, for 2 s through dsp_host -guard 0x800 -dirty: no clobber, no stray write, no hang.
          dsp_host itself writes a word a block into the seventh of eight on one core (dsp_gate.HARNESS_WORD with four a
          core).
Then npm run perf:audit -- check evidence/performance.json --stamp (docs/MODULE_PERFORMANCE.md).
"""
import math
import pathlib
import random
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import verify as V  # noqa: E402  (finds sdk/octatrack/tools)

G, R = V.G, V.R
Q = R.Q
BLOCKS = 4096
SECONDS = 2


def static(asm):
    """The words a sample runs in the loops: from after each `do n7,>label` (two words) to its label."""
    lines = G.listing(asm)

    def loop(label):
        end = asm.syms[label]
        do = [addr for addr, line in lines.items() if line.mnemonic.lower() == "do" and "n7" in line.operands.lower()
              and addr < end]
        return end - (max(do) + 2)
    return loop("cbpk") + 2 * loop("cbcx")


def moving(blocks, seed=1):
    """Every slot swept by triangles an eighth of a turn apart (DECK 0-3 by its steps), everything jumped at random
    every 37 blocks."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        row = [min(127, 128 - abs(((b + 32 * k) % 256) - 128)) for k in range(12)]
        row[R.DECK_SLOT] = (b // 128) % 4
        if b % 37 == 0:
            row = [rnd.randrange(128) for _ in range(12)]
            row[R.DECK_SLOT] = rnd.randrange(4)
        rows[b] = tuple(row)
    return rows


def dearest(d):
    row = list(R.DEAREST)
    row[R.DECK_SLOT] = d
    return tuple(row)


def stems(n, live):
    rnd = random.Random(9)
    on = lambda i, v: v if i < live else 0  # noqa: E731
    return [
        [on(i, round(0.9 * Q * (rnd.random() * 2 - 1) * math.exp(-(i % 11025) / 1500))) for i in range(n)],
        [on(i, Q - 1 if (i // 110) % 2 else -Q) for i in range(n)],
        [on(i, round(0.9 * Q * math.sin(2 * math.pi * (20 * (1000 ** (i / live))) * i / G.FS))) for i in range(n)],
        [on(i, round(Q * (rnd.random() * 2 - 1))) for i in range(n)],
        [on(i, Q - 1 if i % 4410 == 0 else 0) for i in range(n)],
        [on(i, (Q - 1) if (i // 8820) % 2 else -Q) for i in range(n)],
        [0] * n,
        [on(i, round(0.3 * Q * sum(math.sin(2 * math.pi * f * i / G.FS) for f in (220, 277.2, 329.6))))
         for i in range(n)],
    ]


def main():
    G.require_tools(HERE)
    with G.workdir("cassettebox-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        if "--stress" not in sys.argv:
            print(f"static: {static(asm)} cycles/sample (the words of the loops a sample runs)", flush=True)
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            cases = {"defaults": dict(knobs=R.DEFAULTS), "moving": dict(rows=moving(BLOCKS))}
            for d, name in enumerate(R.DECKS):
                cases[f"dearest {name}"] = dict(knobs=dearest(d))
            worst = (0.0, "")
            for name, knobs in cases.items():
                found = {}
                for split in range(16):
                    found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], split=split or None, tag="m").meter
                    if found[split] > worst[0]:
                        worst = (found[split], f"{name}, split {split}")
                print(f"measured {name}: unsplit {found[0]:.2f}, worst with a split {max(found[s] for s in range(1, 16)):.2f}",
                      flush=True)
            print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})", flush=True)

        n = G.FS * SECONDS * 2
        apart = asm.image(x={G.ALLOC_AT + 2 * k: 0x4000 + 0x800 * k for k in range(8)}, name="eight")
        for core in (0, 1):
            stress(asm, apart, n, core)


def stress(asm, image, n, core):
    insts = [G.Instance(s, s, rows=moving(n // 16, seed=k + 11), split=split, core=core)
             for k, (s, split) in enumerate(zip(stems(n, G.FS * SECONDS), (1, 3, 7, 8, 12, 15, 0, 0)))]
    r = G.run(asm, insts, image=image, image_b=image, dirty=0x5a, guard=0x800, check=False, tag="stress", timeout=3600)
    print(f"stress: dsp_host exit {r.returncode}; meters {r.meters}; clobbers {sum(r.clobbers)}, stray {sum(r.stray)}")
    for k, (at, pos) in enumerate(r.layout):
        note = " (dsp_host's own word lands here)" if k == 6 else ""
        print(f"  instance {k}: core {at} pos {pos}, {r.nonzero[k]} non-zero samples{note}")
    if r.returncode:
        print(r.stdout[-2000:])


if __name__ == "__main__":
    main()
