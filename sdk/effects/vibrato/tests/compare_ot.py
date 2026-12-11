#!/usr/bin/env python3
"""The DT2 model (48 kHz) against the Octatrack's reference (vibrato_ref.py, 44.1 kHz, the unit's 16-sample block)
on the same continuous input, measured by meaning: pitch (peak deviation in cents, rate in Hz, R's lead), level,
and the envelope times (the wet's fade-in at init, MIX's glide, the SHP duck, SPD's and DEP's glides).
usage: compare_ot.py <the Octatrack module's folder>   (read only: vibrato_ref.py is imported, nothing written)

Tolerances, and why:
  * pitch peaks within 0.5 cent or 2 %, whichever is larger: both compute dev from the same tanh law; the
    Octatrack reads its tables in Q23 and floors, and the shape's knots are 16 samples apart at both rates;
  * rate within 1 %: both from 0.25 * 2^(3k/64) Hz through 33-entry tables; the Octatrack rounds its INC to
    Q23 (48 LSBs at SPD 0: 0.252 Hz, 0.9 % over its law), the port keeps 2^-32 (0.250 Hz);
  * R's lead within 0.01 of a cycle: WID/256 of a cycle in both;
  * level within 0.5 dB (the task's line): a delay changes no level, so both should be ~0 dB on a sine;
  * times within 10 % or one block (0.36 ms), whichever is larger: the port keeps each time constant in
    seconds, but its steps are 16-sample blocks at 48 kHz (0.333 ms), the Octatrack's 0.363 ms, and both
    snap at the end (the snap distances are the same numbers, so the last step lands differently).
RND draws the same LFSR sequence in both (the DT2 model is seeded with the Octatrack reference's seed here)."""
import math
import os
import sys

import numpy as np

import vblib as V

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.abspath(sys.argv[1]))
import vibrato_ref as R  # noqa: E402

R.BLOCK = 16                    # the unit's block (the gates use 15)
Q23 = float(1 << 23)
BL = 16
FAILS = []


class OT:
    fs = 44100

    def __init__(self, **k):
        self.v = R.Vibrato(**k)

    def step(self, l, r, **k):
        if k:
            self.v.set(**k)
        ol, orr = self.v.process(list(l), list(r))
        return ol, orr, self.v.mi / Q23, self.v.H, self.v.running


class DT:
    fs = 48000

    def __init__(self, **k):
        self.v = V.M.Vibrato(48000, seed=R.DEFAULT_SEED)
        self._set(k)

    def _set(self, k):
        for n, val in k.items():
            self.v.set({"SPD": 0, "DEP": 1, "SLEW": 2, "WID": 3, "MIX": 5}.get(n, 6), val * 32 if n == "SHP" else val)

    def step(self, l, r, **k):
        self._set(k)
        ol, orr = [], []
        self.v.block()
        self.v.samples(list(l), list(r), 0, BL, ol, orr)
        return ol, orr, self.v.mi, self.v.H, self.v.running


def render(cls, seconds, freq=1000.0, amp=0.5, events=None, **k):
    """events: {time s: {knob: value}}; returns outL, outR, per-block (t, m, H, running)"""
    fs = cls.fs
    n = int(seconds * fs) // BL * BL
    t = np.arange(n) / fs
    x = amp * np.sin(2 * np.pi * freq * t)
    v = cls(**k)
    ol, orr, tr = [], [], []
    ev = sorted((events or {}).items())
    shift = 0.0
    for b in range(n // BL):
        kw = {}
        while ev and ev[0][0] <= b * BL / fs:
            shift = b * BL / fs - ev[0][0]      # times are counted from the block that took the event
            kw.update(ev.pop(0)[1])
        a, c, m, H, run = v.step(x[b * BL:(b + 1) * BL], x[b * BL:(b + 1) * BL], **kw)
        ol += a
        orr += c
        tr.append(((b + 1) * BL / fs, m, H, run))   # the state at the block's end
    tr = [(t - shift, m, H, run) for t, m, H, run in tr]
    return np.array(ol), np.array(orr), tr, x


def cents_trace(y, fs, f0):
    n = len(y)
    Y = np.fft.fft(y)
    h = np.zeros(n)
    h[0] = 1
    h[1:(n + 1) // 2] = 2
    if n % 2 == 0:
        h[n // 2] = 1
    a = np.fft.ifft(Y * h)
    ph = np.unwrap(np.angle(a))
    f = np.diff(ph) * fs / (2 * np.pi)
    k = max(1, int(fs * 0.0005))            # 0.5 ms average: the knots' steps
    f = np.convolve(f, np.ones(k) / k, mode="same")
    c = 1200 * np.log2(np.maximum(f, 1.0) / f0)
    trim = int(0.05 * fs)
    return c[trim:-trim]


def rate_hz(c, fs):
    """the shape's rate from rising crossings of +A/2 after a visit under -A/2 (hysteresis: the knots' steps
    and the analytic signal's ripple cross zero many times)"""
    c = c - np.mean(c)
    a = 0.5 * (np.percentile(c, 99) - np.percentile(c, 1)) / 2
    xs, low = [], False
    for i in range(1, len(c)):
        if c[i] < -a:
            low = True
        elif low and c[i - 1] < a <= c[i]:
            xs.append(i - 1 + (a - c[i - 1]) / (c[i] - c[i - 1]))
            low = False
    if len(xs) < 2:
        return float("nan")
    return fs * (len(xs) - 1) / (xs[-1] - xs[0])


def check(label, a, b, tol_abs, tol_rel=0.0, unit=""):
    lim = max(tol_abs, tol_rel * abs(a))
    ok = abs(a - b) <= lim
    if not ok:
        FAILS.append(label)
    print(f"  {label:58} OT {a:9.3f}{unit:5} DT2 {b:9.3f}{unit:5} diff {b - a:+8.3f} (limit {lim:.3f}) {'ok' if ok else 'FAIL'}")


def pitch():
    print("Pitch on a 1 kHz sine, MIX 127, measured from 0.5 s on (analytic signal, 0.5 ms average):")
    for shp in ("SINE", "TRI", "SQR", "RND"):
        for spd, dep, slew in ((80, 48, 0), (64, 64, 0), (100, 127, 0), (30, 100, 0), (0, 127, 0), (94, 127, 64)):
            if shp == "RND" and spd == 0:
                continue
            res = []
            for cls in (OT, DT):
                T = 4.5 if spd >= 30 else 21.0
                l, r, _, _ = render(cls, T, SPD=spd, DEP=dep, SLEW=slew, SHP=V.M.SHAPES.index(shp))
                c = cents_trace(l[int(0.5 * cls.fs):], cls.fs, 1000.0)
                res.append((np.percentile(c, 99.5), np.percentile(c, 0.5), rate_hz(c, cls.fs) if shp != "RND" else 0,
                            np.sqrt(np.mean(l[int(0.5 * cls.fs):] ** 2))))
            (u0, d0, r0, l0), (u1, d1, r1, l1) = res
            tag = f"{shp} SPD {spd} DEP {dep} SLEW {slew}"
            check(f"{tag}: peak up", u0, u1, 0.5, 0.02, "ct")
            check(f"{tag}: peak down", d0, d1, 0.5, 0.02, "ct")
            if shp != "RND":
                check(f"{tag}: rate", r0, r1, 0.0, 0.01, "Hz")
            check(f"{tag}: level", 20 * math.log10(l0 / (0.5 / math.sqrt(2))),
                  20 * math.log10(l1 / (0.5 / math.sqrt(2))), 0.5, 0, "dB")
    print("Law check (SPD's Hz, DEP's cents, from the model's own tables):")
    for k in (0, 64, 80, 94, 127):
        print(f"  SPD {k:3}: {V.M.spd_hz(k):6.3f} Hz formula; DT2 table {V.M.tab(V.M.Consts(48000).INC, k) / 2**32 * 48000:6.3f}"
              f" Hz; OT table {R.lookup(R.INC, k, True) / Q23 * 44100:6.3f} Hz")


def width():
    print("WID: R's lead over L, in cycles (cross-correlation of the cents traces), SINE SPD 80 DEP 64:")
    for wid in (32, 64, 127):
        res = []
        for cls in (OT, DT):
            fs = cls.fs
            l, r, _, _ = render(cls, 3.0, SPD=80, DEP=64, WID=wid)
            cl = cents_trace(l[int(0.5 * fs):], fs, 1000.0)
            cr = cents_trace(r[int(0.5 * fs):], fs, 1000.0)
            per = fs / V.M.spd_hz(80)
            best, lag = -1e9, 0
            for s in range(0, int(per)):
                v = np.dot(cl[s:s + int(per)], cr[:int(per)])
                if v > best:
                    best, lag = v, s
            res.append(lag / per)
        check(f"WID {wid}: lead (expected {wid / 256:.3f})", res[0], res[1], 0.01, 0, "cyc")


def first_time(tr, cond, t0=0.0):
    for t, m, H, run in tr:
        if t >= t0 and cond(m, H, run):
            return t
    return float("nan")


def times():
    print("Envelope times (ms), sine 1 kHz:")
    T = 0.6
    for name, ev, k, meas in (
        ("init: wet fade-in to 50 %", None, {}, lambda tr: first_time(tr, lambda m, H, r: m >= 0.5)),
        ("init: wet fade-in to 99 %", None, {}, lambda tr: first_time(tr, lambda m, H, r: m >= 0.99)),
        ("MIX 127 -> 0 at 0.2 s: to 50 %", {0.2: {"MIX": 0}}, {},
         lambda tr: first_time(tr, lambda m, H, r: m <= 0.5, 0.2) - 0.2),
        ("MIX 127 -> 0 at 0.2 s: to 1 %", {0.2: {"MIX": 0}}, {},
         lambda tr: first_time(tr, lambda m, H, r: m <= 0.01, 0.2) - 0.2),
        ("MIX 127 -> 0 at 0.2 s: exactly 0", {0.2: {"MIX": 0}}, {},
         lambda tr: first_time(tr, lambda m, H, r: m == 0.0, 0.2) - 0.2),
        ("MIX 0 -> 127 at 0.2 s: to 90 %", {0.2: {"MIX": 127}}, {"MIX": 0},
         lambda tr: first_time(tr, lambda m, H, r: m >= 0.9, 0.2) - 0.2),
        ("SHP SINE -> SQR at 0.2 s: the switch", {0.2: {"SHP": 2}}, {},
         lambda tr: first_time(tr, lambda m, H, r: r == 2, 0.2) - 0.2),
        ("SHP SINE -> SQR at 0.2 s: back to 90 % wet", {0.2: {"SHP": 2}}, {},
         lambda tr: first_time(tr, lambda m, H, r: r == 2 and m >= 0.9, 0.2) - 0.2),
        ("DEP 0 -> 127 at 0.2 s: H to 50 %", {0.2: {"DEP": 127}}, {"DEP": 0}, "H50"),
        ("DEP 0 -> 127 at 0.2 s: H to 90 %", {0.2: {"DEP": 127}}, {"DEP": 0}, "H90"),
        ("SPD 127 -> 0 at 0.2 s (DEP 40): H to 50 %", {0.2: {"SPD": 0}}, {"SPD": 127, "DEP": 40}, "H50"),
        ("SPD 127 -> 0 at 0.2 s (DEP 40): H to 90 %", {0.2: {"SPD": 0}}, {"SPD": 127, "DEP": 40}, "H90"),
    ):
        res = []
        for cls in (OT, DT):
            _, _, tr, _ = render(cls, T, events=ev, **k)
            if isinstance(meas, str):
                Hs = [H for t, m, H, r in tr]
                H0 = [H for t, m, H, r in tr if t < 0.2][-1]
                H1 = Hs[-1]
                f = 0.5 if meas == "H50" else 0.9
                res.append(first_time(tr, lambda m, H, r: (H - H0) / (H1 - H0) >= f, 0.2) - 0.2)
            else:
                res.append(meas(tr))
        a, b = res[0] * 1000, res[1] * 1000
        check(name, a, b, 0.37, 0.10, "ms")


def silence_and_dry():
    print("MIX 0 and silence:")
    for cls in (OT, DT):
        l, r, _, x = render(cls, 0.3, MIX=0)
        print(f"  {cls.__name__}: MIX 0 output equals the input exactly: {bool(np.all(np.array(l) == x[:len(l)]))}")


pitch()
width()
times()
silence_and_dry()
print(f"{'PASS' if not FAILS else 'FAIL: ' + ', '.join(FAILS)}")
