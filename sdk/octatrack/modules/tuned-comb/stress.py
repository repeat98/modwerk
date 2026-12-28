#!/usr/bin/env python3
"""TUNED COMB's stress run in dsp_host, on the shared harness (sdk/octatrack/tools/dsp_gate.py): no firmware.

    python3 -B stress.py [--seconds 32] [--out FILE.json]     (needs the DSP tools; a few minutes)

Modwerk's tool, not part of Bryan T's module. Sixteen instances, FX1 and FX2 of all eight tracks (eight a
core, the most it supports), each track on its own stem (a drum loop, a chord, noise bursts, a sweep, a
full-scale square, impulses, DC steps, plucks), with all twelve parameter words given a new random value each
sixteenth at 120 BPM (the seven it does not read too, as Flanger's stress does), three LFOs a slot on top
(sine, triangle and a square, which jumps) on LP, FB and FINE of each FX1 and PTCH, FINE and MIX of each FX2,
trig splits of 1, 3, 7, 8, 12 and 15 frames on six tracks, under -guard and -dirty 0x5a. dsp_gate.run takes at
most eight instances, so run16() builds the same dsp_host command for sixteen (as perf.py's stress did on the
firmware image) and reads its output with dsp_gate's parser. The synthetic image holds the code at P:0x2000, its table
(tuned_comb_ref.TABLE, 175 words) at P:0x3000 where the build places the ptable, and a 1,024-word sine at
X:0x6c00 in place of stock's. Buffers: stock's per-track layout (dsp_host.cpp), FX1 at Y:0x1000, 0x1c00, 0x2800
and 0x3400, FX2 at Y:0x4000, 0x8000, 0xc000 and 0x30000, in position order T1 FX1, T1 FX2, T2 FX1 and so on;
on each core, so each instance has its own 3,072 words. Then npm run perf:audit -- check
evidence/performance.json --stamp (docs/MODULE_PERFORMANCE.md).
"""
import argparse
import json
import math
import pathlib
import random
import struct
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))


def _library():
    for base in HERE.parents:
        if (base / "sdk/octatrack/tools/dsp_gate.py").is_file():
            return base / "sdk/octatrack/tools"
    sys.exit("[FAIL] sdk/octatrack/tools/dsp_gate.py not found: run this inside a Modwerk checkout")


sys.path.insert(0, str(_library()))
import dsp_gate as G  # noqa: E402
import tuned_comb_ref as R  # noqa: E402

SOURCE = HERE / "tuned_comb.asm"
TABLE_AT = 0x3000
SINE_AT = 0x6c00
STEP_BLOCKS = 345                                  # a sixteenth at 120 BPM: 5,512.5 frames
COUNTS = [96, 128, 128, 128, 128, 128] + [128] * 6  # PTCH, FINE, LP, FB, (unread), MIX, then unread slots
LFO_SLOTS = ((2, 3, 1), (0, 1, 5))                 # LP, FB, FINE / PTCH, FINE, MIX
SPLITS = (0, 3, 8, 15, 1, 7, 12, 0)                # frames before a trig, by track (T1..T8)
BASES = (0x1000, 0x4000, 0x1c00, 0x8000, 0x2800, 0xc000, 0x3400, 0x30000)  # Y: T1 FX1, T1 FX2, T2 FX1, ...


def stems(n, live, seed):
    """Eight deterministic stereo stems, 24-bit: `live` frames of signal, then silence to n."""
    rnd = random.Random(seed)
    out = []
    for t in range(8):
        L, R_ = [0.0] * n, [0.0] * n
        amp, f0, ph = 0.0, 110.0, 0.0
        for i in range(live):
            s = i / G.FS
            if t == 0:      # drum loop: kicks, snares, full-scale clicks
                beat = i % 11025
                v = (0.95 * math.sin(2 * math.pi * 55 * beat / G.FS) * math.exp(-beat / 2500.0)
                     + 0.6 * (rnd.random() * 2 - 1) * math.exp(-((i + 5512) % 11025) / 1200.0))
                L[i] = R_[i] = 0.999 if i % 22050 == 0 else v
            elif t == 1:    # a sustained chord at full level
                v = sum(0.3 * math.sin(2 * math.pi * f * s) for f in (220.0, 277.18, 329.63))
                L[i], R_[i] = v, -v
            elif t == 2:    # noise bursts and silence
                on = (i // 4410) % 3 == 0
                L[i] = (rnd.random() * 2 - 1) * 0.9 if on else 0.0
                R_[i] = (rnd.random() * 2 - 1) * 0.9 if on else 0.0
            elif t == 3:    # an exponential sweep 20 Hz to 20 kHz every 4 s
                ph += 2 * math.pi * 20.0 * (1000.0 ** ((s % 4.0) / 4.0)) / G.FS
                L[i] = R_[i] = 0.8 * math.sin(ph)
            elif t == 4:    # full-scale square, the clipping input
                L[i] = 0.999 if (i // 50) % 2 else -0.999
                R_[i] = -L[i]
            elif t == 5:    # impulses every 0.37 s, then silence: tails and idle
                L[i] = R_[i] = 0.999 if i % 16317 == 0 and s < 20 else 0.0
            elif t == 6:    # DC steps and a low tone
                L[i] = 0.5 * (1 if (i // 30000) % 2 else -1) + 0.2 * math.sin(2 * math.pi * 40 * s)
                R_[i] = 0.2 * math.sin(2 * math.pi * 41 * s)
            else:           # random-level plucks
                k = i % 5512
                if k == 0:
                    amp, f0 = rnd.random(), 110 * 2 ** (rnd.randrange(24) / 12)
                L[i] = R_[i] = amp * math.sin(2 * math.pi * f0 * k / G.FS) * math.exp(-k / 3000.0)
        q = lambda v: max(-G.Q, min(G.Q - 1, int(v * (G.Q - 1))))
        out.append(([q(v) for v in L], [q(v) for v in R_]))
    return out


def automation(blocks, rnd, lfo_slots):
    """block -> twelve slot values: all twelve redrawn each sixteenth, three LFOs added every block."""
    lfos = [(slot, shape, rnd.uniform(0.2, 6.0), rnd.uniform(20, 63)) for slot, shape in zip(lfo_slots, ("sine", "tri", "square"))]
    rows, lock = {}, [0] * 12
    for b in range(blocks):
        if b % STEP_BLOCKS == 0:
            lock = [rnd.randrange(c) for c in COUNTS]
        v = list(lock)
        t = b * G.FRAMES / G.FS
        for slot, shape, hz, depth in lfos:
            x = (t * hz) % 1.0
            w = (math.sin(2 * math.pi * x) if shape == "sine" else (4 * x - 1 if x < 0.5 else 3 - 4 * x) if shape == "tri"
                 else (1.0 if x < 0.5 else -1.0))
            v[slot] = max(0, min(COUNTS[slot] - 1, int(round(v[slot] + depth * w))))
        rows[b] = v
    return rows, [dict(slot=s, shape=sh, hz=round(hz, 3), depth=round(d, 1)) for s, sh, hz, d in lfos]


def run16(asm, image, insts, work, timeout=3600):
    """dsp_gate.run's dsp_host command for more than eight instances: -core picks the core, positions follow
    in order on each (alloc 1+2k, r7 2+2k, dsp_host's defaults). Outputs are not kept: the counts are enough."""
    n = max(len(i.left) for i in insts)
    cmd = [str(G.tool("dsp_host")), "-mem", str(image), "-memB", str(image), "-init", f"{asm.syms['init']:x}",
           "-proc", f"{asm.syms['proc']:x}", "-ctx", ",".join(f"{c:x}" for c in G.CTX),
           "-ctxB", ",".join(f"{c:x}" for c in G.CTX), "-frames", str(G.FRAMES),
           "-blocks", str((n + G.FRAMES - 1) // G.FRAMES), "-inst", str(len(insts)), "-stereo",
           "-core", ",".join(str(i.core) for i in insts), "-split", ",".join(str(i.split or 0) for i in insts)]
    ins = []
    for k, inst in enumerate(insts):
        path = work / f"s{k}.in"
        path.write_bytes(struct.pack(f"<{2 * n}i", *[v for pair in zip(inst.left, inst.right) for v in pair]))
        ins.append(str(path))
        pf = work / f"s{k}.params"
        pf.write_text("".join(f"{b},{','.join(map(str, G.knob_row(v)))}\n" for b, v in sorted(inst.rows.items())))
        cmd += ["-params", ",".join(map(str, G.knob_row(inst.rows[0]))), "-paramfile", str(pf)]
    cmd += ["-in", ",".join(ins), "-out", str(work / "s.out"), "-dirty", "0x5a", "-guard"]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    return G._parse(r.stdout, len(insts), [], r.returncode, cmd)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seconds", type=float, default=32.0)
    ap.add_argument("--tail", type=float, default=2.0)
    ap.add_argument("--seed", type=int, default=20261012)
    ap.add_argument("--out", type=pathlib.Path)
    a = ap.parse_args()
    G.require_tools(HERE)
    sine = [round(math.sin(2 * math.pi * i / 1024) * (G.Q - 1)) & 0xffffff for i in range(1024)]
    with G.workdir("tuned-comb-stress-") as tmp:
        work = pathlib.Path(tmp)
        asm = G.assemble(SOURCE, work, replace={"#>$fab1e0": f"#>${TABLE_AT:x}"})
        extra = ((G.P, TABLE_AT, R.TABLE), (G.X, SINE_AT, sine))
        img = asm.image(extra=extra, x={0x256 + 2 * k: base for k, base in enumerate(BASES)}, name="core.mem")
        live = int(a.seconds * G.FS)
        n = live + int(a.tail * G.FS)
        rnd = random.Random(a.seed)
        audio = stems(n, live, a.seed)
        blocks = -(-n // G.FRAMES)
        insts, layout = [], []
        for k in range(16):
            track, fx = k // 2 + 1, k % 2 + 1          # core 1 runs T1-T4, core 0 T5-T8, as on the unit
            core = 1 if track <= 4 else 0
            (left, right), split = audio[track - 1], SPLITS[track - 1]
            rows, lfos = automation(blocks, rnd, LFO_SLOTS[fx - 1])
            insts.append(G.Instance(left, right, rows=rows, split=split, core=core))
            layout.append(dict(instance=k, track=track, fx=fx, core=core, buffer=hex(BASES[(track - 1) % 4 * 2 + fx - 1]),
                               split=split, lfos=lfos))
        r = run16(asm, img, insts, work)
        record = dict(
            tool="sdk/drafts/tuned-comb/stress.py (dsp_gate, synthetic image, no firmware)", seconds=a.seconds,
            tailSeconds=a.tail, seed=a.seed, instances=len(insts), instancesPerCore=8, tracks=8, lfosPerTrack=3,
            lockedSlots=12, stepBlocks=STEP_BLOCKS, splits=list(SPLITS), dirty="0x5a", guard="-guard",
            hostExit=r.returncode, hangs=r.stdout.count("HANG"), strayRegions=sum(r.stray),
            clobbers=sum(r.clobbers), peakPerCore={str(c): round(v, 1) for c, v in r.meters.items()},
            meanPerCore={str(c): round(v, 1) for c, v in r.means.items()},
            perInstance=[None if v is None else round(v, 1) for v in r.per_instance], nonzero=list(r.nonzero),
            guardedInstances=sum(1 for v in r.nonzero if v is not None),
            provenance=G.provenance(HERE), layout=layout)
    text = json.dumps(record, indent=1) + "\n"
    if a.out:
        a.out.write_text(text)
    print(json.dumps({k: v for k, v in record.items() if k not in ("layout", "provenance")}, indent=1))
    if r.returncode:
        print(r.stdout[-2000:])
    return 1 if (r.returncode or record["hangs"] or record["clobbers"] or record["strayRegions"]
                 or record["guardedInstances"] != len(insts)) else 0


if __name__ == "__main__":
    sys.exit(main())
