#!/usr/bin/env python3
"""The C port at 44.1 kHz in 16-sample calls (the Octatrack's schedule) against reference.py's fixed-point model,
on the same 24-bit input words. usage: compare_ref.py <fuzzbox module dir> <fz44.so> [out.json]"""
import json
import math
import sys
import time

sys.path.insert(0, sys.argv[1])
import reference as R  # noqa: E402
import fzlib  # noqa: E402

Q = 1 << 23
FS, FR = 44100.0, 16
NB = 600
N = NB * FR


def q24(xs):
    return [max(-Q, min(Q - 1, round(v * Q))) for v in xs]


def main():
    fz = fzlib.Fz(sys.argv[2], FR)
    sigs = fzlib.signals(N, FS)
    sets = fzlib.settings(NB)
    rows_out = []
    worst = None
    t0 = time.time()
    for sname, (l, r) in sigs.items():
        li, ri = q24(l), q24(r)
        lf, rf = [v / Q for v in li], [v / Q for v in ri]
        for kname, krows in sets.items():
            ref_rows = {b: (k[0], k[1], k[2], k[3], k[4], k[5], k[6] // 32, k[7], k[8]) for b, k in enumerate(krows)}
            rl, rr, _ = R.render(li, ri, ref_rows, frames=FR)
            cl, cr, _ = fz.run(lf, rf, krows)
            ref = [v / Q for v in rl + rr]
            got = cl + cr
            err = [a - b for a, b in zip(got, ref)]
            e2 = sum(e * e for e in err)
            s2 = sum(v * v for v in ref)
            mx = max(abs(e) for e in err)
            snr = 10 * math.log10(s2 / e2) if e2 > 0 and s2 > 0 else (math.inf if e2 == 0 else -math.inf)
            bad = sum(1 for v in got if not math.isfinite(v))
            row = dict(signal=sname, setting=kname, max_err=mx, snr_db=snr, ref_rms=math.sqrt(s2 / len(ref)),
                       nonfinite=bad)
            rows_out.append(row)
            if s2 > 0 and (worst is None or snr < worst["snr_db"]):
                worst = row
            print(f"{sname:9} {kname:26} max_err {mx:.3e}  SNR {snr:7.1f} dB  ref_rms {row['ref_rms']:.4f}",
                  flush=True)
    print(f"cases {len(rows_out)}, {time.time() - t0:.0f} s")
    print("worst SNR:", worst)
    print("largest max_err:", max(rows_out, key=lambda r: r["max_err"]))
    if len(sys.argv) > 3:
        json.dump(rows_out, open(sys.argv[3], "w"), indent=1)


main()
