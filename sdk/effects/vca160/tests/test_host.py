#!/usr/bin/env python3
"""The host build (gcc) against the DT2 model, and the port's safety properties.

    python3 -B test_host.py [results.json]

Part A, conformance: the C port (48 kHz build, float32) against tests/vca160_dt2.py (float64, exact log10 and pow)
on the same float32 inputs and rows. The measure is the gain error of every sample whose input is not 0:
20 log10 |C out / model out| (the C's log2 and 2^x are polynomials good to 1.6e-5 bits and 3.4e-6, so about
1e-4 dB is expected; the bound is 0.01 dB). Samples with input 0 must be exactly 0 in both.
Part B, properties: exact passthroughs, silence and the zero state, no NaN/inf/subnormal, garbage words, the
fx_vca160_set interface, init on garbage memory.
"""
import json
import math
import struct
import sys

import numpy as np

import vclib
from vclib import D, FR

FS = 48000.0
TOL_DB = 0.01
results = {"A": [], "B": []}
fails = []


def rows_const(nb, frac=0, **kn):
    return [D.row(frac=frac, **kn)] * nb


def rows_auto(nb, seed, every=4):
    rnd = np.random.default_rng(seed)
    out, cur = [], None
    for b in range(nb):
        if b % every == 0 or cur is None:
            cur = D.row(frac=int(rnd.integers(0, 256)), THRS=int(rnd.integers(0, 128)), RATI=int(rnd.integers(0, 128)),
                        OUT=int(rnd.integers(0, 128)), MIX=int(rnd.integers(0, 128)), KNEE=int(rnd.integers(0, 128)))
        out.append(cur)
    return out


def rows_lfo(nb):
    """THRS, RATI, OUT and MIX under LFOs: a new fractional value every block, as the base passes them."""
    out = []
    for b in range(nb):
        def w(c, a, per):
            v = c + a * math.sin(2 * math.pi * b / per)
            return max(0, min(32767, int(round(v * 256))))
        r = [0] * 16
        r[0] = w(64, 60, 90); r[1] = w(70, 55, 130); r[2] = w(64, 50, 70); r[4] = w(96, 31, 50)
        r[6] = 127 << 8 if (b // 40) % 2 else 0
        out.append(r)
    return out


def check(name, ok, detail=""):
    results["B"].append({"name": name, "ok": bool(ok), "detail": detail})
    print(f"  [{'ok' if ok else 'FAIL'}] {name} {detail}")
    if not ok:
        fails.append(name)


def conformance(vc):
    print("A. host C against the DT2 model, gain error in dB (bound %.3f)" % TOL_DB)
    nb = 150                                         # 0.1 s
    sets = {
        "defaults": dict(),
        "dearest (THRS 0 RATI 127 OUT 127 OVER)": dict(THRS=0, RATI=127, OUT=127, KNEE=127),
        "RATI 100 THRS 40": dict(RATI=100, THRS=40),
        "RATI 101 THRS 40 OVER": dict(RATI=101, THRS=40, KNEE=64),
        "RATI 75 OVER MIX 64": dict(RATI=75, KNEE=100, MIX=64),
        "RATI 0 OUT 0": dict(RATI=0, OUT=0),
        "THRS 127 RATI 127 OUT 0 MIX 1": dict(THRS=127, RATI=127, OUT=0, MIX=1),
        "fraction bits 0x80, THRS 70 RATI 60": dict(THRS=70, RATI=60, frac=0x80),
    }
    worst = 0.0
    for sig in ("silence", "impulse", "sweep", "noise", "drums", "steps", "square"):
        L, R = vclib.signal(sig, nb * FR * (8 if sig == "steps" else 1), FS)
        L, R = vclib.f32(L), vclib.f32(R)
        nbs = len(L) // FR
        cases = [(k, rows_const(nbs, **v)) for k, v in sets.items()]
        cases += [("automation, random every 4 blocks", rows_auto(nbs, 7)), ("LFOs on four values", rows_lfo(nbs))]
        for cname, rows in cases:
            cL, cR, _, _ = vc.run(L, R, rows)
            m = D.VCA160DT2(rows[0])
            mL, mR, _ = m.run(L.astype(float), R.astype(float), rows)
            x = np.concatenate([L, R]).astype(float)
            c = np.concatenate([cL, cR]).astype(float)
            mm = np.concatenate([mL, mR])
            nz = x != 0
            zero_ok = bool(np.all(c[~nz] == 0) and np.all(mm[~nz] == 0))
            with np.errstate(divide="ignore"):
                err = np.abs(20 * np.log10(np.abs(c[nz] / mm[nz]))) if nz.any() else np.zeros(1)
            e = float(err.max()) if err.size else 0.0
            worst = max(worst, e)
            ok = e <= TOL_DB and zero_ok and np.all(np.isfinite(c))
            results["A"].append({"signal": sig, "settings": cname, "max_err_db": e, "zeros_exact": zero_ok, "ok": bool(ok)})
            print(f"  [{'ok' if ok else 'FAIL'}] {sig:8} {cname:42} max {e:.2e} dB  zeros {zero_ok}")
            if not ok:
                fails.append(f"A {sig} {cname}")
    results["A_worst_db"] = worst
    print(f"  worst {worst:.2e} dB over {len(results['A'])} runs")


def bits(a):
    return np.asarray(a, np.float32).view(np.uint32)


def properties(vc):
    print("B. properties")
    nb = 300
    L, R = vclib.signal("noise", nb * FR, FS, seed=3, amp=0.9)
    L, R = vclib.f32(L), vclib.f32(R)
    # 1. MIX 0: the track bit for bit, at any other value.
    for kn in (dict(MIX=0), dict(MIX=0, THRS=0, RATI=127, OUT=127, KNEE=127), dict(MIX=0, OUT=0)):
        cL, cR, _, _ = vc.run(L, R, rows_const(nb, **kn))
        check(f"MIX 0 is the input bit for bit {kn}", np.array_equal(bits(cL), bits(L)) and np.array_equal(bits(cR), bits(R)))
    # 2. Below the threshold, HARD, OUT 0 dB: the track bit for bit.
    q = vclib.f32(np.asarray(L) * 0.01)               # -43 dBFS noise, threshold 0 dBFS
    cL, cR, _, _ = vc.run(q, q, rows_const(nb, THRS=127, RATI=100))
    check("below the threshold at OUT 0 dB (HARD) is the input bit for bit", np.array_equal(bits(cL), bits(q)))
    # 3. Silence after sound: exact zeros out, and the detector state exactly 0 within the tail.
    for kn in (dict(), dict(THRS=0, RATI=127, OUT=127, KNEE=127), dict(MIX=64, OUT=0)):
        n1, n2 = 100, 3750                            # 67 ms of full-scale noise, then 2.5 s of silence
        a, b = vclib.signal("noise", n1 * FR, FS, seed=5, amp=1.0)
        a = np.concatenate([a, np.zeros(n2 * FR)]); b = np.concatenate([b, np.zeros(n2 * FR)])
        cL, cR, S, st = vc.run(vclib.f32(a), vclib.f32(b), rows_const(n1 + n2, **kn))
        tail_zero = bool(np.all(cL[n1 * FR:] == 0) and np.all(cR[n1 * FR:] == 0))
        zi = np.nonzero(S != 0)[0]
        last = int(zi[-1]) + 1 if zi.size else 0
        t_zero = (last - n1) * FR / FS
        s_end = struct.unpack("<f", st[:4])[0]
        check(f"silence gives exact zeros, state 0 after the tail {kn}", tail_zero and s_end == 0.0 and last < n1 + n2,
              f"state exactly 0 {t_zero:.3f} s after the input stops")
    # 4. No NaN, inf or subnormal, at every extreme combination, on extreme signals.
    grid = [dict(THRS=t, RATI=r, OUT=o, MIX=m, KNEE=k) for t in (0, 127) for r in (0, 100, 101, 127)
            for o in (0, 127) for m in (0, 1, 64, 127) for k in (0, 127)]
    nb2 = 60
    sigs = {
        "full-scale square": vclib.signal("square", nb2 * FR),
        "x1e4 noise": tuple(1e4 * s for s in vclib.signal("noise", nb2 * FR, amp=1.0)),
        "x3e38 noise": tuple(3e38 * s for s in vclib.signal("noise", nb2 * FR, amp=1.0)),
        "DC 1.0": (np.ones(nb2 * FR), np.ones(nb2 * FR)),
        "1e-30 noise": tuple(1e-30 * s for s in vclib.signal("noise", nb2 * FR, amp=1.0)),
        "1e-20 noise (squares subnormal on the host)": tuple(1e-20 * s for s in vclib.signal("noise", nb2 * FR, amp=1.0)),
        "sweep": vclib.signal("sweep", nb2 * FR),
    }
    bad = []
    subn = []
    for sname, (a, b) in sigs.items():
        a, b = vclib.f32(a), vclib.f32(b)
        for kn in grid:
            for rows in (rows_const(nb2, **kn), rows_auto(nb2, 11, every=1)):
                cL, cR, S, _ = vc.run(a, b, rows)
                out = np.concatenate([cL, cR])
                fin_in = np.isfinite(np.concatenate([a, b]))
                if not (np.all(np.isfinite(out[fin_in])) and np.all(np.isfinite(S))):
                    if sname != "x3e38 noise":
                        bad.append((sname, kn))
                    elif not np.all(np.isfinite(S)):
                        bad.append((sname, kn, "state"))
                tiny = (out != 0) & (np.abs(out) < np.finfo(np.float32).tiny)
                if tiny.any() and sname not in ("1e-20 noise (squares subnormal on the host)",):
                    subn.append((sname, kn))
                if np.any((S != 0) & (np.abs(S) < np.finfo(np.float32).tiny)):
                    subn.append((sname, kn, "state"))
    check(f"no NaN/inf out or in the state: {len(grid)} settings x 2 automations x {len(sigs)} signals", not bad,
          f"bad {bad[:3]}" if bad else "")
    check("no subnormal output (inputs >= 1e-30) and never a subnormal state", not subn, f"{subn[:3]}" if subn else "")
    # x3e38: the output may overflow to inf (x times OUT's +20 dB), the state may not.
    a, b = (vclib.f32(3e38 * s) for s in vclib.signal("noise", nb2 * FR, amp=1.0))
    cL, cR, S, _ = vc.run(a, b, rows_const(nb2, RATI=0, OUT=127))
    check("x3e38 input at OUT +20 dB: the state stays finite (the output overflows as any gain would)",
          bool(np.all(np.isfinite(S))), f"out finite {bool(np.all(np.isfinite(cL)))}")
    # 5. NaN and inf input: the state stays finite and the output is finite again once the input is.
    for bad_v in (float("nan"), float("inf")):
        a, b = vclib.signal("noise", 200 * FR, seed=9, amp=0.5)
        a = vclib.f32(a); b = vclib.f32(b)
        a[50 * FR + 3] = bad_v; b[50 * FR + 9] = -bad_v if bad_v == bad_v else bad_v
        cL, cR, S, _ = vc.run(a, b, rows_const(200))
        after = np.concatenate([cL[51 * FR:], cR[51 * FR:]])
        check(f"a {bad_v} input sample: state finite, output finite after that block", bool(np.all(np.isfinite(S)) and np.all(np.isfinite(after))),
              f"state peaks at {float(np.max(S)):.3g}")
    # 6. Garbage words: negative, past 127 << 8 | 255, huge: the nearest end, finite.
    a, b = vclib.signal("noise", 40 * FR, seed=4, amp=0.7)
    a = vclib.f32(a); b = vclib.f32(b)
    r_bad = [-5, 1 << 30, -(1 << 31), 0x7fffffff, 70000, -1, 99999, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    r_end = [0, 32767, 0, 0, 32767, 0, 0] + [0] * 9
    o1 = vc.run(a, b, [r_bad] * 40)[0]
    o2 = vc.run(a, b, [r_end] * 40)[0]
    check("garbage words act as their nearest end", np.array_equal(bits(o1), bits(o2)) and np.all(np.isfinite(o1)))
    # 7. fx_vca160_set (values 0..127, params 0) equals the row interface for whole values.
    knobs = []
    rows = []
    rnd = np.random.default_rng(2)
    for blk in range(80):
        if blk % 5 == 0:
            v = [int(x) for x in rnd.integers(0, 128, 12)]
        knobs.append(v)
        rows.append([(x << 8) if i < 7 else 0 for i, x in enumerate(v)] + [0] * 4)
    a, b = vclib.signal("drums", 80 * FR, seed=4)
    a = vclib.f32(a); b = vclib.f32(b)
    s1 = vc.run_set(a, b, knobs)[0]
    r1 = vc.run(a, b, rows)[0]
    # run() inits with the first row, run_set() with the defaults: compare from block 1 on after the first line.
    m = D.VCA160DT2(D.row())
    d1 = m.run(a.astype(float), b.astype(float), rows)[0]
    e = np.max(np.abs(20 * np.log10(np.abs(s1[a != 0] / d1[a != 0]))))
    check("fx_vca160_set interface against the model (init on defaults)", e <= TOL_DB, f"max {e:.2e} dB")
    check("the row interface after block 0 equals fx_vca160_set's bit for bit", np.array_equal(bits(s1[FR:]), bits(r1[FR:])))


def main():
    vc = vclib.Vc("vc48.so")
    print(f"host build: fs {vc.fs}, sizeof(struct fx_vca160) {vc.size} on the host")
    results["state_bytes_host"] = vc.size
    conformance(vc)
    properties(vclib.Vc("vc48-ubsan.so"))
    results["fails"] = fails
    if len(sys.argv) > 1:
        with open(sys.argv[1], "w") as fh:
            json.dump(results, fh, indent=1)
    print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
    sys.exit(1 if fails else 0)


main()
