#!/usr/bin/env python3
"""Host tests of the C port ($RZ_BUILD/rz48.so, gcc, float32) against the 48 kHz model (model48.py, float64), and its
safety properties. usage: test_host.py [out.json]   (build it first: tests/build_host.sh)

Part 1, C against the model, same float32 inputs and param rows: SNR of the C output to the model's error,
both channels, every case. The gate is SNR >= 90 dB and the pitch-bearing cases far above that; the expected
difference is float32 rounding in the recursion and the 1e-10 sin polynomial. The tuning gate: C, S, G in float32
move a partial by under 0.01 cent and its ring time by under 2 % (measured 1.2 %: at DCAY 127, 1 - r is 1.4e-5 and
float32's step below 1 is 6e-8, so rounding r, r cos w and r sin w moves the radius's distance from 1 by up to a
percent; the Octatrack's own 24-bit radius is coarser, 1.2e-7).
Part 2, properties of the C build: MIX 0 passes the input bit for bit; GAIN 0 at MIX 127 is exact silence; silence
after a burst ends in exact zeros out and an all-zero ring state at the dearest settings; over 4,000 blocks of
random knob rows (fractions included) on hostile inputs no output or state is NaN, Inf or subnormal, and the wet
part stays within 2/3 x the ring's mix gain.
"""
import json
import math
import random
import sys

import numpy as np

import model48 as M
from rzlib import FR, FS, Rz, signal, snr_db

rz = Rz()
results = {"cases": [], "props": []}
fails = []


def gate(name, ok, detail=""):
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}".rstrip(), flush=True)
    results["props"].append({"name": name, "ok": bool(ok), "detail": detail})
    if not ok:
        fails.append(name)


def W(**kw):
    return M.words(**kw)


def Z(name, i):
    return M.zone_value(name, i)


def case(name, kind, rows, seed=7, minsnr=90.0):
    """Two comparisons: against the model itself (informative: float32 coefficients move a long ring's phase), and
    against the model running the C's float32 coefficients (the gate: the recursion, exciter and output stage)."""
    n = len(rows) * FR
    xl, xr = signal(kind, n, seed)
    cl, cr, _ = rz.run(xl, xr, rows)
    x64l, x64r = xl.astype(np.float64), xr.astype(np.float64)
    ml, mr, _ = M.run(x64l, x64r, rows)
    il, ir, mi = M.run(x64l, x64r, rows, model=M.Resonator(coef_hook=rz.coefs))
    c = np.concatenate([cl, cr])
    snr0 = snr_db(np.concatenate([ml, mr]), c)
    snr = snr_db(np.concatenate([il, ir]), c)
    mad = float(np.max(np.abs(np.concatenate([il, ir]) - c)))
    peak = float(np.max(np.abs(np.concatenate([ml, mr])))) if n else 0.0
    ok = (snr >= minsnr or (peak == 0 and mad == 0)) and mi.mute_mismatch == 0
    print(f"{'ok ' if ok else 'BAD'} {name:62} SNR {snr:6.1f} dB (model itself {snr0:6.1f})  max|diff| {mad:.1e}  "
          f"peak {peak:.3f}" + (f"  MUTE MISMATCH {mi.mute_mismatch}" if mi.mute_mismatch else ""), flush=True)
    results["cases"].append({"name": name, "signal": kind, "blocks": len(rows), "snr_db": snr, "snr_model_db": snr0,
                             "max_abs_diff": mad, "peak": peak, "mute_mismatch": mi.mute_mismatch, "ok": bool(ok)})
    if not ok:
        fails.append(name)


def coefficients():
    """The C's float32 tuning against the model's exact one, over every PTCH x CHRD x TYPE x VOIC with COLN off and
    on, and every SCAL x PTCH: the partials' pitch (Hz and cents), T60 and input gain, and the mute decisions."""
    worst = {"hz": 0.0, "cents": 0.0, "t60": 0.0, "gdb": 0.0}
    where = {}
    mism = n = 0
    rows = []
    for col in (0, 127):
        for p in range(128):
            for c in range(14):
                for t in range(7):
                    for v in range(4):
                        rows.append(M.words(PTCH=p, CHRD=Z("CHRD", c), TYPE=Z("TYPE", t), VOIC=Z("VOIC", v), COLN=col,
                                            DCAY=(p * 13 + c * 7) % 128))
    for s in range(121):
        for p in range(128):
            rows.append(M.words(PTCH=p, SCAL=Z("SCAL", s), CHRD=Z("CHRD", p % 14), VOIC=127, DCAY=127))
    for row in rows:
        cc = rz.coefs(row)
        m = M.Resonator()
        m.block(np.zeros(FR), np.zeros(FR), row)
        for k in range(8):
            c, s, g = cc[3 * k:3 * k + 3]
            if (g == 0) != (m.g[k] == 0):
                mism += 1
                continue
            if g == 0:
                continue
            n += 1
            fc = math.atan2(s, c) * FS / (2 * math.pi)
            fm = math.atan2(m.s[k], m.c[k]) * FS / (2 * math.pi)
            rc, rm = math.hypot(c, s), math.hypot(m.c[k], m.s[k])
            e = {"hz": abs(fc - fm), "cents": abs(1200 * math.log2(fc / fm)),
                 "t60": abs(math.log(rm) / math.log(rc) - 1), "gdb": abs(20 * math.log10(g / m.g[k]))}
            for key, val in e.items():
                if val > worst[key]:
                    worst[key] = val
                    where[key] = (row[:10], k, round(fm, 3))
    ok = mism == 0 and worst["cents"] < 0.01 and worst["t60"] < 0.02 and worst["gdb"] < 0.001
    gate(f"C tuning against the model's exact one ({len(rows)} rows, {n} live partials)", ok,
         f"(pitch worst {worst['hz']:.5f} Hz / {worst['cents']:.5f} cents, T60 {100 * worst['t60']:.4f} %, "
         f"gain {worst['gdb']:.5f} dB, mute decisions differing {mism})")
    results["coefficients"] = {"rows": len(rows), "partials": n, "worst": worst, "where": {k: str(v) for k, v in where.items()},
                               "mute_mismatch": mism}


def part1():
    B = 1500                                         # one second
    for kind in ("silence", "impulse", "sweep", "noise", "hits"):
        case(f"defaults, {kind}", kind, [W()] * B)
    for c in range(14):
        case(f"CHRD {c} ({M.T['CHORD_NAMES'][c]}), VOIC 4, hits", "hits", [W(CHRD=Z("CHRD", c), VOIC=Z("VOIC", 3))] * 750)
    for t in range(7):
        for v in (0, 3):
            case(f"TYPE {M.T['TYPE_NAMES'][t]}, VOIC {v + 1}, DCAY 100, hits", "hits",
                 [W(TYPE=Z("TYPE", t), VOIC=Z("VOIC", v), DCAY=100)] * 750)
    for p in (0, 78, 127):
        case(f"COLN, PTCH {p}, MAJ, VOIC 4, noise", "noise", [W(COLN=127, PTCH=p, VOIC=127)] * 750)
    case("SCAL: every zone in turn, a block each, PTCH 61, VOIC 4", "noise",
         [W(SCAL=Z("SCAL", b % 121), PTCH=61, VOIC=127, CHRD=Z("CHRD", b % 14)) for b in range(1210)])
    for t in (0, 30, 63, 64, 65, 99, 127):
        case(f"TONE {t}, sweep", "sweep", [W(TONE=t)] * 750)
    for mx in (0, 1, 64, 100, 127):
        case(f"MIX {mx}, noise", "noise", [W(MIX=mx)] * 375)
    case("GAIN 0, MIX 127", "noise", [W(GAIN=0, MIX=127)] * 375)
    case("GAIN 127 + LFO fraction 255, DCAY 127, hot 440 Hz", "hot440",
         [W(GAIN=127, DCAY=127, PTCH=69, frac={"GAIN": 255})] * 1500)
    dear = dict(DCAY=127, GAIN=127, TONE=127, MIX=127, COLN=127, TYPE=127, VOIC=127, CHRD=Z("CHRD", 6))
    case("dearest (COLN, BELL, 4 voices, DCAY/GAIN/TONE/MIX 127), noise", "noise", [W(**dear)] * 1500)
    case("dearest, PTCH moves every block (a retune each block), sweep", "sweep",
         [W(**{**dear, "PTCH": (b * 7) % 128}) for b in range(1500)])
    case("note path dearest: SCAL 120, PTCH moves every block, BELL x4", "noise",
         [W(DCAY=127, GAIN=127, TONE=0, MIX=127, TYPE=127, VOIC=127, SCAL=127, PTCH=(b * 5) % 128) for b in range(1500)])
    rnd = random.Random(5)
    rows = []
    for b in range(1500):
        kw = {k: rnd.randrange(128) for k in M.SLOTS}
        rows.append(M.words(frac={k: rnd.randrange(256) for k in M.SLOTS}, **kw))
    case("every knob random every block, fractions too, noise", "noise", rows, minsnr=80.0)


def finite_normal(a):
    a = np.asarray(a, dtype=np.float32)
    nz = a[a != 0]
    return bool(np.all(np.isfinite(a))) and bool(np.all(np.abs(nz) >= np.finfo(np.float32).tiny))


def part2():
    rnd = random.Random(9)
    # MIX 0: the input bit for bit (a -0.0 may come out +0.0).
    worst = 0
    for kind in ("noise", "sweep", "hits", "square4x"):
        xl, xr = signal(kind, 300 * FR)
        rows = [M.words(MIX=0, **{k: rnd.randrange(128) for k in M.SLOTS if k != "MIX"}) for _ in range(300)]
        cl, cr, _ = rz.run(xl, xr, rows)
        worst += int(np.sum(cl != xl)) + int(np.sum(cr != xr))     # == holds -0.0 and +0.0 equal
    gate("MIX 0 passes the input bit for bit (random other knobs, 4 signals)", worst == 0, f"({worst} words differ)")
    xl, xr = signal("noise", 300 * FR)
    cl, cr, _ = rz.run(xl, xr, [M.words(MIX=127, GAIN=0, DCAY=127, TYPE=127, VOIC=127)] * 300)
    gate("GAIN 0 at MIX 127 is exact silence", not np.any(cl) and not np.any(cr))

    # Tails: a quarter second of loud noise, then silence; the output's last nonzero sample and the state.
    tails = []
    for typ in range(7):
        for v in (0, 3):
            for d, secs in ((127, 40), (64, 6), (0, 1)):
                n = int(secs * FS) // FR
                xl, xr = signal("burst-then-silence", n * FR, seed=typ)
                kw = dict(DCAY=d, GAIN=127, TONE=127, MIX=127, TYPE=Z("TYPE", typ), VOIC=Z("VOIC", v), CHRD=Z("CHRD", 13))
                cl, cr, st = rz.run(xl, xr, [M.words(**kw)] * n)
                nz = np.nonzero(np.concatenate([cl[:, None], cr[:, None]], axis=1).any(axis=1))[0]
                last = (int(nz[-1]) + 1) / FS - 0.25 if len(nz) else 0.0
                zero = all(st[5 * m + 2] == 0 and st[5 * m + 3] == 0 for m in range(8)) and st[40] == 0
                ended = last < secs - 0.25 - 0.5
                tails.append((M.T["TYPE_NAMES"][typ], v + 1, d, round(last, 3), zero, ended))
    bad = [t for t in tails if not (t[4] and t[5])]
    worst = max(tails, key=lambda t: t[3])
    gate("silence after a burst ends in exact zeros out and an all-zero ring state (7 TYPEs x VOIC 1, 4 x DCAY 0, 64, 127)",
         not bad, f"(longest: {worst[0]} VOIC {worst[1]} DCAY {worst[2]}: last nonzero output {worst[3]} s after the "
                  f"input stops; DCAY 64 worst {max(t[3] for t in tails if t[2] == 64)} s; failing {bad[:3]})")
    results["tails"] = tails

    # Hostile inputs and random knob rows: finite, no subnormals, wet bounded.
    bad = []
    for kind in ("square4x", "dc", "hot440", "noise", "tiny", "sweep", "impulse"):
        n = 4000
        xl, xr = signal(kind, n * FR, seed=3)
        rows = []
        for b in range(n):
            if b % 50 == 0:
                kw = {k: rnd.choice((0, 127, rnd.randrange(128))) for k in M.SLOTS}
                fr = {k: rnd.randrange(256) for k in M.SLOTS}
            rows.append(M.words(frac=fr, **kw))
        cl, cr, st = rz.run(xl, xr, rows)
        ok = finite_normal(st[:41]) and bool(np.all(np.isfinite(cl))) and bool(np.all(np.isfinite(cr)))
        if kind != "tiny":
            ok = ok and finite_normal(cl) and finite_normal(cr)
        # wet = out - dry * dg is at most wg * 2/3
        for b in range(0, n, 7):
            mix = max(0, min(127, rows[b][5] >> 8))
            dg, wg = M.T["dry_gain"](mix), M.T["ring_gain"](mix)
            sl = slice(b * FR, (b + 1) * FR)
            for o, x in ((cl, xl), (cr, xr)):
                wet = np.abs(o[sl].astype(np.float64) - x[sl].astype(np.float64) * dg)
                if np.max(wet) > wg * 2 / 3 + 1e-6 * (1 + np.max(np.abs(x[sl]))):
                    ok = False
        if not ok:
            bad.append(kind)
    gate("4,000 random knob rows on 7 inputs (4x over-range square, DC, full-scale 440 Hz, noise, 1e-30 noise, "
         "sweep, impulse): no NaN, Inf or subnormal in output or state, wet within 2/3", not bad, f"({bad})")
    # Every knob at every value, one block each, on full-scale noise: finite.
    xl, xr = signal("noise", 128 * 10 * FR, seed=4)
    rows = []
    for k in M.SLOTS:
        for v in range(128):
            rows.append(M.words(**{k: v, "GAIN": 127, "DCAY": 127}))
    cl, cr, st = rz.run(xl * 2, xr * 2, rows)
    gate("every value of every knob (GAIN and DCAY at 127, noise at 2x full scale): finite and normal",
         finite_normal(cl) and finite_normal(cr) and finite_normal(st[:41]))


    # NaN and Inf input: a sample whose L + R is NaN excites nothing, an infinite one is limited like any over-range
    # sample. So the run on the hostile input equals, on every sample whose input is finite on both sides, bit for
    # bit, the run on the same input with those samples set to 0 and +-inf to +-1e30; and the state stays finite.
    bad = []
    for kw in (dict(), dict(MIX=127), dict(DCAY=127, GAIN=127, TONE=127, MIX=127, COLN=127, TYPE=127, VOIC=127),
               dict(DCAY=127, GAIN=127, TONE=0, MIX=100, TYPE=Z("TYPE", 3), VOIC=127)):
        n = 400
        xl, xr = signal("noise", n * FR, seed=11)
        xl, xr = xl.copy(), xr.copy()
        nan, inf = np.float32(np.nan), np.float32(np.inf)
        xl[100 * FR:102 * FR] = nan                      # two whole blocks NaN on both
        xr[100 * FR:102 * FR] = nan
        for i in range(150 * FR, 160 * FR, 37):          # single NaN samples on one side
            xl[i] = nan
        xr[170 * FR + 5] = nan
        xl[200 * FR:200 * FR + 7] = inf                  # +inf, -inf, and +inf with -inf (a NaN sum)
        xr[210 * FR + 3] = -inf
        xl[220 * FR + 9], xr[220 * FR + 9] = inf, -inf
        cl, cr, st = rz.run(xl, xr, [M.words(**kw)] * n)
        with np.errstate(invalid="ignore"):
            gone = np.isnan(xl + xr)                     # the exciter (L + R) / 8 is NaN: it takes 0 there
        yl = np.where(gone, 0, np.where(np.isinf(xl), np.sign(xl) * 1e30, xl)).astype(np.float32)
        yr = np.where(gone, 0, np.where(np.isinf(xr), np.sign(xr) * 1e30, xr)).astype(np.float32)
        ql, qr, qs = rz.run(yl, yr, [M.words(**kw)] * n)
        ok = np.isfinite(xl) & np.isfinite(xr)          # samples whose input is finite on both sides
        same = np.array_equal(cl[ok].view(np.uint32), ql[ok].view(np.uint32)) and \
            np.array_equal(cr[ok].view(np.uint32), qr[ok].view(np.uint32))
        fin = bool(np.all(np.isfinite(cl[ok]))) and bool(np.all(np.isfinite(cr[ok]))) and finite_normal(st[:41]) and \
            st[:41] == qs[:41]
        if not (same and fin):
            bad.append((kw, same, fin))
    gate("NaN and Inf input (whole NaN blocks, single NaN samples, +-inf, inf + -inf): every sample with finite input "
         "is bit for bit the run with a NaN sum -> 0 and inf -> 1e30, and the state stays finite (4 settings)",
         not bad, f"({bad})")


coefficients()
part1()
part2()
print(f"{'[PASS]' if not fails else '[FAIL]'} host tests; failing: {fails}")
if len(sys.argv) > 1:
    json.dump(results, open(sys.argv[1], "w"), indent=1)
sys.exit(1 if fails else 0)
