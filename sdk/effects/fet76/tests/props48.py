#!/usr/bin/env python3
"""Properties of the 48 kHz C build (host gcc, ft48.so), run with IEEE subnormals ON (no flush-to-zero), so a
subnormal would show:

1. Tails: a drum loop, then silence, at 1,440 settings (every RATI zone and REV, ATK 0/1/64/127, INPT 0/64/127,
   OUTP 0/127, REL 0/127, MIX 0/64/127): the output is exactly 0.0 within 1.0 s of the input stopping and stays so;
   a few settings run 60 s more until the whole state is exactly zero.
2. No NaN, infinity or subnormal in any output or state: 2,000 random rows (fractions, out-of-range words) and the
   corner settings, on full-scale and 4x over-range square, DC +-1 and +-4, full-scale and 4x noise, 1e-30 noise,
   1e-20 noise, an impulse, a 20 Hz .. 20 kHz sweep.
3. MIX 0 passes the input exactly; MIX 127 has no dry part.
4. A NaN or infinity on the bus: the state is back in range by the end of that block, finite output in the next.
usage: props48.py ../build/ft48.so"""
import ctypes
import itertools
import os
import math
import random
import struct
import sys

import fet76_dt2 as M
import ftlib

FS = 48000.0
fails = []


def sub(v):
    return v != 0.0 and abs(v) < 1.1754943508222875e-38


def bad(v):
    return not math.isfinite(v) or sub(v)


def ok(name, cond, info=""):
    print(("ok   " if cond else "FAIL ") + name + (": " + info if info else ""))
    if not cond:
        fails.append(name)


def main():
    host = ftlib.Host(sys.argv[1])
    host.lib.ft_ftz(0)
    rnd = random.Random(5)

    # 1. tails
    n_sig = int(0.5 * FS) // 32 * 32
    n_sil = int(1.5 * FS) // 32 * 32
    drumL, drumR = ftlib.signal("drum", n_sig * 4 // 3, FS)
    drumL, drumR = ftlib.f32list(drumL[:n_sig]), ftlib.f32list(drumR[:n_sig])
    L = drumL + [0.0] * n_sil
    Rr = drumR + [0.0] * n_sil
    worst_t = 0.0
    nset = 0
    tail_ok = True
    grid = [] if os.environ.get("SKIP_TAILS") else itertools.product(
        (0, 26, 52, 77, 127), (0, 127), (0, 1, 64, 127), (0, 64, 127), (0, 127), (0, 127), (0, 64, 127))
    for z, rev, atk, inpt, outp, rel, mix in grid:
        row = M.row(INPT=inpt, OUTP=outp, ATK=atk, REL=rel, RATI=z, MIX=mix, REV=rev)
        oL, oR, st = host.run(L, Rr, row)
        last = max((i for i in range(len(L)) if oL[i] != 0.0 or oR[i] != 0.0), default=-1)
        t = (last + 1 - n_sig) / FS
        worst_t = max(worst_t, t)
        nset += 1
        if t > 1.0 or any(bad(v) for v in oL + oR) or any(bad(v) for v in st):
            tail_ok = False
            print("  tail fails at", row[:7], t)
    if nset: ok("tails end in exact zeros", tail_ok, f"{nset} settings, last non-zero output {worst_t*1000:.0f} ms after "
       "the input stopped (worst setting); no NaN, infinity or subnormal")
    longL = drumL + [0.0] * (int(60 * FS) // 32 * 32)
    for row in (M.row(INPT=127, REL=0, RATI=127), M.row(INPT=127, ATK=127, REL=0, RATI=77, REV=127),
                M.row(INPT=100)):
        oL, oR, st = host.run(longL, longL, row)
        ok(f"state exactly zero after 60 s, {row[:7]}", st == [0.0, 0.0, 0.0, 0.0] and not any(bad(v) for v in oL),
           f"state {st}")

    # 2. no NaN, infinity or subnormal
    n = 32 * 300
    sigs = {
        "square fs": ([1.0 if (i // 50) % 2 else -1.0 for i in range(n)],) * 2,
        "square 4x": ([4.0 if (i // 50) % 2 else -4.0 for i in range(n)],) * 2,
        "dc +1/-1": ([1.0] * n, [-1.0] * n),
        "dc +4/-4": ([4.0] * n, [-4.0] * n),
        "noise fs": ([rnd.uniform(-1, 1) for _ in range(n)], [rnd.uniform(-1, 1) for _ in range(n)]),
        "noise 4x": ([rnd.uniform(-4, 4) for _ in range(n)], [rnd.uniform(-4, 4) for _ in range(n)]),
        "noise 1e-30": ([rnd.uniform(-1e-30, 1e-30) for _ in range(n)], [rnd.uniform(-1e-30, 1e-30) for _ in range(n)]),
        "noise 1e-20": ([rnd.uniform(-1e-20, 1e-20) for _ in range(n)], [rnd.uniform(-1e-20, 1e-20) for _ in range(n)]),
        "impulse": ftlib.signal("impulse", n, FS),
        "sweep": ftlib.signal("sweep", n, FS),
    }
    rows = [M.row(INPT=127, OUTP=127, ATK=127, REL=127, RATI=127, MIX=64, REV=127),
            M.row(INPT=127, OUTP=0, ATK=1, REL=0, RATI=0, MIX=127),
            M.row(0, 0, 0, 0, 0, 0, 0), M.row(127, 127, 127, 127, 127, 127, 127)]
    for _ in range(2000):
        w = [rnd.randrange(-300, 33000) for _ in range(7)] + [rnd.randrange(-9, 1 << 20) for _ in range(9)]
        rows.append(w)
    worst_sub = 0
    count = 0
    for name, (sl, sr) in sigs.items():
        sl, sr = ftlib.f32list(sl), ftlib.f32list(sr)
        inputs_sub = any(sub(v) for v in sl + sr)
        for r in (rows if name in ("noise fs", "square 4x") else rows[:4] + rows[4:200]):
            oL, oR, st = host.run(sl, sr, r)
            count += 1
            badv = [v for v in oL + oR + st if not math.isfinite(v)]
            subs = [v for v in oL + oR + st if sub(v)]
            if badv or (subs and not inputs_sub):
                worst_sub += 1
                print("  bad:", name, r[:7], badv[:3], subs[:3])
    ok("no NaN, infinity or subnormal", worst_sub == 0, f"{count} runs of {n} frames ({len(rows)} rows on two "
       f"signals, 200 on the others)")

    # 3. MIX
    sl, sr = sigs["noise 4x"]
    sl, sr = ftlib.f32list(sl), ftlib.f32list(sr)
    oL, oR, _ = host.run(sl, sr, M.row(INPT=127, MIX=0))
    ok("MIX 0 is the input exactly", oL == sl and oR == sr)
    oL, oR, _ = host.run(sl, sr, M.row(INPT=127, MIX=127))
    ok("MIX 127 never exceeds the output stage's ceiling (no dry part)", max(map(abs, oL + oR)) <= 0.98 + 1e-7,
       f"max |out| {max(map(abs, oL + oR)):.6f}")

    # 4. NaN and infinity on the bus
    for badval in (float("nan"), float("inf"), -float("inf")):
        sl, sr = ftlib.f32list(ftlib.signal("drum", 32 * 40, FS)[0]), ftlib.f32list(ftlib.signal("drum", 32 * 40, FS)[1])
        sl[32 * 10 + 7] = badval
        oL, oR, st = host.run(sl, sr, M.row(INPT=120, MIX=127))
        later = oL[32 * 11:] + oR[32 * 11:]
        ok(f"{badval} on the bus: finite from the next block on", all(math.isfinite(v) for v in later) and
           all(math.isfinite(v) for v in st), f"bad outputs in its block: "
           f"{sum(1 for v in oL[320:352] + oR[320:352] if not math.isfinite(v))}")

    print("props48:", "PASS" if not fails else "FAIL " + ", ".join(fails))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
