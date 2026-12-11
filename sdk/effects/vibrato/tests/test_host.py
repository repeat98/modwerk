#!/usr/bin/env python3
"""The C port (host gcc, float32) against tests/vibrato_dt2.py (double) on the same float32 inputs and the same
words. usage: test_host.py [48000|44100]

Pass: every case's output SNR against the model >= 60 dB on both channels, and silence exactly silence. The
model computes in double with exact sines; the port in float32 with a polynomial sine and 24-bit phases in the
shapes. So the port's tap sits up to ~7e-4 sample off the model's at a 1,000-sample delay (float32's step there
is 6e-5 sample, the shapes' phase step 2^-24 of a cycle is 2e-4 sample at the largest swing), and after a
glide the rate's 2^-32-cycle truncation can land one LSB apart, a phase drift of ~5e-3 sample over seconds
(diag_delay.py measures both). A tap error e on a component at f gives an error 2 pi f e / fs of its level:
5e-3 sample at 20 kHz is -46 dB, at 1 kHz -72 dB; the cases (noise and a sweep to 20 kHz, settings jumping)
measure 64-133 dB. For scale: the Octatrack's own tap resolution is 2.4e-4 sample (Q11.12) and its rate's step
2^-23 cycle a sample, 512 times the port's."""
import random
import sys

import numpy as np

import vblib as V

FS = int(sys.argv[1]) if len(sys.argv) > 1 else 48000
LIMIT_DB = 60.0


def cases():
    n = 150                     # calls: 0.1 s
    out = []
    for shp, name in enumerate(V.M.SHAPES):
        out.append((f"{name} defaults / sine", "sine", V.rows_const(n, SHP=shp * 32)))
        out.append((f"{name} dearest (all 127, MIX 64) / noise", "noise",
                    V.rows_const(n, SPD=127, DEP=127, SLEW=127, WID=127, MIX=64, SHP=shp * 32)))
        out.append((f"{name} SPD 0 DEP 127 (the line's cap) / sweep", "sweep",
                    V.rows_const(4 * n, SPD=0, DEP=127, SHP=shp * 32)))
    out.append(("RND fast, WID 64, SLEW 40 / sine", "sine", V.rows_const(4 * n, SPD=120, DEP=90, SLEW=40, WID=64, SHP=96)))
    out.append(("SINE defaults / impulse", "impulse", V.rows_const(4 * n, SHP=0)))
    out.append(("SINE defaults / silence", "silence", V.rows_const(n)))
    out.append(("SQR SLEW 64 WID 127 / sweep", "sweep", V.rows_const(2 * n, SPD=94, DEP=127, SLEW=64, WID=127, SHP=64)))
    rnd = random.Random(5)
    auto = []
    for b in range(6 * n):
        if b % 40 == 0:
            cur = V.row(SPD=rnd.randint(0, 127), DEP=rnd.randint(0, 127), SLEW=rnd.randint(0, 127),
                        WID=rnd.randint(0, 127), MIX=rnd.randint(0, 127), SHP=rnd.randint(0, 127))
        r = list(cur)
        for i in (0, 1, 2, 3, 5):   # an LFO's fraction on the main values, every call
            r[i] = max(0, min((127 << 8) | 255, r[i] + rnd.randint(-300, 300)))
        auto.append(r)
    out.append(("automation: every value jumps each 40 calls, LFO fractions, SHP switches / noise", "noise", auto))
    mixrows = [V.row(MIX=(0 if (b // 30) % 2 else 127)) for b in range(4 * n)]
    out.append(("MIX 0 / 127 every 30 calls / sine", "sine", mixrows))
    return out


def main():
    c = V.C(FS)
    worst = 1e9
    ok = True
    print(f"C port (host gcc, FX_VIBRATO_FS {FS}, sizeof {c.size} bytes) against tests/vibrato_dt2.py")
    for name, kind, rows in cases():
        l, r = V.sig(kind, len(rows) * V.FR, FS)
        l = l.astype(np.float32)
        r = r.astype(np.float32)
        cl, cr = c.run(l, r, rows)
        ml, mr, _ = V.model_run(l, r, rows, FS)
        if kind == "silence":
            good = not np.any(cl) and not np.any(cr) and not np.any(ml) and not np.any(mr)
            print(f"  {name:80} exact zeros: {good}")
            ok &= good
            continue
        sl, sr = V.snr(ml, cl), V.snr(mr, cr)
        err = max(np.max(np.abs(ml - cl)), np.max(np.abs(mr - cr)))
        worst = min(worst, sl, sr)
        good = sl >= LIMIT_DB and sr >= LIMIT_DB
        ok &= good
        print(f"  {name:80} SNR L {sl:6.1f} R {sr:6.1f} dB  max|err| {V.db(err):7.1f} dBFS  {'ok' if good else 'FAIL'}")
    print(f"worst SNR {worst:.1f} dB (limit {LIMIT_DB}); {'PASS' if ok else 'FAIL'}")
    return 0 if ok else 1


sys.exit(main())
