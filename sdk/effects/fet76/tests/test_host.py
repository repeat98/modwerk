#!/usr/bin/env python3
"""The host gcc build of src/fx_fet76.c against the DT2 model (fet76_dt2.py, float64), same float32 inputs.

48 kHz / 32-frame build, and the 44.1 kHz / 16-frame build (same code, the Octatrack's timing). Every STEPPED choice,
the corners of every knob, fractions (an LFO), automation a block, and the signals of ftlib. Pass: in every case the
largest difference is under 2e-5 (-94 dBFS) times OUTP's linear gain (the output stage multiplies the
float32 rounding of the limiter's output by it; a build with exact divides differs the same) and the gain cell's state agrees within 1e-4 dB; silence gives exact
zeros. usage: test_host.py ../build/ft48.so ../build/ft44.so"""
import math
import random
import sys

import fet76_dt2 as M
import ftlib

TOL = 2e-5


def cases(fs):
    n = int(0.6 * fs) // 32 * 32
    rnd = random.Random(3)
    out = []
    sigs = ("silence", "impulse", "sweep", "noise", "bursts", "drum", "loud")
    for rati in (0, 26, 52, 77, 103, 127):           # every zone, both ends of the last
        for rev in (0, 127):
            out.append((f"RATI {rati} REV {rev} INPT 100", "bursts", M.row(INPT=100, RATI=rati, REV=rev)))
    for s in sigs:
        out.append((f"default {s}", s, M.row()))
        out.append((f"dearest {s}", s, M.row(INPT=127, OUTP=127, ATK=127, REL=127, RATI=127, MIX=127, REV=127)))
    out.append(("ATK OFF", "bursts", M.row(INPT=110, ATK=0)))
    out.append(("ATK 1 REL 0", "drum", M.row(INPT=120, ATK=1, REL=0)))
    out.append(("MIX 0", "noise", M.row(INPT=127, MIX=0)))
    out.append(("MIX 64", "drum", M.row(INPT=110, MIX=64)))
    out.append(("all 0", "noise", M.row(0, 0, 0, 0, 0, 0, 0)))
    out.append(("fractions", "noise", M.row(INPT=99, OUTP=40, ATK=63, REL=20, MIX=90,
                                            frac={0: 77, 1: 200, 2: 5, 3: 255, 5: 128})))
    # automation: a new row every block, fractions moving like an LFO
    nb = n // 32
    auto = []
    for b in range(nb):
        t = b / nb
        lfo = 0.5 + 0.5 * math.sin(2 * math.pi * 3 * t)
        w = [0] * 16
        w[0] = int(lfo * 127 * 256)
        w[1] = int((1 - lfo) * 127 * 256)
        w[2] = rnd.randrange(0, 128 * 256)
        w[3] = rnd.randrange(0, 128 * 256)
        w[4] = rnd.randrange(0, 128) << 8
        w[5] = rnd.randrange(0, 128 * 256)
        w[6] = rnd.randrange(0, 128) << 8
        auto.append(w)
    out.append(("automation", "drum", auto))
    # words out of range: clamped
    out.append(("words out of range", "noise", [-5000, 40000, 99999, -1, 1 << 20, 32767, 300 << 8] + [0] * 9))
    return n, out


def check(so, fs, frames):
    host = ftlib.Host(so)
    assert host.frames == frames
    n, cs = cases(fs)
    worst = 0.0
    ok = True
    for name, kind, rows in cs:
        L, Rr = ftlib.signal(kind, n, fs)
        L, Rr = ftlib.f32list(L), ftlib.f32list(Rr)
        if isinstance(rows[0], list):
            rows = rows + [rows[-1]] * (n // frames - len(rows))
            if frames != 32:                                 # the automation's rows are 32-frame blocks
                rows = [r for r in rows for _ in range(32 // frames)][: n // frames]
        model = M.FET76DT2(fs, frames)
        mL, mR, _ = model.run(L, Rr, rows)
        hL, hR, st = host.run(L, Rr, rows)
        d = max(max(abs(a - b) for a, b in zip(mL, hL)), max(abs(a - b) for a, b in zip(mR, hR)))
        gm, gh = 1.0 / (1.0 + model.uA), 1.0 / (1.0 + st[0])
        ddb = abs(20 * math.log10(gm / gh))
        w0 = rows if not isinstance(rows[0], list) else max(rows, key=lambda r: r[1])
        tol = TOL * max(1.0, M.decode(w0, fs)["gout"])
        good = d < tol and ddb < 1e-4 and all(math.isfinite(v) for v in hL + hR)
        if kind == "silence":
            good &= all(v == 0.0 for v in hL + hR)
        worst = max(worst, d)
        ok &= good
        print(f"{fs/1000:5.1f} kHz {name:34} {kind:8} max|C - model| {d:.2e} (tol {tol:.1e})  G end {ddb:.1e} dB  "
              f"{'ok' if good else 'FAIL'}")
    print(f"{fs/1000:5.1f} kHz: {len(cs)} cases, worst {worst:.2e}, {'PASS' if ok else 'FAIL'}")
    return ok


def main():
    a = check(sys.argv[1], 48000.0, 32)
    b = check(sys.argv[2], 44100.0, 16)
    print("host vs DT2 model:", "PASS" if a and b else "FAIL")
    sys.exit(0 if a and b else 1)


if __name__ == "__main__":
    main()
