#!/usr/bin/env python3
"""The C port (host gcc, float32, polynomial math) against the DT2 reference model (model/tc48.py, float64, exact
math), on the same inputs and parameter rows, block for block.

  1. the solve: L, b and g after every block, over a grid of held settings (the change, the settling steps,
     the freeze) and under knob moves; L in cents, b relative, g absolute
  2. the audio: SNR of the C's output against the model's, signals x settings
usage: host_test.py build/tc48.so [results.json]"""
import json
import math
import sys

import numpy as np

import tclib as T
from tclib import M

FR = T.FR
host = T.Host(sys.argv[1])
fails = []
out = {}


def check(name, ok, detail):
    print(("PASS " if ok else "FAIL ") + name + ": " + detail, flush=True)
    if not ok:
        fails.append(name)


# ---- 1. the solve, block by block, over a grid of held settings ---------------------------------------------
# L: a hundredth of a cent. b: absolute, 1 - 2^-x in float32 is good to an ulp of 1 (6e-8), so a small b
# (81 Hz: 0.0106) is good to 6e-6 relative only. g: absolute.
TOL_CENTS, TOL_B, TOL_G = 0.01, 2e-7, 2e-6
worst = dict(cents=0.0, b=0.0, g=0.0)
where = {}
ncase = 0
nb = 14
zero = np.zeros(nb * FR)
for ptch in (0, 1, 13, 35, 64, 100, 127):
    for fine in (0, 33.5, 64, 127.99):
        for lp in (0, 17.25, 50, 90, 123, 125.5, 127):
            for fb in (0, 1, 30.75, 63, 64, 65, 96, 127):
                rows = T.rows_const(nb, PTCH=ptch, FINE=fine, LP=lp, FB=fb, MIX=127)
                _, _, tc = host.render(zero, zero, rows)
                _, _, tmod = T.model_render(zero, zero, rows)
                c = np.abs(1200 * np.log2(tc[:, 0].astype(np.float64) / tmod[:, 0]))
                db = np.abs(tc[:, 1] - tmod[:, 1])
                dg = np.abs(tc[:, 2] - tmod[:, 2])
                for k, v in (("cents", c.max()), ("b", db.max()), ("g", dg.max())):
                    if v > worst[k]:
                        worst[k] = float(v)
                        where[k] = (ptch, fine, lp, fb)
                ncase += 1
out["solve_grid"] = dict(cases=ncase, worst=worst, where=where)
check("solve over a held grid (%d settings x 14 blocks: change, 10 settling steps, frozen)" % ncase,
      worst["cents"] < TOL_CENTS and worst["b"] < TOL_B and worst["g"] < TOL_G,
      "L within %.2e c (tol %g), b within %.1e (tol %g), g within %.1e (tol %g); worst at %s"
      % (worst["cents"], TOL_CENTS, worst["b"], TOL_B, worst["g"], TOL_G, where))

# ---- knob moves: LFO-like sweeps with fractions, and jumps (warm and cold starts) ----------------------------
rng = np.random.default_rng(7)
nb = 400
rows = np.zeros((nb, 16), np.int64)
for b in range(nb):
    t = b / nb
    rows[b] = T.row(PTCH=35 if b < 200 else 60, FINE=64 + 50 * math.sin(2 * math.pi * 3 * t),
                    LP=40 + 30 * abs(((5 * t) % 2) - 1), FB=100 + 25 * math.sin(2 * math.pi * 2 * t) if b < 300
                    else 20 + 10 * math.sin(2 * math.pi * 7 * t), MIX=127)
jumps = np.zeros((nb, 16), np.int64)
cur = T.row()
for b in range(nb):
    if b % 9 == 0:
        cur = T.row(PTCH=int(rng.integers(128)), FINE=float(rng.uniform(0, 128)), LP=float(rng.uniform(0, 128)),
                    FB=float(rng.uniform(0, 128)), MIX=127)
    jumps[b] = cur
for name, rr in (("sweeps", rows), ("jumps", jumps)):
    zero = np.zeros(nb * FR)
    _, _, tc = host.render(zero, zero, rr)
    _, _, tmod = T.model_render(zero, zero, rr)
    c = np.abs(1200 * np.log2(tc[:, 0].astype(np.float64) / tmod[:, 0])).max()
    dg = np.abs(tc[:, 2] - tmod[:, 2]).max()
    db = np.abs(tc[:, 1] - tmod[:, 1]).max()
    out["solve_" + name] = dict(cents=float(c), b=float(db), g=float(dg))
    check("solve under knob " + name + " (400 blocks)", c < TOL_CENTS and db < TOL_B and dg < TOL_G,
          "L within %.2e c, b within %.1e, g within %.1e" % (c, db, dg))

# ---- 2. the audio ------------------------------------------------------------------------------------------------
NB = 375                                  # 0.25 s
N = NB * FR
signals = {
    "silence": T.silence(N),
    "impulse": T.impulse(N),
    "sweep": T.sweep(N),
    "noise": T.noise(N),
    "square_4x": T.square(N, amp=4.0),
}
settings = {
    "defaults_mix127": T.rows_const(NB, MIX=127),
    "dearest": T.rows_const(NB, PTCH=127, FINE=127, LP=0, FB=0, MIX=64),
    "lowest_note_long": T.rows_const(NB, PTCH=0, FINE=0, LP=127, FB=127, MIX=127),
    "fb_neg_lp_closed": T.rows_const(NB, PTCH=60, FINE=40, LP=70, FB=20, MIX=127),
    "lp_mid_fb110": T.rows_const(NB, PTCH=80, LP=90, FB=110, MIX=100),
    "no_feedback": T.rows_const(NB, FB=64, MIX=127),
    "sweeps": rows[:NB],
    "jumps": jumps[:NB],
    "mix_glides": np.array([T.row(PTCH=50, LP=100, FB=90, MIX=(0, 127, 64.5, 127, 0)[b // 75]) for b in range(NB)]),
    "ptch_all_values": np.array([T.row(PTCH=b % 128, LP=60, FB=100, MIX=127) for b in range(NB)]),
}
worst_snr = math.inf
res = []
for sn, (l, r) in signals.items():
    for kn, rr in settings.items():
        cl, cr, ctr = host.render(l, r, rr)
        got = np.concatenate([cl, cr]).astype(np.float64)
        ml, mr, _ = T.model_render(l, r, rr)
        ref = np.concatenate([ml, mr])
        snr = T.snr_db(ref, got)
        mx = float(np.max(np.abs(got - ref)))
        fl, fr, _ = T.model_render(l, r, rr, force=ctr)
        fref = np.concatenate([fl, fr])
        fsnr = T.snr_db(fref, got)
        fmx = float(np.max(np.abs(got - fref)))
        res.append(dict(signal=sn, setting=kn, snr_db=snr, max_err=mx, path_snr_db=fsnr, path_max_err=fmx,
                        rms=float(np.sqrt(np.mean(ref ** 2)))))
        if sn != "silence":
            worst_snr = min(worst_snr, fsnr)
        print("   %-10s %-18s path SNR %7.1f dB max|err| %.2e   free-running SNR %7.1f dB max|err| %.2e"
              % (sn, kn, fsnr, fmx, snr, mx), flush=True)
out["audio"] = res
sil = [x for x in res if x["signal"] == "silence"]
check("silence in: exact zeros out, C and model", all(x["max_err"] == 0 and x["rms"] == 0 for x in sil),
      "%d settings" % len(sil))
lo = min((x for x in res if x["signal"] != "silence"), key=lambda x: x["path_snr_db"])
check("audio path, C against the model on the C's L, b, g (%d cases, %d samples a channel)" % (len(res), N),
      worst_snr > 90, "worst SNR %.1f dB (%s, %s); tol 90 dB: float32 against float64 in a loop of gain up to "
      "0.998, and a read position that, while it walks hundreds of samples in a block (knob jumps), is a float "
      "near up to 1,745 (6e-5 to 1.2e-4 samples), which full-band noise turns into about -98 dB"
      % (worst_snr, lo["signal"], lo["setting"]))
lo = min((x for x in res if x["signal"] != "silence"), key=lambda x: x["snr_db"])
print("INFO free-running (each its own solve): worst SNR %.1f dB (%s, %s). Not a gate: float32 holds L near "
      "1,745 samples to 1.2e-4 samples, so on the longest loops the C reads up to 1e-4 samples (2.5 ns, 1e-4 cents) "
      "off the model's float64 L, and a broadband ring's edges drift apart by that each pass; the solve gate "
      "above bounds the pitch" % (lo["snr_db"], lo["signal"], lo["setting"]))

if len(sys.argv) > 2:
    json.dump(out, open(sys.argv[2], "w"), indent=1)
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
