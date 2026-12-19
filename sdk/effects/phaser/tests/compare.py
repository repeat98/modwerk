#!/usr/bin/env python3
"""fx_phaser (C, host gcc) against the Octatrack phaser's reference model, and its behaviour at 48 kHz.

    python3 compare.py            # prints a report, writes results.json

Part 1 builds the C at 44.1 kHz (the reference's rate, the reference's own table words) and runs both on the same
signals and settings, 32-frame blocks. Part 2 checks the 48 kHz build alone: silence after the tail, no NaN/Inf,
no DC, stability at the extremes, and that the notches and rates sit at the same Hz as at 44.1 kHz.
"""
import cmath
import json
import math
import os
import struct
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "oct"))
import reference as R  # noqa: E402

RUN = os.path.join(HERE, "run")
os.makedirs(RUN, exist_ok=True)
HOST = {fs: os.path.join(HERE, "build", f"host_run_{fs}") for fs in (44100, 48000)}
Q = float(R.Q)


# ---- signals, as Q23 integers (the reference's words) ----------------------------------------------------------

def noise(n, amp, seed):
    out, x = [], seed
    for _ in range(n):
        x = (x * 1103515245 + 12345) & 0x7fffffff
        out.append(round(((x >> 8) / (1 << 23) - 0.5) * 2 * amp * (R.Q - 1)))
    return out


def sweep(n, amp, fs, f0=20.0, f1=20000.0):
    k = math.log(f1 / f0)
    T = n / fs
    return [round(amp * (R.Q - 1) * math.sin(2 * math.pi * f0 * T / k * (math.exp(k * i / n) - 1))) for i in range(n)]


def impulse(n, amp, at=100):
    x = [0] * n
    x[at] = round(amp * (R.Q - 1))
    return x


def silence(n):
    return [0] * n


# ---- running both ---------------------------------------------------------------------------------------------

def c_values(row):
    """The Octatrack slot values (9: SPD DEP FB CENT MIX - STGS - SYNC) as the C port's twelve 0..127 values."""
    return {0: row[0], 1: row[1], 2: row[2], 3: row[3], 4: row[4], 6: row[6] * 32, 8: row[8] * 64}


def sched_lines(rows, bpm=None):
    lines = []
    if bpm is not None:
        lines.append(f"0 T {bpm}")
    for blk in sorted(rows):
        for idx, v in c_values(rows[blk]).items():
            lines.append(f"{blk} {idx} {v}")
    return "\n".join(lines) + "\n"


def run_c(fs, left, right, rows, bpm=None, ftz=True, tag="x", extra=""):
    n = len(left)
    assert n % 32 == 0
    pin, pout, psch = (os.path.join(RUN, f"{tag}.{e}") for e in ("in", "out", "sch"))
    with open(pin, "wb") as f:
        f.write(struct.pack(f"<{2 * n}f", *[v / Q for v in left + right]))
    with open(psch, "w") as f:
        f.write(sched_lines(rows, bpm) + extra)
    env = dict(os.environ, FTZ="1" if ftz else "0")
    subprocess.run([HOST[fs], pin, pout, psch, str(n)], check=True, env=env, capture_output=True)
    with open(pout, "rb") as f:
        y = struct.unpack(f"<{2 * n}f", f.read())
    return list(y[:n]), list(y[n:])


def run_ref(left, right, rows, bpm=None):
    raw = {0x13: (bpm * 24) << 8} if bpm is not None else None
    l, r, _ = R.render(left, right, rows, frames=32, raw=raw)
    return [v / Q for v in l], [v / Q for v in r]


def metrics(c, ref):
    err = [a - b for a, b in zip(c, ref)]
    e2 = sum(e * e for e in err)
    r2 = sum(v * v for v in ref)
    mx = max(abs(e) for e in err)
    return {
        "max_err_lsb24": round(mx * Q, 2),
        "max_err": mx,
        "snr_db": (round(10 * math.log10(r2 / e2), 1) if e2 > 0 else math.inf) if r2 > 0 else None,
        "exact": e2 == 0,
        "ref_peak": max(abs(v) for v in ref),
        "c_peak": max(abs(v) for v in c),
    }


DEF = R.DEFAULTS                                  # (40, 80, 64, 64, 127, 0, 0, 0, 0)
DEAR = R.DEAREST                                  # (127, 127, 127, 127, 127, 0, 3, 0, 1)


def row(spd=40, dep=80, fb=64, cent=64, mix=127, stgs=0, sync=0):
    return (spd, dep, fb, cent, mix, 0, stgs, 0, sync)


N = 32 * 600            # 0.44 s at 44.1 kHz

CASES = [
    # name, left, right, rows, bpm
    ("defaults, noise 0.25", noise(N, 0.25, 1), noise(N, 0.25, 2), {0: DEF}, None),
    ("defaults, sine sweep 0.25", sweep(N, 0.25, 44100), sweep(N, 0.25, 44100), {0: DEF}, None),
    ("defaults, impulse 0.25", impulse(N, 0.25), impulse(N, 0.25, 300), {0: DEF}, None),
    ("dearest (12 st, FB +0.79, BEAT 1/16 @120), silence", silence(N), silence(N), {0: DEAR}, None),
    ("dearest, noise 0.1", noise(N, 0.1, 3), noise(N, 0.1, 4), {0: DEAR}, None),
    ("12 st, FB -0.8, CENT 0, DEP 127, SPD 127, noise 0.1", noise(N, 0.1, 5), noise(N, 0.1, 6),
     {0: row(spd=127, dep=127, fb=0, cent=0, stgs=3)}, None),
    ("12 st, FB -0.8, CENT 0, DEP 127, SPD 127, sweep 0.1", sweep(N, 0.1, 44100), sweep(N, 0.1, 44100),
     {0: row(spd=127, dep=127, fb=0, cent=0, stgs=3)}, None),
    ("all knobs 0 (MIX 0: dry), noise 0.7", noise(N, 0.7, 7), noise(N, 0.7, 8), {0: row(0, 0, 0, 0, 0)}, None),
    ("6 st, FB +0.45, CENT 30, DEP 64, SPD 90, sweep 0.2", sweep(N, 0.2, 44100), sweep(N, 0.2, 44100),
     {0: row(spd=90, dep=64, fb=100, cent=30, stgs=1)}, None),
    ("8 st, BEAT 1 bar @133 BPM, CENT 100, noise 0.2", noise(N, 0.2, 9), noise(N, 0.2, 10),
     {0: row(spd=50, dep=100, fb=40, cent=100, stgs=2, sync=1)}, 133),
    ("knob moves (glides) and a STGS change at blocks 40, 120, 300", noise(N, 0.1, 11), noise(N, 0.1, 12),
     {0: DEF, 40: row(90, 127, 20, 100, 60, 2, 0), 120: row(10, 0, 127, 0, 127, 3, 0), 300: row(127, 64, 64, 64, 30, 0, 0)},
     None),
    ("LOUD: dearest, noise 1.0 (the reference limits at full scale)", noise(N, 1.0, 13), noise(N, 1.0, 14),
     {0: DEAR}, None),
]


def part1():
    out = []
    for name, left, right, rows, bpm in CASES:
        cl, cr = run_c(44100, left, right, rows, bpm, tag="cmp")
        rl, rr = run_ref(left, right, rows, bpm)
        m = metrics(cl + cr, rl + rr)
        m["case"] = name
        out.append(m)
        print(f"  {name:66s} max err {m['max_err_lsb24']:>10} LSB(2^-23)  SNR {m['snr_db']} dB"
              f"  peak ref {m['ref_peak']:.3f} C {m['c_peak']:.3f}", flush=True)
    return out


# ---- 48 kHz behaviour ----------------------------------------------------------------------------------------

def response(fs, r, n=4096):
    lead = 32 * 40
    x = [0] * lead + [R.Q // 4] + [0] * (n - 1)
    x += [0] * ((-len(x)) % 32)
    y = run_c(fs, x, x, {0: r}, tag=f"resp{fs}")[0][lead:lead + n]
    freqs = [20 * 2 ** (k / 48) for k in range(48 * 10)]
    db = []
    for f in freqs:
        w = 2 * math.pi * f / fs
        h = sum(v * cmath.exp(-1j * w * i) for i, v in enumerate(y) if v) / 0.25
        db.append(20 * math.log10(max(abs(h), 1e-9)))
    return freqs, db


def notches(freqs, db, depth=-12):
    return [freqs[i] for i in range(1, len(db) - 1) if db[i] < db[i - 1] and db[i] <= db[i + 1] and db[i] < depth]


def part2():
    res = {}
    fs = 48000
    # silence after the tail, DC, NaN/Inf, at defaults, dearest and the negative-feedback extreme
    for name, r in (("defaults", DEF), ("dearest", DEAR), ("12 st FB -0.8 CENT 0", row(127, 127, 0, 0, 127, 3, 0)),
                    ("12 st FB +0.79 CENT 0 DEP 0", row(0, 0, 127, 0, 127, 3, 0))):
        burst, tail = 32 * 50, 32 * 3000           # 33 ms of noise 0.5, then 2 s of silence
        left = noise(burst, 0.5, 21) + [0] * tail
        right = noise(burst, 0.5, 22) + [0] * tail
        for ftz in (True, False):
            l, rr = run_c(fs, left, right, {0: r}, ftz=ftz, tag="tail")
            ys = l + rr
            finite = all(math.isfinite(v) for v in ys)
            last = max((i for i, v in enumerate(l) if v != 0 or rr[i] != 0), default=-1)
            sub = sum(1 for v in ys if v != 0 and abs(v) < 1.17549435e-38)
            dc = sum(l[-4800:]) / 4800
            key = f"tail {name} {'FTZ' if ftz else 'IEEE'}"
            res[key] = {"finite": finite, "last_nonzero_ms_after_burst": round((last - burst + 1) / fs * 1000, 1),
                        "zero_at_end": last < len(l) - 1, "denormals_out": sub, "dc_last_100ms": dc,
                        "peak": max(abs(v) for v in ys)}
            print(f"  {key:42s} {res[key]}", flush=True)
    # stability: loud noise for 4 s at the extremes, both feedback signs, 12 stages, fast sweep
    for name, r in (("dearest", DEAR), ("FB -0.8 12 st SPD 127 DEP 127 CENT 0", row(127, 127, 0, 0, 127, 3, 0)),
                    ("FB -0.8 12 st DEP 0 CENT 127", row(0, 0, 0, 127, 127, 3, 0)),
                    ("FB +0.79 4 st DEP 0 CENT 0", row(0, 0, 127, 0, 127, 0, 0))):
        n = 32 * 6000
        l, rr = run_c(fs, noise(n, 1.0, 31), noise(n, 1.0, 32), {0: r}, tag="loud")
        ys = l + rr
        key = f"loud 4 s {name}"
        late = ys[n // 2:n] + ys[n + n // 2:]
        res[key] = {"finite": all(math.isfinite(v) for v in ys), "peak": max(abs(v) for v in ys),
                    "peak_last_2s": max(abs(v) for v in late)}
        print(f"  {key:42s} {res[key]}", flush=True)
    # the notches sit at the same Hz at 48 kHz as at 44.1 kHz
    for st in range(4):
        r = row(0, 0, 64, 48, 127, st, 0)
        a = notches(*response(44100, r))
        b = notches(*response(48000, r))
        key = f"notches {R.STAGES[st]} st CENT 48"
        res[key] = {"44.1k": [round(f) for f in a if f < 20000], "48k": [round(f) for f in b if f < 20000]}
        print(f"  {key:42s} {res[key]}", flush=True)
    return res


if __name__ == "__main__":
    print("Part 1: C (host gcc, 44.1 kHz build) against reference.py")
    p1 = part1()
    print("Part 2: the 48 kHz build")
    p2 = part2()
    with open(os.path.join(HERE, "results.json"), "w") as f:
        json.dump({"compare": p1, "behaviour48k": p2}, f, indent=1, default=str)
