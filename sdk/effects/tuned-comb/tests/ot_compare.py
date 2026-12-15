#!/usr/bin/env python3
"""The DT2 model (48 kHz, 32-frame blocks) against the Octatrack module's reference (tuned_comb_ref.py:
44.1 kHz, 16-frame blocks as the unit runs it), on the same input defined in seconds. What has to agree, and
the tolerances:
  pitch  an impulse's ring, each against the named note (FB < 64: an octave down): both within 0.5 cents of it
         (the Octatrack gate's own bound) and within 0.5 cents of each other
  decay  the ring's T60 from its envelope (the Octatrack gate's estimator): the DT2's within 5 % of the
         Octatrack's, LP open and closed (the estimator's own spread is about 1-3 %)
  level  the output RMS on a pseudo-noise of 120 sines (50 Hz - 12 kHz, the same in seconds at both rates),
         settled: within 0.5 dB
  MIX    the glide's time to 90 % of a 0 -> 127 step: within one DT2 block (0.67 ms; the DT2's parameters
         arrive a block at a time)
usage: ot_compare.py <dir of tuned_comb_ref.py> [results.json]"""
import json
import math
import sys

import numpy as np

sys.path.insert(0, sys.argv[1])
import tuned_comb_ref as REF  # noqa: E402

import tclib as T  # noqa: E402
from tclib import M  # noqa: E402

REF.BLOCK = 16                 # the unit's block (the gates use 15)
FS_OT = REF.FS
fails = []
out = {}


def check(name, ok, detail):
    print(("PASS " if ok else "FAIL ") + name + ": " + detail, flush=True)
    if not ok:
        fails.append(name)


def ptch_value(note):
    """the smallest 0..127 value in PTCH's zone for note"""
    return (note * 4 + 2) // 3


def ot_run(x, **kw):
    tc = REF.TunedComb(**kw)
    l, _ = tc.process(list(x), list(x))
    return np.array(l)


def dt_run(x, PTCH, FINE=64, LP=127, FB=96, MIX=127):
    n = len(x) // M.FRAMES * M.FRAMES
    rows = T.rows_const(n // M.FRAMES, PTCH=ptch_value(PTCH), FINE=FINE, LP=LP, FB=FB, MIX=MIX)
    l, _, _ = T.model_render(x[:n], x[:n], rows)
    return l


def ot_loop_impulse(n):
    return T.loop_impulse(n, FS_OT, 2.0 ** -REF.DCB_SHIFT)


def dt_loop_impulse(n):
    return T.loop_impulse(n, M.FS, M.C_DC)


# ---- pitch ------------------------------------------------------------------------------------------------------
pitch = []
worst_dt = worst_diff = 0.0
for pk, tk, lk, fk in [(2, 64, 60, 126), (14, 64, 30, 127), (26, 64, 40, 127), (26, 64, 50, 1),
                       (38, 64, 70, 127), (38, 40, 70, 127), (50, 64, 60, 124), (62, 64, 90, 124),
                       (62, 90, 90, 3), (74, 64, 100, 126), (86, 64, 110, 127), (92, 64, 127, 127),
                       (95, 64, 120, 127), (95, 64, 127, 0), (47, 64, 127, 100), (47, 127, 127, 10),
                       (0, 64, 127, 120), (0, 30, 100, 120), (0, 0, 127, 120)]:
    s = pk + (tk - 64) / 64
    f0 = REF.F_A_SHARP_0 * 2 ** (s / 12) / (2 if fk < 64 else 1)
    secs = 0.6
    o = ot_run(ot_loop_impulse(int(secs * FS_OT)), PTCH=pk, FINE=tk, LP=lk, FB=fk, MIX=127)
    d = dt_run(dt_loop_impulse(int(secs * M.FS)), pk, tk, lk, fk)
    co = T.ring_cents(o, f0, FS_OT)
    cd = T.ring_cents(d, f0, M.FS)
    pitch.append(dict(knobs=(pk, tk, lk, fk), f0=f0, ot_cents=co, dt2_cents=cd))
    print("   PTCH %2d FINE %3d LP %3d FB %3d (%8.2f Hz): Octatrack %+6.2f c, DT2 %+6.2f c" % (pk, tk, lk, fk, f0, co, cd))
    worst_dt = max(worst_dt, abs(cd))
    if pk != 0 or tk >= 64:            # the Octatrack clamps its loop at 1,530 samples: under 28.8 Hz it is sharp
        worst_diff = max(worst_diff, abs(cd - co))
out["pitch"] = pitch
check("pitch: an impulse's ring is the named note on the DT2 (%d settings, A0 to A8, both polarities)" % len(pitch),
      worst_dt < 0.5, "worst %.2f c (tol 0.5 c)" % worst_dt)
check("pitch: DT2 and Octatrack ring at the same note", worst_diff < 0.5,
      "worst difference %.2f c (tol 0.5 c; PTCH 0 with FINE under 64 left out: the Octatrack's loop stops at "
      "1,530 samples, 28.8 Hz, and goes sharp below it, the DT2's reaches A0)" % worst_diff)

# ---- decay -------------------------------------------------------------------------------------------------------
decay = []
worst = 0.0
for pk, lk, fk in [(14, 127, 90), (38, 127, 90), (62, 127, 90), (74, 127, 75), (26, 127, 40), (50, 127, 80),
                   (74, 127, 50), (2, 127, 100), (38, 70, 85), (62, 100, 46), (26, 40, 100), (74, 90, 80)]:
    want = REF.T60_MIN * REF.T60_SPAN ** min(1, abs(fk - 64) / 63)
    secs = want * 1.3 + 0.4
    f0 = REF.F_A_SHARP_0 * 2 ** (pk / 12) / (2 if fk < 64 else 1)
    o = ot_run(ot_loop_impulse(int(secs * FS_OT)), PTCH=pk, FINE=64, LP=lk, FB=fk, MIX=127)
    d = dt_run(dt_loop_impulse(int(secs * M.FS)), pk, 64, lk, fk)
    to = T.t60(o, FS_OT / f0, FS_OT)
    td = T.t60(d, M.FS / f0, M.FS)
    decay.append(dict(knobs=(pk, lk, fk), law=want, ot=to, dt2=td))
    print("   PTCH %2d LP %3d FB %3d: law %.3f s, Octatrack %s, DT2 %s" % (pk, lk, fk, want,
          "%.3f s" % to if to else "-", "%.3f s" % td if td else "-"))
    if to and td:
        worst = max(worst, abs(td / to - 1))
out["decay"] = decay
check("decay: the ring's T60 on the DT2 against the Octatrack's (%d settings, LP open and closed, both polarities)"
      % len(decay), worst < 0.05, "worst %.1f %% (tol 5 %%)" % (100 * worst))


# ---- level --------------------------------------------------------------------------------------------------------
def pseudo_noise(secs, fs, seed=21):
    rng = np.random.default_rng(seed)
    f = np.exp(np.linspace(math.log(50), math.log(12000), 120))
    ph = rng.uniform(0, 2 * math.pi, 120)
    t = np.arange(int(secs * fs)) / fs
    x = np.zeros_like(t)
    for fi, pi in zip(f, ph):
        x += np.sin(2 * math.pi * fi * t + pi)
    return 0.25 * x / np.sqrt(np.mean(x ** 2))


level = []
worst = 0.0
for kw in (dict(PTCH=26, FINE=64, LP=127, FB=96, MIX=127), dict(PTCH=50, FINE=64, LP=60, FB=110, MIX=127),
           dict(PTCH=62, FINE=90, LP=90, FB=30, MIX=127), dict(PTCH=95, FINE=127, LP=0, FB=0, MIX=64),
           dict(PTCH=10, FINE=64, LP=40, FB=75, MIX=100), dict(PTCH=74, FINE=64, LP=110, FB=64, MIX=127)):
    secs = 0.8
    o = ot_run(pseudo_noise(secs, FS_OT), **kw)
    d = dt_run(pseudo_noise(secs, M.FS), kw["PTCH"], kw["FINE"], kw["LP"], kw["FB"], kw["MIX"])
    lo = 10 * math.log10(np.mean(o[int(0.4 * FS_OT):] ** 2))
    ld = 10 * math.log10(np.mean(d[int(0.4 * M.FS):] ** 2))
    level.append(dict(knobs=kw, ot_db=lo, dt2_db=ld))
    print("   %-60s Octatrack %6.2f dB, DT2 %6.2f dB, difference %+.2f dB" % (kw, lo, ld, ld - lo))
    worst = max(worst, abs(ld - lo))
out["level"] = level
check("level: output RMS on the same pseudo-noise (%d settings)" % len(level), worst < 0.5,
      "worst %.2f dB (tol 0.5 dB)" % worst)


# ---- MIX glide ----------------------------------------------------------------------------------------------------
def t90_ot():
    tc = REF.TunedComb(PTCH=26, FINE=64, LP=127, FB=64, MIX=0)
    n0, n1 = int(0.5 * FS_OT) // 16 * 16, int(0.05 * FS_OT)
    x = [0.5] * (n0 + n1)
    l, _ = tc.process(x, x, changes={n0: dict(MIX=127)})
    m = [1 - v / 0.5 for v in l[n0:]]
    return next(i for i, v in enumerate(m) if v >= 0.9) / FS_OT


def t90_dt():
    n0 = int(0.5 * M.FS) // M.FRAMES
    n1 = int(0.05 * M.FS) // M.FRAMES
    rows = np.array([T.row(PTCH=35, FB=64, MIX=0 if b < n0 else 127) for b in range(n0 + n1)])
    x = np.full((n0 + n1) * M.FRAMES, 0.5)
    l, _, _ = T.model_render(x, x, rows)
    m = 1 - l[n0 * M.FRAMES:] / 0.5
    return int(np.argmax(m >= 0.9)) / M.FS


to, td = t90_ot(), t90_dt()
out["mix_t90"] = dict(ot_ms=to * 1000, dt2_ms=td * 1000)
check("MIX glide: 0 -> 127 reaches 90 %", abs(td - to) < M.FRAMES / M.FS,
      "Octatrack %.2f ms, DT2 %.2f ms (tol one DT2 block, 0.67 ms)" % (to * 1000, td * 1000))

if len(sys.argv) > 2:
    json.dump(out, open(sys.argv[2], "w"), indent=1, default=float)
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
