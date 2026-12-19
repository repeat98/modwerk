#!/usr/bin/env python3
"""Properties of the C port (host gcc build, 48 kHz):
  1. tails: after a full-scale burst, silence in ends in exact zeros out AND an all-zero state (lines, lowpass,
     DC blocker), at every decay; how long it takes
  2. no NaN, Inf or subnormal in the output or the state, at any parameter row (random, out of range, every
     block) and on extreme signals
  3. MIX 0 is the dry track bit for bit; MIX 127 holds no dry
  4. a DC at the input never builds up in the loop (the blocker)
  5. init: a block after init is as a fresh instance's; a null params is the defaults
usage: props48.py build/tc48.so [results.json]"""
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
TINY = np.float32(2.0 ** -126)


def check(name, ok, detail):
    print(("PASS " if ok else "FAIL ") + name + ": " + detail, flush=True)
    if not ok:
        fails.append(name)


# ---- 1. tails ---------------------------------------------------------------------------------------------------
tails = []
for kw in (dict(PTCH=35, FB=96), dict(PTCH=0, FINE=0, LP=127, FB=127), dict(PTCH=127, FINE=127, LP=127, FB=127),
           dict(PTCH=60, LP=0, FB=127), dict(PTCH=20, LP=60, FB=1), dict(PTCH=0, LP=127, FB=0),
           dict(PTCH=90, LP=110, FB=0), dict(PTCH=35, LP=30, FB=63), dict(PTCH=35, FB=64), dict(PTCH=50, LP=90, FB=110)):
    want = M.t60_of(int(round(kw["FB"] * 256)))
    secs = max(4.0, 3.2 * want + 2)          # 144 dB of decay is 2.4 T60s, then the flush
    nb = int(secs * M.FS) // FR
    n = nb * FR
    l, r = T.noise(n, seed=3, amp=1.0)
    burst = int(0.2 * M.FS)
    l[burst:] = 0
    r[burst:] = 0
    rows = T.rows_const(nb, MIX=127, **kw)
    ol, orr, big = host.render_state(l, r, rows)
    nz = np.nonzero((ol != 0) | (orr != 0))[0]
    last = (nz[-1] + 1) / M.FS if len(nz) else 0.0
    ok = big == 0.0 and last < secs - 0.5
    tails.append(dict(knobs=kw, t60=want, exact_silence_after_s=round(last - 0.2, 3), state_max=float(big)))
    print("   %-40s T60 %6.2f s: exact zeros %.2f s after the burst, state %s" % (kw, want, last - 0.2,
          "all zero" if big == 0 else big))
    if not ok:
        fails.append("tail %s" % kw)
out["tails"] = tails
check("tails end in exact silence, output and state", not any(f.startswith("tail") for f in fails),
      "%d settings, longest %.1f s after the burst (T60 30 s: 144 dB of decay is 72 s; the flush at 2^-24 ends it)"
      % (len(tails), max(t["exact_silence_after_s"] for t in tails)))

# ---- 2. NaN, Inf, subnormal --------------------------------------------------------------------------------------
rng = np.random.default_rng(5)
NB = 1500
n = NB * FR
sigs = {
    "square_fs": T.square(n, amp=1.0),
    "square_4x": T.square(n, f=37.0, amp=4.0),
    "noise_fs": T.noise(n, seed=9, amp=1.0),
    "nyquist": (np.tile([1.0, -1.0], n // 2), np.tile([-1.0, 1.0], n // 2)),
    "dc_fs": (np.ones(n), -np.ones(n)),
    "tiny_noise": T.noise(n, seed=4, amp=1e-30),
    "big_1e6": T.noise(n, seed=8, amp=1e6),
}
special = [0, 1, 63, 64, 65, 126, 127, 127.996, -1, 128, 200, -300, 1 << 20, -(1 << 20), 0x7FFFFFFF / 256,
           -0x80000000 / 256]
bad = 0
cases = 0
worst_ratio = 0.0
for sn, (l, r) in sigs.items():
    for mode in ("random", "special", "lfo"):
        rows = np.zeros((NB, 16), np.int64)
        for b in range(NB):
            if mode == "random":
                rows[b] = [int(v) for v in rng.integers(-0x8000, 0x10000, 16)]
            elif mode == "special":
                rows[b] = [int(round(special[int(rng.integers(len(special)))] * 256)) for _ in range(16)]
            else:
                t = b / NB
                rows[b] = T.row(PTCH=int(127 * t), FINE=64 + 63.9 * math.sin(40 * t), LP=63.9 + 63.9 * math.sin(23 * t),
                                FB=64 + 63.9 * math.sin(31 * t), MIX=63.9 + 63.9 * math.sin(7 * t))
        rows = np.clip(rows, -0x80000000, 0x7FFFFFFF)
        ol, orr, big = host.render_state(l, r, rows)
        o = np.concatenate([ol, orr])
        x = np.concatenate([l, r]).astype(np.float32)
        nonfinite = int(np.sum(~np.isfinite(o)))
        sub = int(np.sum((o != 0) & (np.abs(o) < TINY))) if sn != "tiny_noise" else 0
        # |out| <= |x| + |s - x| m <= |x| (1 - m) + m <= max(|x|, 1)
        ratio = float(np.max(np.abs(o) / np.maximum(np.abs(x), 1.0)))
        worst_ratio = max(worst_ratio, ratio)
        cases += 1
        if nonfinite or sub or not math.isfinite(big) or ratio > 1.0 + 1e-6:
            bad += 1
            print("   BAD %s %s: nonfinite %d subnormal %d state %g ratio %g" % (sn, mode, nonfinite, sub, big, ratio))
out["nan_inf"] = dict(cases=cases, bad=bad, worst_out_over_max_in_1=worst_ratio)
check("no NaN, Inf or subnormal out, state finite, |out| <= max(|in|, 1)", bad == 0,
      "%d cases x %d blocks (random words in -0x8000..0xffff, out-of-range and extreme words, LFO sweeps; "
      "squares at 1x and 4x, full-scale noise, Nyquist, DC, 1e-30 noise, 1e6 noise); worst |out| / max(|in|, 1) "
      "%.6f" % (cases, NB, worst_ratio))

# ---- 3. MIX 0 dry, MIX 127 no dry ---------------------------------------------------------------------------
NB = 400
n = NB * FR
l, r = T.noise(n, seed=11, amp=0.9)
diff = 0
for kw in (dict(), dict(PTCH=127, FINE=127, LP=0, FB=0), dict(PTCH=0, FINE=0, LP=127, FB=127), dict(FB=20, LP=50)):
    rows = T.rows_const(NB, MIX=0, **kw)
    ol, orr, _ = host.render(l, r, rows)
    diff += int(np.sum(ol.view(np.uint32) != l.astype(np.float32).view(np.uint32)))
    diff += int(np.sum(orr.view(np.uint32) != r.astype(np.float32).view(np.uint32)))
check("MIX 0 is the dry track bit for bit (from init, four settings including the dearest)", diff == 0,
      "%d words differ" % diff)
# MIX 127 with FB 64 (no loop): out = hp, the DC-blocked input, and nothing of the dry (after the fade-in)
rows = T.rows_const(NB, MIX=127, FB=64)
ol, orr, _ = host.render(l, r, rows)
hp = np.zeros(n)
dcs = 0.0
x32 = l.astype(np.float32).astype(np.float64)
for i in range(n):
    hp[i] = x32[i] - dcs
    dcs += M.C_DC * hp[i]
tail = slice(n // 2, n)
snr = T.snr_db(hp[tail], ol[tail])
check("MIX 127 with no feedback is the DC-blocked track alone (no dry added)", snr > 100,
      "against a float64 6.86 Hz blocker on the same input: %.1f dB" % snr)

# ---- 4. DC --------------------------------------------------------------------------------------------------
NB = int(2.0 * M.FS) // FR
n = NB * FR
worst = -200.0
for kw in (dict(PTCH=50, LP=127, FB=127), dict(PTCH=26, LP=40, FB=110), dict(PTCH=86, LP=110, FB=80)):
    l, r = T.dc(n, level=1e-3)                 # -60 dBFS in L, half of it inverted in R
    rows = T.rows_const(NB, MIX=127, **kw)
    ol, orr, _ = host.render(l, r, rows)
    lvl = 20 * math.log10(max(float(np.max(np.abs(ol[int(1.5 * M.FS):]))), 1e-12))
    worst = max(worst, lvl)
out["dc_after_1_5s_dbfs"] = worst
check("a -60 dBFS DC at the input (L, and half of it inverted in R): after 1.5 s the wet holds under -45 dBFS, the "
      "Octatrack module's gate (what is left is the blocker's start, 23 ms, ringing in the comb's DC mode; "
      "without the blocker a positive loop's DC gain is up to 500, -6 dBFS)", worst < -45, "largest %.1f dBFS" % worst)

# ---- 5. init and defaults ---------------------------------------------------------------------------------------
NB = 200
n = NB * FR
l, r = T.noise(n, seed=12, amp=0.5)
rowsA = T.rows_const(NB, PTCH=40, LP=60, FB=120, MIX=127)
rowsB = T.rows_const(NB, PTCH=70, LP=127, FB=10, MIX=127)
mixed = np.concatenate([rowsA[:100], rowsB[100:]])
ol, orr, _ = host.render(l, r, mixed, init_at=(100,))
fl, fr, _ = host.render(l[100 * FR:], r[100 * FR:], rowsB[100:])
same = np.array_equal(ol[100 * FR:], fl) and np.array_equal(orr[100 * FR:], fr)
check("init: the blocks after an init are a fresh instance's, bit for bit", same, "after 100 blocks of another setting")
dl, dr, _ = host.render(l, r, None)
rl, rr_, _ = host.render(l, r, T.rows_const(NB, PTCH=35, FINE=64, LP=127, FB=96, MIX=0))
check("a null params is the defaults (PTCH 35, FINE 64, LP 127, FB 96, MIX 0)",
      np.array_equal(dl, rl) and np.array_equal(dr, rr_), "")
# ---- 6. a NaN, inf or huge word on the bus ----------------------------------------------------------------------
# The loop never takes such a word in (the C tests the exponent's bits): the sample carrying it may come out bad
# (its dry part is the bus word itself), every later sample is finite, the state is clean.
worst_bad = 0
worst_last = -1
cases6 = 0
for bad in (float("nan"), float("inf"), -float("inf"), 3.0e38, -3.0e38, 1.0e-40):
    for kw in (dict(PTCH=35, FB=96, MIX=127), dict(PTCH=0, FINE=0, FB=127, LP=127, MIX=64),
               dict(PTCH=127, FINE=127, LP=0, FB=0, MIX=127), dict(PTCH=60, FB=10, LP=40, MIX=0)):
        NB = 300
        l, r = T.noise(NB * FR, seed=13, amp=0.5)
        hits = (100 * FR + 5, 100 * FR + 17, 101 * FR + 31)
        l[hits[0]] = bad
        r[hits[1]] = bad
        l[hits[2]] = bad
        ol, orr, _ = host.render(l, r, T.rows_const(NB, **kw))
        badpos = set(np.nonzero(~np.isfinite(ol))[0]) | set(np.nonzero(~np.isfinite(orr))[0])
        stray = sorted(badpos - set(hits))
        worst_bad = max(worst_bad, len(badpos))
        if stray:
            worst_last = max(worst_last, stray[-1])
        sub = int(np.sum((np.abs(ol) < TINY) & (ol != 0)) + np.sum((np.abs(orr) < TINY) & (orr != 0)))
        if bad == 1.0e-40:
            sub -= len(hits) if kw.get("MIX") == 0 else 0     # at MIX 0 the subnormal dry words themselves pass
        ok_state = True
        big = host.render_state(l, r, T.rows_const(NB, **kw))[2]
        if not math.isfinite(big) or big > 2.0 ** 65:
            ok_state = False
        cases6 += 1
        if stray or not ok_state or sub > 0:
            fails.append("bad word %r %s" % (bad, kw))
            print("   FAIL %r %s: stray non-finite %s, state max %r, subnormal out %d" % (bad, kw, stray[:5], big, sub))
out["bad_words"] = dict(cases=cases6, worst_nonfinite_samples=worst_bad)
check("NaN, +-inf, +-3e38 and a subnormal on the bus (3 words in 2 blocks): only the samples carrying them may be "
      "non-finite, everything after is finite, the state finite (no NaN enters the loop), no subnormal out",
      not any(f.startswith("bad word") for f in fails),
      "%d cases, at most %d non-finite output samples a case (the words themselves)" % (cases6, worst_bad))

if len(sys.argv) > 2:
    json.dump(out, open(sys.argv[2], "w"), indent=1)
print("FAILED: " + ", ".join(fails) if fails else "ALL PASS")
sys.exit(1 if fails else 0)
