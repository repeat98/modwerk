#!/usr/bin/env python3
"""The C port (host gcc build, float32) against the DT2 reference model (model/dt2_model.py, float64) on the same
float32 inputs. usage: compare_model.py <ac48.so> <dir of dt2_model.py> [out.json] [blocks]

The original's three-point read is not continuous where the read offset crosses a whole sample: its correction term
(the taps' second difference / 50) belongs to the old taps on one side and the new on the other, a jump of up to a
second difference / 100 (with the air's pre-emphasis on noise that is tenths of full scale). Where the float32 offset
and the float64 one fall on different sides of a whole sample, the outputs differ by that jump at that one sample.
So the samples whose model offset lies within BAND of a whole sample (BAND: four times the largest float32 error of
the offset, 2^-10 at 8,881 samples) are counted and reported apart; the tolerances apply to all others:
  SNR >= 50 dB and largest error <= 5e-3 of the larger of the reference peak and full scale (1.0). Why: the float32
  offset resolves 2^-11 samples at 4,440 (2^-10 past 8,192; the Octatrack engine keeps 10 fraction bits); the error
  that leaves is the ring's slope times that, and the ring is limited to +-full scale (the air stage lifts full-band
  noise of +-0.5 into that limit, a ring that jumps by up to 2 a sample), so it scales with full scale, not with the
  output's peak, which the limit lowers (noise at MIX 127: 0.6). Steady settings meet 60 dB and 2e-3 with room.
  (Before the ring limit this was "of the reference peak", which was near 1.0 for every noise case.)
The left-out samples are not unchecked: their error must stay within the jump itself, two second differences of a ring
limited to +-FULL, (4 + 4) x FULL / 50 / 2 = 0.08, plus the tolerance above (EDGE_MAX).
Silence and settled MIX 0 must be identical."""
import json
import math
import sys
import time

import aclib

sys.path.insert(0, sys.argv[2])
import dt2_model as M  # noqa: E402

BAND = 4 * 2 ** -10
SNR_MIN = 50.0
REL_MAX = 5e-3
FULL = 1.0
EDGE_MAX = 8 * FULL / 100 + REL_MAX * FULL


def main():
    ac = aclib.Ac(sys.argv[1])
    nb = int(sys.argv[4]) if len(sys.argv) > 4 else 600
    n = nb * aclib.FR
    sigs = aclib.signals(n)
    sets = aclib.settings(nb)
    rows_out = []
    fails = 0
    t0 = time.time()
    for sname, (l, r) in sigs.items():
        for kname, krows in sets.items():
            ch = M.Chorus()
            ch.offsets = []
            ml, mr, _ = M.render(l, r, krows, chorus=ch)
            cl, cr = ac.run(l, r, krows)
            edge = [abs(o - round(o)) < BAND for o in ch.offsets]
            edge = edge + edge
            ref, got = ml + mr, cl + cr
            e2 = s2 = mx = 0.0
            mx_edge = 0.0
            n_edge = 0
            for a, b, ed in zip(got, ref, edge):
                d = abs(a - b)
                if ed:
                    n_edge += 1
                    mx_edge = max(mx_edge, d)
                    continue
                e2 += d * d
                s2 += b * b
                mx = max(mx, d)
            peak = max(abs(v) for v in ref)
            snr = 10 * math.log10(s2 / e2) if e2 > 0 and s2 > 0 else (math.inf if e2 == 0 else -math.inf)
            bad = sum(1 for v in got if not math.isfinite(v))
            exact = all(a == b for a, b in zip(got, ref))
            ok = bad == 0 and (exact or (snr >= SNR_MIN and mx <= REL_MAX * max(peak, FULL) and mx_edge <= EDGE_MAX))
            if sname == "silence" or "module default" in kname or kname == "every 0":
                ok = ok and exact
            fails += not ok
            row = dict(signal=sname, setting=kname, snr_db=snr, max_err=mx, ref_peak=peak, nonfinite=bad,
                       identical=exact, edge_samples=n_edge, edge_max_err=mx_edge, ok=ok)
            rows_out.append(row)
            print(f"{sname:8} {kname:34} SNR {snr:7.1f} dB  max_err {mx:.2e}  peak {peak:.3f}  "
                  f"edge {n_edge:4} (max {mx_edge:.2e})  {'identical' if exact else ''} {'ok' if ok else 'FAIL'}",
                  flush=True)
    finite = [r for r in rows_out if math.isfinite(r["snr_db"])]
    worst = min(finite, key=lambda r: r["snr_db"]) if finite else None
    print(f"cases {len(rows_out)}, {time.time() - t0:.0f} s; nonfinite outputs {sum(r['nonfinite'] for r in rows_out)};"
          f" failing {fails}")
    print("worst SNR:", worst)
    print("largest max_err (of max(peak, full scale)):", max(rows_out, key=lambda r: r["max_err"] / max(r["ref_peak"], FULL)))
    tot = sum(len(sets) * 2 * n for _ in sigs)
    ne = sum(r['edge_samples'] for r in rows_out)
    print(f"edge samples {ne} of {tot} ({100 * ne / tot:.1f} %), largest error there "
          f"{max(r['edge_max_err'] for r in rows_out):.3f}")
    silence = [r for r in rows_out if r["signal"] == "silence"]
    print("silence: exact zero in", sum(1 for r in silence if r["identical"] and r["ref_peak"] == 0), "of", len(silence))
    if len(sys.argv) > 3:
        json.dump(rows_out, open(sys.argv[3], "w"), indent=1)
    sys.exit(1 if fails else 0)


main()
