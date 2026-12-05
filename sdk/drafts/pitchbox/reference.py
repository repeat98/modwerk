"""Pitchbox's reference, imported by gen_engine.py, verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). gen_engine.py writes engine.asm from the same constants.

The design is original and standard: a delay-line pitch shifter. The track goes, at half scale, into a stereo ring
in the FX2 slot's buffer; each voice reads it with two heads half a window apart whose delay sweeps at (1 - ratio)
a sample, wrapping by the window, crossfaded by complementary triangles so the sum never steps. A second voice at
its own interval makes it a harmonizer. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

# The knobs in slot order. PTCH and INTV are stepped -12..+12 semitones (index 0-24); MODE is slot 6.
KNOBS = ("PTCH", "FINE", "INTV", "VOC2", "FDBK", "MIX", "MODE", "TONE", "WIDE", "GLID", "DTUN")
DEFAULTS = (24, 64, 19, 0, 0, 64, 0, 100, 0, 0, 0)
DEAREST = (24, 127, 0, 127, 127, 127, 0, 127, 127, 127, 127)     # no branch in the sample loop: every setting costs the same
MODE_SLOT = 6
MODE_NAMES = ("SMTH", "TIGHT", "GRIT")
SEMIS = tuple(("+" if i > 12 else "") + str(i - 12) for i in range(25))

N = 4096            # frames in the ring, a power of two; a frame is L then R, so the ring is 2N words
GUARD = 2 * N       # a copy of frame 0 after the ring (a head's older sample past the end), then a dummy frame
R = 2 * N + 4       # the buffer words the effect claims
DMIN = 4            # the shortest delay a head reads at, in samples
QUIET = 0x40        # a call whose input was silent and whose wet stayed under this: the feedback and TONE clear


def q23(v):
    return max(-Q, min(Q - 1, round(v * Q))) & 0xffffff


def onepole(hz):
    return 1 - math.exp(-2 * math.pi * hz / FS)


# The modes: the window L (a power of two), its constants Lr = 2/L (the phase step's scale) and LQ = L/2^12 (the
# delay's), and SQ, the crossfade's steepness / 64: S x (triangle - 1/2) + 1/2, limited, so one head plays alone except
# over 1/S of the window (a full triangle's two heads always overlap, and its pitch drifts between their phases).
WINDOWS = (2048, 1024, 512)  # 46, 23 and 12 ms
SHARP = (8, 8, 64)           # a crossfade over an eighth of the window (one head plays alone the rest), GRIT's a hard switch
MODES = tuple((q23(2 / L), q23(L / 4096), q23(s / 64)) for L, s in zip(WINDOWS, SHARP))

# 0.5 x 2^(2 yh) for yh in [-0.534, 0.034], least squares, 4th order: 0.025 cents at worst.
EXP_C = (0.500001, 0.693081, 0.479029, 0.21314, 0.054793)
EXPQ = tuple(q23(c) for c in EXP_C)
K_SEMI = q23(2 / 3)         # (index / 128) x 2/3 x 8 = index / 24
K_FINE = q23(1 / 24)        # (FINE - 0.5) / 24: +-50 cents in units of 2400 cents
K_DTUN = q23(30 / 2400)     # DTUN: up to +-30 cents, voice 1 up, voice 2 down
FB_MAX = q23(0.85)
GMIN = 0x000800             # GLID's slowest step a call, 1/4096 (about 1.5 s)
TONE_K0 = q23(onepole(1000))
TONE_KD = q23(onepole(18000) - onepole(1000))
HALF, ONE = 0x400000, 0x7fffff


# ---- the fixed-point model -------------------------------------------------

def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def lim(a):
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    return s24(a >> 24)


def ld(x):
    return s24(x) << 24


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def run_add(v, step):
    return lim(ld(v) + ld(step))


def shift_word(xh):
    """The phase step's target s = (1 - 2^x) / 2 from xh = x / 2: 2^x from the polynomial, by halves."""
    f = HALF if s24(xh) >= 0 else 0
    yh = lim(ld(xh) - ld(f))
    a = EXPQ[4]
    for c in (EXPQ[3], EXPQ[2], EXPQ[1], EXPQ[0]):
        a = lim(mac(ld(c), a, yh))
    extra = lim(w56(mpy(a, f) << 1))
    return lim(ld(HALF) - ld(a) - ld(extra))


# State, X:(r7+...): $00 the ring's base (Y), $01 live (an FX2-sized slot), $02 the write frame (it counts down, so
# older frames sit at higher addresses); voice 1 $03/$04 its phase hi/lo, $05 its step; voice 2 $06/$07, $08; $09 Lr,
# $0a LQ, $0b SQ; $0c TONE's k, $0d/$0e its states; runs (value, step a sample) $0f/$10 MIX, $11/$12 the wet's level;
# $13 VOC2 (a call); $15 the feedback, $16 voice 1's right gain, $17 voice 2's left gain, $18 the call's input, OR'd
# (nonzero: something came in), $19 its loudest wet; $35 the write frame + DMIN; $36/$37 the guard frame's address and
# the dummy's; $1a-$1f scratch. Once a call:
# $20 the mode in use (index << 16), $21 a change pending, $22 seeded, $23/$24 the steps' targets, $25 GLID's step,
# $26 quiet, $27 the mode asked for; scratch $1a-$1f and $28-$34.
RUNS = (0x0f, 0x11)


class Model:
    def __init__(self):
        self.x = [0] * 0x38
        self.x[0x36], self.x[0x37] = GUARD, GUARD + 2
        self.y = [0] * R
        self.x[0x01] = 1

    def mode(self, m):
        x = self.x
        x[0x20] = m << 16
        x[0x09], x[0x0a], x[0x0b] = MODES[m]

    def call(self, frames, p):
        x = self.x
        if not x[0x01]:
            return list(frames)
        k = [p.get(i, 0) & 0x7fffff for i in range(6)]
        m = min((p.get(0xc, 0) & 0x7f0000) >> 16, 2)
        tone = (p.get(0xc, 0) & 0x00ff00) << 8
        wide = p.get(0xd, 0) & 0x7f0000
        glid = (p.get(0xd, 0) & 0x00ff00) << 8
        dtun = p.get(0xe, 0) & 0x7f0000
        # the mode: at once on the first call; a change fades the wet out, swapping once it is nearly silent
        if x[0x22] == 0:
            self.mode(m)
            x[0x21] = 0
        elif x[0x21]:
            if x[0x11] < 0x1000:
                self.mode(m)
                x[0x21] = 0
        elif (m << 16) != x[0x20]:
            x[0x21] = 1
        # the pitch of each voice in units of 2400 cents, its phase step's target, GLID's step
        fine = lim(mpy(lim(ld(k[1]) - ld(HALF)), K_FINE))
        dt = lim(mpy(dtun, K_DTUN))
        x1 = lim(w56(mpy(k[0], K_SEMI) << 3) - ld(HALF) + ld(fine) + ld(dt))
        x2 = lim(w56(mpy(k[2], K_SEMI) << 3) - ld(HALF) + ld(fine) - ld(dt))
        x[0x23], x[0x24] = shift_word(x1), shift_word(x2)
        u = lim(ld(ONE) - ld(glid))
        g = lim(mpy(u, lim(mpy(u, u))))
        x[0x25] = GMIN if g < GMIN else g
        # quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared
        x[0x26] = 1 if (x[0x18] == 0 and x[0x19] < QUIET) else 0
        x[0x18] = x[0x19] = 0
        if x[0x26]:
            x[0x0d] = x[0x0e] = 0
        x[0x15] = 0 if x[0x26] else lim(mpy(k[4], FB_MAX))
        x[0x0c] = lim(mpy(lim(mpy(tone, tone)), TONE_KD) + ld(TONE_K0))
        x[0x16] = x[0x17] = lim(ld(ONE) - ld(wide))
        mix = ONE if k[5] >= 0x7f0000 else k[5]
        wl = 0 if x[0x21] else ONE
        x[0x13] = k[3]
        targets = (mix, wl)
        if x[0x22] == 0:
            x[0x05], x[0x08] = x[0x23], x[0x24]
            for r, t in zip(RUNS, targets):
                x[r] = t
            x[0x22] = 1
        else:
            x[0x05] = lim(mac(ld(x[0x05]), lim(ld(x[0x23]) - ld(x[0x05])), x[0x25]))
            x[0x08] = lim(mac(ld(x[0x08]), lim(ld(x[0x24]) - ld(x[0x08])), x[0x25]))
        x[0x10] = lim(w56((ld(mix) - ld(x[0x0f])) >> 4))
        x[0x12] = lim(w56((ld(wl) - ld(x[0x11])) >> 8))
        return [self.sample(l, r) for l, r in frames]

    def head(self, phi):
        """The frame DMIN + p L samples back and the one older, interpolated: four words in a row from 2 i0."""
        x, y = self.x, self.y
        a = w56(mpy(phi, x[0x0a]) >> 11)
        whole = s24(a >> 24)
        frac = (a & 0xffffff) >> 1
        at = 2 * ((x[0x35] + whole) & (N - 1))
        l0, r0, l1, r1 = y[at:at + 4]
        return [lim(mac(ld(l0), lim(ld(l1) - ld(l0)), frac)), lim(mac(ld(r0), lim(ld(r1) - ld(r0)), frac))]

    def voice(self, at, step):
        x = self.x
        a = w56(ld(x[at]) + (x[at + 1] & 0xffffff) + mpy(x[step], x[0x09]))
        x[at], x[at + 1] = (a >> 24) & 0x7fffff, a & 0xffffff
        pa = x[at]
        pb = (pa + HALF) & 0x7fffff
        u = abs(w56((ld(pa) - ld(HALF)) << 1))
        tri = lim(ld(ONE) - u)
        ga = lim(w56(mpy(lim(ld(tri) - ld(HALF)), x[0x0b]) << 6) + ld(HALF))
        gb = lim(ld(ONE) - ld(ga))
        al, ar = self.head(pa)
        pl, pr = lim(mpy(al, ga)), lim(mpy(ar, ga))
        bl, br = self.head(pb)
        return lim(mac(ld(pl), bl, gb)), lim(mac(ld(pr), br, gb))

    def sample(self, left, right):
        x, y = self.x, self.y
        for r in RUNS:
            x[r] = run_add(x[r], x[r + 1])
        x[0x18] = (x[0x18] | left | right) & 0xffffff
        x[0x35] = x[0x02] + DMIN
        v1l, v1r = self.voice(0x03, 0x05)
        v2l, v2r = self.voice(0x06, 0x08)
        c2 = lim(mpy(x[0x13], x[0x17]))
        wl = lim(mac(ld(v1l), v2l, c2))
        wr = lim(mac(mpy(v1r, x[0x16]), v2r, x[0x13]))
        x[0x0d] = lim(mac(ld(x[0x0d]), lim(ld(wl) - ld(x[0x0d])), x[0x0c]))
        x[0x0e] = lim(mac(ld(x[0x0e]), lim(ld(wr) - ld(x[0x0e])), x[0x0c]))
        tl, tr = x[0x0d], x[0x0e]
        x[0x19] = max(x[0x19], lim(abs(ld(tl))), lim(abs(ld(tr))))
        w = x[0x02]
        fl = lim(mac(ld(left) >> 1, tl, x[0x15]))
        fr = lim(mac(ld(right) >> 1, tr, x[0x15]))
        y[2 * w], y[2 * w + 1] = fl, fr
        g = GUARD if w == 0 else GUARD + 2                      # frame 0 again after the ring, else the dummy
        y[g], y[g + 1] = fl, fr
        x[0x02] = (w - 1) & (N - 1)
        dry = lim(ld(ONE) - ld(x[0x0f]))
        mw = lim(mpy(x[0x0f], x[0x11]))                         # MIX x the wet's level (a MODE change's fade)
        out = []
        for d, t in ((left, tl), (right, tr)):
            wet = lim(w56(ld(t) << 1))
            out.append(lim(mac(mpy(wet, mw), d, dry)))
        return tuple(out)


def pblock(values, raw=None):
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, live=True):
    m = Model()
    m.x[0x01] = 1 if live else 0
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        p = pblock(cur, raw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            if not part:
                continue
            for l, r in m.call(part, p):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
