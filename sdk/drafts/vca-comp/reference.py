"""VCA Comp's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render must
match it to the bit (verify.py). WORDS holds every constant engine.asm loads and FORMULAS where each comes from, so
test_reference.py can hold the hex to the design without any tools.

The design is Modwerk's own: a feed-forward compressor with one true-RMS detector (a one-pole on the mean square,
whose single time constant makes attack and release depend on the programme, as on the 1970s VCA studio
compressors), a threshold and ratio in the log domain, a soft knee and an output gain. The log2 and 2^x are
least-squares polynomials fitted here. Idea: MaMarko's VCA160 for octabam; no code, table or data of it is used.
"""
import math

FS = 44100.0
Q = 1 << 23
DB2 = 10 * math.log10(2)          # dB in one log2 step of power

# Knobs in manifest.py's slot order: page 1 THRS RATI OUT KEY MIX, page 2 slot 6 KNEE.
KNOBS = ("THRS", "RATI", "OUT", "KEY", "MIX", None, "KNEE")
DEFAULTS = (96, 64, 64, 0, 127, 0, 1)
DEAREST = (0, 127, 127, 0, 64, 0, 1)
KEY_WORDS = ("SELF",) + tuple(" T%d " % n for n in range(1, 9))

TAU = 0.036                         # the detector's time constant: a level falls about 120 dB a second


def _fit(fn, powers, n=2000):
    """Least squares of fn on [0, 1] in the given powers of t."""
    ts = [i / n for i in range(n + 1)]
    k = len(powers)
    m = [[sum(t ** (powers[i] + powers[j]) for t in ts) for j in range(k)] + [sum(fn(t) * t ** powers[i] for t in ts)]
         for i in range(k)]
    for c in range(k):
        p = max(range(c, k), key=lambda r: abs(m[r][c]))
        m[c], m[p] = m[p], m[c]
        for r in range(k):
            if r != c:
                f = m[r][c] / m[c][c]
                m[r] = [a - f * b for a, b in zip(m[r], m[c])]
    return [m[i][k] / m[i][i] for i in range(k)]


_LOG = _fit(lambda t: math.log2(1 + t) / 2, [1, 2, 3, 4])      # log2(1 + t) / 2, t in 0..1
_EXP = _fit(lambda f: 2 ** f / 2 - 0.5, [1, 2, 3])             # 2^f / 2 - 1/2, f in 0..1

FORMULAS = {
    "CDET": 1 - math.exp(-1 / (TAU * FS)),
    "T0": -50 / DB2 / 64,                    # THRS 0: -50 dB, in log2/64
    "T1": 50 / DB2 / 64 * 128 / 127,         # THRS 127: 0 dB
    "HV": 5 / DB2 / 64,                      # SOFT: half of a 10 dB knee
    "KQ": DB2 * 64 / 20 / 16,                # 1 / (4 h), over 16
    "KO": 20 / (20 * math.log10(2)) * 2 / 64,  # OUT: 20 dB a half-turn, in log2/64 of amplitude
    "L1": _LOG[0], "L2": _LOG[1], "L3": _LOG[2], "L4": _LOG[3],
    "E1": _EXP[0], "E2": _EXP[1], "E3": _EXP[2],
}
WORDS = {k: round(v * Q) & 0xffffff for k, v in FORMULAS.items()}
G_FLOOR = 0xe00000                  # G no lower than -16 log2 steps (-96 dB)


# ---- the fixed-point model -------------------------------------------------

def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def ld(x):
    """A 24-bit word in an accumulator's middle."""
    return s24(x) << 24


def lim(a):
    """move a,x0: the limiter."""
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    """move a1,x0: the middle word, unlimited."""
    return s24(a >> 24)


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def target_gain(eh, el, p):
    """The gain target engine.asm computes at the start of a call from e and the knobs."""
    W = WORDS
    a = ld(eh) + (el & 0xffffff)
    if a <= 0:
        lp = s24(0x800000)
    else:
        b = 0
        for thr, s, step in ((0x80, 16, 0x200000), (0x80, 16, 0x200000), (0x8000, 8, 0x100000),
                             (0x080000, 4, 0x080000), (0x200000, 2, 0x040000), (0x400000, 1, 0x020000)):
            if a < ld(thr):
                a = w56(a << s)
                b += ld(step)
        t = lim(w56((ld(hi(a)) - ld(0x400000)) << 1))
        a = mpy(t, W["L4"]) + ld(W["L3"])
        a = mpy(t, lim(a)) + ld(W["L2"])
        a = mpy(t, lim(a)) + ld(W["L1"])
        a = mpy(t, lim(a))
        lp = lim((a >> 5) - ld(0x020000) - b)
    thr = lim(mpy(p[0] & 0x7fffff, W["T1"]) + ld(W["T0"]))
    over = lim(ld(lp) - ld(thr))
    h = W["HV"] if p[0xc] & 0x7f0000 else 0
    if ld(over) - ld(h) >= 0:
        a = ld(over)
    else:
        a = ld(over) + ld(h)
        if a <= 0:
            a = 0
        else:
            x = lim(a)
            a = w56(mpy(lim(mpy(x, x)), W["KQ"]) << 4)
    y = lim(a)
    k = p[1] & 0x7fffff
    k = lim((ld(k) >> 7) + ld(k))
    r = lim(mpy(k, y) >> 1)
    a = mpy(lim(ld(p[2] & 0x7fffff) - ld(0x400000)), W["KO"]) - ld(r)
    if a < ld(G_FLOOR):
        a = ld(G_FLOOR)
    g = lim(a)
    f = g & 0x01ffff
    n = lim(ld(g) - ld(f))
    b = ld(0x060000) - ld(n)
    x = lim(ld(f) << 6)
    a = mpy(x, W["E3"]) + ld(W["E2"])
    a = mpy(x, lim(a)) + ld(W["E1"])
    a = mpy(x, lim(a)) + ld(0x400000)
    for thr, s in ((0x200000, 16), (0x100000, 8), (0x080000, 4), (0x040000, 2), (0x020000, 1)):
        if b >= ld(thr):
            a >>= s
            b -= ld(thr)
    return lim(a)


class Model:
    """One instance. call(frames, p, offset) runs one proc on [(left, right)]; p is the parameter block (offset ->
    word); offset is r0 & $1f (0, or twice a trig split's frames). y: planted Y words {address: word}; track:
    X:$420, the track being dispatched (0..7)."""

    def __init__(self, y=None, track=0):
        self.x = [0] * 8
        self.y = y or {}
        self.track = track

    def key_address(self, p, offset):
        key = p[3] & 0x7f0000
        if key == 0 or key >= 0x090000:
            return None
        track = (key - 0x010000) >> 16
        half = self.track & 4
        y0 = half << 13
        mark = 0x3bdfe - y0
        if s24(self.y.get(mark, 0)) != 0x010000 or self.y.get(mark + 1, 0) & 0xfffffc:
            return None
        if (track & 4) == half:
            return (track << 6) + offset + 0x7e00
        gen = (s24(self.y.get(mark + 1, 0)) + 2) & 3
        return ((((track & 3) << 2) + gen) << 5) + offset + 0x33e00 + y0

    def call(self, frames, p, offset=0):
        x = self.x
        x[3] = target_gain(x[0], x[1], p)
        m = p[4] & 0x7fffff
        x[5] = 0x7fffff if m >= 0x7f0000 else m
        if x[4] == 0:
            x[2], x[6], x[4] = x[3], x[5], 1
        for t, r in ((3, 2), (5, 6)):
            if abs(ld(x[t]) - ld(x[r])) < ld(16):
                x[r] = x[t]
        addr = self.key_address(p, offset)
        out = []
        for left, right in frames:
            if addr is None:
                kl, kr = left, right
            else:
                kl, kr = s24(self.y.get(addr, 0)), s24(self.y.get(addr + 1, 0))
                addr += 2
            a = (mac(mpy(kl, kl), kr, kr)) >> 1
            b = ld(x[0]) + (x[1] & 0xffffff)
            b = mac(b, lim(a - b), WORDS["CDET"])
            x[0], x[1] = hi(b), b & 0xffffff
            for t, r in ((3, 2), (5, 6)):
                x[r] = hi(((ld(x[t]) - ld(x[r])) >> 4) + ld(x[r]))
            out.append((lim(self.channel(left)), lim(self.channel(right))))
        return out

    def channel(self, dry):
        x = self.x
        a = w56(mpy(dry, x[2]) << 3) - (ld(dry) >> 1)
        return w56(mpy(lim(a), x[6]) << 1) + ld(dry)


def pblock(values, raw=None):
    """dsp_host's parameter block for slot values (0-127) and raw words {offset: word} written after."""
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, y=None, track=0):
    """dsp_host's schedule: blocks of `frames`, a knob row per block (block -> values from then on), a split call
    first when split > 0."""
    m = Model(y, track)
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        p = pblock(cur, raw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for off, part in ([(0, fr[:split]), (2 * split, fr[split:])] if split else [(0, fr)]):
            for l, r in m.call(part, p, off):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m


def gain_db(knobs, level_db):
    """The steady gain in dB the model settles to for a constant mean square at level_db (dB against full scale),
    for test_reference.py."""
    e = 10 ** (level_db / 10)
    a = round(e * (1 << 47))
    g = target_gain(hi(a), a & 0xffffff, pblock(knobs))
    return 20 * math.log10(max(g, 1) / (Q / 16))
