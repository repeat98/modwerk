#!/usr/bin/env python3
"""The 48 kHz model (model48.py, what the C port is held to) against the Octatrack module itself: resonator.asm
assembled and run in dsp_host at 44.1 kHz (the module's verify.py harness), on the same signals defined in time and sampled
at each rate. usage: compare_ot.py [results/compare_ot.json]

Tolerances, and why:
  pitch     every partial within 0.05 Hz of the Octatrack's and of the target (verify.py's own gate is 0.05 Hz
            for chords, 0.01 Hz for one voice); the pitch is defined in Hz on both
  T60       within 5 % of the Octatrack's measured ring time (verify.py's gate against the curve is 5 %; the
            Octatrack's table interpolation alone moves it 0.7 %)
  level     ring on the same band-limited noise and on the same hits within 0.5 dB (MIX 127, so the wet alone), per
            DCAY, TONE and body; third-octave bands 100 Hz - 16 kHz of a hit's ring within 1 dB
  mix       the dry at MIX 64 and 100 within 0.01 dB (the same formula; the Octatrack's is 24-bit)
  clip      a full-scale sine at resonance stays within 2/3 on both
  stereo    one PURE voice is centred on both; a chord's left/right energy ratio within 0.5 dB
"""
import json
import math
import pathlib
import sys
import tempfile
from runpy import run_path

import numpy as np

import model48 as M

V = run_path(str(M.OT / "verify.py"))        # the Octatrack module's own harness (dsp_asm, dsp_host)
Q = 1 << 23
F44, F48 = 44100, 48000
WORK = pathlib.Path(tempfile.mkdtemp(prefix="rz-cmp-"))
BLOB, WORDS, SYMS = V["assemble"](WORK)
MEM = WORK / "r.mem"
V["write_mem"](WORDS, MEM)

OT_NAMES = {"COLN": "COLUN", "SCAL": "SCALE"}
results = {"checks": []}
fails = []


def gate(name, ok, detail=""):
    print(f"[{'PASS' if ok else 'FAIL'}] {name} {detail}".rstrip(), flush=True)
    results["checks"].append({"name": name, "ok": bool(ok), "detail": detail})
    if not ok:
        fails.append(name)


def render(setting, sig, secs, seed=0):
    """setting: Octatrack values (STEPPED ones as indices). Returns (l44, r44, l48, r48) as floats."""
    ot = V["knobs"](**{OT_NAMES.get(k, k): v for k, v in setting.items()})
    dt = {}
    for k, v in setting.items():
        dt[k] = M.zone_value(k, v) if k in M.COUNTS else v
    xl44, xr44 = sig(F44, secs, seed)
    xl48, xr48 = sig(F48, secs, seed)
    li = [int(max(-Q, min(Q - 1, round(v * Q)))) for v in xl44]
    ri = [int(max(-Q, min(Q - 1, round(v * Q)))) for v in xr44]
    l, r, _ = V["run"](WORK, MEM, SYMS, ot, li, ri, tag="cmp")
    l44, r44 = np.array(l, dtype=np.float64) / Q, np.array(r, dtype=np.float64) / Q
    nb = len(xl48) // M.FR
    l48, r48, _ = M.run(np.float32(xl48).astype(np.float64), np.float32(xr48).astype(np.float64), [M.words(**dt)] * nb)
    return l44, r44, l48, r48


# Signals defined in time: x(t), sampled at fs.
def multisine(fs, secs, seed, lo=40.0, hi=16000.0, k=300, rms=0.2):
    rng = np.random.default_rng(1000 + seed)
    f = np.exp(np.linspace(math.log(lo), math.log(hi), k))
    ph = rng.uniform(0, 2 * math.pi, k)
    t = np.arange(int(secs * fs)) / fs
    x = np.zeros(len(t))
    for i in range(0, k, 20):
        x += np.sum(np.sin(2 * math.pi * f[i:i + 20, None] * t[None, :] + ph[i:i + 20, None]), axis=0)
    x *= rms / np.sqrt(np.mean(x * x))
    return x, x.copy()


def noise_lr(fs, secs, seed):
    l, _ = multisine(fs, secs, seed)
    r, _ = multisine(fs, secs, seed + 50)
    return l, r


def hits(fs, secs, seed, every=0.5, dur=0.004):
    """A 4 ms Hann-windowed multisine click every half second, about -6 dBFS peak."""
    l, _ = multisine(fs, secs, seed, rms=1.0)
    t = np.arange(len(l)) / fs
    ph = t % every
    w = np.where(ph < dur, 0.5 - 0.5 * np.cos(2 * math.pi * ph / dur), 0.0)
    x = 0.12 * l * w
    return x, x.copy()


def burst(fs, secs, seed, dur=0.05):
    l, _ = multisine(fs, secs, seed, rms=0.3)
    n = int(dur * fs)
    l[n:] = 0
    return l, l.copy()


def tone(hz, amp):
    def f(fs, secs, seed):
        x = amp * np.sin(2 * math.pi * hz * np.arange(int(secs * fs)) / fs)
        return x, x.copy()
    return f


# Measurements with the rate as an argument.
def freq_zc(y, fs, start, stop):
    ups = [i + y[i] / (y[i] - y[i + 1]) for i in range(start, stop - 1) if y[i] < 0 <= y[i + 1]]
    n = len(ups)
    mk, mt = (n - 1) / 2, sum(ups) / n
    period = sum((k - mk) * (t - mt) for k, t in enumerate(ups)) / sum((k - mk) ** 2 for k in range(n))
    return fs / period


def tone_hz(y, fs, f0, start, blocks=3):
    blen = fs // 2
    zs = []
    win = 0.5 - 0.5 * np.cos(2 * math.pi * np.arange(blen) / blen)
    for b in range(blocks):
        at = start + b * blen
        n = np.arange(at, at + blen)
        zs.append(np.sum(win * y[at:at + blen] * np.exp(-2j * math.pi * f0 * n / fs)))
    steps = [math.atan2((b / a).imag, (b / a).real) for a, b in zip(zs, zs[1:])]
    return f0 + sum(steps) / len(steps) / (2 * math.pi * blen / fs), abs(zs[0]) / blen


def t60(y, fs):
    win = fs // 100
    env = np.array([np.max(np.abs(y[i:i + win])) for i in range(0, len(y) - win, win)])
    env = np.maximum(env, 1e-12)
    peak = int(np.argmax(env))
    db = 20 * np.log10(env / env[peak])
    a = next(i for i in range(peak, len(db)) if db[i] < -10)
    b = next(i for i in range(peak, len(db)) if db[i] < -40)
    return 60 / ((db[a] - db[b]) / ((b - a) * win / fs))


def rms_db(x):
    x = np.asarray(x, dtype=np.float64)
    return 10 * math.log10(max(np.mean(x * x), 1e-30))


def main():
    nh = M.T["note_hz"]
    CH = {n: i for i, n in enumerate(M.T["CHORD_NAMES"])}
    TY = {n: i for i, n in enumerate(M.T["TYPE_NAMES"])}
    SC = {n: i for i, n in enumerate(M.T["SCALE_LABELS"])}
    lit = dict(DCAY=127, GAIN=127, MIX=127)

    # Pitch: one PURE voice, a ten-second ring after a short burst.
    for name, st, want in (("NOTE 69", dict(PTCH=69), 440.0), ("NOTE 21", dict(PTCH=21), nh(21)),
                           ("NOTE 100", dict(PTCH=100), nh(100)), ("NOTE 127", dict(PTCH=127), nh(127)),
                           ("COLUN 0", dict(PTCH=0, COLN=1), 10.8), ("COLUN 78", dict(PTCH=78, COLN=1), 440.0),
                           ("COLUN 79", dict(PTCH=79, COLN=1), 441.0), ("COLUN 127", dict(PTCH=127, COLN=1), 12000.0)):
        l44, _, l48, _ = render(dict(TYPE=0, VOIC=0, **lit, **st), burst, 6)
        f44, f48 = freq_zc(l44, F44, F44, 5 * F44), freq_zc(l48, F48, F48, 5 * F48)
        tol = max(0.01, 2e-6 * want)
        gate(f"pitch, PURE {name}: both at {want:.3f} Hz", abs(f44 - want) < tol and abs(f48 - want) < tol,
             f"(Octatrack {f44:.4f}, DT2 {f48:.4f} Hz)")

    # Chords at GAIN 32: at GAIN 127 the soft clip's products land beside the upper partials and bias the
    # estimator by up to 0.27 Hz on both (a probe: Octatrack 660.269, DT2 660.236 Hz for 660 Hz).
    lit = dict(DCAY=127, GAIN=32, MIX=127)
    for name, st, wants in (
            ("MAJ on A3, four voices", dict(PTCH=57, CHRD=CH["MAJ"], TYPE=0, VOIC=3), [nh(57), nh(61), nh(64), nh(69)]),
            ("MAJ on Colundi 78, snapped", dict(PTCH=78, CHRD=CH["MAJ"], COLN=1, TYPE=0, VOIC=3), [440.0, 528.0, 639.0, 880.0]),
            ("MAJ on D4 in C MAJ", dict(PTCH=62, CHRD=CH["MAJ"], SCAL=SC["CMAJ"], TYPE=0, VOIC=3), [nh(62), nh(65), nh(69), nh(74)]),
            ("two STRNG voices of MAJ", dict(PTCH=57, CHRD=CH["MAJ"], TYPE=1, VOIC=1),
             [nh(57) * k for k in (1, 2, 3, 4)] + [nh(61) * k for k in (1, 2, 3, 4)]),
            ("one BELL voice", dict(PTCH=57, TYPE=TY["BELL"], VOIC=0), [nh(57) * r for r, _ in M.T["TYPES"][6][1]]),
            ("one BAR voice", dict(PTCH=45, TYPE=TY["BAR"], VOIC=0), [nh(45) * r for r, _ in M.T["TYPES"][3][1]]),
            ("STRNG on Colundi 78", dict(PTCH=78, TYPE=1, VOIC=0, COLN=1), [440.0 * k for k in (1, 2, 3, 4)])):
        l44, r44, l48, r48 = render(dict(**lit, **st), burst, 3)
        g44 = [tone_hz(l44 + r44, F44, f, F44 // 2) for f in wants]
        g48 = [tone_hz(l48 + r48, F48, f, F48 // 2) for f in wants]
        worst = max(max(abs(a[0] - w), abs(b[0] - w)) for a, b, w in zip(g44, g48, wants))
        gate(f"pitch, {name}: every partial within 0.05 Hz on both", worst < 0.05,
             f"(worst {worst:.4f} Hz; DT2 " + ", ".join(f"{f:.2f}" for f, _ in g48) + ")")

    # T60.
    t60s = []
    for d in (0, 32, 64, 96, 127):
        secs = min(25, max(2, 1.5 * M.T["t60"](d) + 1))
        l44, _, l48, _ = render(dict(TYPE=0, VOIC=0, PTCH=69, DCAY=d, GAIN=127, MIX=127), burst, secs)
        a, b, c = t60(l44, F44), t60(l48, F48), M.T["t60"](d)
        t60s.append((d, a, b, c))
        gate(f"T60 at DCAY {d}: DT2 within 5 % of the Octatrack", abs(b / a - 1) < 0.05,
             f"(Octatrack {a:.3f} s, DT2 {b:.3f} s, curve {c:.3f} s)")

    # Levels on the same band-limited noise, MIX 127 (the ring alone), STRNG 3 voices.
    for d in (0, 32, 64, 96, 127):
        l44, r44, l48, r48 = render(dict(DCAY=d, MIX=127), noise_lr, 6)
        a = rms_db(np.concatenate([l44[3 * F44:], r44[3 * F44:]]))
        b = rms_db(np.concatenate([l48[3 * F48:], r48[3 * F48:]]))
        gate(f"ring on noise, DCAY {d}: within 0.5 dB", abs(a - b) < 0.5, f"(Octatrack {a:.2f}, DT2 {b:.2f} dBFS)")
    for t in (0, 30, 64, 99, 127):
        l44, r44, l48, r48 = render(dict(TONE=t, MIX=127), noise_lr, 5)
        a = rms_db(np.concatenate([l44[2 * F44:], r44[2 * F44:]]))
        b = rms_db(np.concatenate([l48[2 * F48:], r48[2 * F48:]]))
        gate(f"ring on noise, TONE {t}: within 0.5 dB", abs(a - b) < 0.5, f"(Octatrack {a:.2f}, DT2 {b:.2f} dBFS)")
    for typ in range(7):
        l44, r44, l48, r48 = render(dict(TYPE=typ, VOIC=3, CHRD=CH["MAJ7"], MIX=127), noise_lr, 5)
        a = rms_db(np.concatenate([l44[2 * F44:], r44[2 * F44:]]))
        b = rms_db(np.concatenate([l48[2 * F48:], r48[2 * F48:]]))
        gate(f"ring on noise, {M.T['TYPE_NAMES'][typ]} 4 voices MAJ7: within 0.5 dB", abs(a - b) < 0.5,
             f"(Octatrack {a:.2f}, DT2 {b:.2f} dBFS)")

    # Hits: whole-ring level and third-octave bands.
    for st in (dict(), dict(DCAY=0), dict(DCAY=127), dict(TYPE=TY["BELL"], VOIC=3, COLN=1, PTCH=78),
               dict(TYPE=TY["DRUM"], VOIC=0, PTCH=40, DCAY=90), dict(GAIN=127, DCAY=20)):
        l44, r44, l48, r48 = render(dict(MIX=127, **st), hits, 4)
        a = rms_db(np.concatenate([l44, r44]))
        b = rms_db(np.concatenate([l48, r48]))
        S44 = np.abs(np.fft.rfft(l44 + r44)) ** 2
        S48 = np.abs(np.fft.rfft(l48 + r48)) ** 2
        f44 = np.fft.rfftfreq(len(l44), 1 / F44)
        f48 = np.fft.rfftfreq(len(l48), 1 / F48)
        raw = []
        fc = 100.0
        while fc < 16000:
            lo, hi = fc / 2 ** (1 / 6), fc * 2 ** (1 / 6)
            e44 = np.sum(S44[(f44 >= lo) & (f44 < hi)]) / (F44 * len(l44))   # energy per second, same scale
            e48 = np.sum(S48[(f48 >= lo) & (f48 < hi)]) / (F48 * len(l48))
            raw.append((fc, e44, e48))
            fc *= 2 ** (1 / 3)
        top = max(max(e44, e48) for _, e44, e48 in raw)
        bands = [(round(fc), round(10 * math.log10(max(e48, 1e-30) / max(e44, 1e-30)), 2))
                 for fc, e44, e48 in raw if max(e44, e48) > top * 1e-4]          # bands within 40 dB of the loudest
        worst = max(abs(d) for _, d in bands)
        gate(f"hits {st or 'defaults'} at MIX 127: level within 0.5 dB, third-octave bands within 1 dB",
             abs(a - b) < 0.5 and worst < 1.0, f"(Octatrack {a:.2f}, DT2 {b:.2f} dBFS; worst band {worst:.2f} dB)")
        results.setdefault("bands", []).append({"setting": str(st), "bands": bands})

    # MIX: the dry's level with the ring silenced.
    for mx in (64, 100):
        l44, _, l48, _ = render(dict(GAIN=0, MIX=mx), tone(330, 0.7), 1)
        a = 20 * math.log10(np.max(np.abs(l44[F44 // 2:])) / 0.7)
        b = 20 * math.log10(np.max(np.abs(l48[F48 // 2:])) / 0.7)
        gate(f"MIX {mx}: the dry within 0.01 dB", abs(a - b) < 0.01, f"(Octatrack {a:.3f}, DT2 {b:.3f} dB)")

    # The soft clip: a full-scale sine at resonance.
    l44, r44, l48, r48 = render(dict(PTCH=69, CHRD=CH["OCT"], TYPE=1, VOIC=3, DCAY=127, GAIN=127, MIX=127),
                                tone(440, 1 - 2 ** -23), 3)
    a, b = np.max(np.abs(np.concatenate([l44, r44]))), np.max(np.abs(np.concatenate([l48, r48])))
    gate("full-scale sine at resonance: both within the soft clip's 2/3", a <= 2 / 3 + 5e-7 and b <= 2 / 3 + 1e-7,
         f"(Octatrack {a:.6f}, DT2 {b:.6f})")

    # Stereo.
    l44, r44, l48, r48 = render(dict(TYPE=0, VOIC=0, DCAY=80, GAIN=64, MIX=127), hits, 2)
    gate("one PURE voice is centred on both", np.array_equal(l44, r44) and np.array_equal(l48, r48))
    l44, r44, l48, r48 = render(dict(CHRD=CH["MAJ"], VOIC=3, DCAY=80, GAIN=64, MIX=127), noise_lr, 4)
    a, b = rms_db(l44[F44:]) - rms_db(r44[F44:]), rms_db(l48[F48:]) - rms_db(r48[F48:])
    gate("a chord's left/right energy ratio within 0.5 dB", abs(a - b) < 0.5, f"(Octatrack {a:+.2f}, DT2 {b:+.2f} dB)")

    # Tails: the last nonzero output after a burst (informative: the Octatrack's ends at its 24-bit LSB).
    tails = []
    for d in (64, 100):
        secs = 30 if d == 100 else 8
        l44, r44, l48, r48 = render(dict(TYPE=TY["BAR"], CHRD=CH["MAJ7"], VOIC=3, DCAY=d, GAIN=127, MIX=127, TONE=127),
                                    burst, secs)
        z44 = np.nonzero(np.abs(l44) + np.abs(r44))[0]
        z48 = np.nonzero(np.abs(l48) + np.abs(r48))[0]
        a, b = (z44[-1] + 1) / F44, (z48[-1] + 1) / F48
        tails.append((d, a, b))
        gate(f"DCAY {d} BAR MAJ7 tail ends in exact zeros on both", a < secs - 0.5 and b < secs - 0.5,
             f"(last nonzero: Octatrack {a:.2f} s, DT2 {b:.2f} s)")
    results["t60"] = t60s
    results["tails"] = tails


if __name__ == "__main__":
    main()
    print(f"{'[PASS]' if not fails else '[FAIL]'} model48 against the Octatrack module; failing: {fails}")
    if len(sys.argv) > 1:
        json.dump(results, open(sys.argv[1], "w"), indent=1)
    sys.exit(1 if fails else 0)
