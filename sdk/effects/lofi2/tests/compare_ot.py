#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""LOFI2: the Digitakt II model against the Octatrack's, by what a musician hears.

Both flavours of tests/lofi2_model.py run the same signal, defined in seconds and hertz and sampled at each
device's rate (DT2 48 kHz / 32-sample blocks; Octatrack 44.1 kHz / 16-sample blocks), at the same knob values.
The checks and their tolerances:
  - levels within 0.5 dB (a level difference under 0.5 dB is below what a listener picks out on a knob);
  - the carrier, the shifted partials and SRR's hold rate within 0.5 % in Hz (under 9 cents: the same
    pitch; the Octatrack's own step words are 0.08 % off their nominal Hz);
  - the shifter's unwanted sideband at least 40 dB down on both (verify_lofi2's gate);
  - BRR's step in bits within 0.05 bit (the same curve), except where the DT2 port floors the step at 2 bits;
  - the shelf within 0.5 dB up to 10 kHz (above, the two rates' bilinear warping differs near 22.05 kHz);
  - the glides' time constant and the duck's 5 ms ramp within 1 %; the MODE switch within one DT2 block
    (it waits for a block boundary on both, and a DT2 block is 0.667 ms against 0.363 ms).
And the Octatrack flavour against the numbers lofi2's README and verify_lofi2.py record for the module itself
(rendered through dsp_host and on the unit), so that the model it is compared with is the module's behaviour:
GAIN 0 / +6.0 / +11.9 dB, SRR 8,018 Hz at 64 and 3,564 Hz at 127, BRR 13.46 bits at 64 and 20.84 at 127,
the shelf's -12.04 dB at Nyquist, RING HIGH 60 Hz to about 3,840 Hz, unwanted sideband under -40 dB.
"""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lofi2_model as M  # noqa: E402

FAILS = []
R_, D_, U_ = M.MODE_VALUE["RING"], M.MODE_VALUE["DOWN"], M.MODE_VALUE["UP"]
LO, HI = M.RNGE_VALUE["LOW"], M.RNGE_VALUE["HIGH"]


def check(label, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(label)


def render(flavour, sig, sec, rows=None, R=None, **kw):
    """sig(t) -> array (t in seconds). rows: callable(block, fs, frames) -> params row, else row(**kw)."""
    m = M.Lofi2(flavour)
    n = int(sec * m.fs) // m.frames * m.frames
    t = np.arange(n) / m.fs
    x = sig(t)
    xr = R(t) if R else x
    r = M.row(**kw)
    sched = (lambda b: rows(b, m.fs, m.frames)) if rows else (lambda b: r)
    L, Rr = m.run(list(map(float, x)), list(map(float, xr)), sched)
    return np.array(L), np.array(Rr), m.fs, m


def rms(x):
    return math.sqrt(float(np.mean(np.square(x))))


def db(a, b):
    return 20 * math.log10(a / b)


def peak_hz(x, fs, lo=0.0, hi=None):
    """The strongest partial's frequency (Hann window, parabolic interpolation)."""
    w = np.hanning(len(x))
    X = np.abs(np.fft.rfft(x * w))
    f = np.fft.rfftfreq(len(x), 1 / fs)
    sel = (f >= lo) & (f <= (hi if hi else fs / 2))
    i = int(np.argmax(np.where(sel, X, 0)))
    if 0 < i < len(X) - 1:
        a, b, c = np.log(X[i - 1] + 1e-30), np.log(X[i] + 1e-30), np.log(X[i + 1] + 1e-30)
        d = 0.5 * (a - c) / (a - 2 * b + c)
    else:
        d = 0.0
    return (i + d) * fs / len(x)


def tone_db(x, fs, f):
    """A partial's level in dB of full scale: its amplitude at exactly f (a Hann-windowed DTFT at f, so no
    scalloping between the two rates' FFT bins)."""
    w = np.hanning(len(x))
    n = np.arange(len(x))
    a = 2 * abs(np.sum(x * w * np.exp(-2j * np.pi * f * n / fs))) / np.sum(w)
    return 20 * math.log10(max(a, 1e-12))


SETTLE = 0.1          # seconds a measurement skips at the start (the glides, the first duck)

print("== levels: RING GAIN (sine 440 Hz at 0.125, MIX 127, RNGE HIGH, FREQ 64)")
ref = {}
for fl in ("ot", "dt2"):
    lv = {}
    for k in (0, 32, 64, 96, 127):
        L, _, fs, _ = render(fl, lambda t: 0.125 * np.sin(2 * np.pi * 440 * t), 0.5, MODE=R_, RNGE=HI, FREQ=64, MIX=127, FDBK=k)
        lv[k] = rms(L[int(SETTLE * fs):])
    ref[fl] = lv
for k in (0, 32, 64, 96, 127):
    d = db(ref["dt2"][k], ref["ot"][k])
    check(f"GAIN {k:3}: DT2 {db(ref['dt2'][k], ref['dt2'][0]):+6.2f} dB, Octatrack {db(ref['ot'][k], ref['ot'][0]):+6.2f} dB (re GAIN 0)",
          abs(d) <= 0.5, f"absolute level DT2 - Octatrack {d:+.3f} dB")
g64, g127 = db(ref["ot"][64], ref["ot"][0]), db(ref["ot"][127], ref["ot"][0])
check("Octatrack flavour against the README: GAIN +6 dB at 64, +11.9 dB at 127", abs(g64 - 6.0) < 0.1 and abs(g127 - 11.9) < 0.1,
      f"{g64:+.2f}, {g127:+.2f} dB")

print("== the carrier: RING on DC 0.5, the output's frequency (Hz), both ranges")
for rng, rname in ((LO, "LOW"), (HI, "HIGH")):
    for k in (0, 32, 64, 96, 127):
        hz = {}
        for fl in ("ot", "dt2"):
            L, _, fs, _ = render(fl, lambda t: 0.5 + 0 * t, 2.0 if rng == LO else 0.5, MODE=R_, RNGE=rng, FREQ=k, MIX=127)
            hz[fl] = peak_hz(L[int(SETTLE * fs):], fs, 0.5)
        err = (hz["dt2"] / hz["ot"] - 1) * 100
        check(f"RING {rname:4} FREQ {k:3}: DT2 {hz['dt2']:8.2f} Hz, Octatrack {hz['ot']:8.2f} Hz", abs(err) <= 0.5, f"{err:+.3f} %")
        if rng == HI and k in (0, 127):
            ref[f"ring_hi_{k}"] = hz["ot"]
top = 60.05 * 2 ** (6 * 127 / 128)
check("Octatrack flavour against lofi2.asm: RING HIGH 60.05 Hz at 0 (its step word), 60.05 x 2^(6 x 127/128) at 127 "
      "within the quadratic 2^f's 0.3 %", abs(ref["ring_hi_0"] - 60.05) < 0.3 and abs(ref["ring_hi_127"] / top - 1) < 0.003,
      f"{ref['ring_hi_0']:.2f}, {ref['ring_hi_127']:.1f} Hz (exponential {top:.1f}; the README's 4,000 is the MF-102's nominal top)")

print("== AMPH: the R carrier's phase against L (RING LOW FREQ 64 on DC 0.5)")
for k in (0, 32, 64, 96, 127):
    deg = {}
    for fl in ("ot", "dt2"):
        L, Rr, fs, _ = render(fl, lambda t: 0.5 + 0 * t, 1.0, MODE=R_, RNGE=LO, FREQ=64, MIX=127, AMPH=k)
        a, b = L[int(0.2 * fs):], Rr[int(0.2 * fs):]
        f = peak_hz(a, fs, 1.0)
        n = np.arange(len(a))
        ph = lambda y: np.angle(np.sum(y * np.exp(-2j * np.pi * f * n / fs)))
        deg[fl] = math.degrees((ph(a) - ph(b) + math.pi) % (2 * math.pi) - math.pi)
    check(f"AMPH {k:3}: DT2 R leads by {deg['dt2']:+7.2f} deg, Octatrack {deg['ot']:+7.2f} deg",
          abs(deg["dt2"] - deg["ot"]) <= 1.0)

print("== the shifter: a 1 kHz / 3 kHz / 5 kHz sine at 0.25, MIX 127; the wanted partial's Hz and level, the unwanted one")
for mode, mname, sign in ((U_, "UP", 1), (D_, "DOWN", -1)):
    for rng, rname, k in ((HI, "HIGH", 30), (HI, "HIGH", 64), (HI, "HIGH", 100), (LO, "LOW", 127)):
        for f0 in (1000.0, 3000.0, 5000.0):
            res = {}
            for fl in ("ot", "dt2"):
                L, _, fs, m = render(fl, lambda t: 0.25 * np.sin(2 * np.pi * f0 * t), 0.5, MODE=mode, RNGE=rng, FREQ=k, MIX=127)
                y = L[int(SETTLE * fs):]
                fc = peak_hz(y, fs, 50.0)
                d = abs(fc - f0)
                res[fl] = (fc, tone_db(y, fs, fc), tone_db(y, fs, f0 - sign * d) - tone_db(y, fs, fc))
            e = (res["dt2"][0] / res["ot"][0] - 1) * 100
            dl = res["dt2"][1] - res["ot"][1]
            ok = abs(e) <= 0.5 and abs(dl) <= 0.5 and res["dt2"][2] <= -40 and res["ot"][2] <= -40
            check(f"{mname:4} {rname:4} FREQ {k:3} {f0 / 1000:.0f} kHz: wanted {res['dt2'][0]:7.1f} / {res['ot'][0]:7.1f} Hz, "
                  f"level {dl:+.2f} dB, unwanted {res['dt2'][2]:6.1f} / {res['ot'][2]:6.1f} dB (DT2 / Octatrack)", ok)

print("== FDBK: the ladder's second rung against the first (UP HIGH FREQ 40, 1 kHz)")
for k in (32, 64, 96, 127):
    rung = {}
    for fl in ("ot", "dt2"):
        L, _, fs, _ = render(fl, lambda t: 0.2 * np.sin(2 * np.pi * 1000 * t), 0.6, MODE=U_, RNGE=HI, FREQ=40, MIX=127, FDBK=k)
        y = L[int(0.2 * fs):]
        f1 = peak_hz(y, fs, 1001.0, 1500.0)
        d = f1 - 1000.0
        rung[fl] = tone_db(y, fs, 1000.0 + 2 * d) - tone_db(y, fs, f1)
    check(f"FDBK {k:3}: rung 2 re rung 1 DT2 {rung['dt2']:+6.2f} dB, Octatrack {rung['ot']:+6.2f} dB",
          abs(rung["dt2"] - rung["ot"]) <= 0.5)

print("== SRR: the hold rate in Hz (a 997 Hz sine; latches counted as changes of the held value)")
for k in (8, 16, 32, 64, 96, 127):
    hz = {}
    for fl in ("ot", "dt2"):
        L, _, fs, _ = render(fl, lambda t: 0.5 * np.sin(2 * np.pi * 997 * t + 0.3), 0.5, SRR=k)
        y = L[int(SETTLE * fs):]
        hz[fl] = np.count_nonzero(np.diff(y)) / (len(y) / fs)
    e = (hz["dt2"] / hz["ot"] - 1) * 100
    check(f"SRR {k:3}: DT2 {hz['dt2']:8.1f} Hz, Octatrack {hz['ot']:8.1f} Hz", abs(e) <= 0.5 or (k <= 8 and hz["ot"] > 44000),
          f"{e:+.3f} %" + ("  (the Octatrack holds nothing yet at 8; the DT2 port starts at 7: its 48 kHz rate)" if k <= 8 else ""))
    ref[f"srr{k}"] = hz["ot"]
check("Octatrack flavour against the README: SRR 8,018 Hz at 64, 3,564 Hz at 127",
      abs(ref["srr64"] / 8018 - 1) < 0.005 and abs(ref["srr127"] / 3564 - 1) < 0.005, f"{ref['srr64']:.0f}, {ref['srr127']:.0f} Hz")

print("== BRR: the quantiser's step in bits above a 24-bit LSB (a slow ramp; the smallest step between output levels)")
for k in (4, 8, 16, 32, 64, 96, 127):
    bits = {}
    # a ramp across about 400 of the expected steps, so each step is many samples long
    q = 2.0 ** (max(M.brr_bits(k), 2.0) - 23)
    A = 200 * q
    for fl in ("ot", "dt2"):
        L, _, fs, _ = render(fl, lambda t: -A + 2 * A * t / 0.5, 0.5, BRR=k)
        y = L[int(SETTLE * fs):]
        lv = np.unique(np.round(y / q * 4096))
        st = np.diff(lv)
        bits[fl] = math.log2(np.median(st) / 4096 * q * (1 << 23))
    floor = M.brr_bits(k) < 2.0
    ok = abs(bits["dt2"] - bits["ot"]) <= 0.05 or (floor and abs(bits["dt2"] - 2.0) <= 0.05)
    check(f"BRR {k:3}: DT2 {bits['dt2']:6.2f} bits, Octatrack {bits['ot']:6.2f} bits", ok,
          "  (DT2 floors the step at 2 bits, -126 dB)" if floor else "")
    ref[f"brr{k}"] = bits["ot"]
check("Octatrack flavour against the README: BRR 13.46 bits at 64, 20.84 at 127",
      abs(ref["brr64"] - 13.46) < 0.05 and abs(ref["brr127"] - 20.84) < 0.05, f"{ref['brr64']:.2f}, {ref['brr127']:.2f}")

print("== LPF: the shelf's gain (dB) at 50 Hz .. 20 kHz")
for k in (0, 32, 64, 96, 126, 127):
    row = []
    ok = True
    for f in (50.0, 200.0, 1000.0, 3000.0, 10000.0, 20000.0):
        g = {}
        for fl in ("ot", "dt2"):
            L, _, fs, _ = render(fl, lambda t: 0.25 * np.sin(2 * np.pi * f * t), 0.3, LPF=k)
            g[fl] = db(rms(L[int(SETTLE * fs):]), 0.25 / math.sqrt(2))
        row.append(f"{f / 1000:g}k {g['dt2']:+6.2f}/{g['ot']:+6.2f}")
        if f <= 10000.0 and abs(g["dt2"] - g["ot"]) > 0.5:
            ok = False
    check(f"LPF {k:3} (DT2/Octatrack): " + "  ".join(row), ok)
L, _, fs, _ = render("ot", lambda t: 0.25 * np.cos(np.pi * np.arange(len(t))), 0.2, LPF=0)
check("Octatrack flavour: the shelf at Nyquist is -12.04 dB", abs(db(rms(L[int(0.1 * fs):]), 0.25) + 12.04) < 0.05,
      f"{db(rms(L[int(0.1 * fs):]), 0.25):+.3f} dB")

print("== envelope times: the glides' time constant (MIX 0 -> 127, SRR 0 -> 127), the MODE duck's ramp and switch")


def tau_ms(vals, start, frames, fs):
    """The time constant of an exponential approach, from the first blocks' remaining fractions."""
    end = vals[-1]
    taus = []
    for b in range(1, 6):
        r = (vals[b - 1] - end) / (start - end)
        taus.append(-(b * frames / fs) / math.log(r) * 1000)
    return sum(taus) / len(taus)


def times(fl):
    m = M.Lofi2(fl)
    n = m.frames
    z = [0.0] * n
    for _ in range(200):
        m.block(z, z, M.row())
    mix = []
    for b in range(400):
        m.block(z, z, M.row(MIX=127))
        mix.append(m.mix)
    t_mix = tau_ms(mix, 0.0, n, m.fs)
    m = M.Lofi2(fl)
    for _ in range(200):
        m.block(z, z, M.row())
    one = m.inc
    inc = []
    for b in range(400):
        m.block(z, z, M.row(SRR=127))
        inc.append(m.inc)
    t_srr = tau_ms(inc, one, n, m.fs)
    # the duck: RING -> DOWN at MIX 127. Its ramp (e per second), the switch (the first block boundary with the
    # wet fully out) and the wet fully back.
    m = M.Lofi2(fl)
    for _ in range(200):
        m.block(z, z, M.row(MIX=127))
    ramp = abs(m.duck) * m.fs
    sw = back = None
    for b in range(400):
        m.block(z, z, M.row(MIX=127, MODE=D_))
        if sw is None and m.running == 1:
            sw = b * n / m.fs                   # the block that starts the new mode begins here
        if sw is not None and back is None and m.e <= 0.0:
            back = (b + 1) * n / m.fs
    return t_mix, t_srr, 1000 / ramp, sw * 1000, back * 1000


a, b = times("dt2"), times("ot")
blk = 32 / 48000 * 1000
for name, x, y, tol in (("glide time constant (MIX)", a[0], b[0], 0.01), ("glide time constant (SRR rate)", a[1], b[1], 0.01),
                        ("MODE duck ramp, 0 to fully out", a[2], b[2], 0.01)):
    check(f"{name}: DT2 {x:6.3f} ms, Octatrack {y:6.3f} ms", abs(x / y - 1) <= tol, f"{(x / y - 1) * 100:+.2f} %")
for name, x, y in (("MODE duck: the new mode starts after", a[3], b[3]), ("MODE duck: the wet fully back after", a[4], b[4])):
    check(f"{name}: DT2 {x:6.3f} ms, Octatrack {y:6.3f} ms", abs(x - y) <= blk,
          f"{x - y:+.3f} ms; the switch waits for a block boundary: a DT2 block is {blk:.3f} ms, the Octatrack's 0.363 ms")

print(f"\n{len(FAILS)} failed" + (": " + "; ".join(FAILS) if FAILS else ""))
sys.exit(1 if FAILS else 0)
