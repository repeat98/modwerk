"""TUNED COMB for the Digitakt II: the float reference model (48 kHz, blocks of 32 stereo frames).

This is the DT2 port's specification. It is the Octatrack module's definition
(sdk/octatrack/modules/tuned-comb: comb.dsp and tuned_comb_ref.py, by Bryan T,
MIT) with every law kept in hertz and seconds and carried to 48 kHz, written
with exact math (float64, the math module). The C port (src/fx_tuned_comb.c)
computes the same in float32 with its own polynomial approximations; the host
test compares the two (test/host_test.py).

A feedback comb with a one-pole lowpass in its loop, per sample and channel:

    v = herm(line, d)           a 4-point Hermite read d samples back
    y += b (v - y)              the loop's lowpass (b = 1 - a)
    hp = x - dc; dc += C_DC hp  the input's DC blocker (6.86 Hz), outside the loop
    s = sat(hp + g y)           written into the line (|s| <= 1)
    out = x + m (s - x)         MIX

The loop length L is solved, whenever PTCH, FINE, LP or FB moves, so that the
loop's pole sits at the sounding fundamental z = r e^{jw}:

    z^L (1 - a/z) = g (1 - a)

w = 2 pi f0 / FS for FB > 64, half that for FB < 64 (stock's octave down).
With rho = a / r, psi = arg(1 - rho e^{-jw}) in cycles and k = 1 or 2:

    L = P (1 - k psi),  P = FS / f0
    log2 r = (log2(|g| b) - log2|1 - rho e^{-jw}|) / L

iterated with the Octatrack's damping (RELAX). FB is a decay time
T60 = 0.05 s x 600^(|FB - 64| / 63); g is the gain a pass that gives it with LP
open, less the Hermite read's loss a pass, at most 0.998. With LP open (b = 1)
L has a closed form; with LP closed it iterates:

  * a change of PTCH's note or the FINE, LP or FB words: CHANGE_STEPS steps,
    from the last block's lr when the move is small (the Octatrack's measure:
    notes + FINE/8 + LP/4 + FB/4 at most one step) and the last solve iterated
    with the same polarity, else from lr = 0 (r = 1, a cold start);
  * then one step a block for SETTLE blocks with the knobs held, then frozen.

The block's structure (what the C does):
  * params: 16 words, a value as stock's (the knob << 8, fraction bits under an
    LFO); slot 0 PTCH (STEPPED, 96 zones: note = value * 96 / 128), 1 FINE,
    2 LP, 3 FB, 5 MIX; 4 and 6-11 unused.
  * b and g step at the block; the read position d walks from where it is to L
    in a straight line over the block's 32 samples (the first block after init
    starts at L).
  * MIX glides as the Octatrack's: a straight line a block, MIX_Q of the way
    (the Octatrack's 1/8 a 16-sample block, carried over in time), snapped
    within 128 / 2^23. It starts at 0 after init (a fade-in, as there).
  * denormal and silence safety (DT2 only): a written sample under 2^-24 in
    magnitude is written as 0, and the lowpass and DC states are set to 0 at the
    end of a block when under 2^-24, so silence in ends in exact silence out.
"""
import math

FS = 48000.0
FRAMES = 32
FS_OT = 44100.0
OT_BLOCK = 16                    # the Octatrack unit's block

NOTES = 96
F_AS0 = 440.0 * 2 ** ((22 - 69) / 12)   # A#0, 29.135 Hz
P0 = FS / F_AS0                          # 1647.49 samples
# the lowest note is A0 (A#0 with FINE 0, a semitone down): P = 1745.45 samples
LMAX = 1746.0
LMIN = 3.0
N = 1749                         # a channel's line: i + 2 <= N - 1 for the oldest tap at L = LMAX
GUARD = 3                        # words 0..2 mirrored past the end: the four taps read ascending
STRIDE = N + GUARD

RELAX = 0.1
CHANGE_STEPS = 2
SETTLE = 10
RHO_MAX = 0x7FF000 / 2 ** 23
G_MIN = 1 / 128
G_MAX = 0x7FBE77 / 2 ** 23       # 0.998
T60_MIN, T60_SPAN = 0.05, 600.0
LOG2_SPAN = math.log2(T60_SPAN)
LR0 = 3 * math.log2(10) / (FS * T60_MIN)   # -log2 r a sample at T60_MIN

# the Octatrack's DC blocker: dc += hp / 1024 a sample at 44.1 kHz (6.86 Hz), carried to FS
C_DC = 1 - (1 - 2 ** -10) ** (FS_OT / FS)
# MIX's glide: 1/8 of the way a 16-sample block at 44.1 kHz, carried to a 32-sample block at FS
MIX_Q = 1 - (7 / 8) ** ((FRAMES / FS) / (OT_BLOCK / FS_OT))
MIX_SNAP = 128 / 2 ** 23
FLUSH = 2.0 ** -24

DEFAULTS = {0: 35, 1: 64, 2: 127, 3: 96, 5: 0}   # PTCH 35 is C3 (35 * 96 / 128 = 26)


def default_params():
    p = [0] * 16
    for i, v in DEFAULTS.items():
        p[i] = v << 8
    return p


def clampw(w):
    """a knob word to 0 .. 127 + 255/256"""
    return 0 if w < 0 else (0x7FFF if w > 0x7FFF else w)


def note_of(w):
    return (clampw(w) >> 8) * 96 >> 7


def lp_fc(k):
    return 20000.0 * 2 ** ((k - 127) / 16)


def lp_b_exact(k):
    return 1 - math.exp(-2 * math.pi * lp_fc(k) / FS)


def knob_b(k):
    """LP: 81 Hz at 0, an octave every 16 steps, open (b = 1) from 127. Between
    124 and 127 b runs in a straight line from b(124) toward 1 at 128, as the
    Octatrack's table does there (its last segment)."""
    if k >= 127:
        return 1.0
    if k <= 124:
        return lp_b_exact(k)
    b124 = lp_b_exact(124)
    return b124 + (k - 124) / 4 * (1 - b124)


def fb_sign(w):
    return 0 if w == 64 << 8 else (-1 if w < 64 << 8 else 1)


def fb_lr(w):
    """log2 of the pole's radius a sample for FB's T60"""
    d = min(1.0, abs(w - (64 << 8)) / (63 * 256))
    return -LR0 * 2 ** (-LOG2_SPAN * d)


def t60_of(w):
    d = min(1.0, abs(w - (64 << 8)) / (63 * 256))
    return T60_MIN * T60_SPAN ** d


def herm_err(D, P, kk, sn, cs):
    """the Hermite read's phase-delay error at the sounding fundamental for a read
    at D, in samples, and its magnitude |S| (the loss a pass)"""
    f = D - math.floor(D)
    wm = -0.5 * f + f * f - 0.5 * f ** 3
    w0 = 1 - 2.5 * f * f + 1.5 * f ** 3
    w1 = 0.5 * f + 2 * f * f - 1.5 * f ** 3
    w2 = -0.5 * f * f + 0.5 * f ** 3
    c2, s2 = 2 * cs * cs - 1, 2 * sn * cs
    re = wm * cs + w0 + w1 * cs + w2 * c2
    im = wm * sn - w1 * sn - w2 * s2
    tau = -math.atan2(im, re) / (2 * math.pi) * kk * P   # 1 / phis = kk P
    return tau - f, math.hypot(re, im)


def rho_of(a, lr):
    y = -lr
    if y >= 3:
        return RHO_MAX if a > 0 else 0.0
    return min(RHO_MAX, a * 2 ** y)


def clampL(L):
    return LMIN if L < LMIN else (LMAX if L > LMAX else L)


class Coeffs:
    """the block's pitch, filter and gain for the knob words"""

    def __init__(self, note, fine_w, lp_w, fb_w):
        s = note + (fine_w - (64 << 8)) / (64 << 8)
        self.P = P0 * 2 ** (-s / 12)
        self.phi0 = 2 ** (s / 12) / P0
        self.b = knob_b(lp_w / 256)
        self.a = 1 - self.b
        self.sign = fb_sign(fb_w)
        self.kk = 2 if self.sign < 0 else 1
        phis = self.phi0 / self.kk
        self.sn, self.cs = math.sin(2 * math.pi * phis), math.cos(2 * math.pi * phis)
        self.g = 0.0
        self.iterates = False
        if self.sign == 0:
            self.L = self.length(0.0)
            return
        L0 = self.P * (1 - self.kk * self.psi(self.a))
        err, _ = herm_err(L0, self.P, self.kk, self.sn, self.cs)
        _, mag = herm_err(L0 - err, self.P, self.kk, self.sn, self.cs)
        lgg = L0 * fb_lr(fb_w) - math.log2(mag)
        if lgg > math.log2(G_MAX):
            gm = G_MAX
        elif lgg <= -11:
            gm = 0.0
        else:
            gm = 2 ** lgg
        self.g = self.sign * gm
        if self.a == 0:
            self.L = clampL(L0 - err)
            return
        self.iterates = True
        self.lg = math.log2(max(gm, G_MIN) * self.b)

    def psi(self, rho):
        """arg(1 - rho e^{-jw}) in cycles"""
        return math.atan2(rho * self.sn, 1 - rho * self.cs) / (2 * math.pi)

    def length(self, lr):
        L = self.P * (1 - self.kk * self.psi(rho_of(self.a, lr)))
        return clampL(L - herm_err(L, self.P, self.kk, self.sn, self.cs)[0])

    def step(self, lr):
        rho = rho_of(self.a, lr)
        X, Y = 1 - rho * self.cs, rho * self.sn
        psi = math.atan2(Y, X) / (2 * math.pi)
        invL = self.phi0 / (1 - self.kk * psi)
        lq = 0.5 * math.log2(X * X + Y * Y)
        F = min(0.0, (self.lg - lq) * invL)
        return (F + RELAX * lr) / (1 + RELAX)


def settled(note, fine_w, lp_w, fb_w, steps=40):
    """the settled loop for held knobs: -> (L, b, g)"""
    c = Coeffs(note, fine_w, lp_w, fb_w)
    if not c.iterates:
        return c.L, c.b, c.g
    lr = 0.0
    for _ in range(steps):
        lr = c.step(lr)
    return c.length(lr), c.b, c.g


def moved(w0, w1):
    """the Octatrack's measure of a knob move, in 1/256 of a step: notes + FINE/8 + LP/4 + FB/4"""
    return (abs(w1[0] - w0[0]) << 8) + (abs(w1[1] - w0[1]) >> 3) + (abs(w1[2] - w0[2]) >> 2) + (abs(w1[3] - w0[3]) >> 2)


def mix_target(w):
    w = clampw(w)
    return 1.0 if w >= 127 << 8 else w / 32768


def sounding_f(note, fine_w, fb_w):
    s = note + (fine_w - (64 << 8)) / (64 << 8)
    return F_AS0 * 2 ** (s / 12) / (2 if fb_sign(fb_w) < 0 else 1)


class TunedComb:
    def __init__(self, params=None):
        self.init(params)

    def init(self, params=None):
        self.line = [[0.0] * STRIDE, [0.0] * STRIDE]
        self.wp = 0
        self.y = [0.0, 0.0]
        self.dc = [0.0, 0.0]
        self.words = None
        self.c = None
        self.lr = 0.0
        self.left = 0
        self.L = self.b = self.g = 0.0
        self.d = 0.0
        self.m = 0.0

    def solve(self, words):
        """the block's L, b and g (a change, a settling step or nothing)"""
        if words != self.words:
            warm = (self.c is not None and self.c.iterates and moved(self.words, words) <= 256
                    and (words[3] < 64 << 8) == (self.words[3] < 64 << 8))
            c = Coeffs(*words)
            self.c, self.words = c, words
            self.b, self.g = c.b, c.g
            if c.iterates:
                if not warm:
                    self.lr = 0.0
                for _ in range(CHANGE_STEPS):
                    self.lr = c.step(self.lr)
                self.L = c.length(self.lr)
                self.left = SETTLE
            else:
                self.L, self.lr, self.left = c.L, 0.0, 0
        elif self.left:
            self.lr = self.c.step(self.lr)
            self.L = self.c.length(self.lr)
            self.left -= 1

    def block(self, bus, params=None, force=None):
        """one block in place: bus is 64 floats, 32 left then 32 right. force: (L, b, g) to use in place of the
        solve's (a test hook: the audio path alone, on another implementation's coefficients)"""
        p = params if params is not None else default_params()
        first = self.c is None
        self.solve((note_of(p[0]), clampw(p[1]), clampw(p[2]), clampw(p[3])))
        if force is not None:
            self.L, self.b, self.g = (float(v) for v in force)
        if first:
            self.d = self.L
        slope = (self.L - self.d) / FRAMES
        mt = mix_target(p[5])
        if abs(mt - self.m) < MIX_SNAP:
            self.m, mstep = mt, 0.0
        else:
            mstep = (mt - self.m) * (MIX_Q / FRAMES)
        b, g = self.b, self.g
        d0, m, wp = self.d, self.m, self.wp
        l0, l1 = self.line
        for n in range(FRAMES):
            m += mstep
            d = d0 + slope * (n + 1)
            i = int(math.floor(d))
            f = d - i
            j = wp - i - 1
            if j < 0:
                j += N
            nw = wp + 1
            if nw == N:
                nw = 0
            for ch, ln, k in ((0, l0, n), (1, l1, FRAMES + n)):
                y2, y1, y0, ym = ln[j], ln[j + 1], ln[j + 2], ln[j + 3]
                c1 = 0.5 * (y1 - ym)
                c2 = ym - 2.5 * y0 + 2 * y1 - 0.5 * y2
                c3 = 0.5 * (y2 - ym) + 1.5 * (y0 - y1)
                v = ((c3 * f + c2) * f + c1) * f + y0
                self.y[ch] += b * (v - self.y[ch])
                x = bus[k]
                # the loop's input: a normal float under 2^64, else 0 (the C tests the exponent's bits)
                ax = abs(x)
                xs = x if (2.0 ** -126 <= ax < 2.0 ** 64) else 0.0
                hp = xs - self.dc[ch]
                self.dc[ch] += C_DC * hp
                s = hp + g * self.y[ch]
                s = 1.0 if s > 1.0 else (-1.0 if s < -1.0 else s)
                if -FLUSH < s < FLUSH:
                    s = 0.0
                ln[nw] = s
                if nw < GUARD:
                    ln[nw + N] = s
                bus[k] = x + m * (s - x)
            wp = nw
        self.wp = wp
        self.d = self.L
        self.m = m
        for ch in (0, 1):
            if -FLUSH < self.y[ch] < FLUSH:
                self.y[ch] = 0.0
            if -FLUSH < self.dc[ch] < FLUSH:
                self.dc[ch] = 0.0
        return bus


def render(left, right, params_at, comb=None):
    """left/right: equal-length lists (a multiple of FRAMES). params_at(block) -> 16 words.
    -> (out_l, out_r, [(L, b, g) a block])"""
    tc = comb or TunedComb()
    ol, orr, trace = [], [], []
    for blk in range(len(left) // FRAMES):
        bus = list(left[blk * FRAMES:(blk + 1) * FRAMES]) + list(right[blk * FRAMES:(blk + 1) * FRAMES])
        tc.block(bus, params_at(blk))
        ol += bus[:FRAMES]
        orr += bus[FRAMES:]
        trace.append((tc.L, tc.b, tc.g))
    return ol, orr, trace
