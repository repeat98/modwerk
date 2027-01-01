#!/usr/bin/env python3
"""Loopbox's performance measurements for evidence/performance.json, in dsp_host.

    python3 -B perf.py              (the tools verify.py finds; several minutes)
    python3 -B perf.py --stress     (the stress run only)

static    the words of the per-sample loops, from the assembled symbols: the input, the three heads at their dearest,
          the crush, the hold, the levels and left and right (PASSES), each from after its `do` to its end label, priced
          as sdk/octabam/tools/build/cycle_count.py prices straight-line code, one cycle a word. None has a branch, a
          bsr or a nested do. What a call or a chunk of 8 samples does once is left out: measured has it.
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image:
          the defaults, the dearest setting for each TYPE (TIME 1/64, ACT, SHAP, MIX, TAIL, DIRT, WIDE, RAND and
          DGRD at 127, RPT 8, VAR D) and a moving pattern (every slot swept by triangles, TYPE and VAR stepped,
          everything jumped every 37 blocks) and two of random settings that jump every few blocks, and the dearest a hill climb found (verify.climbed), each unsplit and with a trig split at every position 1-15.
stress    eight instances, four a core, each on its own stem (bursts, a full-scale square, a sweep, noise,
          impulses, DC steps, silence, a chord), all twelve parameter words given a new value every block,
          trig splits of 1, 3, 7, 8, 12 and 15 frames, under -guard 0x4000 -guard-shared and -dirty. dsp_host
          hands every instance the same allocator entry, so the eight rings overlap here (on a unit each slot has
          its own buffer); dsp_host writes a word a block into the instance at core 1 position 2
          (dsp_gate.HARNESS_WORD).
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
JUMPING = (71, 107)      # the dearest two of 120 seeds of jumping() at every split
PASSES = {"gbp1": 1, "gbrw": 1, "gbrz": 2, "gbp4": 1, "gbp5": 1, "gbp6": 1, "gbp7": 1}
# the input; head 0 writing DUB back; heads 1 and 2 reversed; the crush; the hold; the levels; left and right


def static(asm):
    """The per-sample loops' words: from after each loop's `do` (two words) to its end label."""
    dos = [addr for addr, line in G.listing(asm).items() if line.mnemonic.lower() == "do"]
    return sum(times * (asm.syms[end] - (max(a for a in dos if a < asm.syms[end]) + 2)) for end, times in PASSES.items())


def moving(blocks, seed=1):
    """Every slot swept by triangles an eighth of a turn apart (TIME 0-5, RPT 0-7, TYPE 0-2, VAR 0-3 by their
    steps), everything jumped at random every 37 blocks."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        tri = [min(127, 128 - abs(((b + 32 * k) % 256) - 128)) for k in range(12)]
        row = list(tri)
        row[0] = (b // 96) % 6
        row[3] = (b // 48) % 8
        row[6] = (b // 128) % 3
        row[8] = (b // 64) % 4
        if b % 37 == 0:
            row = [rnd.randrange(128) for _ in range(12)]
            row[0], row[3], row[6], row[8] = rnd.randrange(6), rnd.randrange(8), rnd.randrange(3), rnd.randrange(4)
        rows[b] = tuple(row)
    return rows


def jumping(blocks, seed):
    """Every slot at an end or anywhere, again every few blocks: rows and tempo."""
    q = random.Random(seed)
    every, kind, var = q.choice([1, 1, 2, 3, 7, 16]), q.randrange(3), q.randrange(4)
    rows = {b: (q.choice([0, 0, 0, 1, 2, 5]), q.choice([127, 127, 127, 64]), q.choice([0, 127, q.randrange(128)]),
                q.choice([7, 7, q.randrange(8)]), q.choice([127, 126, q.randrange(128)]), q.randrange(128),
                kind if q.random() < .8 else q.randrange(3), q.randrange(128), var if q.random() < .7 else q.randrange(4),
                q.randrange(128), q.randrange(128), q.choice([0, 126, 127, q.randrange(128)])) for b in range(0, blocks, every)}
    return rows, q.choice([300, 300, 200, 120, 60, 30])


def dearest(t):
    row = list(R.DEAREST)
    row[R.TYPE_SLOT] = t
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
    with G.workdir("loopbox-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        if "--stress" not in sys.argv:
            print(f"static: {static(asm)} cycles/sample (the per-sample loop's words)", flush=True)
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            cases = {"defaults": dict(knobs=R.DEFAULTS), "moving": dict(rows=moving(BLOCKS))}
            for t, name in enumerate(R.TYPE_NAMES):
                cases[f"dearest {name}"] = dict(knobs=dearest(t))
            for seed in JUMPING:
                rows, bpm = jumping(BLOCKS, seed)
                cases[f"jumping, seed {seed}"] = dict(rows=rows, bpm=bpm)
            rows, bpm = V.climbed(BLOCKS)
            cases["climbed"] = dict(rows=rows, bpm=bpm)
            worst = (0.0, "")
            for name, knobs in cases.items():
                found, words = {}, [(0, 0x13, V.tempo(knobs.pop("bpm")))] if "bpm" in knobs else None
                for split in range(16):
                    found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], split=split or None, pwords=words, tag="m").meter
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
