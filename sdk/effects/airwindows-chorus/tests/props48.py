#!/usr/bin/env python3
"""Safety of the C port (host gcc build, 48 kHz): no NaN, Inf or subnormal in output or state at any setting,
silence in ends in exact silence out, bounded output. usage: props48.py <ac48.so> [out.json]"""
import itertools
import json
import math
import random
import struct
import sys
import time

import aclib

FR = aclib.FR


def sub(v):
    if v == 0.0 or not math.isfinite(v):
        return False
    u = struct.unpack("<I", struct.pack("<f", v))[0]
    return (u >> 23) & 255 == 0


def main():
    ac = aclib.Ac(sys.argv[1])
    rnd = random.Random(17)
    nb = 40
    n = nb * FR
    sig = {
        "noise 1.0": ([rnd.uniform(-1, 1) for _ in range(n)], [rnd.uniform(-1, 1) for _ in range(n)]),
        "nyquist square 1.0": ([1.0 if i % 2 else -1.0 for i in range(n)], [-1.0 if i % 2 else 1.0 for i in range(n)]),
        "square 4.0 (over range)": ([4.0 if (i // 24) % 2 else -4.0 for i in range(n)],) * 2,
        "dc 1.0": ([1.0] * n, [-1.0] * n),
        "noise 1e-30": ([1e-30 * rnd.uniform(-1, 1) for _ in range(n)], [1e-30 * rnd.uniform(-1, 1) for _ in range(n)]),
        "impulse": ([1.0 if i == 3 else 0.0 for i in range(n)], [0.0] * n),
    }
    sig = {k: ([aclib.f32(v) for v in a], [aclib.f32(v) for v in b]) for k, (a, b) in sig.items()}
    vals = [0, 1, 2, 32, 63, 64, 65, 100, 126, 127]
    t0 = time.time()
    res = dict(grid_runs=0, nonfinite=0, subnormal_out=0, dirty_state=0, worst_gain={}, over_bound=0)
    for spd, rng, mix in itertools.product(vals, vals, vals):
        rows = [aclib.row(spd, rng, mix, 0)] * nb
        for name, (l, r) in sig.items():
            ol, orr = ac.run(l, r, rows)
            res["grid_runs"] += 1
            out = ol + orr
            res["nonfinite"] += sum(1 for v in out if not math.isfinite(v))
            if name != "noise 1e-30":
                res["subnormal_out"] += sum(1 for v in out if sub(v))
            if not ac.clean():
                res["dirty_state"] += 1
            pin = max(abs(v) for v in l + r)
            pout = max(abs(v) for v in out)
            # The ring is limited to full scale: |out| <= 1.02 x wet + |dry| x (1 - wet) <= max(1.02, largest |in|)
            # (fx_airwindows_chorus.h). An absolute bound: below the limit the air stage is linear (1e-30 noise).
            res["over_bound"] += pout > max(1.0205, pin)
            g = pout / pin if pin > 0 else 0.0
            w = res["worst_gain"].get(name)
            if w is None or g > w[0]:
                res["worst_gain"][name] = (g, spd, rng, mix)
    print(f"grid: {res['grid_runs']} runs ({len(vals)}^3 settings x {len(sig)} signals, {nb} blocks each): "
          f"nonfinite {res['nonfinite']}, subnormal outputs {res['subnormal_out']}, state not clean {res['dirty_state']}"
          f" ({time.time() - t0:.0f} s)", flush=True)
    for k, v in res["worst_gain"].items():
        print(f"  largest |out| / largest |in|, {k}: {v[0]:.2f} at SPD {v[1]} RNG {v[2]} MIX {v[3]}")

    # Fast automation: every value jumps every block, full-scale noise and the Nyquist square.
    auto_bad = 0
    for name in ("noise 1.0", "nyquist square 1.0", "square 4.0 (over range)"):
        ac.reset()
        l, r = sig[name]
        for b in range(3000):
            row = [rnd.randrange(-20, 160) for _ in range(12)]
            ol, orr = ac.step(l[(b % nb) * FR:(b % nb + 1) * FR], r[(b % nb) * FR:(b % nb + 1) * FR], row)
            if any(not math.isfinite(v) or sub(v) for v in ol + orr) or not ac.clean():
                auto_bad += 1
    res["automation_bad_blocks"] = auto_bad
    print(f"automation (every slot random -20..159 every block, 3 x 3000 blocks): bad blocks {auto_bad}", flush=True)

    # Silence after the loudest inputs, at 27 settings: exact zero out and a silent state, and when.
    z = [0.0] * FR
    worst = (0, None)
    never = 0
    for spd, rng, mix in itertools.product((0, 64, 127), (0, 64, 127), (1, 64, 127)):
        for name in ("noise 1.0", "nyquist square 1.0", "dc 1.0"):
            ac.reset()
            l, r = sig[name]
            row = aclib.row(spd, rng, mix, 0)
            for b in range(nb):
                ac.step(l[b * FR:(b + 1) * FR], r[b * FR:(b + 1) * FR], row)
            done = None
            for b in range(12000):
                ol, orr = ac.step(z, z, row)
                if done is None and all(v == 0.0 for v in ol + orr) and ac.silent():
                    done = b + 1
                    break
            if done is None:
                never += 1
            elif done > worst[0]:
                worst = (done, (name, spd, rng, mix))
    res["tail_never_silent"] = never
    res["tail_worst_blocks"] = worst[0]
    res["tail_worst_case"] = worst[1]
    print(f"silence after input (81 runs): never exactly silent within 8 s: {never}; latest exact silence after "
          f"{worst[0]} blocks = {worst[0] * FR / 48000:.2f} s ({worst[1]})")
    # Level of that tail: the air's slowly decaying common part, a DC the ring carries.
    ac.reset()
    l, r = sig["noise 1.0"]
    row = aclib.row(64, 64, 127, 0)
    for b in range(nb):
        ac.step(l[b * FR:(b + 1) * FR], r[b * FR:(b + 1) * FR], row)
    peaks = {}
    for b in range(1, 4700):
        ol, orr = ac.step(z, z, row)
        for t in (0.1, 0.25, 0.5, 1.0, 2.0, 3.0):
            if b == int(t * 48000 / FR):
                peaks[t] = max(abs(v) for v in ol + orr)
    res["tail_peaks"] = peaks
    print("tail after full-scale noise (64/64/127), largest |out| in the block at:",
          ", ".join(f"{t} s {20 * math.log10(p) if p > 0 else -math.inf:.1f} dBFS" for t, p in peaks.items()))
    if len(sys.argv) > 2:
        json.dump(res, open(sys.argv[2], "w"), indent=1, default=str)
    # These runs are 40 blocks; tests/gain.c and tests/fresp.c hold the long build-up runs.
    bound_bad = res["over_bound"]
    print(f"|out| over max(1.0205, largest |in|): {bound_bad} of {res['grid_runs']} runs")
    ok = (res["nonfinite"] == 0 and res["subnormal_out"] == 0 and res["dirty_state"] == 0 and auto_bad == 0 and never == 0
          and not bound_bad)
    print("PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


main()
