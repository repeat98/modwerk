#!/usr/bin/env python3
"""Pitchbox's cost, for evidence/performance.json (docs/MODULE_PERFORMANCE.md).

    python3 -B perf.py            (needs the DSP tools; a few minutes)
    python3 -B perf.py --stress   (the stress run only)

static    the sample loop's words, between its do and pbsl: straight-line (the voices and heads are inline; no bsr,
          no branch, no nested do or rep), so every sample runs every word.
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image:
          the defaults, the dearest setting for each MODE, a moving pattern (every slot swept by triangles, PTCH and
          INTV through their 25 steps, MODE stepped, everything jumped every 37 blocks), the dive (the dearest setting,
          GLID 127, a trig in every frame at the split's sample), PTCH and INTV crossing every window boundary (TIGHT
          and GRIT) and the freeze (FDBK in and out of 127 every 200 blocks), each unsplit and with a trig split at every
          position 1-15.
stress    eight instances, four a core, each a different signal and split, the knobs moving, for 2 s through
          dsp_host -guard 0x4000 -guard-shared -dirty: no clobber, no stray write, no hang.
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
    """The sample loop's words: from after `do n7,>pbsl` (two words) to pbsl."""
    lines = G.listing(asm)
    do = max(addr for addr, line in lines.items() if line.mnemonic.lower() == "do" and "n7" in line.operands.lower() and addr < asm.syms["pbsl"])
    return asm.syms["pbsl"] - (do + 2)


def moving(blocks, seed=1):
    """Every slot swept by triangles an eighth of a turn apart (MODE 0-3 by its steps), everything jumped at random
    every 37 blocks."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        row = [min(127, 128 - abs(((b + 32 * k) % 256) - 128)) for k in range(12)]
        row[0], row[2] = (b // 16) % 25, 24 - (b // 24) % 25
        row[R.MODE_SLOT] = (b // 128) % 4
        if b % 37 == 0:
            row = [rnd.randrange(128) for _ in range(12)]
            row[0], row[2] = rnd.randrange(25), rnd.randrange(25)
            row[R.MODE_SLOT] = rnd.randrange(4)
        rows[b] = tuple(row)
    return rows


def dearest(d):
    row = list(R.DEAREST)
    row[R.MODE_SLOT] = d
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
    with G.workdir("pitchbox-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        if "--stress" not in sys.argv:
            print(f"static: {static(asm)} cycles/sample (the per-sample loop's words)", flush=True)
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            cases = {"defaults": dict(knobs=R.DEFAULTS), "moving": dict(rows=moving(BLOCKS))}
            for d, name in enumerate(R.MODE_NAMES):
                cases[f"dearest {name}"] = dict(knobs=dearest(d))
            cases["dive, a trig every frame"] = dict(knobs=dearest(1))
            cases["windows TIGHT"] = dict(rows=V.rows_windows(1))
            cases["windows GRIT"] = dict(rows=V.rows_windows(2))
            freeze = list(dearest(0))
            cases["freeze in and out"] = dict(rows={b: tuple(freeze[:4] + [127 if (b // 200) % 2 else 126] + freeze[5:])
                                                     for b in range(0, BLOCKS, 200)})
            worst = (0.0, "")
            for name, knobs in cases.items():
                found = {}
                for split in range(16):
                    pw = [(0, 0x12, R.TRIG | split)] if name.startswith("dive") else None
                    found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], split=split or None, pwords=pw, tag="m").meter
                    if found[split] > worst[0]:
                        worst = (found[split], f"{name}, split {split}")
                print(f"measured {name}: unsplit {found[0]:.2f}, worst with a split {max(found[s] for s in range(1, 16)):.2f}",
                      flush=True)
            print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})", flush=True)

        n = G.FS * SECONDS * 2
        insts = [G.Instance(s, s, rows=moving(n // 16, seed=k + 11), split=split, core=k // 4)
                 for k, (s, split) in enumerate(zip(stems(n, G.FS * SECONDS), (1, 3, 7, 8, 12, 15, 0, 0)))]
        r = G.run(asm, insts, dirty=0x5a, guard="0x4000", extra=("-guard-shared",), check=False, tag="stress", timeout=3600)
        print(f"stress: dsp_host exit {r.returncode}; meters {r.meters}; clobbers {sum(r.clobbers)}, stray {sum(r.stray)}")
        for k, (core, pos) in enumerate(r.layout):
            note = " (dsp_host's own word lands here)" if r.harness_word(k) else ""
            print(f"  instance {k}: core {core} pos {pos}, {r.per_instance[k]} a sample, {r.nonzero[k]} non-zero samples{note}")
        if r.returncode:
            print(r.stdout[-2000:])


if __name__ == "__main__":
    main()
