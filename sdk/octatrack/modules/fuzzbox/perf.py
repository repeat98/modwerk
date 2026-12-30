#!/usr/bin/env python3
"""Fuzzbox's performance measurements for evidence/performance.json, in dsp_host.

    python3 -B perf.py              (the tools verify.py finds; under a minute)
    python3 -B perf.py --stress     (the stress run only)

static    the words SUST's per-sample loop executes, from the assembled listing: what both channels share (the
          glides, N, the follower's peak) and SUST's channel twice (the front with its jmp, fz_sust's middle and
          the tail), priced as sdk/octabam/tools/build/cycle_count.py prices straight-line code, one cycle a
          word. VINT, CLIP and OCTV run shorter middles instead, so SUST is the floor's worst mode.
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image:
          the defaults, the dearest setting in each mode and a moving pattern (DIST, TONE, VOL, MIX swept by
          triangles, MODE stepped through its four values, everything jumped every 37 blocks), each unsplit
          and with a trig split at every position 1-15.
stress    eight instances on one core, then on the other, each on its own stem (bursts, a full-scale square, a sweep, noise,
          impulses, DC steps, silence, a chord), all twelve parameter words given a new value every block,
          trig splits of 1, 3, 7, 8, 12 and 15 frames, under -guard and -dirty. dsp_host itself writes a word a
          block into the seventh of eight on one core (dsp_gate.HARNESS_WORD with four a core): its output
          from silence is not the module's.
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
Q = G.Q
BLOCKS = 4096
SECONDS = 2


def static(asm):
    """SUST's per-sample words: the part both channels share, and SUST's channel twice."""
    syms = asm.syms
    outer, inner = [addr for addr, line in sorted(G.listing(asm).items())
                    if line.mnemonic.lower() == "do" and syms["fzpick"] <= addr < syms["fzloopend"]]
    shared = inner + 2 - (outer + 2) + syms["fzloopend"] - syms["fzchend"]
    channel = syms["fz_oct"] - (inner + 2) + syms["fzchend"] - syms["fz_sust"]
    return shared + 2 * channel, shared, channel


def moving(blocks, seed=1, every_slot=False):
    """DIST, TONE, VOL, MIX and SPUT swept by triangles, MODE stepped 0-1-2-3 every 64 blocks,
    everything jumped at random every 37 blocks; every_slot also gives the slots the module does not read a
    new random value every block."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        knobs = [127 - abs(((b + 64 * k) % 256) - 128) for k in range(4)]
        knobs = [min(127, max(0, v)) for v in knobs] + [0, 0, (b // 64) % 4, 0, min(127, 128 - abs((b % 256) - 128))]
        if b % 37 == 0:
            knobs = [rnd.randrange(128) for _ in range(4)] + [0, 0, rnd.randrange(4), 0, rnd.randrange(128)]
        if every_slot:
            knobs[4], knobs[5] = rnd.randrange(128), rnd.randrange(128)
            knobs[7] = rnd.randrange(128)
            knobs += [rnd.randrange(128) for _ in range(3)]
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
    with G.workdir("fuzzbox-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        if "--stress" not in sys.argv:
            total, shared, channel = static(asm)
            print(f"static: {total} cycles/sample (SUST: {shared} shared words + 2 x {channel} channel words)")
            sig = G.noise(16 * BLOCKS, 0.7, 5)
            cases = {"defaults": dict(knobs=R.DEFAULTS), "moving": dict(rows=moving(BLOCKS))}
            for mode, word in enumerate(R.MODE_NAMES):
                cases[f"dearest {word}"] = dict(knobs=V.with_mode(R.DEAREST, mode))
            worst = (0.0, "")
            for name, knobs in cases.items():
                found = {}
                for split in range(16):
                    found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], split=split or None, tag="m").meter
                    if found[split] > worst[0]:
                        worst = (found[split], f"{name}, split {split}")
                print(f"measured {name}: unsplit {found[0]:.2f}, worst with a split {max(found[s] for s in range(1, 16)):.2f}")
            print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})")

        n = G.FS * SECONDS * 2
        for core in (0, 1):
            stress(asm, n, core)


def stress(asm, n, core):
    insts = [G.Instance(s, s, rows=moving(n // 16, seed=k + 11, every_slot=True), split=split, core=core)
             for k, (s, split) in enumerate(zip(stems(n, G.FS * SECONDS), (1, 3, 7, 8, 12, 15, 0, 0)))]
    r = G.run(asm, insts, dirty=0x5a, guard=True, check=False, tag="stress", timeout=1800)
    print(f"stress: dsp_host exit {r.returncode}; meters {r.meters}; clobbers {sum(r.clobbers)}, stray {sum(r.stray)}")
    for k, (core, pos) in enumerate(r.layout):
        note = " (dsp_host's own word lands here)" if k == 6 else ""
        print(f"  instance {k}: core {core} pos {pos}, {r.per_instance[k]} a sample, {r.nonzero[k]} non-zero samples{note}")
    if r.returncode:
        print(r.stdout[-2000:])


if __name__ == "__main__":
    main()
