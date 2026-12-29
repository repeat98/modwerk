#!/usr/bin/env python3
"""The Digitakt II model (48 kHz) against the Octatrack module's reference.py (44.1 kHz): level, delay time,
pitch (vibrato rate and depth) and the control glides, measured on the outputs of each at its own rate.
usage: compare_ot.py <ot module dir> <model dir> [out.json]

The Octatrack's MIX m is the original's wet: the sweep's depth, the air's amount and dry/wet. The DT2's DEP m is the
first two and gives the wet part alone (a send's level is its dry/wet balance), so the DT2 output is mixed here as the
Octatrack mixes it, wet x m + dry x (1 - m), before it is compared."""
import json
import math
import sys

sys.path.insert(0, sys.argv[1])
sys.path.insert(1, sys.argv[2])
import reference as ot  # noqa: E402
import dt2_model as dt  # noqa: E402

FS_OT, FS_DT = 44100, 48000


def row(spd, rng, dep):
    r = [-1] * 12
    r[0], r[1], r[5] = spd, rng, dep
    return r


def run_ot(l, r, spd, rng, mix):
    return ot.Chorus().process(l, r, spd, rng, mix)


def run_dt(l, r, spd, rng, mix):
    """DEP = mix, the wet output then mixed with the dry as the Octatrack's MIX mixes it (settled: no glide)."""
    n = len(l) // dt.FRAMES
    ol, orr, _ = dt.render(l[:n * dt.FRAMES], r[:n * dt.FRAMES], [row(spd, rng, mix)] * n)
    m = dt.knob(mix)
    return [w * m + d * (1 - m) for w, d in zip(ol, l)], [w * m + d * (1 - m) for w, d in zip(orr, r)]


def tone(fs, secs, freqs, amp=0.8):
    n = int(fs * secs) // 32 * 32
    a = amp / len(freqs)
    return [sum(a * math.sin(2 * math.pi * f * i / fs + 0.3 * j) for j, f in enumerate(freqs)) for i in range(n)]


def rms(x):
    return math.sqrt(sum(v * v for v in x) / len(x))


def db(a, b):
    return 20 * math.log10(a / b)


LEVEL_AMP = 0.25


def level_tests(res):
    settings = {"send default 64/64/127": (64, 64, 127), "plugin default 64/64/64": (64, 64, 64),
                "dearest 127/127/127": (127, 127, 127), "slow wide 30/110/100": (30, 110, 100),
                "fast short 120/20/127": (120, 20, 127), "frozen wide 0/127/127": (0, 127, 127)}
    tones = {"100 Hz": [100], "1 kHz": [1000], "5 kHz": [5000], "10 kHz": [10000], "15 kHz": [15000],
             "chord 110/440/1234/5000": [110, 440, 1234, 5000]}
    out = []
    for sn, (s, g, m) in settings.items():
        for tn, fr in tones.items():
            # At -12 dBFS: below the ring's full-scale limit at every tone here (the air stage lifts 15 kHz by 1.8x at
            # 48 kHz, more at 44.1 kHz), where the Octatrack's store saturates too but reference.py does not model it.
            lo, ld = tone(FS_OT, 1.5, fr, LEVEL_AMP), tone(FS_DT, 1.5, fr, LEVEL_AMP)
            oo = run_ot(lo, lo, s, g, m)[0][int(0.5 * FS_OT):]
            od = run_dt(ld, ld, s, g, m)[0][int(0.5 * FS_DT):]
            d = db(rms(od), rms(oo))
            out.append(dict(setting=sn, signal=tn, ot_dbfs=20 * math.log10(rms(oo)), dt2_dbfs=20 * math.log10(rms(od)),
                            diff_db=d))
            print(f"level  {sn:26s} {tn:24s} OT {20 * math.log10(rms(oo)):7.2f} dBFS  DT2 {20 * math.log10(rms(od)):7.2f}"
                  f" dBFS  diff {d:+.3f} dB", flush=True)
    res["level"] = out


def delay_tests(res):
    """SPD 0 holds the LFO at its start (sin = 1): the read sits at centre x (1 + wet). Peak of the impulse reply."""
    out = []
    for g in (16, 32, 64, 100, 127):
        for m in (64, 127):
            peaks = []
            for fs, fn in ((FS_OT, run_ot), (FS_DT, run_dt)):
                n = int(0.5 * fs) // 32 * 32
                t0 = 1600
                x = [0.0] * n
                x[t0] = 0.5
                y = fn(x, x, 0, g, m)[0]
                # the wet echo, past the dry part (dry x (1 - wet) at t0)
                k = max(range(t0 + 2, n), key=lambda i: abs(y[i]))
                peaks.append((k - t0) / fs * 1000)
            out.append(dict(rng=g, mix=m, ot_ms=peaks[0], dt2_ms=peaks[1], diff_ms=peaks[1] - peaks[0]))
            print(f"delay  RNG {g:3d} MIX {m:3d}: echo peak OT {peaks[0]:8.3f} ms  DT2 {peaks[1]:8.3f} ms  "
                  f"diff {peaks[1] - peaks[0]:+.3f} ms", flush=True)
    res["delay"] = out


def inst_freq(y, fs):
    """Rising zero crossings (linear interpolation) -> (time, frequency) a period."""
    t = []
    for i in range(1, len(y)):
        if y[i - 1] < 0 <= y[i]:
            t.append((i - 1 + y[i - 1] / (y[i - 1] - y[i])) / fs)
    return [((a + b) / 2, 1 / (b - a)) for a, b in zip(t, t[1:])]


def mod_rate(tr, lo, hi):
    """The modulation frequency of a frequency trace: the largest DFT bin on a fine grid."""
    m = sum(f for _, f in tr) / len(tr)
    best = (0, 0)
    steps = 2000
    for j in range(steps + 1):
        fr = lo + (hi - lo) * j / steps
        c = sum((f - m) * math.cos(2 * math.pi * fr * t) for t, f in tr)
        s = sum((f - m) * math.sin(2 * math.pi * fr * t) for t, f in tr)
        if c * c + s * s > best[0]:
            best = (c * c + s * s, fr)
    return best[1]


def pitch_tests(res):
    out = []
    for s, g, secs in ((127, 30, 1.2), (100, 50, 2.0), (90, 80, 3.0), (64, 64, 5.0)):
        nominal = (ot.knob(s) ** 4 * 0.001) * FS_OT / (2 * math.pi)
        got = []
        for fs, fn in ((FS_OT, run_ot), (FS_DT, run_dt)):
            x = tone(fs, secs + 0.4, [1000], 0.8)
            y = fn(x, x, s, g, 127)[0][int(0.4 * fs):]
            tr = inst_freq(y, fs)
            fmax, fmin = max(f for _, f in tr), min(f for _, f in tr)
            rate = mod_rate(tr, nominal * 0.8, nominal * 1.2)
            got.append((1200 * math.log2(fmax / 1000), 1200 * math.log2(fmin / 1000), rate))
        out.append(dict(spd=s, rng=g, nominal_hz=nominal, ot=got[0], dt2=got[1]))
        print(f"pitch  SPD {s:3d} RNG {g:3d} MIX 127, 1 kHz in: vibrato OT {got[0][1]:+7.2f}..{got[0][0]:+7.2f} cents"
              f" at {got[0][2]:.4f} Hz; DT2 {got[1][1]:+7.2f}..{got[1][0]:+7.2f} cents at {got[1][2]:.4f} Hz"
              f" (nominal {nominal:.4f} Hz)", flush=True)
    res["pitch"] = out


def glide_tests(res):
    """The Octatrack engine glides each value with a pole of 1/1024 a sample at 44.1 kHz (SPEED one pole, RANGE and
    MIX two in cascade); reference.py has no glides, so the engine's curve is computed here. The DT2 model's glide
    (DEP for MIX) is read at each block end after a step 0 -> 127."""
    def times(curve, fs):
        r = {}
        for q in (0.5, 0.9, 0.95, 0.99):
            r[q] = next(i for i, v in enumerate(curve) if v >= q) / fs * 1000
        return r
    a = 1 / 1024
    one, two1, two2 = [], 0.0, []
    y = 0.0
    for _ in range(int(0.5 * FS_OT)):
        y += a * (1 - y)
        one.append(y)
        two1 += a * (1 - two1)
        two2.append((two2[-1] if two2 else 0.0) + a * (two1 - (two2[-1] if two2 else 0.0)))
    ot_one, ot_two = times(one, FS_OT), times(two2, FS_OT)
    ch = dt.Chorus()
    z = [0.0] * dt.FRAMES
    ch.set(0, 0)
    ch.set(5, 0)
    ch.block(list(z), list(z))
    ch.set(0, 127)
    ch.set(5, 127)
    d_one, d_two = [], []
    for _ in range(int(0.5 * FS_DT) // dt.FRAMES):
        ch.block(list(z), list(z))
        d_one.append((ch.spd_t + ch.es) / ch.spd_t)
        d_two.append(ch.dep_t + ch.ed2)
    # block-end samples: expand to a per-block curve in sample units
    def times_blocks(c):
        r = {}
        for q in (0.5, 0.9, 0.95, 0.99):
            r[q] = (next(i for i, v in enumerate(c) if v >= q) + 1) * dt.FRAMES / FS_DT * 1000
        return r
    dt_one, dt_two = times_blocks(d_one), times_blocks(d_two)
    res["glide"] = dict(ot_one_pole=ot_one, dt2_one_pole_block_end=dt_one, ot_two_pole=ot_two,
                        dt2_two_pole_block_end=dt_two)
    for name, o, d in (("SPEED one pole", ot_one, dt_one), ("RANGE/MIX(DEP) two poles", ot_two, dt_two)):
        print(f"glide  {name:20s} " + "  ".join(f"{int(q * 100)}%: OT {o[q]:6.1f} ms DT2 {d[q]:6.1f} ms" for q in o)
              + f"   (DT2 read at block ends, {dt.FRAMES / FS_DT * 1000:.3f} ms resolution)", flush=True)


def main():
    res = {}
    glide_tests(res)
    delay_tests(res)
    pitch_tests(res)
    level_tests(res)
    worst = max(res["level"], key=lambda e: abs(e["diff_db"]))
    below5k = [e for e in res["level"] if e["signal"] in ("100 Hz", "1 kHz", "chord 110/440/1234/5000", "5 kHz")]
    w5 = max(below5k, key=lambda e: abs(e["diff_db"]))
    print(f"largest level difference: {worst['diff_db']:+.3f} dB ({worst['setting']}, {worst['signal']}); "
          f"up to 5 kHz and the chord: {w5['diff_db']:+.3f} dB ({w5['setting']}, {w5['signal']})")
    print(f"largest delay difference: {max(abs(e['diff_ms']) for e in res['delay']):.3f} ms")
    if len(sys.argv) > 3:
        json.dump(res, open(sys.argv[3], "w"), indent=1)


main()
