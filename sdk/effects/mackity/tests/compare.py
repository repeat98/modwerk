"""fx_mackity against the Octatrack module's reference, and selsim against the host.

    python3 -B compare.py MODULE_DIR HOST48_DIR HOST44_DIR HOSTSIM_DIR SIMLOG

MODULE_DIR: sdk/octatrack/modules/mackity (reference.py is imported from it).
HOST48_DIR: host_driver output, 48 kHz build, full block counts.
HOST44_DIR: host_driver output, 44.1 kHz build (FX_MACKITY_RATE=44100), full block counts.
HOSTSIM_DIR: host_driver output, 48 kHz build, selsim block counts, ftz.
SIMLOG: selsim -watch tv_sink stderr of sim_check.

1. 44.1 kHz build vs reference.float_mackity (upstream's loop, double) unchanged, constant knobs.
2. 48 kHz build vs float_mackity at 48 kHz: reference.py's FS and one-pole amounts set as upstream's own
   sample-rate formulas do (overallscale), plus the Model's knob glide and snap for the gliding case.
3. Silence, tails, DC, NaN/Inf.
4. selsim output vs the host build, bit for bit or in float32 ULPs.

Pass: SNR >= 110 dB against the reference, or a max error <= 2^-15 (-90 dBFS). The second is for cases whose
reference output is mostly cancelled (a Nyquist square through the 19.16 kHz biquads at TRIM 127, a held
DC step), where float32 rounding before the +39.6 dB trim, or in a one-pole settling on DC, is all the
error there is.
"""
import array
import math
import os
import re
import sys

MOD, H48, H44, HSIM, SIMLOG = sys.argv[1:6]
sys.path.insert(0, MOD)
import reference as R  # noqa: E402

FR = 32
CASES = [  # name, knob schedule {block: (trim, pad)} -- mirrors tv.h
    ("defaults-sweep-noise", {0: (13, 127)}),
    ("defaults-impulse", {0: (13, 127)}),
    ("trim0-silent", {0: (0, 127)}),
    ("trim127-sine-noise", {0: (127, 127)}),
    ("trim127-9k1-sweep-fs", {0: (127, 127)}),
    ("trim5-sine-sweep", {0: (5, 127)}),
    ("trim64-pad100", {0: (64, 100)}),
    ("pad0-silent", {0: (13, 0)}),
    ("trim40-pad90-fs", {0: (40, 90)}),
    ("silence", {0: (26, 127)}),
    ("burst-tail-trim127", {0: (127, 127)}),
    ("burst-tail-trim13", {0: (13, 127)}),
    ("dc-step", {0: (13, 127)}),
    ("glide", {0: (127, 0), 8: (13, 127), 40: (64, 64), 41: (0, 127)}),
    ("extreme-square-nyquist", {0: (127, 127)}),
]


def load(d, name, ext):
    a = array.array("f")
    with open(os.path.join(d, f"{name}.{ext}"), "rb") as f:
        a.frombytes(f.read())
    return a


def split(a):
    """Bus blocks -> (left list, right list)."""
    left, right = [], []
    for b in range(len(a) // (2 * FR)):
        left.extend(a[b * 2 * FR:b * 2 * FR + FR])
        right.extend(a[b * 2 * FR + FR:(b + 1) * 2 * FR])
    return left, right


def set_rate(fs):
    R.FS = float(fs)
    scale = fs / 44100.0
    R.IIR_A, R.IIR_B = 0.001860867 / scale, 0.000287496 / scale


def trim_gain(k):
    return k * k / 169.0


def pad_gain(k):
    return 1.0 if k >= 127 else k / 128.0


def glided(ch, sched, fs, per_block=True):
    """Upstream's loop (as float_mackity) with per-sample gains, in double: the Model's snap and glide
    time constant; per_block=False steps the glide per sample as the Model does, per_block=True is the
    port's: exact at block ends, linear between."""
    glide = 1.0 - (1.0 - 1.0 / 64.0) ** (44100.0 / fs)
    r32 = (1.0 - glide) ** 32
    ba, bb = R.biquad(R.FC, R.Q_A), R.biquad(R.FC, R.Q_B)
    ia = ib = 0.0
    sa, sb = [0.0] * 4, [0.0] * 4
    tt = tp = rt = rp = None
    y = []
    for n, x in enumerate(ch):
        if n % FR == 0:
            blk = n // FR
            if blk in sched:
                tt, tp = trim_gain(sched[blk][0]), pad_gain(sched[blk][1])
            if rt is None:
                rt, rp = tt, tp
            if abs(tt - rt) < 2.0 ** -10:
                rt = tt
            if abs(tp - rp) < 2.0 ** -16:
                rp = tp
            dt = (tt + (rt - tt) * r32 - rt) / FR
            dp = (tp + (rp - tp) * r32 - rp) / FR
        if per_block:
            rt += dt
            rp += dp
        else:
            rt += glide * (tt - rt)
            rp += glide * (tp - rp)
        ia = ia * (1.0 - R.IIR_A) + x * R.IIR_A
        x -= ia
        o = ba[0] * x + ba[1] * sa[0] + ba[2] * sa[1] - ba[3] * sa[2] - ba[4] * sa[3]
        sa = [x, sa[0], o, sa[2]]
        x = max(-1.0, min(1.0, o * rt))   # the trim after biquad A, as the Model
        x -= x ** 5 * R.CURVE
        o = bb[0] * x + bb[1] * sb[0] + bb[2] * sb[1] - bb[3] * sb[2] - bb[4] * sb[3]
        sb = [x, sb[0], o, sb[2]]
        ib = ib * (1.0 - R.IIR_B) + o * R.IIR_B
        y.append((o - ib) * rp)
    return y


def metrics(out, ref):
    se = sum((a - b) ** 2 for a, b in zip(out, ref))
    ss = sum(b * b for b in ref)
    mx = max((abs(a - b) for a, b in zip(out, ref)), default=0.0)
    peak = max((abs(b) for b in ref), default=0.0)
    snr = float("inf") if se == 0 else (10 * math.log10(ss / se) if ss > 0 else -float("inf"))
    return mx, snr, peak


def finite(a):
    return all(math.isfinite(v) for v in a)


fails = []
print("== 1. 44.1 kHz build vs reference.float_mackity unchanged (constant knobs, first 300 blocks)")
set_rate(44100)
for name, sched in CASES:
    if len(sched) > 1:
        continue
    k = sched[0]
    inp = load(H44, name, "in")[:300 * 2 * FR]
    out = load(H44, name, "out")[:300 * 2 * FR]
    il, ir = split(inp)
    ol, orr = split(out)
    rl, rr = R.float_mackity(il, ir, R.trim_a(k[0]), R.pad_b(k[1]))
    for ch, o, r in (("L", ol, rl), ("R", orr, rr)):
        mx, snr, peak = metrics(o, r)
        print(f"  {name:24s} {ch} trim {k[0]:3d} pad {k[1]:3d}  max err {mx:.3e}  peak {peak:.3f}  SNR {snr:7.1f} dB")
        if peak > 0 and snr < 110 and mx > 2.0 ** -15:
            fails.append(f"44k {name} {ch} SNR {snr:.1f}")

print("== 2. 48 kHz build vs upstream at 48 kHz (float_mackity with upstream's rate formulas; glide case: Model's glide)")
set_rate(48000)
for name, sched in CASES:
    nb = 900 if name == "defaults-sweep-noise" else 300
    inp = load(H48, name, "in")[:nb * 2 * FR]
    out = load(H48, name, "out")[:nb * 2 * FR]
    il, ir = split(inp)
    ol, orr = split(out)
    if len(sched) == 1:
        k = sched[0]
        rl, rr = R.float_mackity(il, ir, R.trim_a(k[0]), R.pad_b(k[1]))
        gl = glided(il[:FR * 20], sched, 48000)
        assert max(abs(a - b) for a, b in zip(gl, rl)) < 1e-12, "glided() differs from float_mackity"
    else:
        rl, rr = glided(il, sched, 48000), glided(ir, sched, 48000)
        ml = glided(il, sched, 48000, per_block=False)
        mx, snr, peak = metrics(rl, ml)
        print(f"  {name:24s} L  the port's glide (linear in the block) vs the Model's per-sample glide, "
              f"both double: max diff {mx:.3e}  SNR {snr:.1f} dB")
    for ch, o, r in (("L", ol, rl), ("R", orr, rr)):
        mx, snr, peak = metrics(o, r)
        print(f"  {name:24s} {ch}  max err {mx:.3e}  peak {peak:.3f}  SNR {snr:7.1f} dB")
        if peak > 0 and snr < 110 and mx > 2.0 ** -15:
            fails.append(f"48k {name} {ch} SNR {snr:.1f}")
        if peak == 0 and any(o):
            fails.append(f"48k {name} {ch}: reference silent, port not")

print("== 3. silence, tails, DC, NaN/Inf (48 kHz build, full length)")
for name, sched in CASES:
    out = load(H48, name, "out")
    if not finite(out):
        fails.append(f"{name}: NaN/Inf")
    peak = max(abs(v) for v in out)
    line = f"  {name:24s} blocks {len(out) // 64:6d}  finite {finite(out)}  output peak {peak:.4f}"
    if name in ("trim0-silent", "pad0-silent", "silence"):
        z = not any(out)
        line += f"  all exactly zero: {z}"
        if not z:
            fails.append(f"{name} not silent")
    if name == "dc-step":
        # a held DC input: the float32 one-poles settle within an ulp of it, so a constant residue stays
        a = max(abs(v) for v in out[-1500 * 64:])
        b = max(abs(v) for v in out[-3000 * 64:-1500 * 64])
        c = max(abs(v) for v in out[-7500 * 64:-6000 * 64])
        line += f"  held DC: max |y| at 5-6 s {c:.3e}, 8-9 s {b:.3e}, 9-10 s {a:.3e} (no growth: {a <= b * 1.01})"
        if a > 1e-8 or a > b * 1.01:
            fails.append(f"{name}: DC residue {a:.3e}")
    elif name.startswith("burst-tail"):
        last = out[-1500 * 64:]
        nz = sum(1 for v in last if v != 0.0)
        tiny = min((abs(v) for v in out if v != 0.0), default=0.0)
        first_zero = None
        for b in range(len(out) // 64 - 1, -1, -1):
            if any(out[b * 64:(b + 1) * 64]):
                first_zero = b + 1
                break
        line += (f"  last 1 s: {nz} nonzero, max {max(abs(v) for v in last):.3e}; exact silence from block "
                 f"{first_zero} ({first_zero / 1500:.2f} s); smallest nonzero |y| {tiny:.3e}")
        if nz:
            fails.append(f"{name}: tail not silent")
    print(line)

print("== 4. selsim vs host (48 kHz, ftz, selsim block counts)")
vals = []
with open(SIMLOG) as f:
    for ln in f:
        m = re.match(r"store 0x([0-9a-f]{8})", ln)
        if m:
            vals.append(int(m.group(1), 16))
pos = 0
tot_exact = tot = 0
worst_ulp = 0
worst_rel = 0.0
for k, (name, _) in enumerate(CASES):
    assert vals[pos] == 0xca5e0000 | k, f"marker {k} at {pos}: {vals[pos]:08x}"
    pos += 1
    hout = load(HSIM, name, "out")
    hin = load(HSIM, name, "in")
    n = len(hout)
    sim = vals[pos:pos + n]
    pos += n
    digest = vals[pos]
    pos += 1
    d = 0
    for u in array.array("I", hin.tobytes()):
        d = (((d << 5) | (d >> 27)) & 0xffffffff) ^ u
    hb = array.array("I", hout.tobytes())
    exact = sum(1 for a, b in zip(sim, hb) if a == b)
    ulp = 0
    rel = 0.0
    for a, b, fv in zip(sim, hb, hout):
        if a != b:
            sa = a if a < 0x80000000 else -(a & 0x7fffffff)
            sb = b if b < 0x80000000 else -(b & 0x7fffffff)
            ulp = max(ulp, abs(sa - sb))
            av = array.array("f", a.to_bytes(4, "little"))[0]
            rel = max(rel, abs(av - fv) / max(abs(fv), 1e-30))
    tot += n
    tot_exact += exact
    worst_ulp = max(worst_ulp, ulp)
    worst_rel = max(worst_rel, rel)
    print(f"  {name:24s} {n:6d} samples  bit-exact {exact:6d}  worst {ulp} ulp  input digest "
          f"{'same' if digest == d else 'DIFFERENT'}")
    if digest != d:
        fails.append(f"sim input {name}")
print(f"  all: {tot_exact}/{tot} bit-exact, worst {worst_ulp} ulp, worst relative {worst_rel:.2e}")
print("FAILS:", fails if fails else "none")
