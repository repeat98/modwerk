"""Fuzzbox's reference, imported by verify.py and test_reference.py.

Model is engine.asm's arithmetic step by step, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). Its state indices are its own; engine.asm's header lists the engine's. MODES holds every mode constant engine.asm loads, and FORMULAS says where
each one comes from, so test_reference.py can hold the hex to the design without any tools.

The design is original: four voicings of one fuzz (SUST, VINT, CLIP, OCTV), each a standard circuit technique
(cascaded soft clipping with a scooped tone blend; a biased single stage; a band-limited high-gain stage into a
hard knee; a full-wave rectifier ahead of a single stage, for the octave up), built from one-pole filters and the
cubic c + W (c - c^3). 0.2.0 adds a level that follows the track, SUST's band-limit narrowing with DIST, and SPUT,
a dead zone ahead of the gain that breaks decays up. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

# The knobs in manifest.py's slot order (slot 6 is MODE on page 2), their defaults and the dearest setting.
# SPUT is slot 8 (setup knob C), not 7: 0.1.0 left slot 7 to its donor, whose default there is 64, so every Part saved
# with 0.1.0 holds 64 in slot 7; slot 8's donor default is 0, so old Parts open with SPUT off.
KNOBS = ("DIST", "TONE", "VOL", "MIX", None, None, "MODE", None, "SPUT")
SLOTS = (0, 1, 2, 3, 6, 8)
DEFAULTS = (64, 64, 64, 127, 0, 0, 0, 0, 0)
DEAREST = (127, 127, 127, 127, 0, 0, 0, 0, 127)
MODE_NAMES = ("SUST", "VINT", "CLIP", "OCTV")

KD = 0x002ea7       # the DC blocker, 10 Hz
VOL_TOP = 0x71eb85  # VOL = 0.89 (knob/128)^4 x the follower's makeup: 64 is about the dry level
# The level follower: the louder input's peak each call; it rises 1/32 of the way a call and falls 1/2048
# (about 0.75 s), so it follows the track, not each note's decay. The makeup m16 = env x LK x 2, floored at
# 1/16 (0.1.0's level, for quiet tracks), tops out at 1; the wet signal is then x64 (0.1.0: x4).
ATK, REL = 5, 11
M_FLOOR = 0x080000
TK = 0x133333       # SPUT: the dead zone T = (knob/128)^2 x env x 0.15, so it bites at any track level
KO = 0x00ba37       # OCTV's rectifier high-pass, 40 Hz, an immediate in fz_oct

# Mode constants, as engine.asm's fzmode stores them (offset -> word).
HPK, W, BIAS, SB, LK, C0, C1, B0, B1, P0, P1, P2 = (0x31, 0x32, 0x33, 0x34, 0x35, 0x38, 0x39, 0x3a, 0x3b, 0x3c, 0x3d,
                                                     0x3e)
MODES = {
    0: {HPK: 0x01a17f, W: 0x400000, BIAS: 0,
        C0: 0x030000, C1: 0x390000, P0: 0x0c265f, P1: 0, P2: 0},          # B0, B1 below (0.2.0)
    1: {HPK: 0x01735f, W: 0x400000, BIAS: 0x333333,
        C0: 0x020000, C1: 0x1e0000, B0: 0x413817, B1: 0, P0: 0x13952f, P1: 0x2ac83e, P2: 0x244f28},
    2: {HPK: 0x0639f4, W: 0x066666, BIAS: 0,
        C0: 0x030000, C1: 0x390000, B0: 0x6e9599, B1: 0xb7c5ab, P0: 0x09c31b, P1: 0x20011d, P2: 0x4906c5},
    3: {W: 0x400000, BIAS: 0, C0: 0x020000, C1: 0x1e0000, B1: 0,
        P0: 0x13952f, P1: 0x2ac83e, P2: 0x244f28},                       # HPK, B0 below (0.2.0)
}
SUST_G2 = 0x050000  # SUST's stage 2: x20 (10/256 x 256 on stage 1's unhalved output), an immediate in fz_sust
SUST_KH = 0x1a1798  # SUST's tone high-pass, 1.6 kHz, an immediate in fz_sust


def onepole(hz):
    """A one-pole's coefficient at 44.1 kHz."""
    return 1 - math.exp(-2 * math.pi * hz / FS)


def tone_fit(f0, f1, n=200):
    """Least-squares quadratic in t of onepole(f0 (f1/f0)^t), t in [0, 1]: KT's P0, P1, P2."""
    ts = [i / n for i in range(n + 1)]
    ys = [onepole(f0 * (f1 / f0) ** t) for t in ts]
    m = [[sum(t ** (i + j) for t in ts) for j in range(3)] + [sum(y * t ** i for t, y in zip(ts, ys))]
         for i in range(3)]
    for c in range(3):
        p = max(range(c, 3), key=lambda r: abs(m[r][c]))
        m[c], m[p] = m[p], m[c]
        for r in range(3):
            if r != c:
                f = m[r][c] / m[c][c]
                m[r] = [a - f * b for a, b in zip(m[r], m[c])]
    return [m[i][3] / m[i][i] for i in range(3)]


# Where each constant comes from: (mode, offset) -> the real value it rounds.
_vt, _ct = tone_fit(1200, 10000), tone_fit(600, 14000)
FORMULAS = {
    (0, HPK): onepole(90), (0, W): 0.5,
    (0, C0): 6 / 256, (0, C1): 114 / 256, (0, B0): onepole(7000), (0, P0): onepole(700),
    (1, HPK): onepole(80), (1, W): 0.5, (1, BIAS): 0.4, (1, C0): 4 / 256, (1, C1): 60 / 256,
    (1, B0): onepole(5000), (1, P0): _vt[0], (1, P1): _vt[1], (1, P2): _vt[2],
    (2, HPK): onepole(350), (2, W): 0.05, (2, C0): 6 / 256, (2, C1): 114 / 256, (2, B0): onepole(14000),
    (2, B1): onepole(2500) - onepole(14000), (2, P0): _ct[0], (2, P1): _ct[1], (2, P2): _ct[2],
}
# 0.2.0: SUST's band-limit narrows from 9 kHz to 3.5 kHz as DIST rises (it was a fixed 7 kHz); OCTV's
# low cut 120 Hz and band-limit 6 kHz; each mode's follower gain LK.
FORMULAS.update({(0, B0): onepole(9000), (0, B1): onepole(3500) - onepole(9000),
                 (3, HPK): onepole(120), (3, B0): onepole(6000)})
LK_VALUES = {0: 0.86, 1: 0.42, 2: 0.43, 3: 0.45}     # each mode near the dry level at VOL 64 (110 Hz, -14 to -1 dBFS)
for _m, _v in LK_VALUES.items():
    FORMULAS[(_m, LK)] = _v
for (_m, _off), _v in list(FORMULAS.items()):
    if _off not in MODES[_m]:
        MODES[_m][_off] = round(_v * Q) & 0xffffff
KD_FORMULA = onepole(10)
SUST_FORMULAS = {SUST_G2: 10 / 256, SUST_KH: onepole(1600), VOL_TOP: 0.89, TK: 0.15, KO: onepole(40)}


# ---- the fixed-point model -------------------------------------------------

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


def curve(a, w):
    """The clamp and the cubic, from an accumulator: c + W (c - c^3), c = the limited value of a."""
    c = lim(a)
    b = mpy(c, c)
    b = mpy(c, lim(b))
    t = lim(ld(c) - b)
    return ld(c) + mpy(w, t)


class Model:
    """One instance of engine.asm. call(frames, pblock) runs one proc on [(left, right)] with the parameter
    block (offset -> word: page 1 at 0-5, page 2 at $c-$e) and returns [(left, right)]."""

    def __init__(self):
        self.x = [0] * 0x50   # X:(r7+$00..$4f), as init leaves it

    def mode(self):
        x = self.x
        x[0x2f] = x[0x40]
        a = ld(x[0x40])
        sel = 0 if a == 0 else 1 if a == ld(0x010000) else 2 if a == ld(0x020000) else 3
        for off, word in MODES[sel].items():
            x[off] = s24(word)
        x[SB] = lim(curve(ld(x[BIAS]), x[W]))
        x[0x36] = 0 if sel == 0 else 2 if sel == 3 else 1                # the channel routine
        x[0x0c] = x[0x0d] = x[0x1c] = x[0x1d] = 0                         # OCTV's high-pass starts clean

    def call(self, frames, p):
        x = self.x
        x[0x40] = s24(p[0xc] & 0xff0000)
        if x[0x2e] == 0:
            self.mode()
            x[0x2c] = 0
        elif ld(x[0x40]) != ld(x[0x2f]):
            if x[0x29] != 0:
                x[0x2c] = 1
            else:
                self.mode()
                x[0x2c] = 0
        else:
            x[0x2c] = 0
        d = p[0] & 0x7fffff
        x[0x20] = lim(mpy(d, x[C1]) + ld(x[C0]))
        x[0x22] = lim(mpy(d, x[B1]) + ld(x[B0]))
        t = p[1] & 0x7fffff
        a = mpy(t, x[P1]) + ld(x[P0])
        a = mac(a, lim(mpy(t, t)), x[P2])
        x[0x24] = lim(a)
        x[0x26] = t
        # the level follower and its makeup; SPUT's dead zone
        pk, env = x[0x42], x[0x43]
        x[0x42] = 0
        diff = ld(pk) - ld(env)
        env = hi((diff >> (ATK if pk > env else REL)) + ld(env))
        x[0x43] = env
        mk = lim(mpy(env, x[LK]) << 1)
        mk = M_FLOOR if mk < M_FLOOR else mk
        s = p[0xd] & 0x7f0000                                             # slot 8, bits 16-23 of $d
        tz = lim(mpy(lim(mpy(s, s)), lim(mpy(env, TK))))
        x[0x41], x[0x46] = tz, s24(-tz)
        v = p[2] & 0x7fffff
        v2 = lim(mpy(v, v))
        x[0x28] = 0 if x[0x2c] else lim(mpy(lim(mpy(lim(mpy(v2, v2)), VOL_TOP)), mk))
        m = p[3] & 0x7fffff
        x[0x2a] = 0x7fffff if m >= 0x7f0000 else m
        if x[0x2e] == 0:
            for i in range(6):
                x[0x21 + 2 * i] = x[0x20 + 2 * i]
            x[0x2e] = 1
        for i in range(6):
            tg, rn = 0x20 + 2 * i, 0x21 + 2 * i
            if abs(ld(x[tg]) - ld(x[rn])) < ld(64):
                x[rn] = x[tg]
        out = []
        kind = x[0x36]
        for left, right in frames:
            for i in range(6):
                tg, rn = 0x20 + 2 * i, 0x21 + 2 * i
                x[rn] = hi(((ld(x[tg]) - ld(x[rn])) >> 6) + ld(x[rn]))
            x[0x47] = lim(ld(0x7fffff) - ld(x[0x2b]))
            out.append((lim(self.channel(0x00, left, kind)), lim(self.channel(0x10, right, kind))))
        return out

    def onepole(self, base, inp, k):
        """s += k (inp - s) on the 48-bit state at base/base+1; returns the new high word."""
        x = self.x
        b = ld(x[base]) + (x[base + 1] & 0xffffff)
        b = mac(b, lim(ld(inp) - ld(x[base])), k)
        x[base], x[base + 1] = hi(b), b & 0xffffff
        return x[base]

    def onepole24(self, base, inp, k):
        """0.2.1: the band-limit and the tone filters keep a 24-bit state (the high word; the low bits of each
        step are dropped): s += k (inp - s); returns the new s."""
        x = self.x
        x[base] = hi(mac(ld(x[base]), lim(ld(inp) - ld(x[base])), k))
        return x[base]

    def channel(self, base, sample, kind):
        """fz_sust (kind 0), fz_one (1: VINT, CLIP) or fz_oct (2: OCTV)."""
        x = self.x
        x[base + 0xa] = sample
        x[0x42] = max(x[0x42], lim(abs(ld(sample))))
        h = hi(ld(sample) >> 1)
        hp = lim(ld(h) - ld(self.onepole(base + 0, h, x[HPK])))
        lp = self.onepole24(base + 2, hp, x[0x23])
        c = min(lp, x[0x41]) if lp > x[0x41] else lp                     # SPUT: lp less its clamp to +-T
        c = x[0x46] if c < x[0x46] else c
        lp = lim(ld(lp) - ld(c))
        if kind == 2:                                                     # OCTV: rectified, its mean taken off
            r = lim(abs(ld(lp)))
            lp = lim(ld(r) - ld(self.onepole(base + 0xc, r, KO)))
        if kind == 0:
            s = lim(curve(w56(mpy(lp, x[0x21]) << 9), x[W]))                   # 0.2.1: not halved, so
            q = lim(curve(w56(mpy(s, SUST_G2) << 8), x[W]) >> 2)                 # x 2^8, not 2^9
            tl = self.onepole24(base + 4, q, x[0x25])
            th = self.onepole24(base + 6, q, SUST_KH)
            a = ld(q) - ld(th) - ld(tl)
            t = lim(mpy(lim(a), x[0x27]) + ld(tl))
        else:
            a = curve(w56(mpy(lp, x[0x21]) << 9) + ld(x[BIAS]), x[W])
            q = lim((a - ld(x[SB])) >> 2)
            t = self.onepole24(base + 4, q, x[0x25])
        v = lim(w56(mpy(t, x[0x29]) << 6))                               # VOL, x64, limited; then the DC blocker
        wet = lim(ld(v) - ld(self.onepole(base + 8, v, KD)))
        return mac(mpy(wet, x[0x2b]), x[base + 0xa], x[0x47])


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
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            for l, r in m.call(part, p):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
