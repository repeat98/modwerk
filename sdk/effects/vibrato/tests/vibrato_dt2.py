"""VIBRATO for the Digitakt II: the float reference of the C port (src/fx_vibrato.c).

SPDX-License-Identifier: MIT. VIBRATO's design and the Octatrack float reference it follows
(sdk/octatrack/modules/vibrato/vibrato_ref.py) are Bryan T's, under octabam's MIT License,
Copyright (c) 2026 Sam Banks. This model is that reference carried to the Digitakt II.

What it keeps from vibrato_ref.py, by meaning:
  * every shape is a pitch trajectory and the delay its integral, scaled by the swing
    H = dev * per * FAC[shape], dev = tanh(cents ln2 / 1200), per = samples a cycle, capped at LIM;
  * the knob laws: SPD 0.25 * 2^(3k/64) Hz, DEP 100 (k/127)^2 cents, read from 33-entry tables at
    k = 0, 4, .. 128 and interpolated (an LFO's fraction moves them), WID k/256 of a cycle (RND: k/128
    decorrelation), MIX k/128 with 127 = 1, SLEW a one-pole of k/512 of a cycle on the knot's offset;
  * the structure: a knot every 16 samples, the tap walked to it in a straight line (a 16th of the way a
    sample), the walk limited to max(1.5 dev, 0.006) a sample; SPD's and DEP's two glides a knob; the
    SHP duck (wet to dry, switch at dry, back); MIX's run in a straight line a block, snapped within 128/2^23;
    the line read toward the older neighbour, then the sample written; RND's 24-bit LFSR (mask 0xE10000,
    16 steps a draw), one draw pair each half cycle.

What changes at 48 kHz (block 16 samples = 0.333 ms instead of 0.363 ms):
  * frequencies stay in Hz (INC and PER tables made at FS), the delay cap LIM and the clamp DMAX stay in
    milliseconds (500 and 1,016 samples at 44.1 kHz: 544.2 and 1,105.9 at 48 kHz), so the line is 1,112;
  * per-block time constants keep their time: glide 1 - (31/32)^(44100/FS) a block (11.6 ms),
    MIX 1 - (7/8)^(44100/FS) a block (2.9 ms), the duck's step 0x80000 * 44100/FS (5.8 ms to dry);
  * DMIN stays 2 samples (it only keeps the tap off the sample being written); dimensionless rates (the
    walk's limit, the SLEW coefficient per cycle, RND's slope per cycle) are unchanged;
  * float, not Q23: the duck reaches exactly 0 and 2^23 (so MIX 127 is exactly wet, which the Q23 run
    misses by one LSB), out = m * wet + (1 - m) * dry, and a SLEW offset within 2^-20 sample of its target
    snaps onto it (no endless decay towards the subnormals).

This model computes in Python floats (double) from the same float32 constants as the C port; the C port
computes in float32 with polynomial sines. FS = 44100 builds the Octatrack's timing for the comparison with
vibrato_ref.py.
"""
import math
import struct

FRAMES = 32
BLOCK = 16
LINE = 1112
DMIN = 2.0
DUCK_FULL = 0x800000
SLOPE_FLOOR_Q23 = 0x00C49C          # vibrato_ref.SLOPE_FLOOR: 0.006 a sample, 10.4 cents
MIX_SNAP_Q23 = 128
SLEW_SNAP = 2.0 ** -20              # a SLEW offset this close to its target is on it
SEED = 0x5EED01                     # vibrato_ref.SEEDS["A"]
LFSR_MASK = 0xE10000
LFSR_STEPS = 16
WORD_MAX = (127 << 8) | 255
DEFAULTS = (80, 48, 0, 0, 0, 127, 0, 0, 0, 0, 0, 0)   # slot values; slot 4 and 7..11 unused
SHAPES = ("SINE", "TRI", "SQR", "RND")


def f32(v):
    return struct.unpack("<f", struct.pack("<f", v))[0]


def spd_hz(k):
    return 0.25 * 2.0 ** (3.0 * k / 64.0)


def dep_cents(k):
    return 100.0 * (k / 127.0) ** 2


def dev_of(c):
    return math.tanh(c * math.log(2.0) / 1200.0)


class Consts:
    """Every constant the C port uses at a sample rate, rounded to float32 as the C header holds them."""

    def __init__(self, fs=48000):
        self.fs = fs
        r = 44100.0 / fs                    # a block's duration, against the Octatrack's
        ks = [4 * i for i in range(33)]
        self.INC = [f32(spd_hz(k) / fs * 2.0 ** 32) for k in ks]   # 2^-32 cycles a sample
        self.PER = [f32(fs / spd_hz(k)) for k in ks]               # samples a cycle
        self.DEV = [f32(dev_of(dep_cents(k))) for k in ks]         # the delay's slope at full pitch
        self.FAC = [f32(1 / (2 * math.pi)), f32(1 / 8), f32(1 / 4), f32(1 / 4)]
        self.LIM = f32(500.0 * fs / 44100.0)
        self.DMAX = f32(1016.0 * fs / 44100.0)
        if fs == 44100:
            self.GLIDE = f32(1 / 32)
            self.MIXF = f32(1 / 128)        # a sample: 1/8 a 16-sample block
            self.DUCK = 0x80000
        else:
            self.GLIDE = f32(1 - (31 / 32) ** r)
            self.MIXF = f32((1 - (7 / 8) ** r) / BLOCK)
            self.DUCK = int(round(0x80000 * r))
        self.SLOPE_FLOOR = f32(SLOPE_FLOOR_Q23 / 2.0 ** 23)
        self.MIX_SNAP = f32(MIX_SNAP_Q23 / 2.0 ** 23)
        assert 2 * self.LIM + DMIN < self.DMAX and self.DMAX + 2 < LINE


def tab(t, k):
    """the 33-entry tables' read: entry k/4, interpolated by the rest (k in knob units, LFO fraction too)"""
    q = k * 0.25
    i = int(q)
    if i > 31:
        i = 31
    return t[i] + (q - i) * (t[i + 1] - t[i])


def shape_f(shape, ph):
    """a periodic shape's normalised delay offset at phase ph (2^32 a cycle)"""
    phi = ph / 2.0 ** 32
    if shape == 0:
        return math.sin(2 * math.pi * phi)
    if shape == 1:
        u = (2 * phi) % 1.0
        g = 4 * u * (1 - u)
        return g if phi < 0.5 else -g
    v = ((ph + 0x40000000) & 0xFFFFFFFF) / 2.0 ** 32
    return 1 - 4 * abs(v - 0.5)


def clampw(w):
    return 0 if w < 0 else WORD_MAX if w > WORD_MAX else int(w)


class Vibrato:
    def __init__(self, fs=48000, seed=SEED):
        self.c = Consts(fs)
        self.word = [v << 8 for v in DEFAULTS]
        self.gs = [0.0, 0.0]
        self.gd = [0.0, 0.0]
        self.phase = 0
        self.noise = seed & 0xFFFFFF
        self.running = 0
        self.ei = DUCK_FULL                 # fully ducked at init: the wet fades in
        self.primed = False
        self.w = 0
        self.off = [0.0, 0.0]
        self.d = [0.0, 0.0]
        self.slope = [0.0, 0.0]
        self.x = [0.0, 0.0]
        self.u = [0.0, 0.0]
        self.mi = 0.0
        self.mstep = 0.0
        self.line = [[0.0] * LINE, [0.0] * LINE]
        self.H = 0.0
        self.trace = []                     # per knot: (H, knot L, knot R, mi, ei, running)

    def set_word(self, i, w):
        if 0 <= i < 12:
            self.word[i] = clampw(w)

    def set(self, i, v):
        self.set_word(i, (0 if v < 0 else 127 if v > 127 else v) << 8)

    def _glide(self, st, t):
        c = self.c
        for i in range(2):
            v = st[i] if self.primed else t
            e = t - v
            v = t if abs(e) < 1 / 256 else v + e * c.GLIDE
            st[i] = t = v
        return t

    def _draw(self):
        s = self.noise
        for _ in range(LFSR_STEPS):
            s = (s >> 1) ^ (LFSR_MASK if s & 1 else 0)
        self.noise = s
        return (s - (1 << 24) if s & 0x800000 else s) / 2.0 ** 23

    def block(self):
        c, k = self.c, self.word
        spd = self._glide(self.gs, k[0] / 256)
        dep = self._glide(self.gd, k[1] / 256)
        inc = int(tab(c.INC, spd))
        dphi_u = (inc * BLOCK) & 0xFFFFFFFF
        dphi = dphi_u / 2.0 ** 32
        per = tab(c.PER, spd)
        dev = tab(c.DEV, dep)
        # the duck
        want = k[6] >> 13
        if want != self.running:
            if self.ei >= DUCK_FULL and self.mi == 0.0:
                self.running = want
                self.primed = False         # the knots snap on the switch block
            else:
                self.ei = min(DUCK_FULL, self.ei + c.DUCK)
        else:
            self.ei = max(0, self.ei - c.DUCK)
        shape = self.running
        H = min(c.LIM, dev * per * c.FAC[shape])
        self.H = H
        smax = max(1.5 * dev, c.SLOPE_FLOOR)
        p0 = self.phase
        p1 = (p0 + dphi_u) & 0xFFFFFFFF
        self.phase = p1
        raw = [0.0, 0.0]
        if shape == 3:
            if (p0 ^ p1) & 0x80000000:      # a half cycle began in this block
                n1 = self._draw()
                n2 = self._draw()
                wd = k[3] / 32768
                n = (n1, n1 + wd * (n2 - n1))
                for ch in (0, 1):
                    self.u[ch] = self.x[ch] * 0.5 + n[ch] * 0.5
            for ch in (0, 1):
                self.x[ch] = max(-1.0, min(1.0, self.x[ch] - 4 * self.u[ch] * dphi))
                raw[ch] = H * self.x[ch]
        else:
            wid_u = k[3] << 16
            for ch in (0, 1):
                raw[ch] = H * shape_f(shape, (p1 + ch * wid_u) & 0xFFFFFFFF)
        # SLEW: c = dphi / q, q = SLEW/512 of a cycle
        ks = k[2] / 256
        cs = 1.0 if ks * (1 / 512) <= dphi else min(1.0, dphi * 512 / ks)
        knot = [0.0, 0.0]
        for ch in (0, 1):
            e = raw[ch] - self.off[ch]
            self.off[ch] = raw[ch] if (not self.primed or abs(e) < SLEW_SNAP) else self.off[ch] + cs * e
            knot[ch] = min(c.DMAX, max(DMIN, DMIN + H + self.off[ch]))
            if not self.primed:
                self.d[ch] = knot[ch]
            self.d[ch] = min(c.DMAX, max(DMIN, self.d[ch]))   # never active; the C port keeps it as a guard
            self.slope[ch] = max(-smax, min(smax, (knot[ch] - self.d[ch]) * (1 / BLOCK)))
        # MIX
        mw = 1.0 if k[5] >= 127 << 8 else k[5] / 32768
        meff = mw * ((DUCK_FULL - self.ei) / 2.0 ** 23)
        e = meff - self.mi
        if abs(e) < c.MIX_SNAP:
            self.mi, self.mstep = meff, 0.0
        else:
            self.mstep = e * c.MIXF
        self.primed = True
        self.trace.append((H, knot[0], knot[1], self.mi, self.ei, self.running))

    def samples(self, L, R, n0, n1, outL, outR):
        line0, line1 = self.line
        for n in range(n0, n1):
            self.w += 1
            if self.w == LINE:
                self.w = 0
            self.mi += self.mstep
            m = self.mi
            for ch, x, line, out in ((0, L[n], line0, outL), (1, R[n], line1, outR)):
                d = self.d[ch] + self.slope[ch]
                self.d[ch] = d
                i = int(d)
                f = d - i
                t0 = line[(self.w - i) % LINE]
                t1 = line[(self.w - i - 1) % LINE]
                tap = t0 + f * (t1 - t0)
                line[self.w] = x
                out.append(m * tap + (1 - m) * x)

    def call(self, L, R, n0, outL, outR, params=None):
        """one 32-frame call from frame n0; params: a row of 12 words (value << 8 | fraction) or None"""
        if params is not None:
            for i in range(12):
                self.set_word(i, params[i])
        for h in range(0, FRAMES, BLOCK):
            self.block()
            self.samples(L, R, n0 + h, n0 + h + BLOCK, outL, outR)

    def run(self, L, R, rows=None):
        """whole signals, a multiple of 32 frames; rows: a params row per call (or None to keep the words)"""
        outL, outR = [], []
        for b in range(len(L) // FRAMES):
            self.call(L, R, b * FRAMES, outL, outR, rows[b] if rows else None)
        return outL, outR


def words(**kw):
    """a params row from slot values by name, e.g. words(SPD=127, SHP=96); fractions as floats"""
    names = {"SPD": 0, "DEP": 1, "SLEW": 2, "WID": 3, "MIX": 5, "SHP": 6}
    r = [v << 8 for v in DEFAULTS]
    for n, v in kw.items():
        r[names[n]] = int(round(v * 256))
    return r
