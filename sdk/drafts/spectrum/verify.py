#!/usr/bin/env python3
"""SPECTRUM render gates: the port against the original, then upstream's filter gates.

Ported from sambanks/octabam tools/verify/verify_spectrum.py at ad1523f2 (MIT; the original is in
upstream/tools/verify/). Modwerk renders spectrum.asm straight through dsp_asm and dsp_host (no
octabam audition image, so no effect id is needed), as FET76's and VOID's ports do.

Gates:
  identity    -> LADR, SEM and ISO render bit-identical to upstream's spectrum.asm on FX1 (the
                 original, with its VOWL tables in the P table), over knob sets and noise
  FX2 live    -> an FX2 instance renders the same as an FX1 one (upstream ran FX2 as a dry pass)
  old VOWL    -> a part saved with MODE 3 (upstream's VOWL) renders as SEM, bounded
  state seeds -> the r7 block pre-filled from two seeds renders the same as a clean one
  upstream    -> the bypass, LP/SEM/SHPE, ISO against capacitor2_ref.py, ENV and LFO, the BP taper,
                 RES 127 bounded, LADR's 4-pole slope and resonance, every knob at both extremes
                 (VOWL's and the FX1-only gates are gone with them)

    python3 -B sdk/drafts/spectrum/verify.py
"""
import ast
import importlib.util
import math
import os
import pathlib
import random
import struct
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SDK = next(p for p in (HERE, *HERE.parents) if (p / "sdk/octabam/tools/remix/schema.py").exists())
sys.path.insert(0, str(SDK / "sdk/octabam/tools"))
from runpy import run_path  # noqa: E402

MOD = run_path(str(HERE / "manifest.py"))["MODULE"]
K = MOD.knob_map()
UPSTREAM = HERE / "upstream/modules/spectrum"
FRAMES, N, SR = 16, 6000, 44100   # FRAMES is also X:0x20d, which dsp_host loads into n7
ORG, TABLE_AT = 0x2000, 0x3000
DEFAULTS = [(p.default or 0) for p in MOD.params]
_spec = importlib.util.spec_from_file_location("capacitor2_ref", HERE / "capacitor2_ref.py")
C2 = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(C2)

fails = []


def check(label, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
    if not ok:
        fails.append(label)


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


DSP_ASM, HOST = _tool("dsp_asm", "dsp_host/dsp_asm"), _tool("dsp_host", "dsp_host/dsp_host")
WORK = pathlib.Path(tempfile.mkdtemp(prefix="spectrumgate_"))


def rec(sp, addr, words):
    return struct.pack("<BII", sp, addr, len(words)) + struct.pack(f"<{len(words)}I", *words)


def upstream_ptable():
    """G2_TABLE + COS_TABLE + VOWL_ER from the original manifest (which imports octabam-only modules)."""
    tree = ast.parse((UPSTREAM / "manifest.py").read_text())
    vals = {t.id: ast.literal_eval(n.value) for n in tree.body if isinstance(n, ast.Assign)
            for t in n.targets if isinstance(t, ast.Name) and t.id in ("G2_TABLE", "COS_TABLE", "VOWL_ER")}
    return vals["G2_TABLE"] + vals["COS_TABLE"] + vals["VOWL_ER"]


def build(asm_path, ptable, tag):
    """Assemble one source; returns (entry points, {seed: mem path})."""
    asm, blob, sym = WORK / f"{tag}.asm", WORK / f"{tag}.bin", WORK / f"{tag}.sym"
    asm.write_text(asm_path.read_text().replace("$fab1e0", f"${TABLE_AT:x}"))
    r = subprocess.run([str(DSP_ASM), "-in", str(asm), "-org", f"{ORG:x}", "-out", str(blob), "-sym", str(sym)],
                       capture_output=True, text=True)
    if r.returncode:
        sys.exit(f"[FAIL] dsp_asm {tag}: {r.stdout}{r.stderr}")
    syms = {k: int(v, 16) for k, v in (l.split() for l in sym.read_text().splitlines() if l.strip())}
    code = blob.read_bytes()
    words = [int.from_bytes(code[i:i + 3], "little") for i in range(0, len(code), 3)]
    assert ORG + len(words) <= TABLE_AT, "code runs into the table"
    body = rec(0, ORG, words) + rec(0, TABLE_AT, list(ptable))
    # 0x213 -> an allocator entry below 0x4000: upstream's init reads it and runs FX1 live
    x = {0x415: 0x700, 0x416: 0x700, 0x419: 0, 0x208: 0x500, 0x20a: 0x6000,
         0x20c: 0, 0x20d: FRAMES, 0x20e: 0, 0x213: 0x256}
    x.update({0x256 + i: 0x1000 for i in range(16)})
    for a, v in x.items():
        body += rec(1, a, [v])
    mems = {}
    for seed in (None, 0x5a17c3, 0x93e04b):
        junk = b""
        if seed is not None:  # pre-init garbage in the whole r7 block (dsp_host: r7 = X:0x10000 + idx * 0x100)
            v, ws = seed, []
            for _ in range(0x80):
                v ^= (v << 13) & 0xffffff
                v ^= v >> 17
                v ^= (v << 5) & 0xffffff
                ws.append(v & 0xffffff)
            junk = rec(1, 0x10100, ws) + rec(1, 0x10200, ws)
        mems[seed] = WORK / f"{tag}{seed or 0:x}.mem"
        mems[seed].write_bytes(body + junk + struct.pack("<BII", 0xff, 0, 0))
    print(f"{tag}: assembled {len(words)} words, table {len(ptable)}; init P:{syms['init']:04x} proc P:{syms['proc']:04x}")
    return (syms["init"], syms["proc"]), mems


MINE = build(HERE / "spectrum.asm", MOD.dsp.ptable, "spectrum")
ORIG = build(UPSTREAM / "spectrum.asm", upstream_ptable(), "upstream")


def params(**kw):
    v = list(DEFAULTS)
    for name, val in kw.items():
        v[K[name]] = val
    return v


LP = 1                       # SEM: upstream's gates default to it
ISO = 2
BP = dict(MODE=1, SHPE=64)   # SEM's bandpass stop


def render(samples, slot="fx1", build_=None, seed=None, right=None, **kw):
    """samples: ints in Q23, fed to L (R gets `right` or the same). Returns (L, R)."""
    kw.setdefault("MODE", LP)
    (init, proc), mems = build_ or MINE
    right = samples if right is None else right
    n = len(samples) - len(samples) % FRAMES
    src, out = WORK / "in.raw", WORK / "out.raw"
    inter = []
    for a, b in zip(samples[:n], right[:n]):
        inter += [a, b]
    src.write_bytes(b"".join(struct.pack("<i", m) for m in inter))
    r7, alloc = ("1", "0") if slot == "fx1" else ("2", "1")
    cmd = [str(HOST), "-mem", str(mems[seed]), "-init", f"{init:x}", "-proc", f"{proc:x}",
           "-ctx", "40,41,42", "-inst", "1", "-r7", r7, "-alloc", alloc, "-inmask", "1", "-stereo",
           "-frames", str(FRAMES), "-blocks", str(n // FRAMES),
           "-in", str(src), "-out", str(out),
           "-params", ",".join(str(x) for x in params(**kw))]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        sys.exit(f"dsp_host failed for {kw}:\n{r.stdout}\n{r.stderr}")
    d = out.read_bytes()
    w = struct.unpack(f"<{len(d) // 4}i", d)
    return list(w[0::2])[:n], list(w[1::2])[:n]


def tone(hz, amp=0.4, n=N):
    return [int(amp * 8388607 * math.sin(2 * math.pi * hz * i / SR)) for i in range(n)]


def dc(level=0.25, n=N):
    return [int(level * 8388607)] * n


def rms_db(x, start=N // 2):
    seg = x[start:]
    return 20 * math.log10(max(1e-9, math.sqrt(sum((s / 8388607) ** 2 for s in seg) / len(seg))))


def tail_mean(x, start=N * 3 // 4):
    seg = x[start:]
    return sum(seg) / len(seg)


random.seed(7)
NOISE = [int(random.uniform(-0.3, 0.3) * 8388607) for _ in range(N)]
NOISE_R = [int(random.uniform(-0.3, 0.3) * 8388607) for _ in range(N)]
KNOB_SETS = [dict(FREQ=f, RES=r, ENV=e, LDP=l, LSP=s, WDTH=w, SHPE=h)
             for f, r, e, l, s, w, h in ((127, 0, 64, 0, 64, 64, 0), (64, 64, 64, 0, 64, 64, 32),
                                         (30, 127, 0, 127, 127, 0, 96), (100, 100, 127, 64, 10, 127, 127),
                                         (0, 32, 90, 30, 64, 40, 64), (127, 127, 64, 127, 0, 64, 127))]

# ---- 0. the port against the original ----------------------------------------------------
print("identity with upstream's spectrum.asm (FX1):")
for mode, name in ((0, "LADR"), (1, "SEM"), (2, "ISO")):
    worst = 0
    for kn in KNOB_SETS:
        a = render(NOISE, right=NOISE_R, MODE=mode, **kn)
        b = render(NOISE, right=NOISE_R, build_=ORIG, MODE=mode, **kn)
        worst = max(worst, max(abs(x - y) for x, y in zip(a[0] + a[1], b[0] + b[1])))
    check(f"{name}: {len(KNOB_SETS)} knob sets on stereo noise, bit-identical", worst == 0, f"max diff {worst} LSB")
a = render(NOISE, MODE=0, FREQ=40, RES=110)
check("the original renders live here (not its FX2 dry pass)", a[0] != NOISE)

print("FX2 and saved parts:")
for mode in (0, 1, 2):
    kn = dict(MODE=mode, FREQ=50, RES=100, ENV=110, LDP=90, LSP=100, WDTH=20, SHPE=40)
    check(f"FX2 instance renders as FX1, MODE {mode}", render(NOISE, slot="fx2", **kn) == render(NOISE, **kn))
check("FX2 instance is not a dry pass", render(NOISE, slot="fx2", MODE=0, FREQ=30)[0] != NOISE)
v3 = render(NOISE, MODE=3, FREQ=64, RES=100)
check("MODE 3 (an upstream VOWL part) renders as SEM", v3 == render(NOISE, MODE=1, FREQ=64, RES=100))

class Gate:
    """The state check module:doctor looks for: the same render from two pre-filled r7 blocks."""

    def two_seeds(self, x, kn):
        ref = render(x, **kn)
        for seed in (0x5a17c3, 0x93e04b):
            check(f"r7 block filled from seed ${seed:06x}: same output, {kn}", render(x, seed=seed, **kn) == ref)


print("state seeds:")
gate = Gate()
for kn in (dict(MODE=0), dict(MODE=0, FREQ=40, RES=127, ENV=127, LDP=127), dict(MODE=1, FREQ=64, RES=100, SHPE=64),
           dict(MODE=2, FREQ=64, RES=127, ENV=127, LDP=127, LSP=127)):
    gate.two_seeds(NOISE, kn)

print("upstream's gates:")
# ---- 1. defaults: bit-exact passthrough --------------------------------------
ramp = [int(round(-8388607 + 2 * 8388607 * i / (N - 1))) for i in range(N)]
L, R = render(ramp, MODE=0)
check("defaults are a bit-exact passthrough (the bypass block)", L == ramp[:len(L)] and R == ramp[:len(R)])

# ---- 2. LP slope ---------------------------------------------------------------
slope = rms_db(render(tone(2000), FREQ=30, RES=0)[0]) - rms_db(render(tone(4000), FREQ=30, RES=0)[0])
check("LP is a 2-pole: 2 kHz vs 4 kHz differ by ~12 dB at FREQ=30", 9 <= slope <= 15, f"{slope:.1f} dB/oct")

# ---- 3. DC through the modes ---------------------------------------------------
dcv = int(0.25 * 8388607)
d_lp = tail_mean(render(dc(), FREQ=64)[0])
d_bp = tail_mean(render(dc(), FREQ=64, **BP)[0])
check("SEM SHPE 64 (BP) at DC -> 0", abs(d_bp) < 64, f"{d_bp:.0f} LSB")
check("LP at DC -> DC", abs(d_lp - dcv) < 256, f"{d_lp:.0f} vs {dcv}")
d_hp = tail_mean(render(dc(), FREQ=64, MODE=1, SHPE=127)[0])
check("SEM SHPE 127 (HP) at DC -> 0", abs(d_hp) < 64, f"{d_hp:.0f} LSB")
hp_hi = rms_db(render(tone(4000, 0.2), FREQ=64, MODE=1, SHPE=127)[0]) - rms_db(tone(4000, 0.2))
hp_lo = rms_db(render(tone(200, 0.2), FREQ=64, MODE=1, SHPE=127)[0]) - rms_db(tone(200, 0.2))
check("SEM SHPE 127 at FREQ=64 passes 4 kHz within 3 dB", abs(hp_hi) < 3, f"{hp_hi:.1f} dB")
check("SEM SHPE 127 at FREQ=64 cuts 200 Hz by more than 12 dB", hp_lo < -12, f"{hp_lo:.1f} dB")
xf = {k: rms_db(render(tone(949, 0.2), FREQ=64, MODE=1, SHPE=k)[0]) for k in (0, 16, 32, 48, 64, 80, 96, 112, 127)}
check("SEM SHPE 0..127 keeps a tone at fc (949 Hz) level within 0.5 dB (equal power)",
      max(xf.values()) - min(xf.values()) < 0.5, " / ".join(f"{k} {v:.1f}" for k, v in xf.items()) + " dBFS")
d_mid = [tail_mean(render(dc(), FREQ=64, MODE=1, SHPE=k)[0]) for k in (32, 96)]
check("SEM SHPE 32 passes DC at cos(pi/4), SHPE 96 blocks it",
      abs(d_mid[0] / dcv - 0.707) < 0.02 and abs(d_mid[1]) < 64, f"{d_mid[0] / dcv:.3f} / {d_mid[1]:.0f} LSB")

# ---- 4. ISO: Airwindows Capacitor2 -------------------------------------------
c_open = rms_db(render(tone(1000, 0.2), MODE=ISO, FREQ=127, RES=0)[0]) - rms_db(tone(1000, 0.2))
check("ISO open (LOW 127, COLR 0) passes 1 kHz at the plugin's trim, -2.1 dB", abs(c_open + 2.1) < 1.0, f"{c_open:+.2f} dB")
c_lo = rms_db(render(tone(4000, 0.2), MODE=ISO, FREQ=40)[0]) - rms_db(render(tone(100, 0.2), MODE=ISO, FREQ=40)[0])
check("ISO LOW 40 cuts 4 kHz by > 12 dB against 100 Hz", c_lo < -12, f"{c_lo:.1f} dB")
for f, c in ((127, 0), (60, 64), (90, 127)):
    src = tone(440, 0.3)
    L, _ = render(src, MODE=ISO, FREQ=f, RES=c)
    rL, _ = C2.Capacitor2(f / 128, 0.0, c / 128, octabam=True).process([v / 8388607 for v in src], [v / 8388607 for v in src])
    me = sum(abs(L[i] / 8388607 - rL[i]) for i in range(N // 2, len(L))) / (len(L) - N // 2)
    lv = rms_db(L) - 20 * math.log10(max(1e-9, math.sqrt(sum(v * v for v in rL[N // 2:]) / (N - N // 2))))
    check(f"ISO LOW {f} COLR {c} tracks Capacitor2 (mean |err| < 0.02, level within 1 dB)",
          me < 0.02 and abs(lv) < 1.0, f"mean |err| {me:.4f}, level {lv:+.2f} dB")

# ---- 5. ENV and LFO onto the cutoff --------------------------------------------
quiet = rms_db(render(tone(3000, 0.02), FREQ=80, ENV=0)[0]) - rms_db(tone(3000, 0.02))
loud = rms_db(render(tone(3000, 0.4), FREQ=80, ENV=0)[0]) - rms_db(tone(3000, 0.4))
check("ENV -64 closes the LP on a loud tone more than a quiet one", loud < quiet - 6, f"loud {loud:.1f}, quiet {quiet:.1f} dB")
y, _ = render(tone(2000, 0.2), FREQ=64, LDP=127, LSP=110)
w = [rms_db(y[i:i + 400], 0) for i in range(N // 2, N - 400, 200)]
check("LDP 127 at LSP 110 sweeps the LP across a 2 kHz tone (> 6 dB swing)", max(w) - min(w) > 6, f"{max(w) - min(w):.1f} dB")
y0, _ = render(tone(2000, 0.2), FREQ=64, RES=1)
w0 = [rms_db(y0[i:i + 400], 0) for i in range(N // 2, N - 400, 200)]
check("LDP 0 leaves the level still (< 1 dB swing)", max(w0) - min(w0) < 1, f"{max(w0) - min(w0):.1f} dB")

# ---- 6. the SEM core --------------------------------------------------------------
lv = {n: {hz: rms_db(render(tone(hz, 0.2), FREQ=64, RES=64, MODE=1, SHPE=k)[0]) for hz in (100, 949, 4000)}
      for n, k in (("LP", 0), ("BP", 64))}
check("LP passes 100 Hz and cuts 4 kHz by > 20 dB (FREQ 64)", lv["LP"][100] - lv["LP"][4000] > 20,
      f"{lv['LP'][100] - lv['LP'][4000]:.1f} dB")
check("BP (SHPE 64) peaks at 949 Hz, both skirts > 15 dB down",
      lv["BP"][949] - lv["BP"][100] > 15 and lv["BP"][949] - lv["BP"][4000] > 15)
for freq, fc in ((32, 239), (64, 949), (96, 3773)):
    at = rms_db(render(tone(fc, 0.02), FREQ=freq, RES=100, **BP)[0])
    below = rms_db(render(tone(fc / 1.26, 0.02), FREQ=freq, RES=100, **BP)[0])
    above = rms_db(render(tone(fc * 1.26, 0.02), FREQ=freq, RES=100, **BP)[0])
    check(f"BP peak at FREQ {freq} is at {fc} Hz", at - below > 3 and at - above > 3, f"{at:.1f} vs {below:.1f} / {above:.1f}")
top = rms_db(render(tone(15000, 0.2), FREQ=127, RES=64)[0])
mid = rms_db(render(tone(1000, 0.2), FREQ=127, RES=64)[0])
check("FREQ 127 LP at RES 64 peaks at 15 kHz (louder than 1 kHz)", top > mid, f"{top:.1f} / {mid:.1f} dBFS")


def bounded(label, out):
    tail = out[N // 2:]
    pk = max(abs(v) for v in tail)
    rail = sum(1 for v in tail if abs(v) >= 0x7ffff0) / len(tail)
    check(label, pk < 0x7ffff0 and rail < 0.01, f"peak {20 * math.log10(max(pk, 1) / 8388607):+.1f} dBFS, rail {rail * 100:.2f}%")


bounded("RES 127 LP at fc, 0.02 FS in: below full scale", render(tone(949, 0.02), FREQ=64, RES=127)[0])
bounded("RES 127 BP at fc, 0.02 FS in: below full scale", render(tone(949, 0.02), FREQ=64, RES=127, **BP)[0])
burst = tone(949, 0.5, N // 2) + [0] * (N // 2)
for kw, mn in ((dict(MODE=1), "LP"), (BP, "BP")):
    out = render(burst, FREQ=64, RES=127, **kw)[0]
    hit = max(abs(v) for v in out[N // 4:N // 2]) >= 0x7ffff0
    e7 = 20 * math.log10(max(1e-9, math.sqrt(sum((v / 8388607) ** 2 for v in out[N * 6 // 8:N * 7 // 8]) / (N // 8))))
    e8 = rms_db(out, start=N * 7 // 8)
    check(f"RES 127 {mn}: a 0.5 FS burst clips, then lets go", hit and e8 < e7 - 5 and e8 < -20, f"{e7:.1f} -> {e8:.1f} dBFS")

# ---- 7. LADR ------------------------------------------------------------------------
l_slope = rms_db(render(tone(2000), FREQ=64, MODE=0)[0]) - rms_db(render(tone(4000), FREQ=64, MODE=0)[0])
p_slope = rms_db(render(tone(2000), FREQ=64)[0]) - rms_db(render(tone(4000), FREQ=64)[0])
check("LADR is a 4-pole: ~24 dB/oct at FREQ 64 (LP reads ~12)",
      19 <= l_slope <= 29 and 9 <= p_slope <= 15 and l_slope > p_slope + 6, f"LADR {l_slope:.1f}, LP {p_slope:.1f}")
d_ld = tail_mean(render(dc(), FREQ=64, MODE=0)[0])
check("LADR at DC -> DC", abs(d_ld - dcv) < 256, f"{d_ld:.0f} vs {dcv}")
l4k = rms_db(render(tone(4000, 0.2), FREQ=64, RES=64, MODE=0)[0])
check("LADR cuts 4 kHz at FREQ 64 by > 10 dB more than LP", lv["LP"][4000] - l4k > 10, f"LP {lv['LP'][4000]:.1f}, LADR {l4k:.1f}")
lr = {res: rms_db(render(tone(949, 0.02), FREQ=64, RES=res, MODE=0)[0]) for res in (0, 64, 100, 127)}
check("LADR resonance grows with RES", lr[0] < lr[64] < lr[100] < lr[127] and lr[127] - lr[0] > 15,
      " / ".join(f"{r} {v:.1f}" for r, v in lr.items()))
bounded("RES 127 LADR, 0.13 FS in: below full scale", render(tone(600, 0.13), FREQ=64, RES=127, MODE=0)[0])
bounded("RES 127 LADR, 0.5 FS in: below full scale", render(tone(600, 0.5), FREQ=64, RES=127, MODE=0)[0])
l0 = rms_db(render(NOISE, FREQ=127, RES=0, MODE=0)[0])
for res in (64, 100, 127):
    y = render(NOISE, FREQ=127, RES=res, MODE=0)[0]
    rail = sum(1 for v in y[N // 2:] if abs(v) >= 0x7ffff0)
    check(f"LADR FREQ 127 RES {res} on noise: bounded", abs(rms_db(y) - l0) < 12 and rail == 0, f"{rms_db(y):.1f} vs {l0:.1f} dBFS")

# ---- 8. every knob at its extremes renders ------------------------------------------
for name in K:
    p = MOD.params[K[name]]
    for v in (0, (p.count or 128) - 1):
        render(tone(438, n=600), **{name: v})
check("every knob at both extremes renders", True)

if fails:
    sys.exit(f"[FAIL] spectrum verify: {len(fails)} gate(s) failed")
print("spectrum verify: all gates pass")
