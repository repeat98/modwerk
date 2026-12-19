#!/usr/bin/env python3
"""Beatbetterer's performance measurements for evidence/performance.json, in dsp_host.

    python3 -B perf.py              (measured + stress; a few minutes)
    python3 -B perf.py --stress     (the stress run only)

measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image:
          the defaults, the dearest setting, a fixed setting in every MODE and a moving pattern (AMT and MODE
          swept, jumps every 37 blocks, every spare slot also moving with --slots), each unsplit and with a
          trig split at every position 1-15. The harness's null stub reads about 0.1 a sample; not subtracted.
stress    eight instances, four a core, each on its own stem, all twelve parameter words given a new value
          every block, trig splits of 1, 3, 7, 8, 12 and 15 frames, under -guard and -dirty. The instance at
          core 1 position 2 gets one non-zero word a block from dsp_host itself, so its silence is not ours.

The allocator entries give each instance its own 84-word r7 block as stock does. Then
`npm run perf:audit -- check evidence/performance.json --stamp` (docs/MODULE_PERFORMANCE.md).
"""
import math
import pathlib
import random
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import verify as V  # noqa: E402  (finds sdk/octatrack/tools)

G, R = V.G, V.R
Q = G.Q
BLOCKS = 4096
SECONDS = 2


def knobs12(values):
    row = list(values)[:12]
    return row + [0] * (12 - len(row))


def moving(blocks, seed=1, slots=False):
    """AMT and MODE triangle through their ranges, jumping every 37 blocks; `slots` also moves the ten spare
    parameter words so dsp_host delivers random high-byte data to the unread slots."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        amt = 127 - abs(((b + 16) % 256) - 128)
        mode = (b // 23) % 4
        if b % 37 == 0:
            amt, mode = rnd.randrange(128), rnd.randrange(4)
        row = [min(127, max(0, amt))] + [0] * 5 + [mode]
        if slots:
            row = [rnd.randrange(128) if k not in (0, 6) else v for k, v in enumerate(row)]
        rows[b] = tuple(knobs12(row))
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
    with G.workdir("beatbetterer-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        img_a = asm.image(x={0x256: 0x4000, 0x258: 0x8000, 0x25a: 0x30000, 0x25c: 0x34000})
        img_b = asm.image(x={0x256: 0x4000, 0x258: 0x8000, 0x25a: 0x38000, 0x25c: 0x3c000}, name="core1.mem")
        if "--stress" not in sys.argv:
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            cases = {"defaults": dict(knobs=knobs12(R.DEFAULTS)),
                     "dearest": dict(knobs=knobs12(R.DEAREST))}
            for mode in range(4):
                cases[f"mode{mode}"] = dict(knobs=knobs12((127, 0, 0, 0, 0, 0, mode)))
            cases["moving"] = dict(rows=moving(BLOCKS))
            worst = (0.0, "")
            for name, kw in cases.items():
                found = {}
                for split in range(16):
                    found[split] = G.run(asm, [G.Instance(sig, sig, **kw)], split=split or None, tag=name,
                                         image=img_a).meter
                    if found[split] > worst[0]:
                        worst = (found[split], f"{name}, split {split}")
                print(f"measured {name}: unsplit {found[0]:.2f}, worst with a split "
                      f"{max(found[s] for s in range(1, 16)):.2f}", flush=True)
            print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})", flush=True)

        n = G.FS * SECONDS * 2
        insts = [G.Instance(s, s, rows=moving(n // 16, seed=k + 11, slots=True), split=split, core=k // 4)
                 for k, (s, split) in enumerate(zip(stems(n, G.FS * SECONDS), (1, 3, 7, 8, 12, 15, 0, 0)))]
        r = G.run(asm, insts, image=img_a, image_b=img_b, dirty=0x5a, guard=True, check=False, tag="stress",
                  timeout=1800)
        print(f"stress: dsp_host exit {r.returncode}; meters {r.meters}; means {r.means}; "
              f"clobbers {sum(r.clobbers)}, stray {sum(r.stray)}", flush=True)
        for k, (core, pos) in enumerate(r.layout):
            note = " (dsp_host's own word lands here)" if r.harness_word(k) else ""
            print(f"  instance {k}: core {core} pos {pos}, {r.per_instance[k]} a sample, "
                  f"{r.nonzero[k]} non-zero samples{note}", flush=True)
        if r.returncode:
            print(r.stdout[-2000:])


if __name__ == "__main__":
    main()
