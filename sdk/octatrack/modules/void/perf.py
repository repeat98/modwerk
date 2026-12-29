#!/usr/bin/env python3
"""VOID performance measurements for evidence/performance.json. Not hardware.

    python3 modules/void/perf.py bench   # from sdk/octabam after mirror
    python3 modules/void/perf.py stress [--seconds 3]

Assembles void.asm through dsp_asm the same way verify.py does (FX id 0x21
cannot sit in a card remix). bench subtracts a null rts stub; stress drives
eight instances (FX1 and FX2 of a core's four
tracks) under -guard -dirty with param churn, each with its own trig split. Needs the patched
DSP56300 tools only — no OS image.
"""
from __future__ import annotations

import argparse
import math
import pathlib
import random
import re
import struct
import subprocess
import sys
import tempfile
import time
from runpy import run_path

HERE = pathlib.Path(__file__).resolve().parent
ROOT = next(p for p in (HERE, *HERE.parents) if (p / "tools" / "remix" / "schema.py").exists()
            or (p / "sdk" / "octabam" / "tools" / "remix" / "schema.py").exists())
if (ROOT / "sdk" / "octabam").exists():
    ROOT = ROOT / "sdk" / "octabam"
sys.path.insert(0, str(ROOT / "tools"))

MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
K = MOD.knob_map()
DEFAULTS = [(p.default or 0) for p in MOD.params]
PTABLE = list(MOD.dsp.ptable)
ORG, TABLE_AT, FRAMES = 0x2000, 0x3000, 16


def _tool(name, sub):
    env = __import__("os").environ.get(name.upper())
    if env:
        return pathlib.Path(env)
    p = ROOT / "vendor/dsp56300/build/source" / sub
    if p.exists():
        return p
    sys.exit(f"[FAIL] {sub} not found under {ROOT}")


DSP_ASM = _tool("dsp_asm", "dsp_host/dsp_asm")
DSP_HOST = _tool("dsp_host", "dsp_host/dsp_host")


def assemble(work, text, tag):
    asm, blob, sym = work / f"{tag}.asm", work / f"{tag}.bin", work / f"{tag}.sym"
    asm.write_text(text)
    r = subprocess.run([str(DSP_ASM), "-in", str(asm), "-org", f"{ORG:x}",
                        "-out", str(blob), "-sym", str(sym)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"dsp_asm: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    return words, syms


def write_mem(words, path, table=True):
    def rec(sp, addr, ws):
        return struct.pack("<BII", sp, addr, len(ws)) + struct.pack(f"<{len(ws)}I", *ws)
    body = rec(0, ORG, words)
    if table:
        body += rec(0, TABLE_AT, PTABLE)
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256, 0x420: 0}
    x.update({0x256 + i: 0x4000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    path.write_bytes(body + struct.pack("<BII", 0xff, 0, 0))


def params(**kw):
    v = list(DEFAULTS)
    for n, val in kw.items():
        v[K[n]] = val
    return v


def q23(xs):
    return [max(-(1 << 23), min((1 << 23) - 1, int(round(x * (1 << 23))))) for x in xs]


def peak_ps(mem, syms, samples, inst=1, guard=False, paramfiles=None, split=0, **kw):
    work = mem.parent
    src = work / "in.raw"
    src.write_bytes(b"".join(struct.pack("<i", m) for m in samples))
    out, meter = work / "out.raw", work / "meter.txt"
    pcsv = ",".join(str(x) for x in params(**kw))
    r7 = ",".join(str(2 + 2 * k) for k in range(inst))
    alloc = ",".join(str(1 + 2 * k) for k in range(inst))
    n = len(samples)
    cmd = [str(DSP_HOST), "-mem", str(mem),
           "-init", ",".join(f"{syms['init']:x}" for _ in range(inst)),
           "-proc", ",".join(f"{syms['proc']:x}" for _ in range(inst)),
           "-ctx", "40,41,42", "-inst", str(inst), "-r7", r7, "-alloc", alloc,
           "-audioidx", ",".join(str(k) for k in range(inst)),
           "-inmask", str((1 << inst) - 1),
           "-frames", str(FRAMES), "-blocks", str(n // FRAMES),
           "-in", str(src), "-out", str(out), "-meter", str(meter)]
    if split:
        cmd += ["-split", split if isinstance(split, str) else str(split)]
    if guard:
        cmd += ["-guard", "-dirty", "0x5a"]
    for i in range(inst):
        cmd += ["-params", pcsv]
        if paramfiles:
            cmd += ["-paramfile", str(paramfiles[i])]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit(r.stdout[-2000:] + r.stderr)
    m = re.search(r"core 0 meter: max (\d+) instructions.*?(\d+\.\d+)/sample max", r.stdout)
    if not m:
        sys.exit("no meter line:\n" + r.stdout[-800:])
    clobbers = 0
    cm = re.search(r"(\d+) CLOBBERING", r.stdout)
    if cm:
        clobbers = int(cm.group(1))
    strays = sum(int(x) for x in re.findall(r"(\d+) stray write", r.stdout))
    return dict(max_ps=float(m.group(2)), max_block=int(m.group(1)),
                clobbers=clobbers, strays=strays, stdout=r.stdout)


def bench():
    work = pathlib.Path(tempfile.mkdtemp(prefix="voidbench_"))
    sw, ss = assemble(work, "init:\n\trts\nproc:\n\trts\n", "stub")
    write_mem(sw, work / "stub.mem", table=False)
    vw, vs = assemble(work, (HERE / "void.asm").read_text().replace("$fab1e0", f"${TABLE_AT:x}"), "void")
    write_mem(vw, work / "void.mem")
    blocks = 4096
    sine = q23([0.5 * math.sin(2 * math.pi * 220 * i / 44100) for i in range(FRAMES * blocks)])
    stub = peak_ps(work / "stub.mem", ss, sine)["max_ps"]
    cases = [
        ("defaults", {}),
        ("dear_lfo", dict(BAL=127, REL=127, COLR=0, HPF=127, DRV=127, FDBK=127, MODE=2, ATK=0, WID=127, SRC=0)),
        ("dear_trck", dict(BAL=127, REL=0, COLR=0, HPF=127, DRV=127, FDBK=127, MODE=2, ATK=127, WID=127, SRC=1)),
        ("soft_trck", dict(BAL=127, REL=40, COLR=64, HPF=40, DRV=80, FDBK=64, MODE=1, ATK=60, WID=64, SRC=1)),
    ]
    rows = []
    for name, kw in cases:
        for split in (0, 1, 8, 15):
            raw = peak_ps(work / "void.mem", vs, sine, split=split, **kw)["max_ps"]
            net = round(raw - stub, 2)
            rows.append((f"{name} split {split}", net, raw))
            print(f"{rows[-1][0]:18s} net={net:7.2f}  raw={raw:7.2f}  stub={stub:.2f}")
    worst = max(rows, key=lambda r: r[1])
    print(f"worst {worst[0]} = {worst[1]} executed instructions/sample (null stub subtracted)")
    return worst[1]


def stress(seconds=3):
    work = pathlib.Path(tempfile.mkdtemp(prefix="voidstress_"))
    vw, vs = assemble(work, (HERE / "void.asm").read_text().replace("$fab1e0", f"${TABLE_AT:x}"), "void")
    write_mem(vw, work / "void.mem")
    blocks = int(44100 * seconds / FRAMES)
    inst = 8
    rng = random.Random(1)
    step = 17
    files = []
    for i in range(inst):
        lines = []
        knobs = list(DEFAULTS)
        for b in range(blocks):
            if b % step == 0:
                knobs = [rng.randrange(p.count if p.count else 128) for p in MOD.params]
                knobs[K["BAL"]] = 127
                knobs[K["SRC"]] = rng.choice([0, 1])
            lines.append(f"{b}," + ",".join(map(str, knobs)) + "\n")
        path = work / f"p{i}.csv"
        path.write_text("".join(lines))
        files.append(path)
    noise = q23([(0.25 * math.sin(i * 0.17) + 0.2 * math.cos(i * 0.91)) for i in range(blocks * FRAMES)])
    t0 = time.time()
    st = peak_ps(work / "void.mem", vs, noise, inst=inst, guard=True, paramfiles=files, split="0,3,8,15,1,7,12,0",
                 BAL=127, REL=100, COLR=20, HPF=40, DRV=80, FDBK=64, MODE=2, ATK=40, WID=100, SRC=1)
    print(f"stress {inst} instances, {seconds}s, peak {st['max_ps']}/sample, "
          f"clobbers={st['clobbers']} strays={st['strays']} in {time.time() - t0:.1f}s")
    if st["clobbers"] or st["strays"]:
        sys.exit("stress dirty")
    print("guard clean")
    return st


def main():
    a = argparse.ArgumentParser()
    a.add_argument("cmd", choices=("bench", "stress"))
    a.add_argument("--seconds", type=int, default=3)
    ns = a.parse_args()
    if ns.cmd == "bench":
        bench()
    else:
        stress(ns.seconds)


if __name__ == "__main__":
    main()
