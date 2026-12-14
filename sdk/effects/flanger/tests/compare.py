#!/usr/bin/env python3
"""fx_flanger.c (host gcc, FX_FLANGER_FS 44100) against the Octatrack module's reference.py.

    python3 -B compare.py ORIG_MODULE_DIR HOST_RUN_44K HOST_RUN_48K WORKDIR

The reference works in 24-bit words; the C in floats: an input word w is w / 2^23 to the C, and the
reference's output words are divided by 2^23 to compare. Knob changes land on the C's 32-frame blocks,
which are two of the reference's 16-frame calls.
"""
import math
import random
import struct
import subprocess
import sys
import pathlib

import numpy as np

ORIG, RUN44, RUN48, WORK = sys.argv[1:5]
sys.path.insert(0, ORIG)
import reference as R  # noqa: E402

WORK = pathlib.Path(WORK)
WORK.mkdir(parents=True, exist_ok=True)
Q = 1 << 23
FS = 44100

# reference KNOBS order: SPD DEP FB MAN - MIX SYNC - POL  ->  C slots
SLOT = {0: 0, 1: 1, 2: 2, 3: 3, 5: 4, 6: 6, 8: 7}


def c_value(kidx, v):
    if kidx == 6:
        return (v * 128 + 8) // 9          # the zone's first value
    if kidx == 8:
        return 127 if v else 0
    return v


def _unlimited_flanger():
    """reference.py's Flanger with two fixed-point artefacts taken out, for the 'arithmetic' comparison:
    the swept tap's difference t1 - t0 and the DC block's hp = m - lp are not limited to a word (engine.asm's
    move b,x0 and move a,x0 saturate them when two neighbouring line samples differ by more than full scale,
    or when the line sits at the rail with the low-pass on the other side of zero). The line's own store
    limit, which the float port keeps, stays."""
    import inspect
    import textwrap
    src = textwrap.dedent(inspect.getsource(R.Flanger.sample))
    for old, new in (("lim(load(L[ch + i1]) - t0)", "((load(L[ch + i1]) - t0) >> 24)"),
                     ("hp = lim(load(m) - load(s[lp]))", "hp = (load(m) - load(s[lp])) >> 24")):
        assert old in src, old
        src = src.replace(old, new)
    ns = {}
    exec(src, vars(R), ns)
    return type("FlangerX", (R.Flanger,), {"sample": ns["sample"]})


FlangerX = _unlimited_flanger()


def ref_render(left, right, rows, bpm=None, arith=False):
    """rows: C block (32 frames) -> knob tuple (KNOBS order). arith: the tap difference unlimited and the
    glides started at their targets (the reference's word glides stop up to 63 LSB short of a target)."""
    f = FlangerX() if arith else R.Flanger()
    extra = {} if bpm is None else {0x13: round(bpm * 24) << 8}
    out_l, out_r, cur = [], [], None
    n = len(left)
    if arith:
        w = R.words_of(rows[0])
        w.update(extra)
        f.call(None, [], w)
        for run in (7, 9, 0xb, 0xd, 0xf):
            f.s[run] = f.s[run + 1]
    for call in range(n // 16):
        blk = call // 2
        if call % 2 == 0 and blk in rows:
            cur = R.words_of(rows[blk])
            cur.update(extra)
        seg = list(zip(left[call * 16:(call + 1) * 16], right[call * 16:(call + 1) * 16]))
        for l, r in f.call(None, seg, cur):
            out_l.append(l)
            out_r.append(r)
    return np.array(out_l, float) / Q, np.array(out_r, float) / Q


def c_render(run, left, right, rows, bpm=None, tag="x", scale=Q, snap=False):
    x = np.empty(2 * len(left), np.float32)
    x[0::2] = np.array(left, float) / scale
    x[1::2] = np.array(right, float) / scale
    fin, fev, fout = WORK / f"{tag}.in.f32", WORK / f"{tag}.ev", WORK / f"{tag}.out.f32"
    x.tofile(fin)
    lines = []
    if bpm is not None:
        lines.append(f"0 -1 {bpm}")
    prev = None
    for blk in sorted(rows):
        k = list(rows[blk]) + [0] * (9 - len(rows[blk]))
        for kidx, slot in SLOT.items():
            if prev is None or prev[kidx] != k[kidx]:
                lines.append(f"{blk} {slot} {c_value(kidx, k[kidx])}")
        prev = k
    fev.write_text("\n".join(lines) + "\n")
    env = dict(__import__("os").environ)
    env.pop("FX_SNAP", None)
    if snap:
        env["FX_SNAP"] = "1"
    subprocess.run([run, str(fin), str(fev), str(fout)], check=True, capture_output=True, env=env)
    y = np.fromfile(fout, np.float32).astype(float)
    return y[0::2], y[1::2]


def db(v):
    return 20 * math.log10(v) if v > 0 else -math.inf


def metrics(rl, rr, cl, cr):
    ref = np.concatenate([rl, rr])
    c = np.concatenate([cl, cr])
    err = ref - c
    pe = float(np.sum(err ** 2))
    ps = float(np.sum(ref ** 2))
    snr = 10 * math.log10(ps / pe) if pe > 0 and ps > 0 else (math.inf if pe == 0 else -math.inf)
    return float(np.max(np.abs(err))), snr, bool(np.all(np.isfinite(c)))


def sig_noise(n, amp, seed):
    rnd = random.Random(seed)
    return [round(amp * Q * (rnd.random() * 2 - 1)) for _ in range(n)]


def sig_sweep(n, amp):
    out, ph = [], 0.0
    for i in range(n):
        f = 20 * (1000 ** (i / n))
        ph += 2 * math.pi * f / FS
        out.append(round(amp * Q * math.sin(ph)))
    return out


def sig_impulses(n, every, amp=0.9):
    return [round(amp * Q) if i % every == 100 else 0 for i in range(n)]


def sig_tone(n, f, amp):
    return [round(amp * Q * math.sin(2 * math.pi * f * i / FS)) for i in range(n)]


N = 32 * 1200          # 0.87 s at 44.1 kHz
DEF = R.DEFAULTS
DEAR = R.DEAREST
ZERO = (0,) * 9
ALL127 = (127, 127, 127, 127, 0, 127, 0, 0, 0)
FBNEG = (127, 127, 0, 127, 0, 127, 0, 0, 1)
TZ_NEG = (40, 0, 64, 0, 0, 127, 0, 0, 1)

signals = {
    "noise": (sig_noise(N, 0.7, 1), sig_noise(N, 0.7, 2)),
    "noise-0.45": (sig_noise(N, 0.45, 3), sig_noise(N, 0.45, 4)),
    "sweep": (sig_sweep(N, 0.5), sig_sweep(N, 0.5)),
    "impulses": (sig_impulses(N, 4410), sig_impulses(N, 3000)),
    "silence": ([0] * N, [0] * N),
}


def automation():
    rows, blk = {0: DEF}, 30
    for slot in (0, 1, 2, 3, 5, 6, 8):
        for v in ((0, 127, 64) if slot not in (6, 8) else (0, 8 if slot == 6 else 1, 0)):
            k = list(DEF)
            k[slot] = v
            rows[blk] = tuple(k)
            blk += 30
    rows[blk] = DEAR
    rows[blk + 1] = DEF
    rows[blk + 2] = DEAR
    return rows


cases = []
for sname in signals:
    cases.append((f"defaults / {sname}", sname, {0: DEF}, None))
for sname in ("noise", "noise-0.45", "sweep", "impulses"):
    cases.append((f"dearest 120 BPM / {sname}", sname, {0: DEAR}, 120.0))
for sname in ("noise", "noise-0.45", "sweep"):
    cases.append((f"every knob 0 / {sname}", sname, {0: ZERO}, None))
    cases.append((f"SPD DEP FB MAN MIX 127 / {sname}", sname, {0: ALL127}, None))
    cases.append((f"FB 0 (-0.9), POL NEG, rest 127 / {sname}", sname, {0: FBNEG}, None))
for s in range(1, 9):
    k = list(DEF)
    k[6] = s
    cases.append((f"SYNC {R.SYNC_LABELS[s]} at 133 BPM / noise", "noise", {0: tuple(k)}, 133.0))
# The port takes the track's tempo (the project's times the track's speed, 3.75-600 BPM) where the Octatrack module
# clamps its tempo word to 30-300, so the two agree at the Octatrack's bounds (sdk/effects/tests/time_host.c checks the
# rest of the range).
for bpm in (30.0, 300.0):
    k = list(DEF)
    k[6] = 8
    cases.append((f"SYNC 1/16 at {bpm:g} BPM / noise", "noise", {0: tuple(k)}, bpm))
cases.append(("knob automation (every knob 0/127/64, SYNC, POL) / noise", "noise", automation(), 120.0))
cases.append(("through zero, POL NEG / sweep", "sweep", {0: TZ_NEG}, None))

results = []
worst = {False: [0.0, math.inf], True: [0.0, math.inf]}
print(f"{'case':58s} {'as specified':>28s}   {'arithmetic (see compare.py)':>28s}")
for name, sname, rows, bpm in cases:
    l, r = signals[sname]
    line = f"{name:58s}"
    for arith in (False, True):
        rl, rr = ref_render(l, r, rows, bpm, arith=arith)
        cl, cr = c_render(RUN44, l, r, rows, bpm, tag="c44", snap=arith)
        e, snr, finite = metrics(rl, rr, cl, cr)
        line += f"  err {db(e):7.1f} dBFS SNR {snr:6.1f} dB{'' if finite else ' NON-FINITE'}"
        if sname != "silence":
            worst[arith][0] = max(worst[arith][0], e)
            worst[arith][1] = min(worst[arith][1], snr)
    print(line, flush=True)
for arith in (False, True):
    print(f"WORST {'arithmetic' if arith else 'as specified'}: max err {db(worst[arith][0]):.1f} dBFS, "
          f"worst SNR {worst[arith][1]:.1f} dB")

# --- the 48 kHz build alone: behaviour checks ---------------------------------------------------------------
print("\n48 kHz build (the DT2's):")
FS48 = 48000


def run48(left, right, knobs, bpm=None, tag="c48", scale=1.0):
    return c_render(RUN48, left, right, {0: knobs}, bpm, tag=tag, scale=scale)


n = 48000
t = np.sin(2 * np.pi * 440 * np.arange(n) / FS48) * 0.9
cl, cr = run48(t, t, TZ_NEG)
print(f"  through zero (MAN 0, DEP 0, MIX 127, POL NEG), 440 Hz at -0.9 dBFS: residual "
      f"{db(float(np.max(np.abs(cl[4000:])))):.1f} dBFS")
k = list(TZ_NEG)
k[8] = 0
cl, cr = run48(t, t, tuple(k))
err = float(np.max(np.abs(cl[4000:] - t[4000 - 139:n - 139])))
print(f"  POL POS at the zero point vs the input 139 samples late (2.896 ms): max diff {db(err):.1f} dBFS")

z = np.zeros(n)
for kk in (DEF, ZERO, DEAR):
    cl, cr = run48(z, z, kk, 120.0)
    print(f"  silence in at {kk}: out all zero: {not np.any(cl) and not np.any(cr)}")

# a burst then 10 s of silence at the dearest free setting, and the strongest negative feedback
m = 48000 * 11
rnd = np.random.default_rng(3)
burst = np.zeros(m)
burst[:4800] = rnd.uniform(-0.9, 0.9, 4800)
for label, kk in (("dearest, SYNC FREE (FB +0.84)", tuple(DEAR[:6]) + (0, 0, 1)),
                  ("FB 0 (-0.9), POL NEG", FBNEG)):
    cl, cr = run48(burst, burst, kk, tag="tail")
    tail = np.concatenate([cl[-24000:], cr[-24000:]])
    t1 = np.concatenate([cl[48000:72000], cr[48000:72000]])
    sub = np.abs(np.concatenate([cl, cr]))
    nz = sub[(sub > 0) & (sub < 1.1754944e-38)]
    print(f"  burst then 10 s silence, {label}: peak 1 s after {db(float(np.max(np.abs(t1)))):.1f} dBFS, "
          f"last 0.5 s peak {db(float(np.max(np.abs(tail)))):.1f} dBFS, mean {float(np.mean(tail)):.2e}, "
          f"denormals {len(nz)}, finite {bool(np.all(np.isfinite(sub)))}")

# stability at extremes: 10 s of full-scale square and full-scale noise, all extreme settings
sq = np.where((np.arange(m) // 55) % 2, 1.0, -1.0)
ns = rnd.uniform(-1, 1, m)
for label, kk in (("every 127 (FB +0.886)", ALL127), ("FB 0 (-0.9), POL NEG", FBNEG), ("dearest", DEAR),
                  ("every 0", ZERO)):
    for sl, s in (("square", sq), ("noise", ns)):
        cl, cr = run48(s, s, kk, 300.0, tag="ext")
        o = np.concatenate([cl, cr])
        print(f"  extreme {label} / full-scale {sl}, 11 s: finite {bool(np.all(np.isfinite(o)))}, "
              f"peak {float(np.max(np.abs(o))):.4f}, mean {float(np.mean(o)):+.2e}")
# DC: -60 dBFS DC in at FB 120: the DC block keeps the loop from building it up
dc = np.full(m, 0.001)
dpos = tuple(DEAR[:8]) + (0,)
cl, cr = run48(dc, dc, dpos, 120.0, tag="dc")
print(f"  DC -60 dBFS in at the dearest setting with POL POS (NEG cancels DC by design): out mean over the last second {float(np.mean(cl[-48000:])):.6f} "
      f"(in 0.001000)")
