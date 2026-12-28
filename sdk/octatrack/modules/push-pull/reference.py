"""PUSH PULL's references, imported by verify.py.

Model: push-pull.asm instruction by instruction, on 24-bit words and a 56-bit
accumulator, so dsp_host's render must match it to the bit.
float_response: the design in double precision (what the chain is meant to do),
from the same table rows blended the same way.
"""
import cmath
import math

import tables as T

FS = T.FS
Q = T.Q
KNOB_DEFAULTS = {"CPS": 2, "LBA": 0, "KPS": 4, "HQ": 64, "HBA": 0, "TUBE": 0, "OUT": 64, "DELTA": 0}
KNOBS = ("CPS", "_1", "LBA", "KPS", "HQ", "HBA", "TUBE", "_7", "OUT", "_9", "DELTA", "_11")
TABLE = [((w ^ 0x800000) - 0x800000) for w in T.TABLE]
C = T.CONST
M56 = (1 << 56) - 1


# ---- the accumulator ---------------------------------------------------------

def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= M56
    return a - (1 << 56) if a >> 55 else a


def ld(x):
    """move x,a: a1 = x, a2 its sign, a0 = 0."""
    return s24(x) << 24


def lim(a):
    """move a,x0: a1, or the limit when the extension is in use."""
    if a >= 1 << 47:
        return 0x7fffff
    if a < -(1 << 47):
        return -0x800000
    return a >> 24


def hi(a):
    """move a1,x0."""
    return s24(a >> 24)


def lo(a):
    """move a0,x0 (an unsigned field)."""
    return a & 0xffffff


def set_lo(a, w):
    return w56((a & ~0xffffff) | (w & 0xffffff))


def mpy(x, y):
    return w56(2 * s24(x) * s24(y))


def asl(a, n=1):
    return w56(a << n)


def and1(a, mask):
    """and #mask,a: a1 only."""
    return w56((a & ~(0xffffff << 24)) | ((((a >> 24) & 0xffffff) & mask) << 24))


# ---- the model ---------------------------------------------------------------

class Model:
    def __init__(self, dirty=None):
        self.x = [0] * 0x5c     # init clears $00..$5b
        self.p = TABLE

    def X(self, o):
        return self.x[o]

    def W(self, o, v):
        self.x[o] = s24(v)        # a residual reads back through lo(), so the sign does not matter

    def lerp(self, r1, r3, t, n, dst):
        """pp_lerp: x:(dst)+ = p(r1) + t (p(r3) - p(r1)). Returns r1 after."""
        for i in range(n):
            b = ld(self.p[r1 + i])
            a = ld(self.p[r3 + i])
            a = w56(a - b)
            x0 = lim(a)
            a = w56(mpy(x0, t) + b)
            self.W(dst + i, lim(a))
        return r1 + n

    def freq(self, a):
        """pp_freq: a (accumulator) -> cos $0a, sin $0b, G $0c."""
        if a > ld(C["LMAX"]):
            a = ld(C["LMAX"])
        if a < 0:
            a = 0
        x0 = hi(a)
        b = ld(x0) >> 16
        a = asl(and1(ld(x0), 0x00ffff), 7)
        t = hi(a)
        i = hi(b)
        r1 = T.OFF_FREQ + 3 * i
        self.lerp(r1, r1 + 3, t, 3, 0x0a)

    def band(self, a, dst):
        """pp_band: a = log2(f/F0)/16, q in $0d -> three words at dst."""
        self.freq(a)
        a = mpy(self.X(0x0b), self.X(0x0d))
        x0 = lim(a)
        self.W(0x0e, x0)
        a = w56(ld(x0) + ld(0x200000))
        x0 = lim(a)
        self.W(0x0f, x0)
        a = mpy(x0, C["SEED2"])
        b = w56(ld(C["SEED1"]) - a)
        x0 = lim(b)
        for _ in range(3):
            a = mpy(x0, self.X(0x0f))
            b = w56(ld(0x100000) - a)
            y1 = lim(b)
            a = mpy(x0, y1)
            a = asl(a, 3)
            a = w56(a + ld(x0))
            x0 = lim(a)
        self.W(dst, lim(asl(mpy(x0, self.X(0x0e)), 2)))
        self.W(dst + 1, lim(asl(mpy(x0, self.X(0x0a)), 1)))
        a = w56(ld(self.X(0x0e)) - ld(0x200000))
        y1 = lim(a)
        self.W(dst + 2, lim(asl(mpy(x0, y1), 2)))

    def setup(self, w):
        """proc's per-call part; w = the nine knob words (r6+0..5, $c, $d, $e)."""
        p = self.p
        # LOW
        a = and1(ld(w[0]), 0x7f0000) >> 16
        if a > ld(4):
            a = ld(4)
        a = w56(a + ld(T.OFF_CPSL))
        self.W(0x10, p[hi(a)])
        a = mpy(hi(and1(ld(w[2]), 0x7fffff)), C["POS10"])
        if a > ld(C["LBAMAX"]):
            a = ld(C["LBAMAX"])
        x0 = hi(a)
        i = hi(ld(x0) >> 19)
        t = hi(asl(and1(ld(x0), 0x07ffff), 4))
        r1 = T.OFF_LOW + 5 * i
        self.lerp(r1, r1 + 5, t, 5, 0x00)
        self.freq(w56(ld(self.X(0x10)) + ld(self.X(0x01))))
        self.W(0x14, self.X(0x0c))
        self.W(0x15, self.X(0x00))
        self.W(0x0d, self.X(0x03))
        self.band(w56(ld(self.X(0x10)) + ld(self.X(0x04))), 0x16)
        self.W(0x19, lim(w56(mpy(self.X(0x02), self.X(0x02)) - ld(0x080000))))
        # HIGH
        a = and1(ld(w[3]), 0x7f0000) >> 16
        if a > ld(6):
            a = ld(6)
        k = hi(a)
        r1 = T.OFF_KPSL + 3 * k
        self.W(0x10, p[r1])
        self.W(0x11, p[r1 + 1])
        self.W(0x13, p[r1 + 2])
        a = mpy(hi(and1(ld(w[4]), 0x7fffff)), C["POS2"])
        if a > ld(C["HQMAX"]):
            a = ld(C["HQMAX"])
        x0 = hi(a)
        j = hi(ld(x0) >> 21)
        self.W(0x12, hi(asl(and1(ld(x0), 0x1fffff), 2)))
        self.W(0x13, hi(w56(ld(55 * j) + ld(self.X(0x13)) + ld(T.OFF_HIGH))))
        a = mpy(hi(and1(ld(w[5]), 0x7fffff)), C["POS10"])
        if a > ld(C["LBAMAX"]):
            a = ld(C["LBAMAX"])
        x0 = hi(a)
        i = hi(ld(x0) >> 19)
        t = hi(asl(and1(ld(x0), 0x07ffff), 4))
        r1 = self.X(0x13) + 5 * i
        r1 = self.lerp(r1, r1 + 5, t, 5, 0x00)
        r1 += 50
        self.lerp(r1, r1 + 5, t, 5, 0x05)
        u = self.X(0x12)
        for n in range(5):
            b = ld(self.X(0x00 + n))
            a = w56(ld(self.X(0x05 + n)) - b)
            a = w56(mpy(lim(a), u) + b)
            self.W(0x00 + n, lim(a))
        self.W(0x0d, lim(asl(mpy(self.X(0x01), self.X(0x11)), 1)))
        self.band(w56(ld(self.X(0x10)) + ld(self.X(0x02))), 0x1a)
        self.W(0x1d, lim(w56(mpy(self.X(0x00), self.X(0x00)) - ld(0x080000))))
        self.freq(ld(self.X(0x04)))
        self.W(0x1e, self.X(0x0c))
        self.W(0x1f, self.X(0x03))
        # TUBE
        a = and1(ld(w[6]), 0x7f0000)
        x0 = hi(a)
        i = hi(ld(x0) >> 20)
        t = hi(asl(and1(ld(x0), 0x0f0000), 3))
        r1 = T.OFF_TUBE + 3 * i
        self.lerp(r1, r1 + 3, t, 2, 0x20)
        # OUT, DELTA
        x0 = hi(and1(ld(w[7]), 0x7f0000))
        self.W(0x22, lim(mpy(x0, x0)))
        self.W(0x33, hi(and1(ld(w[8]), 0x7f0000)))
        if not self.X(0x35):
            for i in range(15):
                self.W(0x24 + i, self.X(0x14 + i))
            self.W(0x35, 1)
        for i in range(15):
            y0, x0 = self.X(0x14 + i), self.X(0x24 + i)
            self.W(0x24 + i, y0 if abs(ld(y0) - ld(x0)) < ld(64) else x0)
            self.W(i, hi(w56(ld(y0) + ld(63)) >> 6))
        runs = self.X(0x20) or self.X(0x30) or self.X(0x31) or abs(self.X(0x46)) >= 2 or abs(self.X(0x59)) >= 2
        if not runs:
            for o in (0x44, 0x45, 0x46, 0x47, 0x57, 0x58, 0x59, 0x5a):
                self.W(o, 0)
        self.W(0x34, 1 if runs else 0)

    def chan(self, x1, s):
        """pp_chan: x1 = the input /16, s its block's offset; returns the accumulator."""
        X, W = self.X, self.W
        W(s + 0x12, x1)
        cb = 0x24

        def shelf(o, g):
            b = w56(ld(X(o)) | lo(X(o + 1)))
            a = w56(ld(x1) - ld(X(o)))
            a = mpy(lim(a), g)
            b = w56(b + a)
            lp = lim(b)
            b = w56(b + a)
            W(o, hi(b))
            W(o + 1, lo(b))
            return lp

        def bp(o, k):
            xs1, xs2 = X(o), X(o + 1)
            a = mpy(lim(w56(ld(x1) - ld(xs2))), k[0])
            W(o, x1)
            W(o + 1, xs1)
            ys1 = X(o + 2)
            a = w56(a + mpy(ys1, k[1]))
            a = w56(a + mpy(X(o + 3), k[2]))
            a = asl(a)
            a = w56(a + lo(X(o + 4)))
            W(o + 4, lo(a))
            W(o + 3, ys1)
            v = lim(a)
            W(o + 2, v)
            return v

        lp = shelf(s + 0, X(cb + 0))
        x1 = lim(w56(asl(mpy(lp, X(cb + 1)), 4) + ld(x1)))
        for o, c in ((s + 2, cb + 2), (s + 7, cb + 6)):
            v = bp(o, (X(c), X(c + 1), X(c + 2)))
            x1 = lim(w56(asl(mpy(v, X(c + 3)), 4) + ld(x1)))
        lp = shelf(s + 0xc, X(cb + 10))
        a = mpy(lim(w56(ld(x1) - ld(lp))), X(cb + 11))
        x1 = lim(w56(ld(x1) - a))
        if X(0x34):
            o = s + 0xe
            b = w56(ld(X(o)) | lo(X(o + 1)))
            a = w56(ld(x1) - ld(X(o)))
            a = mpy(lim(a), C["KTUBE"])
            b = w56(b + a)
            b = w56(b + a)
            lp = lim(w56(b - a))
            W(o, hi(b))
            W(o + 1, lo(b))
            u = lim(asl(ld(lp), 4))
            u2 = lim(mpy(u, u))
            b = mpy(u2, X(0x30))
            u3 = lim(mpy(u2, u))
            b = w56(b + mpy(u3, X(0x31)))
            h = lim(b)
            o = s + 0x10
            b = w56(ld(X(o)) | lo(X(o + 1)))
            a = w56(ld(h) - ld(X(o)))
            b = w56(b + mpy(lim(a), C["KDC"]))
            W(o, hi(b))
            W(o + 1, lo(b))
            x1 = lim(w56(ld(h) - ld(hi(b)) + ld(x1)))
        b = ld(X(s + 0x12)) if X(0x33) else 0
        return w56(ld(x1) - b)

    def call(self, frames, words, main=True):
        """main: the dispatcher's flag, False for the split call before a block's main one. self.worked: it worked the knobs out."""
        self.worked = False
        if self.X(0x35) == 1:
            self.W(0x35, 2)
        elif main or not self.X(0x35):
            self.setup(words)
            self.worked = True
        out = []
        for l, r in frames:
            for i in range(15):
                self.W(0x24 + i, lim(w56(mpy(self.X(0x24 + i), 0x7e0000) + ld(self.X(i)))))
            res = []
            for x, s in ((l, 0x36), (r, 0x49)):
                y = self.chan(lim(ld(x) >> 4), s)
                res.append(lim(asl(mpy(lim(y), self.X(0x32)), 6)))
            out.append(tuple(res))
        return out


def knob_words(k, pwords=None):
    """The nine words proc reads: r6+0..5 (value<<16, an LFO's bits 8-15 in pwords), $c, $d, $e."""
    pw = pwords or {}
    page1 = [k["CPS"], 0, k["LBA"], k["KPS"], k["HQ"], k["HBA"]]
    return [(v << 16) | pw.get(i, 0) for i, v in enumerate(page1)] + [k["TUBE"] << 16, k["OUT"] << 16,
                                                                       k["DELTA"] << 16]


def full_row(k):
    """The twelve slot values in panel order (dsp_host's -params)."""
    return [k["CPS"], 0, k["LBA"], k["KPS"], k["HQ"], k["HBA"], k["TUBE"], 0, k["OUT"], 0, k["DELTA"], 0]


def render(left, right, knob_rows, frames=16, split=0, pwords=None):
    """dsp_host's schedule: blocks of `frames`, a knob row per block, a split call first when split > 0.
    split: a number, or a function of the block (a trig moves it)."""
    m = Model()
    out_l, out_r = [], []
    cur = dict(KNOB_DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        if blk in knob_rows:
            cur = {**cur, **knob_rows[blk]}
        words = knob_words(cur, pwords)
        lo_ = blk * frames
        fr = list(zip(left[lo_:lo_ + frames], right[lo_:lo_ + frames]))
        sp = split(blk) if callable(split) else split
        parts = [(fr[:sp], False), (fr[sp:], True)] if sp else [(fr, True)]
        for part, main in parts:
            for l, r in m.call(part, words, main):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m


# ---- the float design ----------------------------------------------------------

def _blend(rows_a, rows_b, t):
    return [a + t * (b - a) for a, b in zip(rows_a, rows_b)]


def float_params(k):
    """The knobs as the design's numbers, blended between rows as the assembly blends them."""
    lpos = min(k["LBA"] * 10 / 127, 9.999)
    i = int(lpos)
    lw = _blend(T.low_words(i), T.low_words(i + 1), lpos - i)
    base = T.LOW_BASE[int(T.CPS_NAMES[min(k["CPS"], 4)])]
    ki = min(k["KPS"], 6)
    lk, qt2, _ = T.KPSL[3 * ki:3 * ki + 3]
    g = T.group(ki)
    hpos = min(k["HBA"] * 10 / 127, 9.999)
    qpos = min(k["HQ"] * 2 / 127, 1.999)
    i, j = int(hpos), int(qpos)
    t, u = hpos - i, qpos - j
    r0 = _blend(T.high_words(g, j, i), T.high_words(g, j, i + 1), t)
    r1 = _blend(T.high_words(g, j + 1, i), T.high_words(g, j + 1, i + 1), t)
    hw = _blend(r0, r1, u)
    return {
        "ls": (base * 2 ** (16 * lw[1]), 1 + 16 * lw[0]),
        "dip": (base * 2 ** (16 * lw[4]), 16 * lw[2] ** 2 - 1, lw[3]),
        "peak": (T.F0 * 2 ** (16 * (lk + hw[2])), 16 * hw[0] ** 2 - 1, hw[1] * 2 * qt2),
        "hs": (T.F0 * 2 ** (16 * hw[4]), 1 - hw[3]),
    }


def float_response(f, k):
    """The EQ's complex gain at f Hz (TUBE off, DELTA off, OUT 64)."""
    p = float_params(k)
    z1 = cmath.exp(-2j * math.pi * f / FS)

    def lp1(fc):
        kk = math.tan(math.pi * min(fc, FS * 0.4999) / FS)
        return kk * (1 + z1) / ((1 + kk) + (kk - 1) * z1)

    def band(f0, g, q):
        w = 2 * math.pi * min(f0, FS * 0.4999) / FS
        al = math.sin(w) * 4 * q          # alpha / A; q = 1/(2 Q A)/4
        a0 = 1 + al
        num = al / a0 * (1 - z1 * z1)
        den = 1 - 2 * math.cos(w) / a0 * z1 + (1 - al) / a0 * z1 * z1
        return 1 + g * num / den

    fc, a = p["ls"]
    h = 1 + (a - 1) * lp1(fc)
    h *= band(*p["dip"])
    h *= band(*p["peak"])
    fc, b = p["hs"]
    h *= 1 - (1 - b) * (1 - lp1(fc))
    return h
