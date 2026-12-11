#!/usr/bin/env python3
"""Properties of the 48 kHz build (the Digitakt II's): silence after a tail, no NaN/Inf/subnormal, no DC drift,
bounded output, stability at extreme settings and inputs, and the character against the 44.1 kHz build (which
matches reference.py). usage: props48.py <fz48.so> <fz44.so> [out.json]"""
import json
import math
import random
import struct
import sys

import fzlib

FS48, FR48 = 48000.0, 32
FS44, FR44 = 44100.0, 16
MODES = ("SUST", "VINT", "CLIP", "OCTV")
TINY = 1.17549435e-38


def row(**kw):
    r = list(fzlib.KNOB_DEFAULTS)
    names = {"dist": 0, "tone": 1, "vol": 2, "mix": 3, "mode": 6, "sput": 8}
    for k, v in kw.items():
        r[names[k]] = v
    return tuple(r)


def subnormal(v):
    return v != 0.0 and abs(v) < TINY


def state_vals(raw):
    """The struct's float fields: 0-5 knob factors, 8-19 mode constants, 20-33 glides/env/peak, 36-47 channels."""
    f = struct.unpack(f"<{len(raw) // 4}f", raw)
    return [f[i] for i in list(range(0, 6)) + list(range(8, 34)) + list(range(36, 48))]


def check_clean(name, outs, raw, res):
    bad_nf = sum(1 for o in outs for v in o if not math.isfinite(v))
    bad_sub = sum(1 for o in outs for v in o if subnormal(v))
    st = state_vals(raw)
    st_bad = sum(1 for v in st if not math.isfinite(v) or subnormal(v))
    res.append(dict(case=name, nonfinite=bad_nf, subnormal=bad_sub, state_bad=st_bad,
                    peak=max(abs(v) for o in outs for v in o)))
    return bad_nf == 0 and bad_sub == 0 and st_bad == 0


def main():
    fz = fzlib.Fz(sys.argv[1], FR48)
    fz44 = fzlib.Fz(sys.argv[2], FR44)
    report = {"tails": [], "clean": [], "dc": [], "character": []}
    ok = True

    # 1. Silence after the tail: 0.5 s of noise, then 4 s of silence; the last second must be exactly zero and
    #    every state zero.
    rnd = random.Random(5)
    n_on, n_off = int(0.5 * FS48), int(4 * FS48)
    nl = [rnd.uniform(-0.9, 0.9) for _ in range(n_on)] + [0.0] * n_off
    nr = [rnd.uniform(-0.9, 0.9) for _ in range(n_on)] + [0.0] * n_off
    nb = len(nl) // FR48
    for m, mname in enumerate(MODES):
        for label, k in (("default", row(mode=m * 32)),
                         ("dearest", row(mode=m * 32, dist=127, tone=127, vol=127, mix=127, sput=127)),
                         ("mix64 sput0", row(mode=m * 32, dist=127, tone=0, vol=127, mix=64))):
            ol, orr, raw = fz.run(nl, nr, [k] * nb)
            last_nz = max((i for i, v in enumerate(ol + orr) if v != 0.0), default=-1) % len(ol)
            tail_ms = (last_nz - n_on) / FS48 * 1000 if last_nz >= n_on else 0.0
            zero_end = all(v == 0.0 for v in ol[-int(FS48):] + orr[-int(FS48):])
            st = struct.unpack(f"<{len(raw) // 4}f", raw)
            st_zero = all(v == 0.0 for v in st[36:48])          # channel states (env is a control, it decays on)
            report["tails"].append(dict(mode=mname, setting=label, tail_ms=round(tail_ms, 1),
                                        last_second_exact_zero=zero_end, channel_states_zero=st_zero, env_after=st[32]))
            ok &= zero_end and st_zero
            ok &= check_clean(f"tail {mname} {label}", (ol, orr), raw, report["clean"])

    # 2. Clean at extreme settings and inputs (in range and over range, DC, tiny and subnormal inputs).
    n = int(1.0 * FS48)
    nb = n // FR48
    sq = [1.0 if (i // 480) % 2 else -1.0 for i in range(n)]
    inputs = {
        "square 50 Hz full scale": (sq, [-v for v in sq]),
        "square x4 over range": ([4 * v for v in sq], [4 * v for v in sq]),
        "DC +1": ([1.0] * n, [-1.0] * n),
        "noise 1e-30": ([rnd.uniform(-1e-30, 1e-30) for _ in range(n)], [0.0] * n),
        "subnormal 1e-40": ([1e-40 * (1 if i % 2 else -1) for i in range(n)], [1e-40] * n),
        "noise full scale": ([rnd.uniform(-1, 1) for _ in range(n)], [rnd.uniform(-1, 1) for _ in range(n)]),
    }
    extremes = []
    for m in range(4):
        for d in (0, 127):
            for t in (0, 127):
                for v in (0, 127):
                    for s in (0, 127):
                        extremes.append(row(mode=m * 32, dist=d, tone=t, vol=v, mix=127, sput=s))
    rnd2 = random.Random(9)
    autom = []
    rw = list(fzlib.KNOB_DEFAULTS)
    for b in range(nb):
        if b % 3 == 0:
            for i in (0, 1, 2, 3, 6, 8):
                rw[i] = rnd2.randrange(128)
        autom.append(tuple(rw))
    for iname, (il, ir) in inputs.items():
        worst_peak = 0.0
        all_ok = True
        for k in extremes:
            ol, orr, raw = fz.run(il, ir, [k] * nb)
            tmp = []
            all_ok &= check_clean("", (ol, orr), raw, tmp)
            worst_peak = max(worst_peak, tmp[0]["peak"])
        ol, orr, raw = fz.run(il, ir, autom)
        tmp = []
        all_ok &= check_clean("", (ol, orr), raw, tmp)
        worst_peak = max(worst_peak, tmp[0]["peak"])
        in_peak = max(abs(v) for v in il + ir)
        report["clean"].append(dict(case=f"{iname}: 64 extreme settings + fast automation", clean=all_ok,
                                    out_peak=worst_peak, in_peak=in_peak))
        if "subnormal" not in iname:          # the host passes a subnormal input on; the SHARC has none
            ok &= all_ok
        if in_peak <= 1.0:
            ok &= worst_peak <= 1.0 + 1e-6

    # 3. No DC drift: DC in (wet only) and noise through the biased VINT.
    n = int(3 * FS48)
    nb = n // FR48
    for m, mname in enumerate(MODES):
        ol, orr, raw = fz.run([0.5] * n, [-0.5] * n, [row(mode=m * 32, dist=127, vol=127)] * nb)
        tail = ol[-int(0.5 * FS48):]
        nl2 = [rnd.uniform(-0.7, 0.7) for _ in range(n)]
        ol2, _, _ = fz.run(nl2, nl2, [row(mode=m * 32, dist=127, vol=100)] * nb)
        seg = ol2[-int(2 * FS48):]
        report["dc"].append(dict(mode=mname, dc_in_last_half_second_max_abs=max(abs(v) for v in tail),
                                 noise_out_mean_last_2s=sum(seg) / len(seg)))
        ok &= max(abs(v) for v in tail) < 1e-3 and abs(sum(seg) / len(seg)) < 5e-3

    # 4. Character, 48 kHz build against the 44.1 kHz build (= the reference): a 220 Hz tone at -6 dBFS, level
    #    and the harmonics 2-7 over the last 0.5 s.
    def analyse(out, fs, f0=220.0):
        seg = out[-int(0.5 * fs):]
        nn = len(seg)

        def mag(h):
            re_ = sum(v * math.cos(2 * math.pi * h * f0 * i / fs) for i, v in enumerate(seg))
            im = sum(v * math.sin(2 * math.pi * h * f0 * i / fs) for i, v in enumerate(seg))
            return 2 * math.hypot(re_, im) / nn
        rms = math.sqrt(sum(v * v for v in seg) / nn)
        return rms, [mag(h) for h in range(1, 8)]

    def db(x):
        return 20 * math.log10(max(x, 1e-12))
    for m, mname in enumerate(MODES):
        for label, kw in (("default", {}), ("dist127 tone127", {"dist": 127, "tone": 127}),
                          ("dist0 tone0", {"dist": 0, "tone": 0})):
            k = row(mode=m * 32, **kw)
            res = {}
            for tag, lib, fs, fr in (("44", fz44, FS44, FR44), ("48", fz, FS48, FR48)):
                nn = int(1.5 * fs) // fr * fr
                x = [0.5 * math.sin(2 * math.pi * 220 * i / fs) for i in range(nn)]
                ol, _, _ = lib.run(x, x, [k] * (nn // fr))
                res[tag] = analyse(ol, fs)
            r44, h44 = res["44"]
            r48, h48 = res["48"]
            report["character"].append(dict(
                mode=mname, setting=label, rms_db_44=round(db(r44), 2), rms_db_48=round(db(r48), 2),
                rms_diff_db=round(db(r48) - db(r44), 2),
                harmonics_diff_db=[round(db(b) - db(a), 2) for a, b in zip(h44, h48)],
                harmonics_db_44=[round(db(a), 1) for a in h44]))

    report["all_ok"] = ok
    print(json.dumps(report, indent=1))
    if len(sys.argv) > 3:
        json.dump(report, open(sys.argv[3], "w"), indent=1)


main()
