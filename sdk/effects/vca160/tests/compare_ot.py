#!/usr/bin/env python3
"""The DT2 port's behaviour against the Octatrack module's reference models.

    python3 -B compare_ot.py <modwerk checkout> [results.json]

Reads (does not change) <checkout>/sdk/octatrack/modules/vca160/vca160_ref.py: `VCA160`, the float model the
module is measured against (44.1 kHz), and `fixed()`, vca160.asm bit for bit (44.1 kHz, 24-bit, 16-frame blocks).

1. Sample by sample: the C port built for 44.1 kHz (vc44.so) against `VCA160` at 44.1 kHz, same float32 input,
   values steady (the port's block lines then do nothing). Bound 0.01 dB of gain: the same law, the port's
   polynomials and float32 against float64.
2. The steady law: a 1 kHz tone at levels from -50 to 0 dBFS, the output level after it settles (the last 0.15 s
   of 0.6 s), DT2 model at 48 kHz against `VCA160` and `fixed()` at 44.1 kHz. Bounds: 0.05 dB against `VCA160`
   (same law; the sample rate only moves the detector's ripple), 0.5 dB against `fixed()` (24-bit words, a 33-entry
   log and exp table, block-stepped values), where the Octatrack's 24-bit input and output do not clip (a tone
   peaking at or over full scale is marked c and left out of that bound). The strongest partial of the output is the input's (no pitch change).
3. Time: attack (63 % of the final gain reduction) for a step 10, 20 and 30 dB over the threshold, and the release
   rate in dB a second; DC steps, so the gain is out / in exactly in every model. Bounds: attack within 3 % or
   0.1 ms, release within 1 %, between 48 kHz and either 44.1 kHz model.
"""
import importlib.util
import json
import math
import os
import sys

import numpy as np

import vclib
from vclib import D

ROOT = sys.argv[1]
MOD = os.path.join(ROOT, "sdk/octatrack/modules/vca160")
sys.path.insert(0, os.path.join(ROOT, "sdk/octabam/tools"))
_spec = importlib.util.spec_from_file_location("vca160_ref", os.path.join(MOD, "vca160_ref.py"))
REF = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(REF)

FS48, FS44 = 48000.0, 44100.0
res = {"sample": [], "static": [], "time": []}
fails = []


def flag(ok, what):
    if not ok:
        fails.append(what)
    return "ok" if ok else "FAIL"


def ot_float(L, R, kn, fs=FS44):
    m = REF.VCA160(fs=fs, THRS=kn.get("THRS", 96), RATI=kn.get("RATI", 50), OUT=kn.get("OUT", 64),
                   KNEE=1 if kn.get("KNEE", 0) >= 64 else 0, MIX=kn.get("MIX", 127))
    return m.run(L, R)


def ot_fixed(L, R, kn):
    q = lambda x: np.clip(np.round(np.asarray(x) * (1 << 23)), -(1 << 23), (1 << 23) - 1).astype(int)
    words = REF.page_words(THRS=kn.get("THRS", 96), RATI=kn.get("RATI", 50), OUT=kn.get("OUT", 64),
                           MIX=kn.get("MIX", 127), KNEE=1 if kn.get("KNEE", 0) >= 64 else 0)
    oL, oR, _ = REF.fixed(q(L), q(R), words)
    return np.asarray(oL, float) / (1 << 23), np.asarray(oR, float) / (1 << 23)


def dt2_model(L, R, kn, fs=FS48):
    rows = [D.row(**kn)] * (len(L) // D.FRAMES)
    m = D.VCA160DT2(rows[0], fs=fs)
    n = len(rows) * D.FRAMES
    return m.run(np.asarray(L[:n], float), np.asarray(R[:n], float), rows)


def part1():
    print("1. C at 44.1 kHz against the Octatrack's float model VCA160, sample by sample (bound 0.01 dB)")
    vc = vclib.Vc("vc44.so")
    sets = [dict(), dict(THRS=0, RATI=127, OUT=127, KNEE=127), dict(THRS=40, RATI=100), dict(THRS=60, RATI=75, KNEE=64, MIX=64),
            dict(THRS=30, RATI=110, OUT=90), dict(RATI=0, OUT=0)]
    for sig in ("sweep", "noise", "drums", "steps"):
        L, R = vclib.signal(sig, 22050 if sig != "steps" else 44100 * 3, FS44, seed=3)
        L, R = vclib.f32(L), vclib.f32(R)
        nb = len(L) // D.FRAMES
        L, R = L[:nb * D.FRAMES], R[:nb * D.FRAMES]
        for kn in sets:
            cL, cR, _, _ = vc.run(L, R, [D.row(**kn)] * nb)
            mL, mR, _ = ot_float(L.astype(float), R.astype(float), kn)
            x = np.concatenate([L, R]); c = np.concatenate([cL, cR]).astype(float); m = np.concatenate([mL, mR])
            nz = x != 0
            e = float(np.max(np.abs(20 * np.log10(np.abs(c[nz] / m[nz])))))
            s = flag(e <= 0.01, f"1 {sig} {kn}")
            res["sample"].append(dict(signal=sig, knobs=kn, max_err_db=e))
            print(f"  [{s}] {sig:6} {str(kn):58} max {e:.2e} dB")


def rms_db(x):
    return 10 * math.log10(max(float(np.mean(np.square(x))), 1e-30))


def tone(fs, lvl_db, secs=0.6, f=1000.0):
    n = int(fs * secs) // D.FRAMES * D.FRAMES
    a = 10 ** (lvl_db / 20) * math.sqrt(2)               # lvl_db: the tone's RMS
    t = np.arange(n) / fs
    return a * np.sin(2 * math.pi * f * t), a * np.sin(2 * math.pi * f * t)


def peak_hz(x, fs):
    w = np.hanning(len(x))
    sp = np.abs(np.fft.rfft(x * w))
    return float(np.argmax(sp)) * fs / len(x)


def part2():
    print("2. the steady law: output level (dB RMS) of a 1 kHz tone; DT2 48 kHz model, Octatrack float and fixed")
    sets = [dict(), dict(RATI=75), dict(RATI=100, THRS=64), dict(RATI=127, THRS=51), dict(KNEE=127, THRS=76),
            dict(RATI=100, KNEE=127, THRS=89, OUT=40), dict(MIX=64, RATI=100, THRS=51), dict(RATI=25, THRS=0, OUT=10)]
    levels = (-50, -40, -30, -20, -14, -10, -6, -3, 0)
    worst_f = worst_x = 0.0
    for kn in sets:
        line = []
        for lv in levels:
            L48, R48 = tone(FS48, lv)
            L44, R44 = tone(FS44, lv)
            dL, _, _ = dt2_model(L48, R48, kn)
            fL, _, _ = ot_float(L44, R44, kn)
            xL, _ = ot_fixed(L44, R44, kn)
            tail48 = slice(len(dL) - int(0.15 * FS48), len(dL))
            tail44 = slice(len(fL) - int(0.15 * FS44), len(fL))
            d, f, x = rms_db(dL[tail48]), rms_db(fL[tail44]), rms_db(xL[tail44])
            # The Octatrack takes 24-bit words: a tone whose peak (RMS + 3 dB) reaches full scale is clipped there
            # before the compressor, and its output is limited at full scale; the DT2 bus is float and does neither.
            clipped = float(np.max(np.abs(L44))) >= 1.0 or float(np.max(np.abs(xL))) >= 0.9999
            pk_ok = abs(peak_hz(dL[tail48], FS48) - 1000.0) < 10 and abs(peak_hz(fL[tail44], FS44) - 1000.0) < 10
            ef, ex = abs(d - f), abs(d - x)
            worst_f = max(worst_f, ef)
            if not clipped:
                worst_x = max(worst_x, ex)
            ok = ef <= 0.05 and (clipped or ex <= 0.5) and pk_ok
            flag(ok, f"2 {kn} {lv}")
            line.append((lv, d, f, x, clipped, pk_ok))
            res["static"].append(dict(knobs=kn, in_db=lv, dt2_db=d, ot_float_db=f, ot_fixed_db=x,
                                      fixed_clipped=clipped, law_db=D.static_out_db(lv, **{k.lower(): v for k, v in kn.items() if k != "MIX"}) if "MIX" not in kn else None,
                                      peak_ok=pk_ok))
        print(f"  {str(kn):44} in  " + " ".join(f"{lv:7.1f}" for lv, *_ in line))
        print(f"  {'':44} DT2 " + " ".join(f"{d:7.2f}" for _, d, *_ in line))
        print(f"  {'':44} OTf " + " ".join(f"{f:7.2f}" for _, _, f, *_ in line))
        print(f"  {'':44} OTx " + " ".join(f"{x:7.2f}{'c' if c else ' '}" for _, _, _, x, c, _ in line))
    print(f"  worst |DT2 - OT float| {worst_f:.3f} dB (bound 0.05); |DT2 - OT fixed| {worst_x:.3f} dB (bound 0.5 where the Octatrack's 24-bit input and output do not clip; c marks clipped)")
    res["static_worst_float_db"] = worst_f
    res["static_worst_fixed_db"] = worst_x


def gain_track(model, fs, over_db, thrs=51, rati=100):
    """DC steps: 0.3 s at -40 dBFS, 0.4 s at T + over_db, 0.6 s at -40 dBFS. Returns the gain in dB a sample."""
    t_db = D.controls(D.row(THRS=thrs))[0]
    n1, n2, n3 = (int(fs * s) // D.FRAMES * D.FRAMES for s in (0.3, 0.4, 0.6))
    a = np.concatenate([np.full(n1, 10 ** (-40 / 20)), np.full(n2, 10 ** ((t_db + over_db) / 20)), np.full(n3, 10 ** (-40 / 20))])
    kn = dict(THRS=thrs, RATI=rati)
    if model == "dt2":
        o, _, _ = dt2_model(a, a, kn, fs)
    elif model == "float":
        o, _, _ = ot_float(a, a, kn, fs)
    else:
        o, _ = ot_fixed(a, a, kn)
        a = np.round(a * (1 << 23)) / (1 << 23)
    return 20 * np.log10(o / a[:len(o)]), n1, n2


def times(model, fs, over_db):
    g, n1, n2 = gain_track(model, fs, over_db)
    g0 = g[n1 - 1]
    gf = g[n1 + n2 - 1]
    tgt = g0 + 0.63 * (gf - g0)
    seg = g[n1:n1 + n2]
    i = int(np.argmax(seg <= tgt))
    # linear interpolation between samples i-1 and i
    if i > 0:
        frac = (seg[i - 1] - tgt) / (seg[i - 1] - seg[i])
        att = (i - 1 + frac + 1) / fs
    else:
        att = 1 / fs
    rel = g[n1 + n2:]
    lo, hi = gf + 0.25 * (g0 - gf), gf + 0.75 * (g0 - gf)
    i1 = int(np.argmax(rel >= lo)); i2 = int(np.argmax(rel >= hi))
    rate = (rel[i2] - rel[i1]) / ((i2 - i1) / fs) if i2 > i1 else float("nan")
    return att * 1000, rate


def part3():
    print("3. time: attack to 63 % of the gain reduction, release rate; RATI 100, threshold -29.9 dB, DC steps")
    for over in (10, 20, 30):
        a48, r48 = times("dt2", FS48, over)
        af, rf = times("float", FS44, over)
        ax, rx = times("fixed", FS44, over)
        ok = (abs(a48 - af) <= max(0.03 * af, 0.1) and abs(a48 - ax) <= max(0.03 * ax, 0.1)
              and abs(r48 - rf) <= 0.01 * abs(rf) and abs(r48 - rx) <= 0.01 * abs(rx))
        s = flag(ok, f"3 over {over}")
        res["time"].append(dict(over_db=over, attack_ms=dict(dt2=a48, ot_float=af, ot_fixed=ax),
                                release_db_s=dict(dt2=r48, ot_float=rf, ot_fixed=rx)))
        print(f"  [{s}] {over} dB over: attack DT2 {a48:.2f} ms, OT float {af:.2f}, OT fixed {ax:.2f};"
              f" release DT2 {r48:.1f} dB/s, OT float {rf:.1f}, OT fixed {rx:.1f}")


part1()
part2()
part3()
res["fails"] = fails
if len(sys.argv) > 2:
    with open(sys.argv[2], "w") as fh:
        json.dump(res, fh, indent=1)
print("FAILED: " + "; ".join(fails[:10]) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
