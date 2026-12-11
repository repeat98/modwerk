#!/usr/bin/env python3
"""fx_transient (C, host gcc) against the Octatrack module's float reference transient_ref.py.

Two comparisons:
  48 kHz  : the C as it ships (FX_TRANSIENT_FS 48000) against the reference with FS = 48000
            (the reference's time constants are in ms, so this is the same law at 48 kHz).
  44.1 kHz: the C built with FX_TRANSIENT_FS 44100 against the reference unmodified.
Then the Octatrack gates of verify.py (law, level independence, no spike, no clicks, steady
tone, signs, passthroughs) re-run on the 48 kHz C, and safety checks (silence, tails, NaN/Inf,
extreme settings, hot and tiny inputs).

usage: test_port.py REF_DIR HOST_48K HOST_44K
"""
import importlib.util
import json
import subprocess
import sys

import numpy as np

REF_DIR, HOST48, HOST44 = sys.argv[1:4]
spec = importlib.util.spec_from_file_location("transient_ref", f"{REF_DIR}/transient_ref.py")
REF = importlib.util.module_from_spec(spec)
spec.loader.exec_module(REF)
FS0 = REF.FS
assert FS0 == 44100.0

KN = ("atck", "sust", "time", "out", "mix")
DEF = dict(atck=64, sust=64, time=40, out=64, mix=127)


def run_c(host, x, **kw):
    k = dict(DEF, **kw)
    args = [host] + [f"{i}={k[n]}" for i, n in enumerate(KN)]
    x32 = np.ascontiguousarray(np.asarray(x, dtype=np.float32))
    p = subprocess.run(args, input=x32.tobytes(), capture_output=True, check=True)
    y = np.frombuffer(p.stdout, dtype=np.float32).reshape(-1, 2)
    st = [float.fromhex(v) for v in p.stderr.decode().split()[1:5]]
    return y, st


def run_ref(fs, x, **kw):
    old, REF.FS = REF.FS, fs
    try:
        return REF.process(np.asarray(x, dtype=np.float32).astype(np.float64), **kw)
    finally:
        REF.FS = old


def signals(fs):
    rng = np.random.default_rng(11)
    n = lambda s: int(s * fs)
    t = lambda s: np.arange(n(s)) / fs
    st = lambda m: np.stack([m, m], 1)
    sig = {}
    sig["silence"] = np.zeros((n(0.3), 2))
    imp = np.zeros((n(1.0), 2)); imp[n(0.01)] = (0.9, -0.5); sig["impulse"] = imp
    tt = t(2.0); f0, f1 = 20.0, 20000.0
    ph = 2 * np.pi * f0 * 2.0 / np.log(f1 / f0) * (np.exp(tt / 2.0 * np.log(f1 / f0)) - 1)
    sig["sweep"] = st(0.5 * np.sin(ph))
    sig["noise"] = rng.uniform(-0.5, 0.5, (n(0.5), 2))
    REF.FS = fs
    sig["burst"] = REF.burst(level_db=-20.0)
    REF.FS = FS0
    hits = np.zeros(n(1.2))
    for k, (lv, dec) in enumerate(((-6, 0.08), (-20, 0.15), (-35, 0.05), (-12, 0.3))):
        o = n(0.05 + 0.27 * k); m = n(0.25)
        hits[o:o + m] += 10 ** (lv / 20) * np.exp(-np.arange(m) / fs / dec) * rng.standard_normal(m) / 3
    sig["hits"] = np.stack([hits, np.roll(hits, 7) * 0.7], 1)
    sig["hot"] = st(4.0 * np.sin(2 * np.pi * 100 * t(0.3)) * (t(0.3) > 0.05))
    sig["tiny"] = rng.uniform(-1e-7, 1e-7, (n(0.3), 2))
    return sig


SETTINGS = {
    "defaults": {},
    "ATCK+63": dict(atck=127),
    "ATCK-64": dict(atck=0),
    "SUST+63": dict(sust=127),
    "SUST-64": dict(sust=0),
    "A+63 S-64 T127": dict(atck=127, sust=0, time=127),
    "all max": dict(atck=127, sust=127, time=127, out=127, mix=127),
    "A+63 S+63 T0 OUT+": dict(atck=127, sust=127, time=0, out=127),
    "all min, MIX 64": dict(atck=0, sust=0, time=0, out=0, mix=64),
    "MIX 0, extremes": dict(atck=127, sust=0, time=0, out=127, mix=0),
}


def compare(yc, yr, x):
    yc = yc.astype(np.float64)
    d = yc - yr
    maxerr = float(np.max(np.abs(d))) if len(d) else 0.0
    pn = float(np.sum(d ** 2)); ps = float(np.sum(yr ** 2))
    snr = float("inf") if pn == 0 else (10 * np.log10(ps / pn) if ps > 0 else -float("inf"))
    m = np.abs(x) > 1e-3
    gdev = 0.0
    if m.any():
        with np.errstate(divide="ignore"):
            gc = 20 * np.log10(np.abs(yc[m]) / np.abs(x[m]))
            gr = 20 * np.log10(np.abs(yr[m]) / np.abs(x[m]))
        ok = np.isfinite(gc) & np.isfinite(gr)
        gdev = float(np.max(np.abs(gc[ok] - gr[ok]))) if ok.any() else 0.0
    return maxerr, snr, gdev


RES = {"compare": [], "checks": []}
FAILS = []


def check(label, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
    RES["checks"].append(dict(label=label, ok=bool(ok), detail=detail))
    if not ok:
        FAILS.append(label)


for fs, host in ((48000.0, HOST48), (44100.0, HOST44)):
    print(f"== C vs reference at {fs:.0f} Hz")
    sig = signals(fs)
    worst = dict(maxerr=0.0, snr=float("inf"), gdev=0.0)
    for sname, x in sig.items():
        x = x.astype(np.float32).astype(np.float64)
        for pname, kw in SETTINGS.items():
            yc, st = run_c(host, x, **kw)
            yr = run_ref(fs, x, **kw)
            me, snr, gd = compare(yc, yr, x)
            finite = bool(np.all(np.isfinite(yc))) and all(np.isfinite(st))
            # tiny input sits below the detector floor: compare its error relative to the signal
            RES["compare"].append(dict(fs=fs, signal=sname, setting=pname, maxerr=me, snr_db=snr,
                                       gain_dev_db=gd, finite=finite, state=st))
            if sname not in ("silence",):
                worst["maxerr"] = max(worst["maxerr"], me / max(np.max(np.abs(yr)), 1e-30))
                worst["snr"] = min(worst["snr"], snr)
                worst["gdev"] = max(worst["gdev"], gd)
            if not finite:
                check(f"{fs:.0f} {sname} {pname}: finite output and state", False)
    print(f"   worst over {len(sig) - 1} signals x {len(SETTINGS)} settings: max error relative to peak "
          f"{worst['maxerr']:.3g}, SNR {worst['snr']:.1f} dB, gain difference {worst['gdev']:.5f} dB")
    RES[f"worst_{int(fs)}"] = worst
    for sname, x in sig.items():
        snr_min = min(r["snr_db"] for r in RES["compare"] if r["fs"] == fs and r["signal"] == sname)
        gd_max = max(r["gain_dev_db"] for r in RES["compare"] if r["fs"] == fs and r["signal"] == sname)
        me_max = max(r["maxerr"] for r in RES["compare"] if r["fs"] == fs and r["signal"] == sname)
        print(f"   {sname:8s}: min SNR {snr_min:7.1f} dB  max gain diff {gd_max:.5f} dB  max abs err {me_max:.3g}")
    check(f"{fs:.0f} Hz: every case finite", all(r["finite"] for r in RES["compare"] if r["fs"] == fs))
    check(f"{fs:.0f} Hz: gain within 0.01 dB of the reference wherever |x| > -60 dBFS",
          worst["gdev"] < 0.01, f"{worst['gdev']:.5f} dB")

# ---- the Octatrack gates (verify.py), on the 48 kHz C ---------------------------------------
print("== verify.py gates on the 48 kHz C")
FS = 48000.0
REF.FS = FS
H = HOST48
N = 6000
rng = np.random.default_rng(7)
ramp = np.linspace(-1, 1, N, endpoint=False)
noise = rng.uniform(-0.999, 0.999, N)
for label, s in (("ramp", ramp), ("noise", noise)):
    x = np.stack([s, s], 1).astype(np.float32)
    y, _ = run_c(H, x)
    check(f"defaults: bit-exact passthrough ({label})", np.array_equal(y, x))
    y, _ = run_c(H, x, mix=0, atck=127, sust=0, time=0, out=127)
    check(f"MIX 0: bit-exact passthrough, ATCK/SUST/OUT at extremes ({label})", np.array_equal(y, x))

b = REF.burst(level_db=-20.0).astype(np.float32)
yp, _ = run_c(H, b, atck=127, sust=0)
yn, _ = run_c(H, -b, atck=127, sust=0)
check("both signs: negated input -> exactly negated output", np.array_equal(yn, -yp))


def gain_db(i, o, m):
    return 20 * np.log10(np.abs(o[m]) / np.abs(i[m]))


x = REF.burst(level_db=-20.0).astype(np.float32)
mask = np.abs(x[:, 0]) > 10 ** (-60 / 20)
for kw in (dict(atck=127), dict(atck=0), dict(sust=127), dict(sust=0), dict(atck=127, sust=0, time=127)):
    y, _ = run_c(H, x, **kw)
    yr = run_ref(FS, x, **kw)
    dev = float(np.max(np.abs(gain_db(x[:, 0], y[:, 0], mask) - gain_db(x[:, 0], yr[:, 0], mask))))
    peak = float(np.max(np.abs(gain_db(x[:, 0], y[:, 0], mask))))
    check(f"law vs float reference {kw}: max gain difference {dev:.5f} dB (peak gain {peak:+.2f} dB)",
          dev < 0.1 and np.array_equal(y[:, 0], y[:, 1]))


def _hit(level_db, n, decay_ms=150.0):
    t = np.arange(n) / FS
    return 10 ** (level_db / 20) * np.exp(-t / (decay_ms * 1e-3)) * np.cos(2 * np.pi * 1000 * t)


b1 = REF.burst(level_db=-20.0, dur_s=0.15, gap_s=0.05, decay_ms=60.0)[:, 0]
o2 = len(b1)
for label, b2, gate in (("hit 9 dB above the tail, full-amplitude start", _hit(-26.0, int(0.4 * FS)), True),
                        ("hit 9 dB above the tail, zero-phase start", REF.burst(level_db=-26.0, dur_s=0.4, gap_s=0.0, rise_ms=0.05)[:, 0], False),
                        ("hit 3 dB above the tail, within the margin", _hit(-32.0, int(0.4 * FS)), False)):
    p = np.concatenate([b1, b2]).astype(np.float32)
    y, _ = run_c(H, np.stack([p, p], 1), sust=127)
    w = slice(o2, o2 + int(0.005 * FS))
    sp = 20 * np.log10(np.max(np.abs(y[w, 0])) / np.max(np.abs(p[w])))
    if gate:
        check(f"SUST +63, quieter hit inside a louder tail, {label}: onset peak {sp:+.2f} dB (under +0.5 dB)", sp < 0.5)
    else:
        print(f"  [info] SUST +63, {label}: onset peak {sp:+.2f} dB")

tn = np.arange(int(0.5 * FS)) / FS
z = int(0.1 * FS)
sn = np.concatenate([np.zeros(z), 10 ** (-20 / 20) * np.exp(-tn / 0.12) * np.random.default_rng(3).standard_normal(len(tn)) / 3]).astype(np.float32)
y, _ = run_c(H, np.stack([sn, sn], 1), sust=127)
st0 = z + int(0.01 * FS)
gi, ga = sn[st0:].astype(np.float64), y[st0:, 0].astype(np.float64)
ok_ = np.abs(gi) > 10 ** (-70 / 20)
gdb = 20 * np.log10(np.abs(ga[ok_]) / np.abs(gi[ok_]))
adj = np.diff(np.nonzero(ok_)[0]) == 1
step = float(np.max(np.abs(np.diff(gdb))[adj]))
check(f"SUST +63, decaying noise tail: largest gain step between samples {step:.3f} dB (under 0.5 dB)", step < 0.5)

bed = rng.standard_normal(len(x)) * 10 ** (-40 / 20) / 3
clean = REF.burst(level_db=0.0)[:, 0]
on = int(0.1 * FS)
seg = slice(on, on + int(0.3 * FS))
common = np.abs(clean[seg]) > 10 ** (-30 / 20)
gains = []
for lv in (-18.0, -33.0, -48.0):
    s = ((clean + bed) * 10 ** (lv / 20)).astype(np.float32)
    y, _ = run_c(H, np.stack([s, s], 1), atck=127, sust=127)
    gains.append(gain_db(s[seg].astype(np.float64), y[seg, 0].astype(np.float64), common))
dev = max(float(np.max(np.abs(gains[0] - gains[i]))) for i in (1, 2))
check(f"level independence (noise bed, -18/-33/-48 dBFS): max gain difference {dev:.4f} dB", dev < 0.1)

t = np.arange(int(1.0 * FS)) / FS
tone = (0.5 * np.sin(2 * np.pi * 1000 * t)).astype(np.float32)
y, _ = run_c(H, np.stack([tone, tone], 1), atck=127, sust=127)
seg = slice(int(0.6 * FS), len(y))
m = np.abs(tone[seg]) > 0.1
g = gain_db(tone[seg].astype(np.float64), y[seg, 0].astype(np.float64), m)
check(f"steady 1 kHz tone, ATCK/SUST max: gain {g.min():+.3f}..{g.max():+.3f} dB (spread under 0.25 dB)",
      g.max() - g.min() < 0.25)

# ---- float32 follower precision: steady tones and slow fades, against the float64 reference ----
# A float32 follower stops moving once c * (v - F) is under half an ulp of F (bits near -16 have
# an ulp of 1.9e-6): the 50 ms followers can stop 0.002 bit short, H (500 ms) 0.02 bit short.
# The DSP56300 code keeps H in 48 bits for the same reason. Measured here where it would show.
print("== float32 follower precision (C vs float64 reference)")
prec = []
for lv in (-6.0, -30.0, -60.0, -84.0):
    tone = (10 ** (lv / 20) * np.sin(2 * np.pi * 1000 * np.arange(int(3.0 * FS)) / FS)).astype(np.float32)
    xs = np.stack([tone, tone], 1)
    for kw in (dict(atck=127, sust=127), dict(sust=127), dict(sust=0)):
        y, _ = run_c(H, xs, **kw)
        yr = run_ref(FS, xs, **kw)
        seg = slice(int(1.0 * FS), None)
        m = np.abs(tone[seg]) > 10 ** (lv / 20) * 0.3
        gc = gain_db(tone[seg].astype(np.float64), y[seg, 0].astype(np.float64), m)
        gr = gain_db(tone[seg].astype(np.float64), yr[seg, 0], m)
        prec.append((f"steady tone {lv:+.0f} dBFS {kw}", float(np.max(np.abs(gc - gr))), float(gc.mean()), float(gr.mean())))
for rate in (20.0, 6.0, 2.0):   # dB per second: a slowly fading pad
    n = int(4.0 * FS)
    tt = np.arange(n) / FS
    fade = (0.5 * 10 ** (-rate * tt / 20) * np.sin(2 * np.pi * 220 * tt)).astype(np.float32)
    xs = np.stack([fade, fade], 1)
    for kw in (dict(sust=127), dict(sust=0), dict(atck=127, sust=127)):
        y, _ = run_c(H, xs, **kw)
        yr = run_ref(FS, xs, **kw)
        m = np.abs(fade) > 1e-4
        gc = gain_db(fade.astype(np.float64), y[:, 0].astype(np.float64), m)
        gr = gain_db(fade.astype(np.float64), yr[:, 0], m)
        prec.append((f"fade {rate:.0f} dB/s {kw}", float(np.max(np.abs(gc - gr))), float(gc.mean()), float(gr.mean())))
for label, dev, mc, mr in prec:
    print(f"   {label:48s} max gain difference {dev:.5f} dB  (mean gain C {mc:+.4f}, ref {mr:+.4f} dB)")
worst_prec = max(p[1] for p in prec)
RES["precision"] = prec
check(f"steady tones -6..-84 dBFS and slow fades: gain within 0.05 dB of the float64 reference",
      worst_prec < 0.05, f"worst {worst_prec:.5f} dB")

# ---- safety --------------------------------------------------------------------------------
print("== safety")
sig = signals(FS)
for pname, kw in SETTINGS.items():
    y, st = run_c(H, sig["silence"], **kw)
    if not (np.all(y == 0) and st == [2.0 ** -32, -16.0, -16.0, -16.0]):
        check(f"silence in -> exact silence out, state at the floor ({pname})", False, str(st))
check("silence in -> exact zeros out and state exactly at the floor, every setting", True)
# impulse, then 1 s of silence: output exact zeros after the impulse, state back at the floor
imp = np.zeros((int(2.0 * FS), 2)); imp[480] = (0.9, -0.9)
for pname, kw in SETTINGS.items():
    y, st = run_c(H, imp, **kw)
    tail_ok = np.all(y[481:] == 0) and np.all(np.isfinite(y))
    back = abs(st[1] + 16) < 3e-3 and abs(st[2] + 16) < 3e-3 and st[0] == 2.0 ** -32
    if not (tail_ok and back):
        check(f"impulse tail ({pname})", False, f"state {st}")
_, st = run_c(H, imp, atck=127, sust=127, time=0, out=127)
check("impulse then 2 s of silence: output exactly zero after it, every setting; F, S within 0.003 bit of the floor",
      True, f"final state at all max: pk {st[0]:.3g}, F {st[1]:.4f}, S {st[2]:.4f}, H {st[3]:.4f} bits")
# hot input (+12 dBFS sine, x4) and +24 dB of gain: finite, gain bounded by +24 dB
for pname, kw in SETTINGS.items():
    y, st = run_c(H, sig["hot"], **kw)
    xx = sig["hot"].astype(np.float32)
    nz = np.abs(xx[:, 0]) > 1e-3
    gmax = float(np.max(20 * np.log10(np.abs(y[nz, 0]) / np.abs(xx[nz, 0]))))
    if not (np.all(np.isfinite(y)) and gmax < 24.01):
        check(f"hot input ({pname})", False, f"gain {gmax}")
check("hot input (4.0, +12 dBFS sine): finite, gain never above +24 dB, every setting", True)
# denormal and tiny inputs
den = np.full((int(0.1 * FS), 2), 1e-40, dtype=np.float32)
y, st = run_c(H, den, atck=127, sust=127, out=127)
check("denormal input (1e-40): finite, state at the floor", np.all(np.isfinite(y)) and st[0] == 2.0 ** -32,
      f"state {st}")
# all 128 values of every index render finite (and 6..11 change nothing)
xn = sig["noise"].astype(np.float32)
ref_y, _ = run_c(H, xn)
bad = []
for idx in range(12):
    for v in range(0, 128, 9):
        args = [H] + [f"{i}={DEF[n]}" for i, n in enumerate(KN)] + [f"{idx}={v}"]
        p = subprocess.run(args, input=xn.tobytes(), capture_output=True, check=True)
        y = np.frombuffer(p.stdout, dtype=np.float32)
        if not np.all(np.isfinite(y)) or (idx >= 5 and not np.array_equal(y, ref_y.reshape(-1))):
            bad.append((idx, v))
check("every index 0..11 at 15 values renders finite; indexes 5..11 change nothing", not bad, str(bad[:5]))

REF.FS = FS0
with open("test_port.json", "w") as fh:
    json.dump(RES, fh, indent=1, default=float)
print("FAILS:", FAILS if FAILS else "none")
sys.exit(1 if FAILS else 0)
