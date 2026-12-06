"""Transient's reference, imported by verify.py, perf.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). float_model is the same law in double precision (exact log2 and exp2, no
truncation), so test_reference.py can hold the fixed-point approximations to the design without any tools.

The design is original: a level-independent transient shaper from two followers of the signal's log level, a
fast one, and two slow references: one that rises with TIME and falls with the fast one, one that rises with
it and falls slowly. The fast one above the first is an onset, below the second a tail; past a small dead
zone each scales ATCK or SUST, and the gain in dB is applied to both channels. No product's
code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("ATCK", "SUST", "TIME", "OUT", "MIX")
DEFAULTS = (64, 64, 40, 64, 127)
DEAREST = (127, 127, 127, 127, 100)   # the loop is branch-free; MIX below 127 runs the whole mix

# Constants, as engine.asm loads them, and where each comes from (test_reference.py checks the rounding).
K_LOG = 0.34655                        # log2(1 + u) ~ u + K u (1 - u), max error 0.008 bits
B_EXP = 0.33975                        # 2^f ~ 1 + (1 - B) f + B f^2, max error 0.004 bits
H0 = math.log2(1 / (0.005 * FS)) / 16  # TIME 0: S rises 1/(5 ms) a frame; in bits/16
H1 = (math.log2(1 / (0.050 * FS)) / 16 - H0) * 128 / 127   # TIME 127: 50 ms
WORDS = {
    "H0": 0xc1b911, "H1": 0xe5371f,
    "LK1": 0x562de0, "LK2": 0xe9d220,
    "EB": 0x15be77, "EA": 0x2a4189,
}
FORMULAS = {
    "H0": H0, "H1": H1, "LK1": (1 + K_LOG) / 2, "LK2": -K_LOG / 2, "EB": B_EXP / 2, "EA": (1 - B_EXP) / 2,
}
DEAD = 0x020000      # the dead zone, 0.5 bit in bits/32
FLOOR = 0x000080     # P's floor, 2^-16
LOG0 = 0xc00000      # log2 of the floor in bits/32 (-16/32): F and S at init


def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def lim(a):
    """move a,x0 / move a,x:(..): the limiter."""
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    """move a1,x0: the middle word, unlimited."""
    return s24(a >> 24)


def ld(x):
    """A 24-bit word loaded into an accumulator's middle."""
    return s24(x) << 24


def mac(a, x, y):
    """mac x0,y1,a: the fractional product, doubled."""
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def exp2(a):
    """tsexp: a = h (an accumulator, -0.75 <= h < 0 in bits/16) -> a1 = 2^(16 h)."""
    b = ld(lim(a)) >> 19
    n = hi(b)
    s = hi(w56(-ld(n)) - ld(1))
    a = w56(a - w56(ld(n) << 19))
    f = hi(w56(a << 4))
    a = mpy(f, WORDS["EB"]) + ld(WORDS["EA"])
    a = mpy(f, lim(a)) + ld(0x400000)
    return hi(a >> s)


def log2w(a):
    """The shift ladder and the quadratic: a = P (an accumulator) -> L, log2 P in bits/32."""
    b = ld(0xfc0000)
    for _ in range(15):
        x0 = hi(a)
        x1 = hi(w56(a << 1))
        y1 = hi(b - ld(0x040000))
        b = ld(hi(b))
        a = ld(x0)
        if a < ld(0x400000):
            a, b = ld(x1), ld(y1)
    a = w56(w56(a - ld(0x400000)) << 1)
    u = hi(a)
    u2 = lim(mpy(u, u))
    a = mpy(u, WORDS["LK1"])
    a = mac(a, u2, WORDS["LK2"])
    return hi((a >> 4) + b)


def bipolar(word):
    """ATCK, SUST, OUT: (word - 64<<16) / 4, in bits/16."""
    return lim((ld(word & 0x7fffff) - ld(0x400000)) >> 2)


def amount(a):
    """(a - dead zone) x 16, limited to [0, 1)."""
    x0 = lim(w56(w56(a - ld(DEAD)) << 4))
    return 0 if x0 < 0 else x0


class Model:
    """One instance of engine.asm. call(frames, pblock) runs one proc on [(left, right)] with the parameter
    block (offset -> word: page 1 at 0-5) and returns [(left, right)]."""

    def __init__(self):
        self.x = [0] * 16
        self.x[0], self.x[1], self.x[2], self.x[13] = FLOOR, s24(LOG0), s24(LOG0), s24(LOG0)

    def call(self, frames, p):
        x = self.x
        n7 = len(frames)
        x[9], x[10], x[11] = bipolar(p[0]), bipolar(p[1]), bipolar(p[3])
        k1 = exp2(mpy(p[2] & 0x7fffff, WORDS["H1"]) + ld(WORDS["H0"]))
        x[8] = hi(w56(mpy(k1, hi(w56(ld(n7) << 18))) << 5))
        m = p[4] & 0x7fffff
        x[5] = 0x7fffff if m >= 0x7f0000 else m
        pk = 0
        for left, right in frames:
            for s in (left, right):
                pk = max(pk, lim(abs(ld(s))))
        x[12] = pk
        # P
        a = ld(x[0]) - mpy(x[0], hi(w56(ld(n7) << 13))) - ld(1)
        a = max(a, ld(pk))
        a = max(a, ld(FLOOR))
        x[0] = hi(a)
        lp = log2w(a)
        # F
        kf = hi(w56(ld(n7) << 16))
        x[1] = hi(mpy(lim(ld(lp) - ld(x[1])), kf) + ld(x[1]))
        # A: rises by TIME's step, falls with F at once
        d = lim(ld(x[1]) - ld(x[2]))
        a = ld(x[2]) + ld(lim(mpy(d, x[8])))
        x[2] = hi(a) if d > 0 else x[1]
        # R: rises with F at once, falls slowly
        d = lim(ld(x[1]) - ld(x[13]))
        a = mpy(d, hi(w56(ld(n7) << 10))) + ld(x[13])
        x[13] = x[1] if d >= 0 else hi(a)
        # the gain
        b = mpy(amount(ld(x[1]) - ld(x[2])), x[9])
        b = mac(b, amount(ld(x[13]) - ld(x[1])), x[10])
        b = b + ld(x[11]) - ld(0x300000)
        x[3] = exp2(ld(lim(b)))
        if x[7] == 0:
            x[4], x[6], x[7] = x[3], x[5], 1
        for t, r in ((3, 4), (5, 6)):
            if abs(ld(x[t]) - ld(x[r])) < ld(64):
                x[r] = x[t]
        out = []
        for left, right in frames:
            x[4] = hi(((ld(x[3]) - ld(x[4])) >> 3) + ld(x[4]))
            x[6] = hi(((ld(x[5]) - ld(x[6])) >> 6) + ld(x[6]))
            out.append((lim(self.channel(left)), lim(self.channel(right))))
        return out

    def channel(self, dry):
        x = self.x
        wet = lim(w56(mpy(dry, x[4]) << 6))
        half = lim((ld(wet) - ld(dry)) >> 1)
        b = w56(mac(ld(dry) >> 1, half, x[6]) << 1)
        return ld(wet) if x[6] == 0x7fffff else b


def pblock(values, raw=None):
    """dsp_host's parameter block for twelve slot values (0-127) and raw words {offset: word} written after."""
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None):
    """dsp_host's schedule in the model: blocks of `frames`, a knob row per block (block -> knob values from
    then on), and a split call first when split > 0. raw: {offset: word} written after the knobs every call."""
    m = Model()
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        p = pblock(cur, raw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split and split < len(fr) else [fr]):
            for l, r in m.call(part, p):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m


# ---- the law in double precision ---------------------------------------------------

def float_model(left, right, knobs, frames=16):
    """The same law with exact log2 and exp2 and no truncation, per 16-frame call; floats in [-1, 1)."""
    atck, sust, time, outk, mix = knobs
    ga, gs, go = [(v - 64) / 64 * 2 for v in (atck, sust, outk)]
    k1 = 2 ** (16 * (H0 + H1 * time / 128))
    m = 1.0 if mix >= 127 else mix / 128
    p, f, s, r = 2 ** -16, -16.0, -16.0, -16.0
    lin_run = None
    ol, orr = [], []
    for lo in range(0, len(left), frames):
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        n = len(fr)
        pk = max(max(abs(a), abs(b)) for a, b in fr)
        p = max(p - p * n / 1024, pk, 2 ** -16)
        lp = math.log2(p)
        f += (lp - f) * n / 128
        s = s + (f - s) * k1 * n if f > s else f
        r = f if f >= r else r + (f - r) * n / 8192
        on = min(1.0, max(0.0, (f - s - 0.5) / 2))
        tl = min(1.0, max(0.0, (r - f - 0.5) / 2))
        target = 2 ** (on * ga + tl * gs + go)
        lin_run = target if lin_run is None else lin_run
        for a, b in fr:
            lin_run += (target - lin_run) / 8
            ol.append(a + m * (a * lin_run - a))
            orr.append(b + m * (b * lin_run - b))
    return ol, orr
