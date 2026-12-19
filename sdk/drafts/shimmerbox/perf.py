#!/usr/bin/env python3
"""Shimmerbox's cost, for evidence/performance.json (docs/MODULE_PERFORMANCE.md).

    python3 -B perf.py            (needs the DSP tools; a few minutes; writes evidence/performance.json)
    python3 -B perf.py --stress   (the stress run only; prints, writes nothing)

static    the sample loop's words (one cycle a word, cycle_count.py's rule). The loop alternates two phases
          (A: the input, the diffusers, the tank's left half and voice 1; B: the right half, the taps and voice 2),
          each with no inner branch, loop or bsr, so a sample costs the head, its phase and the tail: the figure is
          their mean over a pair of samples (each phase's own path is printed too).
measured  executed instructions a sample from dsp_host's meter, one instance on verify.py's synthetic image: the
          defaults, the dearest for every INTV, and a moving pattern (every slot swept by triangles, INTV stepped,
          everything jumped every 37 blocks), each unsplit and with a trig split at every position 1-15.
stress    eight instances, four a core, each a different signal and split, the knobs moving, for 2 s plus a 2 s tail
          through dsp_host -guard 0x4000 -guard-shared -dirty: no clobber, no stray write, no hang.
Then npm run perf:audit -- check evidence/performance.json --stamp (docs/MODULE_PERFORMANCE.md).
"""
import json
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
# E-Verb's record (perf.py bench on the original image, the same cases: fixed, moving, a split at every position):
DARK_REV, SPRING_REV, DJ_EQ = 242.38, 314.19, 330.94
STOCK_SHA = "164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e"


def static(asm):
    """The loop's words a sample: (head + tail) + (A + B) / 2; and each phase's path."""
    lines = G.listing(asm)
    syms = asm.syms
    do = max(addr for addr, line in lines.items() if line.mnemonic.lower() == "do" and "n7" in line.operands.lower()
             and addr < syms["smsl"])
    start = do + 2
    head = syms["smha"] - start
    a_words = syms["smpb"] - syms["smha"]
    b_words = syms["smta"] - syms["smpb"]
    tail = syms["smsl"] - syms["smta"]
    return head + tail + (a_words + b_words) / 2, head + a_words + tail, head + b_words + tail


def moving(blocks, seed=1):
    """Every slot swept by triangles an eighth of a turn apart (INTV 0-7 by its steps), everything jumped at random
    every 37 blocks."""
    rnd = random.Random(seed)
    rows = {}
    for b in range(blocks):
        row = [min(127, 128 - abs(((b + 32 * k) % 256) - 128)) for k in range(12)]
        row[R.INTV_SLOT] = (b // 64) % 8
        if b % 37 == 0:
            row = [rnd.randrange(128) for _ in range(12)]
        rows[b] = tuple(row)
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


def stress(asm):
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
    return r


def main():
    G.require_tools(HERE)
    with G.workdir("shimmerbox-perf-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(V.SOURCE, work)
        if "--stress" in sys.argv:
            stress(asm)
            return
        st, sa, sb = static(asm)
        print(f"static: {st:g} words a sample (phase A's sample {sa}, phase B's {sb})", flush=True)
        sig = G.noise(16 * BLOCKS, 0.7, 5)
        cases = {"defaults": dict(knobs=R.DEFAULTS), "moving": dict(rows=moving(BLOCKS))}
        for iv, name in enumerate(R.INTV_NAMES):
            row = list(R.DEAREST)
            row[R.INTV_SLOT] = iv
            cases[f"dearest {name}"] = dict(knobs=tuple(row))
        worst, notes = (0.0, ""), []
        for name, knobs in cases.items():
            found = {}
            for split in range(16):
                found[split] = G.run(asm, [G.Instance(sig, sig, **knobs)], split=split or None, tag="m").meter
                if found[split] > worst[0]:
                    worst = (found[split], f"{name}, split {split}")
            line = f"{name}: unsplit {found[0]:.2f}, worst with a split {max(found[s] for s in range(1, 16)):.2f}"
            notes.append(line)
            print("measured " + line, flush=True)
        print(f"measured worst: {worst[0]:.2f} executed instructions a sample ({worst[1]})", flush=True)
        r = stress(asm)
        hangs = 0 if r.returncode in (0, 3) and all(r.per_instance) else 1
        version = json.loads((HERE / "octamod.module.json").read_text())["version"]
        record = {
            "schema": 1,
            "module": "shimmerbox",
            "version": version,
            "kind": "dsp",
            "cycles": {
                "unit": "instructions/sample",
                "static": math.ceil(st),
                "measured": round(worst[0], 2),
                "instancesPerCore": 4,
                "method": (f"static: perf.py, the sample loop's words by tools/build/cycle_count.py's rule (one cycle a "
                           f"word): head and tail plus the mean of the two alternating phases, {st:g} (phase A's sample "
                           f"{sa}, phase B's {sb}; the phases strictly alternate, so a block of 16 frames runs eight of "
                           f"each). measured: perf.py in dsp_host on verify.py's synthetic image, executed instructions "
                           f"a sample from the meter's worst block, 4,096 blocks of 16 frames, each case unsplit and "
                           f"with a trig split at every position 1-15: " + "; ".join(notes) +
                           f". Worst {worst[0]:.2f} ({worst[1]}). Executed instructions in dsp_host, not chip cycles; "
                           f"no stalls modelled."),
            },
            "stock": {
                "comparator": "DARK REV",
                "comparatorWorst": DARK_REV,
                "dearestWorst": DJ_EQ,
                "baseline": ("E-Verb's record (perf.py bench on the original image): DARK REV 242.38, SPRING REV "
                             "314.19 (the cost target for new FX) and DJ EQ 330.94 (the dearest stock effect), worst "
                             "through fixed, moving and trig-split-1-15 cases; unsplit 193.25, 257.50 and 293.38, as "
                             "out/stock_dsp_bench/results.json. Not re-run for Shimmerbox (no firmware here); its own "
                             "cases match those (fixed, moving, a split at every position 1-15)."),
                "stockSha256": STOCK_SHA,
                "justification": (
                    f"DARK REV is the closest stock reverb; SPRING REV is the cost target for new FX. Shimmerbox's "
                    f"worst, {worst[0]:.2f}, is {worst[0] / DARK_REV:.2f}x DARK REV's {DARK_REV}, "
                    f"{worst[0] / SPRING_REV:.2f}x SPRING REV's {SPRING_REV} and {worst[0] / DJ_EQ:.2f}x DJ EQ's "
                    f"{DJ_EQ}. It runs a figure-of-eight tank at half rate, its two halves on alternate samples: per "
                    f"pair of samples the mono input's low-pass, decimation and DC blocker, a pre-delay, four "
                    f"diffusion allpasses, two modulated (interpolated) allpasses, two delays and two allpasses in "
                    f"the loop, two damping low-passes and a DC blocker, eight output taps with mid/side width, and "
                    f"a two-voice, four-head delay-line pitch shifter with its high-pass; every sample the wet's "
                    f"interpolation, two low-passes, two runs and the mix. A full call (one a block) computes the "
                    f"knobs, the modulation and the ring's 23 deltas. Four instances a core take 4 x "
                    f"{math.ceil(st)} = {4 * math.ceil(st)} of the 3,120 static cycles a sample."),
            },
            "stress": {
                "instancesPerCore": 4,
                "tracks": 8,
                "lfosPerTrack": 3,
                "lockedSlots": 12,
                "seconds": SECONDS,
                "guard": True,
                "dirty": True,
                "clobbers": sum(r.clobbers),
                "hangs": hangs,
                "method": (
                    "perf.py --stress: the load driven straight into dsp_host on verify.py's synthetic image with "
                    "both cores: eight Shimmerbox instances, four a core, each on its own stem (decaying noise "
                    "bursts, a full-scale square, a 20 Hz-20 kHz sweep, full-scale noise, impulses, full-scale DC "
                    "steps, silence, a three-note chord) for 2 s plus a 2 s tail; all twelve parameter words given "
                    "a new value every block through the moving pattern (INTV stepped through its eight words, FRZE "
                    "crossing its threshold), which stands in for three LFOs and the locks; trig splits of 1, 3, 7, "
                    f"8, 12 and 15 frames; -guard 0x4000 -guard-shared -dirty 0x5a: dsp_host exit {r.returncode}, "
                    f"{sum(r.stray)} stray writes, {sum(r.clobbers)} clobbers, per-core peaks "
                    + " and ".join(f"{v:.1f}" for v in r.meters.values()) +
                    " of 3120. dsp_host hands every instance the same buffer, so the eight share one ring here; on "
                    "a unit each FX2 slot has its own. The firmware's own LFO and lock delivery and Part switches "
                    "are not in it."),
                "result": "",
            },
        }
        out = HERE / "evidence" / "performance.json"
        out.parent.mkdir(exist_ok=True)
        out.write_text(json.dumps(record, indent=2) + "\n")
        print(f"wrote {out}")


if __name__ == "__main__":
    main()
