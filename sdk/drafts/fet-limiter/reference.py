"""FET Limiter's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). Every constant engine.asm loads is here, and FORMULAS says where each one
comes from, so test_reference.py can hold the hex to the design without any tools.

The design is Modwerk's own: a feed-forward peak limiter in the log domain, the textbook layout (Giannoulis,
Massberg and Reiss, "Digital Dynamic Range Compressor Design - A Tutorial and Analysis", JAES 2012), voiced
after the 1960s FET studio limiters: no threshold knob (INPT drives into a fixed threshold that each ratio
sets), four ratios and an all-ratios setting that over-compresses, a fast attack and a release with two
stages, so a short peak lets go quickly and held limiting lets go at REL's time.

Units: levels and gains are in "LU", octaves / 16 (one LU word of $080000 is one octave, about 6.02 dB).
"""
import math

FS = 44100.0
Q = 1 << 23
LU = 1 / (20 * math.log10(2) * 16)      # one dB in LU

# The knobs in manifest.py's slot order, their defaults and the dearest setting (every setting costs the same).
KNOBS = ("INPT", "OUT", "ATK", "REL", "RAT", "MIX")
DEFAULTS = (64, 64, 96, 64, 0, 127)
DEAREST = (127, 64, 127, 127, 4, 64)
RATIOS = ("4:1", "8:1", "12:1", "20:1", "ALL")

# INPT and OUT: 0.375 dB a step around 64, so -24 to +23.6 dB; CG is that in LU per (knob - 64) / 128.
CG = 0x3fc7f1
# Per RAT step: the threshold in LU (dBFS at INPT 64), half the slope s = 1 - 1/ratio, and the attack's factor.
# ALL: a lower threshold, a slope above 1 (louder input comes out quieter) and an attack three times slower.
RAT_TABLE = (
    (0xe81506, 0x300000, 0x7fffff),     # 4:1   -18 dBFS
    (0xeabd5a, 0x380000, 0x7fffff),     # 8:1   -16 dBFS
    (0xed65af, 0x3aaaab, 0x7fffff),     # 12:1  -14 dBFS
    (0xf00e04, 0x3ccccd, 0x7fffff),     # 20:1  -12 dBFS
    (0xe56cb1, 0x4ccccd, 0x2aaaab),     # ALL   -20 dBFS, s = 1.2, attack / 3
)
THRESHOLDS_DB = (-18, -16, -14, -12, -20)
SLOPES = (0.75, 0.875, 1 - 1 / 12, 0.95, 1.2)
# log2(1 + t) ~ t (C1 + C2 t), t in [0, 1), exact at both ends (0.046 dB at worst); halved to fit a word.
LOG_C1H, LOG_C2H = 0x562eb2, 0xe9d14e
# 2^-f / 2 ~ 1/2 + f (E1H + E2H f), f in [0, 1), exact at both ends (0.033 dB at worst).
EXP_E1H, EXP_E2H = 0xd4fc50, 0x0b03b0
# ATK and REL: the one-pole coefficient 1 - exp(-1 / (tau fs)) as a cubic in t = knob / 128, fitted for the
# least relative error. ATK: tau 800 us (0) to 20 us (127); REL: 1.1 s (0) to 50 ms (127).
ATK_C = (0x0390e4, 0x0dfddd, 0x0d83e7, 0x3bb33e)
REL_C = (0x0000a6, 0x000311, 0xfffd67, 0x000d5a)
AC = 0x0003b7       # the slow stage charges toward the fast one over 200 ms
FAST = 3            # the fast stage lets go 2^3 times quicker than REL
HEAD = 10           # the gain is applied as (x q) tab[n] << 10: 8 octaves of headroom and the two halvings

S_HEAD = 0x400000   # 8 octaves in LU


def onepole(tau):
    return 1 - math.exp(-1 / (tau * FS))


def atk_tau(k):
    return 800e-6 * (20 / 800) ** (k / 127)


def rel_tau(k):
    return 1.1 * (0.05 / 1.1) ** (k / 127)


FORMULAS = {
    "CG": (CG, 0.375 * LU * 128),
    "LOG_C1H": (LOG_C1H, 1.3466 / 2), "LOG_C2H": (LOG_C2H, -0.3466 / 2),
    "EXP_E1H": (EXP_E1H, -0.6721 / 2), "EXP_E2H": (EXP_E2H, 0.1721 / 2),
    "AC": (AC, onepole(0.2)),
    **{f"T{i}": (row[0], THRESHOLDS_DB[i] * LU) for i, row in enumerate(RAT_TABLE)},
    **{f"S{i}": (row[1], SLOPES[i] / 2) for i, row in enumerate(RAT_TABLE)},
}


# ---- the fixed-point arithmetic ---------------------------------------------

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


def poly3(t, c):
    a = lim(mpy(t, c[3]) + ld(c[2]))
    a = lim(mpy(t, a) + ld(c[1]))
    return lim(mpy(t, a) + ld(c[0]))


def log_lu(e):
    """fl_log: log2 of the accumulator e (0 <= e <= 1.0) in LU, floored at -1/2 (8 octaves down)."""
    a, n = e, 0
    for k, thr in ((4, 0x080000), (2, 0x200000), (1, 0x400000)):
        b = w56(a << k)
        if a < ld(thr):
            a, n = b, n + k
    t = lim(w56((a - ld(0x400000)) << 1))
    y = lim(mpy(t, LOG_C2H) + ld(LOG_C1H))
    p = mpy(t, y)                                  # log2(1 + t) / 2
    a = (p >> 3) - w56(ld(n) << 19) - ld(0x080000)
    return 0xc00000 - (1 << 24) if a < ld(0xc00000) else lim(a)


class Model:
    """One instance of engine.asm. call(frames, words) runs one proc on [(left, right)] with the twelve knob
    words (value << 16, plus any fraction bits an LFO leaves) and returns [(left, right)]."""

    def __init__(self):
        self.x = [0] * 0x48                       # X:(r7+$00..$47), as init leaves it
        for n in range(24):
            self.x[n] = 0x400000 >> n             # tab[n] = 2^-n / 2
        for i, row in enumerate(RAT_TABLE):
            for j, word in enumerate(row):
                self.x[0x30 + 4 * i + j] = s24(word)

    def call(self, frames, p):
        x = self.x
        # INPT and OUT in LU, MIX
        for slot, tg in ((0, 0x1c), (1, 0x1e)):
            k = p[slot] & 0x7fffff
            x[tg] = lim(mpy(lim(ld(k) - ld(0x400000)), CG))
        m = p[5] & 0x7fffff
        x[0x20] = 0x7fffff if m >= 0x7f0000 else m
        # RAT: its row of the table
        k = (p[4] & 0x7f0000) >> 16
        k = 4 if k > 4 else k
        row = 0x30 + 4 * k
        x[0x23], x[0x24] = x[row], x[row + 1]
        # ATK, REL
        x[0x25] = lim(mpy(poly3(p[2] & 0x7fffff, ATK_C), x[row + 2]))
        ar = poly3(p[3] & 0x7fffff, REL_C)
        x[0x26] = ar
        x[0x27] = lim(w56(ld(ar) << FAST))
        # the first call starts every glide on its target; a glide within 64 LSB snaps onto it
        if x[0x22] == 0:
            for tg in (0x1c, 0x1e, 0x20):
                x[tg + 1] = x[tg]
            x[0x22] = 1
        for tg in (0x1c, 0x1e, 0x20):
            if abs(ld(x[tg]) - ld(x[tg + 1])) < ld(64):
                x[tg + 1] = x[tg]
        out = []
        for left, right in frames:
            for tg in (0x1c, 0x1e, 0x20):
                x[tg + 1] = hi(((ld(x[tg]) - ld(x[tg + 1])) >> 6) + ld(x[tg + 1]))
            x[0x29] = lim(-ld(x[0x21]))
            out.append(self.sample(left, right))
        return out

    def sample(self, left, right):
        x = self.x
        # the detector: the larger |L|, |R|, in LU
        a, b = abs(ld(left)), abs(ld(right))
        bw = lim(b)
        a = ld(bw) if a < ld(bw) else a
        lv = log_lu(a)
        # the static curve: over the threshold, times the slope
        a = ld(lv) + ld(x[0x1d]) - ld(x[0x23])
        a = 0 if a < 0 else a
        grt = lim(w56(mpy(lim(a), x[0x24]) << 1))
        # the fast stage: attack up, REL / 8 down (48-bit)
        f = self.stage(0x18, grt, x[0x25], x[0x27])
        # the slow stage: charges toward the fast one over 200 ms, lets go at REL
        s = self.stage(0x1a, f, AC, x[0x26])
        gr = s if ld(f) < ld(s) else f
        # the gain: 2^(16 (INPT + OUT - GR)), as q(f) tab[n] << 10
        a = ld(S_HEAD) - ld(x[0x1d]) - ld(x[0x1f]) + ld(gr)
        v = hi(a >> 1)                             # V32: octaves / 32 below 8 octaves of gain
        n = s24(v) >> 18
        fr = ((v & 0x03ffff) << 5) & 0xffffff
        y = lim(mpy(fr, EXP_E2H) + ld(EXP_E1H))
        q = lim(mpy(fr, y) + ld(0x400000))
        tab = x[n]
        res = []
        for dry in (left, right):
            w = lim(w56(mpy(lim(mpy(dry, q)), tab) << HEAD))
            o = mac(mac(ld(dry), w, x[0x21]), dry, x[0x29])
            res.append(lim(o))
        return tuple(res)

    def stage(self, base, target, up, down):
        """s += c (target - s) on the 48-bit state at base/base+1, c = up when target is above, else down."""
        x = self.x
        b = ld(x[base]) + (x[base + 1] & 0xffffff)
        d = ld(target) - ld(x[base])
        c = up if d > 0 else down
        b = mac(b, lim(d), c)
        x[base], x[base + 1] = hi(b), b & 0xffffff
        return x[base]


def render(left, right, knob_rows, frames=16, split=0, pwords=None):
    """dsp_host's schedule in the model: blocks of `frames`, a knob row per block (block -> knob values from
    then on), and a split call first when split > 0. pwords: slot -> low 16 bits added to that knob word."""
    m = Model()
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    pw = pwords or {}
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        values = list(cur) + [0] * (12 - len(cur))
        words = [(v << 16) | pw.get(slot, 0) for slot, v in enumerate(values[:6])]
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            for l, r in m.call(part, words):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
