#!/usr/bin/env python3
"""The DT2 port against the Octatrack module's definition (fet76_ref.py).

1. Same rate, same signal: the DT2 model at 44.1 kHz / 16 frames, and the C at 44.1 kHz / 16 frames (ft44.so),
   against the Octatrack float model FET76 (method "dsp") sample for sample; and the Octatrack module's bit-exact
   model fixed() (what fet76.asm computes) on the same 24-bit input, for scale.
2. Behaviour at 48 kHz (DT2 model) against 44.1 kHz (Octatrack float model), each on the same analytic signal made
   at its own rate:
   - static curve: a 1 kHz sine, -40 .. +6 dBFS, every ratio, steady output level: within 0.5 dB;
   - attack: a DC step from -60 to 0 dBFS, the time to 90 % of the final gain reduction (in dB), ATK 1, 64, 127 and
     ALL: within 3 % or one 44.1 kHz sample;
   - release: the step back down, the time for the gain reduction to fall to 10 % of its held value, REL 0, 64, 127,
     after a short and a held peak: within 3 %;
   - the FET's residue: a 1 kHz sine at 0 dBFS, INPT +15 dB (deep limiting), LN and BLUE: the 2nd harmonic within 0.5
     dB, the level within 0.5 dB.
   The time constants are carried in seconds and the filters in Hz, so the 48 kHz port should reproduce these within
   the discretisation of a one-pole at the two rates; 0.5 dB and 3 % are the stated, audible-scale tolerances.
usage: compare_ot.py ../build/ft44.so"""
import math
import sys

import numpy as np

import fet76_dt2 as M
import ftlib

R = M.R
NAMES = ("4", "8", "12", "20", "ALL")
ZONE = (0, 26, 52, 77, 103)          # a RATI value in each zone
fail = []


def ot(fs, L, Rr=None, **kw):
    f = R.FET76(fs=fs, **kw)
    oL, oR, gr = f.run(L, Rr)
    return list(oL), list(oR), list(gr)


def dt2(fs, frames, L, Rr, rati=3, rev=0, **kw):
    row = M.row(RATI=ZONE[rati], REV=127 if rev else 0, **kw)
    m = M.FET76DT2(fs, frames)
    return m.run(L, Rr, row)


def check(name, ok, line):
    print(("ok   " if ok else "FAIL ") + name + ": " + line)
    if not ok:
        fail.append(name)


# ---- 1. sample for sample at 44.1 kHz --------------------------------------------------------------------------------
def same_rate(so):
    fs = 44100.0
    host = ftlib.Host(so)
    n = 16 * 1400
    print("== 1. 44.1 kHz, 16 frames, sample for sample against the Octatrack float model")
    for kind in ("bursts", "drum", "noise", "sweep"):
        L, Rr = ftlib.signal(kind, n, fs)
        L, Rr = ftlib.f32list(L), ftlib.f32list(Rr)
        for rati in range(5):
            for rev in (0, 1):
                kw = dict(INPT=100, OUTP=64, ATK=100, REL=64, MIX=127)
                oL, oR, _ = ot(fs, np.array(L), np.array(Rr), RATIO=NAMES[rati], REV=("LN", "BLUE")[rev], **kw)
                mL, mR, _ = dt2(fs, 16, L, Rr, rati, rev, **kw)
                hL, hR, _ = host.run(L, Rr, M.row(RATI=ZONE[rati], REV=127 * rev, **kw))
                dm = max(np.max(np.abs(np.array(mL) - oL)), np.max(np.abs(np.array(mR) - oR)))
                dh = max(np.max(np.abs(np.array(hL) - oL)), np.max(np.abs(np.array(hR) - oR)))
                check(f"{kind} {NAMES[rati]} {'BLUE' if rev else 'LN'}", dm < 1e-9 and dh < 2e-5,
                      f"DT2 model {dm:.1e}, C {dh:.1e}")
    # for scale: the Octatrack's own fixed point against its float model (24-bit input), defaults and INPT 100
    L, Rr = ftlib.signal("bursts", 16 * 400, fs)
    Lq = [int(round(v * (1 << 23))) for v in L]
    Rq = [int(round(v * (1 << 23))) for v in Rr]
    for inpt in (64, 100):
        fL, fR, _ = R.fixed(Lq, Rq, R.page_words(INPT=inpt), frames=16)
        oL, oR, _ = ot(fs, np.array(Lq) / (1 << 23), np.array(Rq) / (1 << 23), INPT=inpt)
        hL, hR, _ = host.run(ftlib.f32list([v / (1 << 23) for v in Lq]), ftlib.f32list([v / (1 << 23) for v in Rq]),
                             M.row(INPT=inpt))
        d_fo = max(abs(a / (1 << 23) - b) for a, b in zip(fL + fR, list(oL) + list(oR)))
        d_fh = max(abs(a / (1 << 23) - b) for a, b in zip(fL + fR, hL + hR))
        print(f"info the module's fixed point, INPT {inpt}: against the float model {d_fo:.1e}, "
              f"against the C {d_fh:.1e} (24-bit words and their own rounding; not a gate)")


# ---- 2. behaviour, 48 kHz against 44.1 kHz ---------------------------------------------------------------------------
def db(x):
    return 20 * math.log10(max(x, 1e-30))


def rms(x):
    return math.sqrt(sum(v * v for v in x) / len(x))


def static_curve():
    print("== 2a. static curve, 1 kHz sine, steady output level (dB), OT 44.1 kHz against DT2 48 kHz")
    worst = 0.0
    for rati in range(5):
        row_ot, row_dt = [], []
        for lev in range(-40, 7, 4):
            a = 10 ** (lev / 20)
            vals = []
            for fs, fn in ((44100.0, "ot"), (48000.0, "dt")):
                n = int(0.4 * fs)
                x = [a * math.sin(2 * math.pi * 1000 * i / fs) for i in range(n)]
                if fn == "ot":
                    y, _, _ = ot(fs, np.array(x), RATIO=NAMES[rati])
                else:
                    y, _, _ = dt2(fs, 32, x, x, rati)
                tail = y[-int(0.1 * fs):]
                vals.append(db(rms(tail) * math.sqrt(2)))
            row_ot.append(vals[0]); row_dt.append(vals[1])
            worst = max(worst, abs(vals[0] - vals[1]))
        d = max(abs(a - b) for a, b in zip(row_ot, row_dt))
        check(f"curve {NAMES[rati]}", d < 0.5, "out at -40..+6 dBFS in: OT " +
              " ".join(f"{v:6.2f}" for v in row_ot) + " | DT2 " + " ".join(f"{v:6.2f}" for v in row_dt) +
              f" | max diff {d:.3f} dB")
    return worst


def times(fs, rati, atk, rel, hold, model):
    """DC step -60 -> 0 dBFS for `hold` s, then back to -60; returns (attack 90 % time, release to 10 % time, GR)."""
    pre = int(0.05 * fs)
    on = int(hold * fs)
    post = int(4.0 * fs)
    lo, hi = 10 ** (-60 / 20), 1.0
    x = [lo] * pre + [hi] * on + [lo] * post
    if model == "ot":
        _, _, gr = ot(fs, np.array(x), RATIO=NAMES[rati], ATK=atk, REL=rel)
    else:
        _, _, gr = dt2(fs, 32, x, x, rati, ATK=atk, REL=rel)
    grdb = [-db(g) for g in gr]                 # gain reduction in dB, >= 0
    peak = grdb[pre + on - 1]
    t_a = next((i - pre for i in range(pre, pre + on) if grdb[i] >= 0.9 * peak), None)
    t_r = next((i - pre - on for i in range(pre + on, len(x)) if grdb[i] <= 0.1 * peak), None)
    return (None if t_a is None else t_a / fs), (None if t_r is None else t_r / fs), peak


def us(t):
    return "   none" if t is None else f"{t*1e6:8.1f}"


def ms(t):
    return "   none" if t is None else f"{t*1e3:7.1f}"


def envelope():
    print("== 2b/c. attack and release times (s) and the held gain reduction (dB), OT 44.1 kHz against DT2 48 kHz")
    for rati, atk, rel, hold in ((3, 1, 64, 0.3), (3, 64, 64, 0.3), (3, 127, 64, 0.3), (4, 64, 64, 0.3),
                                 (0, 100, 64, 0.3), (3, 100, 0, 0.3), (3, 100, 127, 0.3), (3, 100, 64, 0.005),
                                 (3, 100, 64, 1.5), (4, 127, 0, 1.0)):
        a1, r1, p1 = times(44100.0, rati, atk, rel, hold, "ot")
        a2, r2, p2 = times(48000.0, rati, atk, rel, hold, "dt")
        oka = a1 is not None and a2 is not None and abs(a1 - a2) <= max(0.03 * a1, 1 / 44100)
        okr = r1 is not None and r2 is not None and abs(r1 - r2) <= 0.03 * r1
        okp = abs(p1 - p2) < 0.5
        check(f"{NAMES[rati]} ATK {atk} REL {rel} held {hold}s", oka and okr and okp,
              f"attack {us(a1)} / {us(a2)} us, release {ms(r1)} / {ms(r2)} ms, "
              f"GR {p1:.2f} / {p2:.2f} dB")


def harmonics(y, fs, f0):
    n = len(y)
    out = []
    for k in (1, 2, 3):
        c = sum(v * math.cos(2 * math.pi * k * f0 * i / fs) for i, v in enumerate(y))
        s = sum(v * math.sin(2 * math.pi * k * f0 * i / fs) for i, v in enumerate(y))
        out.append(2 * math.hypot(c, s) / n)
    return out


def residue():
    print("== 2d. the FET's residue: 1 kHz at 0 dBFS, INPT 96 (+15.1 dB), held; fundamental, 2nd and 3rd (dBFS)")
    for rati in (3, 4):
        for rev in (0, 1):
            res = []
            for fs, fn in ((44100.0, "ot"), (48000.0, "dt")):
                n = int(0.5 * fs)
                x = [math.sin(2 * math.pi * 1000 * i / fs) for i in range(n)]
                if fn == "ot":
                    y, _, _ = ot(fs, np.array(x), RATIO=NAMES[rati], INPT=96, REV=("LN", "BLUE")[rev])
                else:
                    y, _, _ = dt2(fs, 32, x, x, rati, rev, INPT=96)
                w = int(fs * 0.1) // 1 * 1
                tail = y[-int(fs / 1000 * 100):]    # 100 whole cycles
                res.append([db(h) for h in harmonics(tail, fs, 1000.0)])
            d1, d2 = abs(res[0][0] - res[1][0]), abs(res[0][1] - res[1][1])
            check(f"residue {NAMES[rati]} {'BLUE' if rev else 'LN'}", d1 < 0.5 and d2 < 0.5,
                  f"OT {res[0][0]:6.2f} {res[0][1]:7.2f} {res[0][2]:7.2f} | DT2 {res[1][0]:6.2f} {res[1][1]:7.2f} "
                  f"{res[1][2]:7.2f}")


def main():
    same_rate(sys.argv[1])
    static_curve()
    envelope()
    residue()
    print("compare_ot:", "PASS" if not fail else "FAIL " + ", ".join(fail))
    sys.exit(1 if fail else 0)


if __name__ == "__main__":
    main()
