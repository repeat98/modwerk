#!/usr/bin/env python3
"""Scat Johnson's performance measurements for evidence/performance.json, in dsp_host.

    python3 -B perf.py              (the tools verify.py finds; several minutes)
    python3 -B perf.py --stress     (the stress run only)

static    the words of the two per-sample loops, from the assembled symbols: a repeat playing (`do n7,>sjpl` to
          sjpl) and listening (`do n7,>sjll` to sjll), priced as sdk/octabam/tools/build/cycle_count.py prices
          straight-line code, one cycle a word. Neither loop has a branch, bsr, nested do or rep, so every sample of a
          block runs every word of the one the block chose.
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image at
          120 and 300 BPM: the defaults, the dearest setting for each MODE and a moving pattern (every slot swept by
          triangles, SIZE, LEN and MODE stepped, everything jumped every 37 blocks), each unsplit and with a trig split
          at every position 1-15.
stress    eight instances, four a core, each on its own stem (bursts, a full-scale square, a sweep, noise,
          impulses, DC steps, silence, a chord), all twelve parameter words given a new value every block, a tempo
          word on each, trig splits of 1, 3, 7, 8, 12 and 15 frames, under -guard 0x4000 -guard-shared and -dirty.
          dsp_host hands every instance the same allocator entry, so the eight rings overlap here (on a unit each slot
          has its own buffer); dsp_host writes a word a block into the instance at core 1 position 2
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


def loop_words(asm, label):
    """The words of the per-sample loop ending at `label`: from after its `do n7,>label` (two words)."""
    syms = asm.syms
    lines = G.listing(asm)
    do = [addr for addr, line in lines.items() if line.mnemonic.lower() == "do" and "n7" in line.operands.lower()
          and addr < syms[label]]
    return syms[label] - (max(do) + 2)


def moving(blocks, seed=1):
    """Every slot swept by triangles an eighth of a turn apart (SIZE 0-5, LEN 0-7, MODE 0-5 by their steps),
    everything jumped at random every 37 blocks."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        row = [min(127, 128 - abs(((b + 32 * k) % 256) - 128)) for k in range(12)]
        row[2] = (b // 96) % 6
        row[3] = (b // 48) % 8
        row[R.MODE_SLOT] = (b // 128) % len(R.MODE_NAMES)
        if b % 37 == 0:
            row = [rnd.randrange(128) for _ in range(12)]
            row[2], row[3], row[R.MODE_SLOT] = rnd.randrange(6), rnd.randrange(8), rnd.randrange(len(R.MODE_NAMES))
        rows[b] = tuple(row)
    return rows


def stems(n, live):
    rnd = random.Random(9)
    on = lambda i, v: v if i < live else 0  # noqa: E731
    return [
        [on(i, round(0.9 * Q * (rnd.random() * 2 - 1) * math.exp(-(i % 11025) / 1500))) for i in range(n)],
        [on(i, Q - 1 if (i // 110) % 2 else -Q) for i in range(n)],
        [on(i, round(0.9 * Q * math.sin(2 * math.pi * (20 * (1000 ** (i / live))) * i / R.FS))) for i in range(n)],
        [on(i, round(Q * (rnd.random() * 2 - 1))) for i in range(n)],
        [on(i, Q - 1 if i % 4410 == 0 else 0) for i in range(n)],
        [on(i, (Q - 1) if (i // 8820) % 2 else -Q) for i in range(n)],
        [0] * n,
        [on(i, round(0.3 * Q * sum(math.sin(2 * math.pi * f * i / R.FS) for f in (220, 277.2, 329.6))))
         for i in range(n)],
    ]


def main():
    G.require_tools(HERE)
    with G.workdir("scat-johnson-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        if "--stress" not in sys.argv:
            print(f"static: {loop_words(asm, 'sjpl')} cycles/sample with a repeat playing, "
                  f"{loop_words(asm, 'sjll')} listening (the per-sample loops' words)", flush=True)
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            # Include both active stream legs, with separate input and
            # output halfwords in the synthetic dispatcher bank.
            lane = asm.image(x={0x207: 0, 0x1000: 0,
                                **{0x7fb1+4*k: 0x1000 for k in range(16)},
                                **{0x7fb2+4*k: 0x1001 for k in range(16)}}, name="stream")
            cases = {"defaults": dict(knobs=R.DEFAULTS), "moving": dict(rows=moving(BLOCKS))}
            for m, name in enumerate(R.MODE_NAMES):
                cases[f"dearest {name}"] = dict(knobs=V.knobs(R.DEAREST, mode=m))
            worst = (0.0, "")
            for bpm in (120, 300):
                for name, knobs in cases.items():
                    found = {}
                    for split in range(16):
                        found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], image=lane, split=split or None,
                                             pwords=[(0, 0x13, V.tempo(bpm))], tag="m").meter
                        if found[split] > worst[0]:
                            worst = (found[split], f"{name} at {bpm} BPM, split {split}")
                    print(f"measured {name} at {bpm} BPM: unsplit {found[0]:.2f}, worst with a split "
                          f"{max(found[s] for s in range(1, 16)):.2f}", flush=True)
            print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})", flush=True)

        n = int(R.FS) * SECONDS * 2
        insts = [G.Instance(s, s, rows=moving(n // 16, seed=k + 11), split=split, core=k // 4)
                 for k, (s, split) in enumerate(zip(stems(n, int(R.FS) * SECONDS), (1, 3, 7, 8, 12, 15, 0, 0)))]
        r = G.run(asm, insts, dirty=0x5a, guard="0x4000", extra=("-guard-shared",), check=False, tag="stress",
                  pwords=[(k, 0x13, V.tempo(120 + 20 * k)) for k in range(8)], timeout=3600)
        print(f"stress: dsp_host exit {r.returncode}; meters {r.meters}; clobbers {sum(r.clobbers)}, stray {sum(r.stray)}")
        for k, (core, pos) in enumerate(r.layout):
            note = " (dsp_host's own word lands here)" if r.harness_word(k) else ""
            print(f"  instance {k}: core {core} pos {pos}, {r.per_instance[k]} a sample, {r.nonzero[k]} non-zero samples{note}")
        if r.returncode:
            print(r.stdout[-2000:])


if __name__ == "__main__":
    main()
