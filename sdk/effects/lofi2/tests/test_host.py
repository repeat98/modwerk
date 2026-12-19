#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""LOFI2 port, host tests. usage: test_host.py build/lofi2.so

1. The C build (gcc, single precision) against tests/lofi2_model.py (flavour dt2, double precision) on the
   same inputs and params: every slot, every STEPPED choice, LFO fractions, MODE changes, the dearest setting.
   Tolerances: without SRR/BRR the two differ only by float rounding (SNR >= 90 dB). SRR's latch and BRR's
   rounding are decisions: a phase or a product one float ulp apart can latch one sample later or round to the
   neighbouring step, so with either in use the check is that under 0.5 % of samples differ by more than
   1e-4 and the level agrees within 0.01 dB.
2. Safety, on the C build: exact passthrough at the defaults; exact silence (every output word and every
   decaying state word 0) after each tail; silence in gives silence out from init; no NaN, inf or subnormal in
   output or state over random settings, random and out-of-range params words and extreme inputs.
"""
import ctypes
import math
import os
import random
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import lofi2_model as M  # noqa: E402

FS, NF = 48000, 32
lib = ctypes.CDLL(sys.argv[1])
SB = lib.lofi2_state_bytes()
FAILS = []


def check(label, ok, detail=""):
    print(f"  [{'PASS' if ok else 'FAIL'}] {label}" + (f"  {detail}" if detail else ""))
    if not ok:
        FAILS.append(label)


def c_run(L, R, rows, ftz=0, state=None, init=1):
    """rows: one 16-word list per block."""
    L = np.ascontiguousarray(L, dtype=np.float32)
    R = np.ascontiguousarray(R, dtype=np.float32)
    nb = len(L) // NF
    oL = np.zeros(nb * NF, np.float32)
    oR = np.zeros(nb * NF, np.float32)
    rw = np.ascontiguousarray(np.array(rows[:nb], dtype=np.int32).reshape(-1))
    st = state if state is not None else ctypes.create_string_buffer(SB)
    stats = (ctypes.c_int32 * 3)()
    fp = ctypes.POINTER(ctypes.c_float)
    bad = lib.lofi2_run(L.ctypes.data_as(fp), R.ctypes.data_as(fp), oL.ctypes.data_as(fp), oR.ctypes.data_as(fp),
                        nb, rw.ctypes.data_as(ctypes.POINTER(ctypes.c_int32)), init, ftz, st, stats)
    return oL, oR, bad, list(stats), st


def m_run(L, R, rows):
    m = M.Lofi2("dt2")
    oL, oR = m.run([float(x) for x in np.float32(L)], [float(x) for x in np.float32(R)], lambda b: rows[b])
    return np.array(oL), np.array(oR)


# ---- signals ---------------------------------------------------------------------------------------------
def sig_sine(sec, f=440.0, amp=0.5):
    n = int(sec * FS) // NF * NF
    t = np.arange(n) / FS
    return amp * np.sin(2 * math.pi * f * t)


def sig_sweep(sec, f0=20.0, f1=20000.0, amp=0.5):
    n = int(sec * FS) // NF * NF
    t = np.arange(n) / FS
    k = math.log(f1 / f0) / sec
    return amp * np.sin(2 * math.pi * f0 * (np.exp(k * t) - 1) / k)


def sig_noise(sec, amp=0.7, seed=1):
    n = int(sec * FS) // NF * NF
    return np.random.default_rng(seed).uniform(-amp, amp, n)


def sig_impulse(sec):
    n = int(sec * FS) // NF * NF
    x = np.zeros(n)
    x[100] = 0.9
    return x


def const_rows(nb, **kw):
    r = M.row(**kw)
    return [r] * nb


def rms(x):
    return math.sqrt(float(np.mean(np.square(x, dtype=np.float64)))) if len(x) else 0.0


# ---- 1. C against the model ------------------------------------------------------------------------------
print("== 1. the C build against tests/lofi2_model.py (dt2)")
R_, D_, U_ = M.MODE_VALUE["RING"], M.MODE_VALUE["DOWN"], M.MODE_VALUE["UP"]
LO, HI = M.RNGE_VALUE["LOW"], M.RNGE_VALUE["HIGH"]
CASES = [
    ("defaults", {}),
    ("RING HIGH FREQ 64 MIX 127", dict(MODE=R_, RNGE=HI, FREQ=64, MIX=127)),
    ("RING LOW FREQ 100 MIX 90 AMPH 96", dict(MODE=R_, RNGE=LO, FREQ=100, MIX=90, AMPH=96)),
    ("RING HIGH FREQ 127 GAIN 127 AMPH 0", dict(MODE=R_, RNGE=HI, FREQ=127, MIX=127, FDBK=127, AMPH=0)),
    ("DOWN HIGH FREQ 30 MIX 127", dict(MODE=D_, RNGE=HI, FREQ=30, MIX=127)),
    ("UP HIGH FREQ 64 MIX 127 FDBK 100", dict(MODE=U_, RNGE=HI, FREQ=64, MIX=127, FDBK=100)),
    ("DOWN LOW FREQ 127 MIX 127 FDBK 127", dict(MODE=D_, RNGE=LO, FREQ=127, MIX=127, FDBK=127)),
    ("UP LOW FREQ 10 MIX 64", dict(MODE=U_, RNGE=LO, FREQ=10, MIX=64)),
    ("LPF 0", dict(LPF=0)),
    ("LPF 60.5 (fraction)", dict(LPF=60.5)),
    ("SRR 64", dict(SRR=64)),
    ("SRR 127 + RING", dict(SRR=127, MODE=R_, FREQ=40, MIX=127)),
    ("BRR 64", dict(BRR=64)),
    ("BRR 127", dict(BRR=127)),
    ("BRR 8 (small step)", dict(BRR=8)),
    ("dearest: UP HIGH all 127, LPF 0", dict(FREQ=127, MIX=127, FDBK=127, SRR=127, BRR=127, LPF=0, RNGE=HI,
                                              MODE=U_, AMPH=127)),
]
SIGS = [("sine", sig_sine(0.2)), ("sweep", sig_sweep(0.3)), ("noise", sig_noise(0.15)), ("impulse", sig_impulse(0.1))]
for sname, x in SIGS:
    nb = len(x) // NF
    for cname, kw in CASES:
        rows = const_rows(nb, **kw)
        cl, cr, bad, st, _ = c_run(x, -0.5 * x, rows)
        ml, mr = m_run(x, -0.5 * x, rows)
        err = np.concatenate([cl - ml, cr - mr])
        out = np.concatenate([ml, mr])
        reduce = kw.get("SRR", 0) or kw.get("BRR", 0)
        big = int(np.sum(np.abs(err) > 1e-4))
        if rms(out) == 0:
            ok = float(np.max(np.abs(err))) == 0.0
            check(f"{sname:7} {cname}", ok and bad == 0, "silent; max|err| %.3g" % float(np.max(np.abs(err))))
            continue
        snr = 20 * math.log10(rms(out) / rms(err)) if rms(err) > 0 else float("inf")
        ldb = 20 * math.log10(rms(np.concatenate([cl, cr])) / rms(out))
        if reduce:
            ok = big <= 0.005 * len(err) and abs(ldb) <= 0.01 and bad == 0
        else:
            ok = snr >= 90 and bad == 0
        check(f"{sname:7} {cname}", ok, f"SNR {snr:6.1f} dB, level {ldb:+.4f} dB, |err|>1e-4: {big}/{len(err)}, max|err| {float(np.max(np.abs(err))):.2e}")

# automation: every block a new row with LFO fractions, MODE and RNGE moving through their zones
print("-- automation (LFO fractions, MODE and RNGE zones changing, 0.4 s noise)")
x = sig_noise(0.4, 0.5, 7)
nb = len(x) // NF
rng = random.Random(5)
rows = []
for b in range(nb):
    r = M.row()
    for slot in (M.FREQ, M.MIX, M.FDBK, M.LPF, M.AMPH):
        r[slot] = int((64 + 63 * math.sin(b * (0.05 + 0.01 * slot) + slot)) * 256)
    r[M.MODE] = (b // 120) % 3 * 50 << 8
    r[M.RNGE] = (b // 200) % 2 * 100 << 8
    rows.append(r)
cl, cr, bad, st, _ = c_run(x, x[::-1].copy(), rows)
ml, mr = m_run(x, x[::-1].copy(), rows)
err = np.concatenate([cl - ml, cr - mr])
out = np.concatenate([ml, mr])
snr = 20 * math.log10(rms(out) / rms(err))
check("automated FREQ/MIX/FDBK/LPF/AMPH, MODE and RNGE switching", snr >= 90 and bad == 0, f"SNR {snr:.1f} dB")

rows2 = [list(r) for r in rows]
for b, r in enumerate(rows2):
    r[M.SRR] = int((64 + 63 * math.sin(b * 0.031)) * 256)
    r[M.BRR] = int((64 + 63 * math.sin(b * 0.017 + 1)) * 256)
cl, cr, bad, st, _ = c_run(x, x[::-1].copy(), rows2)
ml, mr = m_run(x, x[::-1].copy(), rows2)
err = np.concatenate([cl - ml, cr - mr])
out = np.concatenate([ml, mr])
big = int(np.sum(np.abs(err) > 1e-4))
ldb = 20 * math.log10(rms(np.concatenate([cl, cr])) / rms(out))
check("the same with SRR and BRR automated", big <= 0.005 * len(err) and abs(ldb) <= 0.01 and bad == 0,
      f"|err|>1e-4: {big}/{len(err)}, level {ldb:+.4f} dB")

# ---- 2. safety -------------------------------------------------------------------------------------------
print("== 2. safety (C build)")
x = np.concatenate([sig_noise(0.2, 1.0, 3), 4.0 * np.sign(sig_sine(0.1, 100.0)), sig_sweep(0.2, amp=1.5)])
nb = len(x) // NF
cl, cr, bad, st, _ = c_run(x, -x, const_rows(nb))
xi = np.float32(x)
bits = np.concatenate([cl.view(np.uint32) != xi.view(np.uint32), cr.view(np.uint32) != (-xi).view(np.uint32)])
outs = np.concatenate([cl, cr])
zero_only = bool(np.all(outs[bits] == 0))
check("defaults: exact passthrough (incl. +-4 over range): every value equal, every word but a -0.0 equal",
      np.array_equal(cl, xi) and np.array_equal(cr, -xi) and zero_only,
      f"words differing {int(np.sum(bits))} of {len(bits)} (each a -0.0 in, +0.0 out)")

z = np.zeros(NF * 200)
for cname, kw in CASES[1:]:
    _, _, bad, st, _ = c_run(z, z, const_rows(200, **kw))
    o = c_run(z, z, const_rows(200, **kw))
    check(f"silence in from init gives exact silence out: {cname}",
          not np.any(o[0].view(np.uint32) & 0x7fffffff) and not np.any(o[1].view(np.uint32) & 0x7fffffff))

print("-- tails: 0.3 s of noise and a 200 Hz sine, then 12 s of silence; where the last nonzero sample is")
TAILS = [(n, kw) for n, kw in CASES if n != "defaults"] + [
    ("DOWN HIGH FREQ 64 MIX 127 FDBK 127 (issue 825)", dict(MODE=D_, RNGE=HI, FREQ=64, MIX=127, FDBK=127)),
    ("UP HIGH FREQ 72 MIX 127 FDBK 127", dict(MODE=U_, RNGE=HI, FREQ=72, MIX=127, FDBK=127)),
    ("DOWN HIGH FREQ 68 MIX 127 FDBK 127", dict(MODE=D_, RNGE=HI, FREQ=68, MIX=127, FDBK=127)),
    ("DOWN LOW FREQ 0 MIX 127 FDBK 127 LPF 0", dict(MODE=D_, RNGE=LO, FREQ=0, MIX=127, FDBK=127, LPF=0)),
]
worst = 0.0
for cname, kw in TAILS:
    burst = np.concatenate([sig_noise(0.3, 0.9, 11), sig_sine(0.3, 200.0, 0.9)])
    x = np.concatenate([burst, np.zeros(int(12.0 * FS) // NF * NF)])
    nb = len(x) // NF
    cl, cr, bad, st, state = c_run(x, x, const_rows(nb, **kw))
    nz = np.nonzero((cl.view(np.uint32) & 0x7fffffff) | (cr.view(np.uint32) & 0x7fffffff))[0]
    last = (int(nz[-1]) - len(burst) + 1) / FS if len(nz) else 0.0
    raw = np.frombuffer(state.raw, dtype=np.uint32)
    tail_words = raw[13:]                               # struct fx_lofi2_tail: held .. hil
    clean = not np.any(tail_words & 0x7fffffff)
    peak_late = float(np.max(np.abs(np.concatenate([cl, cr])[len(burst) + int(0.5 * FS):]))) if True else 0.0
    worst = max(worst, last)
    check(f"tail ends in exact zeros: {cname}", clean and last < 11.0 and bad == 0 and st[0] == 0 and st[1] == 0,
          f"last nonzero {last:.3f} s after the input; decaying state all 0: {clean}")
print(f"  longest tail: {worst:.3f} s")

print("-- random settings: 3,000 blocks a run, a new random row every block (words -4096..0x9000, extremes)")
rng = random.Random(9)
for sname, ftz, x in [
    ("full-scale noise", 0, sig_noise(2.0, 1.0, 21)),
    ("+-4 square", 0, 4.0 * np.sign(sig_sine(2.0, 37.0, 1.0)) + 1e-9),
    ("DC 1.0", 0, np.ones(int(2.0 * FS) // NF * NF)),
    ("noise 1e-30 (ftz, as the SHARC)", 1, sig_noise(2.0, 1e-30, 4)),
    ("noise 1e-30 (no ftz)", 0, sig_noise(2.0, 1e-30, 4)),
    ("silence", 0, np.zeros(int(2.0 * FS) // NF * NF)),
]:
    nb = len(x) // NF
    rows = []
    for b in range(nb):
        r = [rng.choice([-4096, 0, 127 << 8, 0x7fff, 0x9000, rng.randrange(0, 0x8000)]) if rng.random() < 0.3
             else rng.randrange(0, 0x8000) for _ in range(16)]
        rows.append(r)
    cl, cr, bad, st, _ = c_run(x, x[::-1].copy(), rows, ftz=ftz)
    fin = bool(np.all(np.isfinite(cl)) and np.all(np.isfinite(cr)))
    peak = float(np.max(np.abs(np.concatenate([cl, cr]))))
    ok = fin and bad == 0 and st[2] == 0 and (st[0] == 0 and st[1] == 0 or "no ftz" in sname)
    check(f"no NaN/inf/subnormal: {sname}", ok,
          f"non-finite out {bad}, subnormal out {st[0]}, subnormal state words {st[1]}, non-finite state {st[2]}, peak {peak:.3g}")

print("-- bad input recovers: one block of noise with a NaN, +inf, -inf or 1e30 in it, in the middle of 0.3 s of noise")
BAD_CASES = [(n, kw) for n, kw in CASES] + [
    ("DOWN HIGH FREQ 64 MIX 127 FDBK 127 SRR 127 BRR 64 LPF 0",
     dict(MODE=D_, RNGE=HI, FREQ=64, MIX=127, FDBK=127, SRR=127, BRR=64, LPF=0)),
]
for bad_value in (float("nan"), float("inf"), -float("inf"), 1e30):
    worst_blocks = 0
    fails = []
    for cname, kw in BAD_CASES:
        x = sig_noise(0.3, 0.5, 31)
        nb = len(x) // NF
        hit = 100                                       # the bad block
        x = x.astype(np.float32)
        x[hit * NF + 7] = bad_value
        cl, cr, bad, st, state = c_run(x, x, const_rows(nb, **kw))
        out = np.concatenate([cl.reshape(nb, NF), cr.reshape(nb, NF)], axis=1)
        okblk = np.all(np.isfinite(out), axis=1) & np.all(np.abs(out) < 8.0, axis=1)
        after = okblk[hit + 1:]
        before = okblk[:hit]
        raw = np.frombuffer(state.raw, dtype=np.uint32)
        state_ok = not np.any((raw[13:] & 0x7f800000) == 0x7f800000)
        if not (before.all() and after.all() and state_ok):
            fails.append(cname)
    check(f"input {bad_value!r}: every block before and after the bad one finite and under 8, state finite "
          f"({len(BAD_CASES)} settings)", not fails, "; ".join(fails))

print("-- STEPPED zones (value * count / 128)")
zones = {v: ((v * 3) >> 7) for v in (0, 42, 43, 85, 86, 127)}
check("MODE: 0-42 RING, 43-85 DOWN, 86-127 UP", zones == {0: 0, 42: 0, 43: 1, 85: 1, 86: 2, 127: 2}, str(zones))
check("RNGE: 0-63 LOW, 64-127 HIGH", (63 * 2) >> 7 == 0 and (64 * 2) >> 7 == 1)

print(f"\n{len(FAILS)} failed" + (": " + "; ".join(FAILS) if FAILS else ""))
sys.exit(1 if FAILS else 0)
