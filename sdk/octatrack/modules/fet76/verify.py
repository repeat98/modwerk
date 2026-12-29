#!/usr/bin/env python3
"""FET76 render gates: the assembled module against its bit-exact model, and the model against the
limiter's published specifications.

Ported from sambanks/octabam tools/verify/verify_fet76.py at ad1523f2 (MIT; the original is in
upstream/tools/verify/). The gates are upstream's unchanged, plus the ones marked as Modwerk's. Modwerk renders fet76.asm straight
through dsp_asm and dsp_host (no octabam audition image, so no effect id is needed), and drops the
generate_asm.py check: fet76.asm is committed as generated, and the bit-exact gate holds it to the
manifest's constants through fet76_ref.fixed().

Gates:
  state seeds   -> the r7 block pre-filled from two seeds renders the same as a clean one (Modwerk's addition)
  bit-exact     -> the output equals fet76_ref.fixed(): defaults, every knob at both ends, every
                   ratio button, BLUE, ATK OFF, a split block, LFO-dirty page words, loud drums-like
                   bursts, noise
  passthrough   -> MIX 0: exact
  the model     -> ratios on a steady tone near 4 / 8 / 12 / 20:1; attack OFF = no gain reduction;
                   THD < 0.5 % at 1 kHz with limiting at the slowest release; the release after held
                   limiting near the knob's time and much faster after a short peak (program-dependent)
  silence       -> silence in, exact zeros out
  sixteen copies -> eight on each core at once, each with its own knobs (moving), split 0..15, signal and
                   junk in its r7 block, against fixed(), which is the arithmetic of 0.1.0 (Modwerk's)
  no mpysu      -> no instruction decodes as mpysu (Modwerk's)

    python3 -B sdk/octatrack/modules/fet76/verify.py
"""
import importlib.util
import math
import os
import pathlib
import re
import struct
import subprocess
import sys
import tempfile

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in (HERE, *HERE.parents) if (p / "sdk/octabam/tools/remix/schema.py").exists())
sys.path.insert(0, str(SDK / "sdk/octabam/tools"))
from runpy import run_path  # noqa: E402

MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
FRAMES = 16
ORG, TABLE_AT = 0x2000, 0x3000
_spec = importlib.util.spec_from_file_location("fet76_ref", HERE / "fet76_ref.py")
REF = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(REF)
FS = 44100
DEFAULTS = {"INPT": 64, "OUTP": 64, "ATK": 100, "REL": 64, "RATI": 3, "MIX": 127, "REV": 0}

FAILS = []


def check(label, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(label)


def q23(x):
    return [max(-(1 << 23), min((1 << 23) - 1, int(round(s * (1 << 23))))) for s in x]


def knobs(**kw):
    k = dict(DEFAULTS); k.update(kw); return k


def words(kn, frac=0):
    return REF.page_words(INPT=kn["INPT"], OUTP=kn["OUTP"], ATK=kn["ATK"], REL=kn["REL"], RATI=kn["RATI"],
                          MIX=kn["MIX"], REV=kn["REV"], frac=frac)


def tone(level_dbfs_peak, n, f=1000.0):
    t = np.arange(n) / FS
    return 10 ** (level_dbfs_peak / 20) * np.sin(2 * np.pi * f * t)


def bursts(n, seed=1):
    """kick-like bursts on a quieter bed: what a peak limiter does on a master."""
    rng = np.random.default_rng(seed)
    x = 0.05 * rng.standard_normal(n)
    step = int(FS * 60 / 132 / 4)
    for k in range(0, n, 4 * step):
        L = min(int(0.2 * FS), n - k)
        t = np.arange(L) / FS
        x[k:k + L] += 0.95 * np.sin(2 * np.pi * (50 * t + 4 * (1 - np.exp(-t / 0.03)))) * np.exp(-t / 0.08)
    return np.clip(x, -0.999, 0.999)


def run_gates(render, dirty_words=True):
    """render(L_q23, R_q23, knobs, split=0, pfrac=0) -> (L, R)."""
    n = 8192
    rng = np.random.default_rng(7)
    sig = {
        "tone -6 dBFS": q23(tone(-6, n)),
        "drums-like bursts": q23(bursts(n)),
        "noise -12 dBFS": q23(0.25 * rng.standard_normal(n).clip(-3.9, 3.9)),
    }
    cases = [("defaults", knobs())]
    for k, lo, hi in (("INPT", 0, 127), ("OUTP", 0, 127), ("ATK", 1, 127), ("REL", 0, 127), ("MIX", 0, 126)):
        cases += [(f"{k} {lo}", knobs(**{k: lo})), (f"{k} {hi}", knobs(**{k: hi}))]
    for r in range(5):
        cases.append((f"RATI {r}, INPT 100", knobs(RATI=r, INPT=100)))
        cases.append((f"RATI {r}, INPT 100, fast, BLUE", knobs(RATI=r, INPT=100, ATK=127, REL=127, REV=1)))
    cases += [("RATI 7 (a stale byte: ALL)", knobs(RATI=7, INPT=110)),
              ("ATK 0 (OFF), INPT 127", knobs(ATK=0, INPT=127)),
              ("everything loud", knobs(INPT=127, OUTP=127, ATK=127, REL=127, RATI=4, REV=1)),
              ("ATK 0, INPT 127, OUTP 127 (the gain past the guard bits)", knobs(ATK=0, INPT=127, OUTP=127)),
              ("ATK 0, INPT 110, OUTP 127", knobs(ATK=0, INPT=110, OUTP=127))]
    print("bit-exact (dsp_host vs fixed()):")
    for sname, x in sig.items():
        worst = 0
        for label, kn in cases:
            L, R = render(x, x[::-1], kn)
            fL, fR, _ = REF.fixed(x, x[::-1], words(kn))
            d = max(max(abs(a - b) for a, b in zip(L, fL)), max(abs(a - b) for a, b in zip(R, fR)))
            if d:
                check(f"{sname}, {label}", False, f"max |dsp - model| = {d} LSB")
            worst = max(worst, d)
        check(f"{sname}: {len(cases)} knob sets", worst == 0, f"max |dsp - model| = {worst} LSB")
    x = sig["drums-like bursts"]
    kn = knobs(INPT=100, ATK=127, REL=127)
    L, R = render(x, x, kn, split=7)
    fL, fR, _ = REF.fixed(x, x, words(kn))
    check("a block split at frame 7", max(abs(a - b) for a, b in zip(L, fL)) == 0)
    if dirty_words:
        L, R = render(x, x, kn, pfrac=0xa5)
        fL, fR, _ = REF.fixed(x, x, words(kn, frac=0xa5))
        check("LFO-dirty page words ($a5)", max(abs(a - b) for a, b in zip(L, fL)) == 0)
    else:
        print("  [info] LFO-dirty page words: skipped -- this dsp_host has no -pword")
    # ATK 0 (no limiting) with every gain up: the output must clip, never wrap to the other sign
    ramp = q23(np.concatenate([np.linspace(0, 0.99, 2048), np.full(1024, 0.99), np.linspace(0, -0.99, 2048)]))
    for kn in (knobs(ATK=0, INPT=127, OUTP=127), knobs(ATK=0, INPT=110, OUTP=127), knobs(ATK=0, INPT=127, OUTP=110)):
        L, R = render(ramp, ramp, kn)
        bad = sum(1 for x, y in zip(ramp, L) if x * y < 0 and abs(x) > (1 << 16))
        check(f"no wrap: a ramp to +-0.99 at ATK 0, INPT {kn['INPT']}, OUTP {kn['OUTP']}", bad == 0,
              f"{bad} samples of the wrong sign, peak {max(abs(v) for v in L) / (1 << 23):.3f}")
    print("passthroughs:")
    L, R = render(x, x, knobs(MIX=0, INPT=127, OUTP=127, ATK=127, RATI=4, REV=1))
    check("MIX 0: exact with every other knob at an extreme", L == x)
    L, R = render([0] * 4096, [0] * 4096, knobs(INPT=127))
    check("silence in -> exact zeros out", not any(L) and not any(R))
    # ---- the model against the specifications (on the model's fixed output: the same numbers the dump gives) ----------------------
    print("the published specifications (fixed-point model):")

    def peak_db(v, k=4410):
        return 20 * math.log10(max(max(abs(s) for s in v[-k:]) / (1 << 23), 1e-9))

    for r, want, thr in ((0, 4, -20), (1, 8, -17), (2, 12, -15), (3, 20, -13)):
        a = q23(tone(thr + 3, 22050)); b = q23(tone(thr + 9, 22050))
        oa = peak_db(REF.fixed(a, a, words(knobs(RATI=r)))[0])
        ob = peak_db(REF.fixed(b, b, words(knobs(RATI=r)))[0])
        ratio = 6 / max(ob - oa, 1e-6)
        check(f"RATI {r}: {want}:1 from 3 to 9 dB over its threshold", 0.8 * want <= ratio <= 1.15 * want,
              f"measured {ratio:.1f}:1")
    a = q23(tone(0, 22050))
    o = REF.fixed(a, a, words(knobs(ATK=0, INPT=64)))[2]
    check("ATK 0: the OFF click, no gain reduction", o["uA"] == 0)
    a = q23(tone(-3, 44100))
    out = REF.fixed(a, a, words(knobs(RATI=3, REL=0, ATK=100)))[0]
    y = np.array(out[-22050:], float) * np.hanning(22050)
    Y = np.abs(np.fft.rfft(y))
    h1 = Y[500 - 3:500 + 4].max()
    hs = [Y[500 * h - 3:500 * h + 4].max() / h1 for h in range(2, 8)]
    thd = 100 * math.sqrt(sum(v * v for v in hs))
    check("THD < 0.5 % at 1 kHz, 10 dB of limiting, REL 0 (the specification)", thd < 0.5, f"{thd:.2f} %")
    for hold, lo, hi in ((0.005, 0.0, 0.040), (1.0, 0.150, 0.400)):
        burst = q23(np.concatenate([tone(-3, int(hold * FS)), np.zeros(FS)]))
        tr = []
        REF.fixed(burst, burst, words(knobs(RATI=3, REL=64, ATK=100)), trace=tr)
        g = np.array([20 * math.log10(max(t[2], 1) / 0x400000) for t in tr])
        k0 = int(hold * FS)
        g0 = g[k0 - 1]
        t37 = np.argmax(g[k0:] >= 0.37 * g0) / FS
        check(f"release after {hold * 1000:.0f} ms of limiting, REL 64: {lo * 1000:.0f}..{hi * 1000:.0f} ms",
              lo <= t37 <= hi, f"{t37 * 1000:.0f} ms (GR {-g0:.1f} dB)")
    return FAILS


def _tool(name, sub):
    env = os.environ.get(name.upper())
    if env:
        return pathlib.Path(env)
    for base in (HERE, *HERE.parents, pathlib.Path.home() / ".cache/modwerk-upstream"):
        for root in (base, base / "sdk" / "octabam", base / "octabam"):
            p = root / "vendor/dsp56300/build/source" / sub
            if p.exists():
                return p
    sys.exit(f"[FAIL] {sub} not found: npm run upstream:tools, then make setup in that octabam checkout, "
             f"or set {name.upper()}")


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def junk_words(v, n):
    out = []
    for _ in range(n):
        v ^= (v << 13) & 0xffffff
        v ^= v >> 17
        v ^= (v << 5) & 0xffffff
        out.append(v & 0xffffff)
    return out


def build(work, org=ORG, table_at=TABLE_AT):
    """Assemble at org with the table at table_at -> (memory image without its end mark, symbols, code words, file)."""
    tag = f"f{org:x}"
    asm, blob, sym = work / f"{tag}.asm", work / f"{tag}.bin", work / f"{tag}.sym"
    asm.write_text((HERE / "fet76.asm").read_text().replace("$fab1e0", f"${table_at:x}"))
    r = subprocess.run([str(_tool("dsp_asm", "dsp_host/dsp_asm")), "-in", str(asm), "-org", f"{org:x}",
                        "-out", str(blob), "-sym", str(sym)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    assert org + len(words) <= table_at, "code runs into the table"
    body = rec(0, org, words) + rec(0, table_at, list(MOD.dsp.ptable))
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: 16, 0x20e: 0, 0x213: 0x256}
    x.update({0x256 + i: 0x4000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    return body, syms, words, blob


END = struct.pack("<BII", 0xff, 0, 0)


def dsp_host_render():
    host = _tool("dsp_host", "dsp_host/dsp_host")
    K = MOD.knob_map()
    work = pathlib.Path(tempfile.mkdtemp(prefix="fet76gate_"))
    body, syms, words, _ = build(work)
    mems = {}
    for seed in (None, 0x5a17c3, 0x93e04b):
        # pre-init garbage in the r7 block (X:$6100): init must clear what proc reads first
        junk = b"" if seed is None else rec(1, 0x6100, junk_words(seed, 0x84))
        mems[seed] = work / f"f{seed or 0:x}.mem"
        mems[seed].write_bytes(body + junk + END)
    print(f"assembled {len(words)} words, table {len(MOD.dsp.ptable)}; "
          f"init P:{syms['init']:04x} proc P:{syms['proc']:04x}")

    def render(L, R, kn, split=0, pfrac=0, seed=None):
        mem = mems[seed]
        n = len(L) - len(L) % FRAMES
        src, out = work / "in.raw", work / "out.raw"
        inter = []
        for a, b in zip(L[:n], R[:n]):
            inter += [a, b]
        src.write_bytes(b"".join(struct.pack("<i", m) for m in inter))
        pv = [0] * 12
        for name, v in kn.items():
            pv[K[name]] = v
        cmd = [str(host), "-mem", str(mem), "-init", f"{syms['init']:x}", "-proc", f"{syms['proc']:x}",
               "-ctx", "40,41,42", "-inst", "1", "-r7", "1", "-alloc", "0", "-inmask", "1", "-stereo",
               "-frames", str(FRAMES), "-blocks", str(n // FRAMES),
               "-in", str(src), "-out", str(out),
               "-params", ",".join(str(x) for x in pv)]
        if split:
            cmd += ["-split", str(split)]
        if pfrac:
            cmd += ["-pword", ",".join(f"0:{K[nm]:x}={((kn[nm] & 0x7f) << 16) | (pfrac << 8):x}"
                                       for nm in ("INPT", "OUTP", "ATK", "REL", "RATI", "MIX"))]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            sys.exit(f"dsp_host failed for {kn}:\n{r.stdout}\n{r.stderr}")
        w = struct.unpack(f"<{len(out.read_bytes()) // 4}i", out.read_bytes())
        return list(w[0::2])[:n], list(w[1::2])[:n]
    return render


def sixteen_copies(blocks=160):
    """Eight copies on each core in one run; copy k is split at frame k and has its own signal and knob moves."""
    work = pathlib.Path(tempfile.mkdtemp(prefix="fet76copies_"))
    K, n, rng = MOD.knob_map(), blocks * FRAMES, np.random.default_rng(76)
    top = {"INPT": 127, "OUTP": 127, "ATK": 127, "REL": 127, "RATI": 4, "MIX": 127, "REV": 1}
    mems, syms = [], []
    for core, (org, table_at) in enumerate(((ORG, TABLE_AT), (0x2345, 0x3456))):
        body, sy, _, _ = build(work, org, table_at)
        junk = b"".join(rec(1, 0x6100 + 0x100 * i, junk_words((0x5a17c3, 0x93e04b)[i % 2] + 16 * core + i, 0x84))
                        for i in range(8))
        mems.append(work / f"core{core}.mem"); mems[core].write_bytes(body + junk + END); syms.append(sy)
    sig, rows = [], []
    for k in range(16):
        x = {0: rng.uniform(-1, 1, (2, n)), 1: np.where(rng.random((2, n)) < 0.5, -1.0, 1.0),
             2: np.array([bursts(n, k), np.zeros(n)]), 3: 1e-3 * rng.uniform(-1, 1, (2, n))}[k % 4]
        if k % 5 == 4:
            x[:, : n // 3] = 0                              # silence, then the signal
        sig.append([q23(x[0]), q23(x[1])])
        now, mine = {kk: int(rng.integers(0, v + 1)) for kk, v in top.items()}, []
        for b in range(blocks):
            if b % (1, 1, 7, 40)[k // 4] == 0:              # every block .. every 40th
                for kk, v in top.items():
                    now[kk] = int(rng.choice([0, v, rng.integers(0, v + 1), now[kk]]))
            mine.append(dict(now))
        rows.append(mine)
    cmd = [str(_tool("dsp_host", "dsp_host/dsp_host")), "-mem", str(mems[0]), "-memB", str(mems[1]),
           "-ctx", "40,41,42", "-ctxB", "40,41,42", "-inst", "16", "-stereo", "-frames", str(FRAMES), "-blocks", str(blocks),
           "-core", ",".join(["0"] * 8 + ["1"] * 8), "-r7", ",".join(str(1 + k % 8) for k in range(16)),
           "-alloc", ",".join(str(1 + k % 8) for k in range(16)),
           "-audioidx", ",".join("01234578"[k % 8] for k in range(16)),       # 6 would sit on the control words
           "-init", ",".join(f"{syms[k // 8]['init']:x}" for k in range(16)),
           "-proc", ",".join(f"{syms[k // 8]['proc']:x}" for k in range(16)),
           "-split", ",".join(str(k) for k in range(16)), "-out", str(work / "out")]
    ins = []
    for k in range(16):
        (work / f"in{k}").write_bytes(np.array(sig[k], dtype="<i4").T.tobytes()); ins.append(str(work / f"in{k}"))
        lines = []
        for b, kn in enumerate(rows[k]):
            pv = [0] * 12
            for name, v in kn.items():
                pv[K[name]] = v
            lines.append(",".join(map(str, [b, *pv])))
        (work / f"p{k}").write_text("\n".join(lines) + "\n")
        cmd += ["-params", lines[0].split(",", 1)[1], "-paramfile", str(work / f"p{k}")]
    r = subprocess.run(cmd + ["-in", ",".join(ins)], capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"dsp_host failed for sixteen copies:\n{r.stdout[-2000:]}\n{r.stderr}")
    print("sixteen copies, eight a core, splits 0..15, moving knobs:")
    for k in range(16):
        got = np.frombuffer((work / ("out" if k == 0 else f"out.i{k}")).read_bytes(), dtype="<i4").reshape(-1, 2).T
        fL, fR, _ = REF.fixed(*sig[k], [words(kn) for kn in rows[k]])
        d = int(np.abs(got - np.array([fL, fR])).max())
        check(f"copy {k}: core {k // 8}, split {k}", d == 0 and got.any(), f"max |dsp - model| = {d} LSB")


def no_mpysu():
    work = pathlib.Path(tempfile.mkdtemp(prefix="fet76dis_"))
    dis = _tool("dsp_disasm", "disassemble/dsp56kDisassemble")
    text = subprocess.run([str(dis), "-in", str(build(work)[3]), "-pc", f"{ORG:x}", "-le"],
                          capture_output=True, text=True).stdout
    check("no mpysu anywhere", len(re.findall(r"\bmac\b|\bmpy\b", text)) > 20 and "mpysu" not in text and "macsu" not in text)


class Gate:
    """The state check module:doctor looks for: the same render from two pre-filled r7 blocks."""

    def __init__(self, render):
        self.render = render

    def two_seeds(self, x, kn):
        ref = self.render(x, x[::-1], kn)
        for seed in (0x5a17c3, 0x93e04b):
            check(f"r7 block filled from seed ${seed:06x}: same output, {kn}", self.render(x, x[::-1], kn, seed=seed) == ref)


def main():
    render = dsp_host_render()
    print("state seeds:")
    gate = Gate(render)
    x = q23(bursts(4096))
    for kn in (knobs(), knobs(INPT=127, ATK=127, REL=127, RATI=4, REV=1)):
        gate.two_seeds(x, kn)
    no_mpysu()
    sixteen_copies()
    fails = run_gates(render)
    if fails:
        sys.exit(f"[FAIL] fet76 verify: {len(fails)} gate(s) failed")
    print("fet76 verify: all gates pass")


if __name__ == "__main__":
    main()
