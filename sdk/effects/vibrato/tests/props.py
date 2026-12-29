#!/usr/bin/env python3
"""Properties of the 48 kHz C build (host gcc): exact silence after the tail, no NaN, Inf or subnormal at any
parameter combination, bounded output, MIX 0 bit-exact dry, DEP 0 at MIX 127 the input exactly 2 samples
late, the insert entries (fx_vibrato_start / fx_vibrato_run) against init + words. usage: props.py"""
import ctypes
import itertools
import random
import sys

import numpy as np

import vblib as V

c = V.C(48000)
FAILS = []
TINY = np.finfo(np.float32).tiny


def report(name, ok, detail=""):
    if not ok:
        FAILS.append(name)
    print(f"  {name:86} {'ok' if ok else 'FAIL'} {detail}")


def finite_normal(x):
    x = np.asarray(x)
    return bool(np.all(np.isfinite(x))) and not bool(np.any((x != 0) & (np.abs(x) < TINY)))


# 1. Every corner: a noise burst (0.25 s), then silence (0.5 s); the tail must end in exact zeros once the
# longest tap (1,106 samples) has passed, and nothing on the way may be NaN, Inf or subnormal.
print("1. Burst then silence at every corner (4 shapes x SPD 0/64/127 x DEP 0/127 x SLEW 0/127 x WID 0/127 x MIX 0/64/127):")
nb, ns = 375, 750
l, r = V.sig("fullnoise", (nb + ns) * V.FR, seed=3)
l[nb * V.FR:] = 0
r[nb * V.FR:] = 0
worst_tail = 0
bad = 0
count = 0
for shp, spd, dep, slew, wid, mix in itertools.product(range(4), (0, 64, 127), (0, 127), (0, 127), (0, 127), (0, 64, 127)):
    rows = V.rows_const(nb + ns, SPD=spd, DEP=dep, SLEW=slew, WID=wid, MIX=mix, SHP=shp * 32)
    ol, orr = c.run(l, r, rows)
    nz = np.nonzero(np.concatenate([ol[nb * V.FR:], orr[nb * V.FR:]]) != 0)[0]
    last = 0 if len(nz) == 0 else max(n % (ns * V.FR) for n in nz) + 1
    worst_tail = max(worst_tail, last)
    count += 1
    if not (finite_normal(ol) and finite_normal(orr)) or last > 1107:
        bad += 1
report(f"{count} settings: finite, no subnormal, exact zeros after the longest tap", bad == 0,
       f"(last non-zero sample {worst_tail} after the input stopped; limit 1,107)")

# 2. Fuzz: random words every call on all twelve slots, out of range too (negative, huge, fractions),
# over-range input. Output must stay finite and within the input's peak (a delay with interpolation and a
# convex blend cannot exceed it).
print("2. Fuzz: random words every call (out of range included), 4x over-range input:")
rnd = random.Random(9)
worst = 0.0
okf = True
for run in range(60):
    kind = ("over", "fullnoise", "square", "sweep")[run % 4]
    n = 300
    l, r = V.sig(kind, n * V.FR, seed=run)
    rows = []
    for b in range(n):
        if b % rnd.choice((1, 3, 17)) == 0:
            cur = [rnd.choice((rnd.randint(0, 32767), rnd.randint(-10**6, 10**9), 0, 32767, 32512))
                   for _ in range(12)]
        rows.append(cur)
    ol, orr = c.run(l, r, rows)
    peak = max(np.max(np.abs(l.astype(np.float32))), np.max(np.abs(r.astype(np.float32))))
    got = max(np.max(np.abs(ol)), np.max(np.abs(orr)))
    worst = max(worst, got / peak)
    okf &= finite_normal(ol) and finite_normal(orr) and got <= peak * (1 + 1e-6)
report("60 runs x 300 calls: finite, no subnormal, |out| <= input peak", okf, f"(largest |out| / input peak {worst:.6f})")

# 3. MIX 0 is the dry input bit for bit, from the first sample, at any shape and depth.
print("3. Exact dry and exact delay:")
l, r = V.sig("fullnoise", 200 * V.FR, seed=4)
l32, r32 = l.astype(np.float32), r.astype(np.float32)
ok = True
for shp in range(4):
    ol, orr = c.run(l, r, V.rows_const(200, SPD=127, DEP=127, SLEW=50, WID=90, MIX=0, SHP=shp * 32))
    ok &= bool(np.array_equal(ol, l32) and np.array_equal(orr, r32))
report("MIX 0: output == input, bit for bit, every shape at SPD/DEP 127", ok)
# DEP 0, MIX 127: H = 0, the tap sits at 2 samples, f = 0, m = 1 once the fade-in is done (16 ms).
ol, orr = c.run(l, r, V.rows_const(200, DEP=0, MIX=127))
start = 64 * V.FR      # the fade-in, then MIX's run snaps onto 1 at 1,616 samples (33.7 ms)
ok = bool(np.array_equal(ol[start:], l32[start - 2:-2]) and np.array_equal(orr[start:], r32[start - 2:-2]))
report("DEP 0, MIX 127: output == input 2 samples late, bit for bit (from 43 ms: the run lands on 1 at 33.7 ms)", ok)

# 4. The insert entries: fx_vibrato_start(params) then fx_vibrato_run(params) equals fx_vibrato_init then
# fx_vibrato_run with the same words, bit for bit, for every shape (RND's seed does not take the state's address).
print("4. Insert entries:")
L = c.lib
fp = ctypes.POINTER(ctypes.c_float)
ip = ctypes.POINTER(ctypes.c_int32)
ok = True
for shp in range(4):
    row = np.asarray(V.row(SPD=100, DEP=90, SLEW=30, WID=64, MIX=100, SHP=shp * 32), np.int32)
    a, b = L.vb_new(), L.vb_new()
    L.vb_start(a, row.ctypes.data_as(ip))
    L.vb_init(b)
    for n in range(100):
        x = (np.random.default_rng(n).uniform(-1, 1, 64)).astype(np.float32)
        y = x.copy()
        L.vb_call(x.ctypes.data_as(fp), a, row.ctypes.data_as(ip))
        L.vb_call(y.ctypes.data_as(fp), b, row.ctypes.data_as(ip))
        ok &= bool(np.array_equal(x, y))
    L.vb_free(a)
    L.vb_free(b)
report("start + run == init + run, SINE, TRI, SQR, RND, 100 calls", ok)
a, b = L.vb_new(), L.vb_new()
row = np.asarray(V.row(SHP=96), np.int32)
L.vb_start(a, row.ctypes.data_as(ip))
L.vb_start(b, row.ctypes.data_as(ip))
na, nb2 = L.vb_noise(a), L.vb_noise(b)
L.vb_init(a)
report("start seeds RND as init does, whatever the state's address (two states: 0x5eed01 both)",
       na == nb2 == 0x5EED01 and L.vb_noise(a) == 0x5EED01, f"({na:#08x}, {nb2:#08x})")
L.vb_free(a)
L.vb_free(b)

# 5. A long quiet run: DEP 0 after a deep RND with SLEW 127 (the slowest decay of SLEW's offset): the offset
# must land on its target exactly (the snap), never decay into the subnormals.
print("5. SLEW's offset after 60 s, SLEW 127, SPD 0, DEP 127 -> 0, RND:")
s = L.vb_new()
L.vb_init(s)
bus = np.zeros(64, np.float32)
offs = []
L.vb_off.argtypes = [ctypes.c_void_p, ctypes.c_int]
L.vb_off.restype = ctypes.c_float
for n in range(90000):
    row = np.asarray(V.row(SPD=0, DEP=127 if n < 3000 else 0, SLEW=127, SHP=96), np.int32)
    bus[:] = 0
    L.vb_call(bus.ctypes.data_as(fp), s, row.ctypes.data_as(ip))
    if n % 1000 == 999:
        offs.append((L.vb_off(s, 0), L.vb_off(s, 1)))
z = [o for o in offs if o != (0.0, 0.0)]
report("the offsets reach exactly 0 and stay there (no subnormal on the way)",
       offs[-1] == (0.0, 0.0) and all(finite_normal(o) for o in offs),
       f"(non-zero at {len(z)} of {len(offs)} one-second checks; last {offs[-1]})")
L.vb_free(s)

print(f"sizeof(struct fx_vibrato) on the host: {c.size} bytes")
print("PASS" if not FAILS else "FAIL: " + ", ".join(FAILS))
sys.exit(1 if FAILS else 0)
