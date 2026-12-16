"""Beatbetterer's fixed-point reference, imported by verify.py.

Model is engine.asm instruction by instruction on 24-bit words and a 56-bit
DSP accumulator, so dsp_host's render must match it to the bit. It is original:
a three-band, one-pole split, peak envelopes, smoothed per-band gains, a master
gain and a full-scale dry/wet blend. MODE only selects constants for that one
process. No Image-Line, Maximus or Soundgoodizer code, presets, tables or
names are used.
"""
import math

FS = 44100.0
Q = 1 << 23

PORTED = True
KNOBS = ("AMT", None, None, None, None, None, "MODE")
DEFAULTS = (0, 0, 0, 0, 0, 0, 0)
DEAREST = (127, 0, 0, 0, 0, 0, 0)
MODE_NAMES = ("PUNCH", "GLOSS", "SMOOT", "TIGHT")

K1 = 0x047a9f       # 250 Hz, Q1.23
K2 = 0x265b44       # 2.5 kHz, Q1.23
ENV_SHIFT = 8       # 255/256 peak leak
GLIDE_SHIFT = 6     # gain moves 1/64 of the way each sample
GMIN, GMAX = 0x200000, 0x600000   # Q2.22: 0.5 and 1.5

# X:(r7+$nn) words engine.asm writes per mode: weights Q1.23, targets Q1.23,
# gain baselines Q2.22. FORMULAS gives the real values they round.
WL, WM, WH = 0x42, 0x43, 0x44
G0L, G0M, G0H = 0x45, 0x46, 0x47
TL, TM, TH = 0x48, 0x49, 0x4a
WMASTER, GMASTER, TMASTER = 0x4b, 0x4c, 0x4d
AMT = 0x4e
KL, KM, KH, KMASTER = 0x50, 0x51, 0x52, 0x53

MODES = {
    0: {WL: 0x2e147b, WM: 0x1c28f6, WH: 0x0f5c29,
        G0L: 0x433333, G0M: 0x400000, G0H: 0x3c28f6,
        TL: 0x200000, TM: 0x200000, TH: 0x200000,
        WMASTER: 0x147ae1, GMASTER: 0x400000, TMASTER: 0x1c28f6},
    1: {WL: 0x0ccccd, WM: 0x19999a, WH: 0x35c28f,
        G0L: 0x3ccccd, G0M: 0x400000, G0H: 0x45c28f,
        TL: 0x200000, TM: 0x200000, TH: 0x200000,
        WMASTER: 0x19999a, GMASTER: 0x400000, TMASTER: 0x1c28f6},
    2: {WL: 0x19999a, WM: 0x2e147b, WH: 0x11eb85,
        G0L: 0x400000, G0M: 0x43d70a, G0H: 0x3d70a4,
        TL: 0x200000, TM: 0x200000, TH: 0x200000,
        WMASTER: 0x1eb852, GMASTER: 0x400000, TMASTER: 0x19999a},
    3: {WL: 0x266666, WM: 0x0ccccd, WH: 0x147ae1,
        G0L: 0x39999a, G0M: 0x4147ae, G0H: 0x400000,
        TL: 0x19999a, TM: 0x19999a, TH: 0x19999a,
        WMASTER: 0x2e147b, GMASTER: 0x400000, TMASTER: 0x170a3d},
}

FORMULAS = {}
for _mode, _vals in {
    0: ((0.36, 0.22, 0.12), (1.05, 1.00, 0.94), (0.25, 0.25, 0.25), 0.16, 1.00, 0.22),
    1: ((0.10, 0.20, 0.42), (0.95, 1.00, 1.09), (0.25, 0.25, 0.25), 0.20, 1.00, 0.22),
    2: ((0.20, 0.36, 0.14), (1.00, 1.06, 0.96), (0.25, 0.25, 0.25), 0.24, 1.00, 0.20),
    3: ((0.30, 0.10, 0.16), (0.90, 1.02, 1.00), (0.20, 0.20, 0.20), 0.36, 1.00, 0.18),
}.items():
    _w, _g, _t, _wm, _gm, _tm = _vals
    for _off, _v, _bits in ((WL, _w[0], 23), (WM, _w[1], 23), (WH, _w[2], 23),
                            (G0L, _g[0], 22), (G0M, _g[1], 22), (G0H, _g[2], 22),
                            (TL, _t[0], 23), (TM, _t[1], 23), (TH, _t[2], 23),
                            (WMASTER, _wm, 23), (GMASTER, _gm, 22), (TMASTER, _tm, 23)):
        FORMULAS[(_mode, _off)] = _v
FORMULAS[("k1", K1)] = 1 - math.exp(-2 * math.pi * 250 / FS)
FORMULAS[("k2", K2)] = 1 - math.exp(-2 * math.pi * 2500 / FS)

MASK56 = (1 << 56) - 1
MASK48 = (1 << 48) - 1


def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= MASK56
    return a - (1 << 56) if a >> 55 else a


def w48(a):
    a &= MASK48
    return a - (1 << 48) if a >> 47 else a


def a1(a):
    """The high word of an accumulator, as `move a,x:(...)` stores it."""
    return s24(a >> 24)


def ld(x):
    """A 24-bit word loaded into an accumulator's high word."""
    return s24(x) << 24


def lim(a):
    """`move a,x0` / `move a,x:(...)`: the store's limiter."""
    return max(-0x800000, min(0x7fffff, a >> 24))


def mpy(x, y):
    """`mpy x0,y1`: the signed fractional product. Its high word is x*y, Q1.23."""
    return w56(2 * s24(x) * s24(y))


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


class Model:
    """One instance of engine.asm. call(frames, words) runs one proc on [(left, right)] with the twelve knob
    words (value << 16, plus any fraction bits an LFO leaves) and returns [(left, right)]."""

    def __init__(self):
        self.x = [0] * 0x54

    def mode(self, word):
        sel = {0x010000: 1, 0x020000: 2, 0x030000: 3}.get(word, 0)
        for off, value in MODES[sel].items():
            self.x[off] = s24(value)
        return sel

    def seed(self):
        x = self.x
        for channel in (0, 0x20):
            for gain, base, target, k in ((8, G0L, TL, KL), (9, G0M, TM, KM),
                                          (0xa, G0H, TH, KH), (0xb, GMASTER, TMASTER, KMASTER)):
                a = w56(ld(x[base]) + mpy(x[target], x[k]))
                x[channel + gain] = max(GMIN, min(GMAX, lim(a)))

    def onepole(self, base, x_in, k):
        x = self.x
        state = w48(ld(x[base]) + (x[base + 1] & 0xffffff))
        error = lim(ld(x_in) - ld(x[base]))
        state = w48(mac(state, error, k))
        x[base] = a1(state)
        x[base + 1] = state & 0xffffff
        return x[base]

    def envelope(self, index, value):
        x = self.x
        decayed = lim(ld(x[index]) >> ENV_SHIFT)
        x[index] = decayed
        magnitude = abs(s24(value)) & 0x7fffff
        x[index] = max(decayed, magnitude)
        return x[index]

    def gain(self, base, g0, target, env, k):
        x = self.x
        a = w56(ld(x[g0]) + mpy(s24(x[target]) - s24(env), x[k]))
        if a < (GMIN << 24):
            a = GMIN << 24
        elif a > (GMAX << 24):
            a = GMAX << 24
        old = x[base]
        a = w56(a - ld(old))
        a = a >> GLIDE_SHIFT
        x[base] = lim(w56(a + ld(old)))
        return x[base]

    def channel(self, base, dry):
        x = self.x
        dry = s24(dry)
        x[base + 0xc] = dry
        lp1 = self.onepole(base + 0, dry, K1)
        lp2 = self.onepole(base + 2, dry, K2)
        low = lp1
        mid = s24(lp2 - lp1)
        high = s24(dry - lp2)
        x[base + 0xd], x[base + 0xe], x[base + 0xf] = low, mid, high

        self.envelope(base + 4, low)
        self.envelope(base + 5, mid)
        self.envelope(base + 6, high)
        self.envelope(base + 7, dry)

        gl = self.gain(base + 8, G0L, TL, x[base + 4], KL)
        gm = self.gain(base + 9, G0M, TM, x[base + 5], KM)
        gh = self.gain(base + 0xa, G0H, TH, x[base + 6], KH)
        gmaster = self.gain(base + 0xb, GMASTER, TMASTER, x[base + 7], KMASTER)

        b = mpy(low, gl)
        b = mac(b, mid, gm)
        b = mac(b, high, gh)
        wet = lim(w56(b << 1))
        wet = lim(w56(mpy(wet, gmaster) << 1))

        difference = s24(wet - dry)
        a = w56(mpy(difference, x[AMT]) + ld(dry))
        return lim(a)

    def call(self, frames, words):
        x = self.x
        x[0x40] = words[6] & 0xff0000
        self.mode(x[0x40])
        amount = words[0] & 0x7f0000
        x[AMT] = amount

        # AMT 0 takes the engine's exact-passthrough branch: no state is read
        # or written beyond the MODE and AMT words above.
        if amount == 0:
            return list(frames)

        for off, w in ((KL, WL), (KM, WM), (KH, WH), (KMASTER, WMASTER)):
            x[off] = a1(mpy(amount, x[w]) >> 1)
        if x[0x41] == 0:
            self.seed()
            x[0x41] = 1

        out = []
        for left, right in frames:
            out.append((self.channel(0, left), self.channel(0x20, right)))
        return out


def render(left, right, knob_rows, frames=16, split=0, pwords=None):
    """dsp_host's schedule in the model: blocks of `frames`, a knob row per block (block -> values from
    then on), and a split call first when split > 0. pwords: slot -> low 16 bits added to that knob word."""
    m = Model()
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    pw = pwords or {}
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        values = list(cur) + [0] * (12 - len(cur))
        words = [(v << 16) | (pw.get(slot, 0) & 0xffff) for slot, v in enumerate(values)]
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            for l, r in m.call(part, words):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
