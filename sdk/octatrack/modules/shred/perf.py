#!/usr/bin/env python3
"""SHRED's performance measurements for evidence/performance.json, in dsp_host.

    python3 -B perf.py              (the tools verify.py finds; a few minutes)
    python3 -B perf.py --stress     (the stress run only)

static    the words the per-sample loop executes with HDCR's low cut running, from the assembled listing: the
          loop body once and the bell body twice more (it runs three times), priced as
          sdk/octabam/tools/build/cycle_count.py prices straight-line code, one cycle a word. The per-call work (the
          envelope, the high-cut's coefficients, one coefficient job) is not in this floor.
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image: the
          defaults, the dearest setting, a moving pattern (every knob swept by triangles, all jumped every 37
          blocks) and verify.py's sweep (each knob to 0, 127 and 64 in turn from the dearest setting, a coefficient
          job almost every call), with a trig every block (HDCR running), each unsplit and with a trig split at
          every position 1-15.
stress    eight instances, four a core, each on its own stem (bursts, a full-scale square, a sweep, noise, impulses,
          DC steps, silence, a chord), all twelve parameter words given a new value every block, a trig every block,
          trig splits of 1, 3, 7, 8, 12 and 15 frames, under -guard and -dirty. dsp_host itself writes a word a block
          into the instance at core 1 position 2 (dsp_gate.HARNESS_WORD): its output from silence is not the module's.
Then npm run perf:audit -- check evidence/performance.json --stamp (docs/MODULE_PERFORMANCE.md).
"""
import math
import pathlib
import random
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import verify as V  # noqa: E402  (finds sdk/octatrack/tools)

G = V.G
Q = G.Q
BLOCKS = 4096
SECONDS = 2


def static(asm):
    """The per-sample loop's words with the tick filter running, the bell body counted three times."""
    lines = G.listing(asm)
    syms = asm.syms
    outer = [a for a, l in lines.items() if l.mnemonic.lower() == "do" and "n7" in l.operands.lower()]
    inner = [a for a, l in lines.items() if l.mnemonic.lower() == "do" and l.operands.lower().startswith("#3")]
    loop = syms["s09"] - (max(outer) + 2)
    bell = syms["s07"] - (max(inner) + 2)
    return loop + 2 * bell, loop, bell


def moving(blocks, seed=1):
    """Every knob swept by a triangle of its own phase, all jumped at random every 37 blocks."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        knobs = [min(127, max(0, 127 - abs(((b + 23 * k) % 256) - 128))) for k in range(11)] + [0]
        if b % 37 == 0:
            knobs = [rnd.randrange(128) for _ in range(11)] + [0]
        rows[b] = tuple(knobs)
    return rows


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
    with G.workdir("shred-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work, replace={"$fab1e0": f"${V.TABLE_AT:x}"})
        image = asm.image(extra=V.TABLE)
        if "--stress" not in sys.argv:
            total, loop, bell = static(asm)
            print(f"static: {total} cycles/sample ({loop} loop words + 2 x {bell} bell words)")
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            cases = {"defaults": dict(knobs=V.DEFAULTS), "dearest": dict(knobs=V.DEAREST),
                     "moving": dict(rows=moving(BLOCKS)), "swept": dict(rows=V.sweep(V.DEAREST))}
            worst = (0.0, "")
            for name, knobs in cases.items():
                found = {}
                for split in range(16):
                    found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], image=image, split=split or None,
                                         pwords=V.TRIG, tag="m").meter
                    if found[split] > worst[0]:
                        worst = (found[split], f"{name}, split {split}")
                print(f"measured {name}: unsplit {found[0]:.2f}, worst with a split {max(found[s] for s in range(1, 16)):.2f}",
                      flush=True)
            print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})")

        n = G.FS * SECONDS * 2
        insts = [G.Instance(s, s, rows=moving(n // 16, seed=k + 11), split=split, core=k // 4)
                 for k, (s, split) in enumerate(zip(stems(n, G.FS * SECONDS), (1, 3, 7, 8, 12, 15, 0, 0)))]
        trig = [(k, slot, 0x008000) for k in range(8) for slot in (0x12, 0x18)]
        r = G.run(asm, insts, image=image, pwords=trig, dirty=0x5a, guard=True, check=False, tag="stress", timeout=1800)
        print(f"stress: dsp_host exit {r.returncode}; meters {r.meters}; clobbers {sum(r.clobbers)}, stray {sum(r.stray)}")
        for k, (core, pos) in enumerate(r.layout):
            note = " (dsp_host's own word lands here)" if r.harness_word(k) else ""
            print(f"  instance {k}: core {core} pos {pos}, {r.per_instance[k]} a sample, {r.nonzero[k]} non-zero samples{note}")
        if r.returncode:
            print(r.stdout[-2000:])


if __name__ == "__main__":
    main()
