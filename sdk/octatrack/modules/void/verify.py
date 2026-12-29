#!/usr/bin/env python3
"""VOID SCRAPE render gates vs void_ref.py (Modwerk LFO/TRCK cut).

Assembles void.asm with dsp_asm (RINGBANK pattern) so FX id 0x21 needs no
card remix. AB/CD/EXT gates are deferred with the base input-capture work.
"""
import importlib.util
import math
import os
import pathlib
import struct
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in (HERE, *HERE.parents) if (p / "sdk/octabam/tools/remix/schema.py").exists())
sys.path.insert(0, str(SDK / "sdk/octabam/tools"))
from runpy import run_path

MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
K = MOD.knob_map()
DEFAULTS = [(p.default or 0) for p in MOD.params]
PTABLE = list(MOD.dsp.ptable)
ORG, TABLE_AT = 0x2000, 0x3000
FRAMES = 16
FS = 44100.0
RAIL = 1 << 23

_spec = importlib.util.spec_from_file_location("void_ref", HERE / "void_ref.py")
REF = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(REF)


def _tool(name, sub):
    env = os.environ.get(name.upper())
    if env:
        return pathlib.Path(env)
    for base in (HERE, *HERE.parents, pathlib.Path.home() / ".cache/modwerk-upstream"):
        for root in (base, base / "sdk" / "octabam", base / "octabam"):
            p = root / "vendor/dsp56300/build/source" / sub
            if p.exists():
                return p
    sys.exit(f"[FAIL] {sub} not found: build the vendor tree or set {name.upper()}")


DSP_ASM = _tool("dsp_asm", "dsp_host/dsp_asm")
DSP_HOST = _tool("dsp_host", "dsp_host/dsp_host")


def assemble(work):
    text = (HERE / "void.asm").read_text().replace("$fab1e0", f"${TABLE_AT:x}")
    asm, blob, sym = work / "v.asm", work / "v.bin", work / "v.sym"
    asm.write_text(text)
    r = subprocess.run([str(DSP_ASM), "-in", str(asm), "-org", f"{ORG:x}",
                        "-out", str(blob), "-sym", str(sym)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    return words, syms


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def write_mem(words, path, *, seed=None, r7_bases=(0x6200,)):
    body = rec(0, ORG, words) + rec(0, TABLE_AT, PTABLE)
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256, 0x420: 0}
    x.update({0x256 + i: 0x4000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    # Pre-init garbage in each instance's r7 block (dsp_host: X:$6000 + $100 * index): init must clear before first read.
    if seed is not None:
        junk = []
        x = seed & 0xffffff
        for _ in range(0x84):
            x ^= (x << 13) & 0xffffff
            x ^= x >> 17
            x ^= (x << 5) & 0xffffff
            junk.append(x & 0xffffff)
        for base in r7_bases:
            body += rec(1, base, junk)
    path.write_bytes(body + struct.pack("<BII", 0xff, 0, 0))


def params(**kw):
    v = list(DEFAULTS)
    for name, val in kw.items():
        v[K[name]] = val
    return v


def q23(xs):
    return [max(-(1 << 23), min((1 << 23) - 1, int(round(x * (1 << 23))))) for x in xs]


def render(work, mem, syms, samples, inst=1, **kw):
    n = len(samples) - len(samples) % FRAMES
    src, out = work / "in.raw", work / "out.raw"
    src.write_bytes(b"".join(struct.pack("<i", m) for m in samples[:n]))
    pcsv = ",".join(str(x) for x in params(**kw))
    r7 = ",".join(str(2 + 3 * k) for k in range(inst))
    alloc = ",".join(str(1 + 2 * k) for k in range(inst))
    cmd = [str(DSP_HOST), "-mem", str(mem),
           "-init", ",".join(f"{syms['init']:x}" for _ in range(inst)),
           "-proc", ",".join(f"{syms['proc']:x}" for _ in range(inst)),
           "-ctx", "40,41,42", "-inst", str(inst), "-r7", r7, "-alloc", alloc,
           "-audioidx", ",".join(str(k) for k in range(inst)),
           "-inmask", str((1 << inst) - 1),
           "-frames", str(FRAMES), "-blocks", str(n // FRAMES),
           "-in", str(src), "-out", str(out)]
    for _ in range(inst):
        cmd += ["-params", pcsv]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"dsp_host failed for {kw}:\n{r.stdout}\n{r.stderr}")
    outs = []
    for k in range(inst):
        p = out if k == 0 else pathlib.Path(f"{out}.i{k}")
        w = struct.unpack(f"<{len(p.read_bytes()) // 4}i", p.read_bytes())
        outs.append((list(w[0::2])[:n], list(w[1::2])[:n]))
        if k:
            p.unlink(missing_ok=True)
    return outs[0] if inst == 1 else outs


def main():
    work = pathlib.Path(tempfile.mkdtemp(prefix="voidgate_"))
    words, syms = assemble(work)
    mem = work / "v.mem"
    write_mem(words, mem)
    print(f"assembled {len(words)} words, table {len(PTABLE)}; "
          f"init P:{syms['init']:04x} proc P:{syms['proc']:04x}")

    fails = []

    def check(label, ok, detail=""):
        print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
        if not ok:
            fails.append(label)

    def _param(name: bytes):
        for p in MOD.params:
            if p.name == name:
                return p
        return None

    _src = _param(b"SRC")
    check("SRC LFO TRCK only", _src is not None and _src.count == 2
          and tuple(_src.labels) == ("LFO", "TRCK"))
    check("no EXT on page", _param(b"EXT") is None)
    check("ten named params", sum(1 for p in MOD.params if p.name) == 10)
    check("fx2 id 0x21", MOD.menu.fx2_id == 0x21)
    check("default SRC LFO", DEFAULTS[K["SRC"]] == 0)

    n = FRAMES * 40
    ramp = q23([(-0.9 + 1.8 * i / (n - 1)) for i in range(n)])
    noise = q23([0.2 * math.sin(i * 12.9898) * math.cos(i * 78.233) for i in range(n)])
    silence = [0] * n

    L, R = render(work, mem, syms, ramp, BAL=0, DRV=0, FDBK=0, HPF=0, COLR=127, REL=40)
    check("BAL0 open passthrough", max(abs(a - b) for a, b in zip(L, ramp)) <= 1)

    L, R = render(work, mem, syms, noise, BAL=0, DRV=0, FDBK=0, HPF=0, COLR=127, REL=40)
    check("BAL0 noise passthrough", max(abs(a - b) for a, b in zip(L, noise)) <= 1)

    sine = [0.5 * math.sin(2 * math.pi * 220 * i / FS) for i in range(n)]
    L, R = render(work, mem, syms, q23(sine), BAL=127, REL=90, MODE=0, DRV=0, FDBK=0,
                  COLR=127, HPF=0, WID=0, SRC=0)
    ref_l, _ = REF.process_block(sine, sine, bal=127, rate=90, shape=0, depth=127,
                                 drive=0, fdbk=0, color=127, hpf=0, wid=0)
    err = max(abs(a - b) for a, b in zip(L, q23(ref_l)))
    check("AM noise vs ref", err <= 64, f"max|LSB|={err}")

    # #2610: loud dry against opposite-polarity noise; noise − dry must not clip before BAL scales it.
    loud = [0.95 * math.sin(2 * math.pi * 55 * i / FS) for i in range(n)]
    for bal in (1, 64, 127):
        L, R = render(work, mem, syms, q23(loud), BAL=bal, REL=90, MODE=0, DRV=0, FDBK=0,
                      COLR=127, HPF=0, WID=0, SRC=0)
        ref_l, ref_r = REF.process_block(loud, loud, bal=bal, rate=90, shape=0,
                                         drive=0, fdbk=0, color=127, hpf=0, wid=0)
        err = max(abs(a - b) for a, b in zip(L + R, q23(ref_l + ref_r)))
        check(f"BAL{bal} loud opposite polarity vs ref", err <= 64, f"max|LSB|={err}")

    L, R = render(work, mem, syms, q23(sine), BAL=127, REL=60, MODE=0, DRV=40, FDBK=0,
                  COLR=127, HPF=0, WID=0, SRC=0)
    ref_l, _ = REF.process_block(sine, sine, bal=127, rate=60, shape=0, depth=80,
                                 drive=40, fdbk=0, color=127, hpf=0, wid=0)
    err = max(abs(a - b) for a, b in zip(L, q23(ref_l)))
    check("DRV on noise vs ref", err <= (1 << 19), f"max|LSB|={err}")
    L_fb, _ = render(work, mem, syms, q23(sine), BAL=127, REL=60, MODE=0, DRV=40, FDBK=64,
                     COLR=127, HPF=0, WID=0, SRC=0)
    check("FDBK changes noise path",
          max(abs(a - b) for a, b in zip(L, L_fb)) > (1 << 12))

    L_d, _ = render(work, mem, syms, q23(sine), BAL=0, DRV=127, FDBK=127, COLR=0, HPF=127,
                    REL=90, SRC=0)
    check("BAL0 ignores DRV/FDBK", max(abs(a - b) for a, b in zip(L_d, q23(sine))) <= 4)

    Lw0, Rw0 = render(work, mem, syms, silence, BAL=127, REL=40, DRV=0, FDBK=0, COLR=127,
                      HPF=0, WID=0, SRC=0)
    check("WID0 L==R", max(abs(a - b) for a, b in zip(Lw0, Rw0)) == 0)
    Lw1, Rw1 = render(work, mem, syms, silence, BAL=127, REL=40, DRV=0, FDBK=0, COLR=127,
                      HPF=0, WID=127, SRC=0)
    check("WID127 L≠R", max(abs(a - b) for a, b in zip(Lw1, Rw1)) > 1000)
    mono0 = [a + b for a, b in zip(Lw0, Rw0)]
    mono1 = [a + b for a, b in zip(Lw1, Rw1)]
    check("WID127 mono keeps mid", sum(abs(x) for x in mono1) * 2 > sum(abs(x) for x in mono0) + 1)

    Lo, _ = render(work, mem, syms, silence, BAL=127, REL=40, DRV=0, FDBK=0, COLR=127, HPF=0,
                   WID=0, SRC=0)
    Lc, _ = render(work, mem, syms, silence, BAL=127, REL=40, DRV=0, FDBK=0, COLR=0, HPF=0,
                   WID=0, SRC=0)
    check("COLR closed ≠ open", max(abs(a - b) for a, b in zip(Lo, Lc)) > 1000)

    sine = [0.3 * math.sin(2 * math.pi * 220 * i / FS) for i in range(n)]
    L, R = render(work, mem, syms, q23(sine), BAL=127, REL=60, MODE=0, DRV=80, FDBK=80,
                  COLR=127, HPF=0, WID=0, SRC=0)
    tail = L[n // 2:]
    mean = sum(tail) / len(tail)
    peak = max(abs(x) for x in tail)
    check("FDBK+DRV not DC-silent", abs(mean) < peak * 0.35 and peak > (1 << 20))

    dear = {k: MOD.dear[k] for k in MOD.dear}
    L, R = render(work, mem, syms, noise, **dear)
    check("dear render", len(L) == n and max(abs(x) for x in L + R) < (1 << 23))

    def rail_hits(samples):
        return sum(1 for x in samples if x <= -RAIL or x >= RAIL - 1)

    n_long = int(3.0 * FS)
    n_long -= n_long % FRAMES
    long_in = q23([0.2 * math.sin(2 * math.pi * 110 * i / FS) for i in range(n_long)])
    max_kw = {p.name.decode("latin1"): (p.count - 1) if p.count else 0
              for p in MOD.params if p.name}
    max_kw["SRC"] = 0
    L, R = render(work, mem, syms, long_in, **max_kw)
    hits = rail_hits(L + R)
    n_samp = len(L) + len(R)
    check("max-knob rail hits <1% ~3s", hits * 100 < n_samp, f"hits={hits}/{n_samp}")

    outs = render(work, mem, syms,
                  q23([0.25 * math.sin(2 * math.pi * 220 * i / FS) for i in range(n)]),
                  inst=2, BAL=64, DRV=40, FDBK=40, SRC=0)
    for i, (Li, Ri) in enumerate(outs):
        energy = sum(abs(x) for x in Li[n // 4:])
        pk = max(abs(x) for x in Li + Ri)
        check(f"two-instance[{i}] has energy", energy > 10_000, f"e={energy}")
        check(f"two-instance[{i}] peak under rail", pk < RAIL and rail_hits(Li + Ri) == 0)

    track_L, _ = render(work, mem, syms,
                        q23([0.2 * math.sin(2 * math.pi * 220 * i / FS) for i in range(n)]),
                        SRC=1, BAL=127, COLR=127, HPF=0, ATK=0, REL=0, WID=0)
    check("TRCK follows own audio", sum(abs(v) for v in track_L) > (1 << 20))

    # two_seeds: same audio from two different pre-init state fills (init clears r7).
    def _seeded(seed):
        path = work / f"v.seed{seed:x}.mem"
        write_mem(words, path, seed=seed)
        return render(work, path, syms, silence, BAL=127, REL=40, DRV=0, FDBK=0,
                      COLR=127, HPF=0, WID=0, SRC=0)

    a_l, a_r = _seeded(0x5a5a5a)
    b_l, b_r = _seeded(0x3c96e1)
    same = a_l == b_l and a_r == b_r

    class _Gate:
        def two_seeds(self, name, ok, detail=""):
            check(name, ok, detail)

    _Gate().two_seeds("2 the same output from state filled with two seeds", same,
                      "" if same else "state word read before write")

    from identity import compare
    same, what = compare()
    check(f"sample for sample the published 0.1.1 engine: {what}", same)

    if fails:
        sys.exit(f"{len(fails)} void gate(s) failed: {fails}")
    print("verify_void: all gates passed")


if __name__ == "__main__":
    main()
