#!/usr/bin/env python3
"""Diagnostics behind compare.py's larger numbers: where the dearest case's error comes from (BEAT's rate word or
the feedback), and how long the low-CENT, heavy-feedback tails take to reach zero in C (FTZ) and in the reference."""
import math
import compare as C

R = C.R


def ref_inc(rows):
    """The reference's own phase step for each knob row, in the C's 2^-32 units, as `BLOCK I INC` lines."""
    out = ""
    for blk, r in sorted(rows.items()):
        m = R.Model()
        m.call([(0, 0)], R.pblock(r))
        out += f"{blk} I {round(((m.x[0x2a] << 24) + (m.x[0x2b] & 0xffffff)) / 65536)}\n"
    return out


def seg_err(name, left, right, rows, bpm=None, exact_rate=False):
    cl, cr = C.run_c(44100, left, right, rows, bpm, tag="diag", extra=ref_inc(rows) if exact_rate else "")
    rl, rr = C.run_ref(left, right, rows, bpm)
    n = len(left)
    parts = []
    for k in range(4):
        lo, hi = k * n // 4, (k + 1) * n // 4
        e = max(max(abs(a - b) for a, b in zip(cl[lo:hi], rl[lo:hi])), max(abs(a - b) for a, b in zip(cr[lo:hi], rr[lo:hi])))
        parts.append(round(e * C.Q, 1))
    print(f"  {name:58s} max err by quarter (LSB 2^-23): {parts}", flush=True)


N = 32 * 600
x, y = C.noise(N, 0.1, 3), C.noise(N, 0.1, 4)
print("Error growth over time (0.44 s in four quarters):")
seg_err("dearest (12 st, FB +0.79, BEAT 1/16 @120)", x, y, {0: C.DEAR})
seg_err("dearest, the C given the reference's rate word", x, y, {0: C.DEAR}, exact_rate=True)
# SPD a multiple of 4 makes the reference's 48-bit phase step a whole number of the C's 2^-32 units, so the two
# sweeps cannot drift apart: what is left is the arithmetic.
seg_err("12 st, FB +0.79, FREE SPD 124 (no phase drift possible)", x, y, {0: C.row(124, 127, 127, 127, 127, 3, 0)})
seg_err("12 st, FB -0.8, FREE SPD 124, CENT 0 (no phase drift)", x, y, {0: C.row(124, 127, 0, 0, 127, 3, 0)})
seg_err("12 st, FB 0, BEAT 1/16 @120", x, y, {0: C.row(127, 127, 64, 127, 127, 3, 1)})
seg_err("12 st, FB +0.79, FREE SPD 127", x, y, {0: C.row(127, 127, 127, 127, 127, 3, 0)})
seg_err("12 st, FB +0.79, DEP 0 (no sweep)", x, y, {0: C.row(127, 0, 127, 127, 127, 3, 0)})
seg_err("4 st, FB 0, DEP 0 (no sweep)", x, y, {0: C.row(127, 0, 64, 64, 127, 0, 0)})

print("Long tails, 48 kHz C with FTZ: 33 ms of noise 0.5, then 20 s of silence")
for name, r in (("12 st FB -0.8 CENT 0", C.row(127, 127, 0, 0, 127, 3, 0)),
                ("12 st FB +0.79 CENT 0 DEP 0", C.row(0, 0, 127, 0, 127, 3, 0))):
    burst, tail = 32 * 50, 32 * 30000
    left = C.noise(burst, 0.5, 21) + [0] * tail
    right = C.noise(burst, 0.5, 22) + [0] * tail
    l, rr = C.run_c(48000, left, right, {0: r}, tag="longtail")
    last = max((i for i, v in enumerate(l) if v != 0 or rr[i] != 0), default=-1)
    lev = []
    for s in (1, 2, 5, 10):
        seg = l[burst + s * 48000 - 4800: burst + s * 48000]
        p = max(abs(v) for v in seg)
        lev.append(f"{s}s:{20 * math.log10(p) if p else -math.inf:.0f}dB")
    print(f"  {name:32s} exact zero from {(last - burst + 1) / 48000:.2f} s after the burst; peak by time {lev}", flush=True)

print("The same tails in the reference (44.1 kHz, fixed point), 2 s:")
for name, r in (("12 st FB -0.8 CENT 0", C.row(127, 127, 0, 0, 127, 3, 0)),
                ("12 st FB +0.79 CENT 0 DEP 0", C.row(0, 0, 127, 0, 127, 3, 0)),
                ("defaults", C.DEF)):
    burst, tail = 32 * 50, 32 * 2756
    left = C.noise(burst, 0.5, 21) + [0] * tail
    right = C.noise(burst, 0.5, 22) + [0] * tail
    l, rr = C.run_ref(left, right, {0: r})
    last = max((i for i, v in enumerate(l) if v != 0 or rr[i] != 0), default=-1)
    endpk = max(abs(v) for v in l[-4410:] + rr[-4410:]) * C.Q
    print(f"  {name:32s} last nonzero {(last - burst + 1) / 44100:.3f} s after the burst; peak in the last 0.1 s {endpk:.0f} LSB",
          flush=True)
