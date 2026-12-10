"""Phaser's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render must
match it to the bit (verify.py). TABLE holds the coefficient words engine.asm's init writes, and coefficient() the
formula each one rounds, so test_reference.py can hold the hex to the design without any tools.

The design is Modwerk's own: a chain of first-order all-pass filters on one swept coefficient, the textbook phaser.
The all-pass is H(z) = (c + z^-1) / (1 + c z^-1) in its one-state form (y = s + c u, s' = u - c y), both products
rounded (macr, convergent): truncation there biases the state by 1/(1 + c), -50 LSB a stage at 80 Hz. Its phase passes
-90 degrees at f where c = (tan(pi f / fs) - 1) / (tan(pi f / fs) + 1). The sweep is a triangle on a log-frequency
axis, 80 Hz to 10.24 kHz over the table. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23
MASK = 0xffffff

# The knobs in manifest.py's slot order (page 1 is 0-5, page 2's setup knobs 6-11).
KNOBS = ("SPD", "DEP", "FB", "CENT", "MIX", None, "STGS", None, "SYNC")
DEFAULTS = (40, 80, 64, 64, 127, 0, 0, 0, 0)
DEAREST = (127, 127, 127, 127, 127, 0, 3, 0, 1)
STAGES = (4, 6, 8, 12)
SYNC_NAMES = ("FREE", "BEAT")
DIVISIONS = ("8 bars", "4 bars", "2 bars", "1 bar", "1/2", "1/4", "1/8", "1/16")

# The sweep's frequency axis: x = 0 .. 1 over the table is F_LO .. F_LO 2^OCTAVES.
F_LO, OCTAVES, POINTS = 80.0, 7, 17
FB_MAX = 0x666666       # 0.8: FB's reach either side of 64 (x 2 after the product)
FREE_TOP = 3000         # FREE: inc = 16 + 3000 (SPD/128)^2, about 0.042 to 7.8 Hz
FREE_FLOOR = 16
K_BEAT = 0x43a20e       # BEAT: inc = tempo24 x 0.5283829 x 2^(i - 6); see beat_k()
T_LOW, T_DEFAULT, T_HIGH = 720, 2880, 7200   # tempo24 (BPM x 24): under 30 BPM reads 120, over 300 reads 300
FX1_TEMPO, FX2_TEMPO = 0x19, 0x13            # the tempo word's offset from r6 on FX1 and on FX2


def coefficient(x):
    """The all-pass coefficient whose -90 degree point sits at F_LO 2^(OCTAVES x)."""
    w = math.tan(math.pi * F_LO * 2 ** (OCTAVES * x) / FS)
    return (w - 1) / (w + 1)


def beat_k():
    """The phase step for a cycle of a whole 2^(5 - i) quarter notes: 2^24 / (24 x 60 x 44100) x 2, Q23."""
    return 2 * (1 << 24) / (24 * 60 * FS)


TABLE = tuple(round(coefficient(k / (POINTS - 1)) * Q) & MASK for k in range(POINTS))


# ---- the fixed-point model -------------------------------------------------

def s24(v):
    v &= MASK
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


def rnd(a):
    """macr's rounding: convergent at bit 23 of a0 (a half goes to the even a1), then a0 cleared."""
    low = a & MASK
    a -= low
    if low > 0x800000 or (low == 0x800000 and (a >> 24) & 1):
        a += 1 << 24
    return w56(a)


def tempo_offset(r7):
    """init's slot test: the dispatcher's state blocks are $6100 + $100 (3 position + slot), FX1 first."""
    a = (r7 - 0x6100) >> 8
    for _ in range(8):
        if a >= 3:
            a -= 3
    return FX2_TEMPO if a == 1 else FX1_TEMPO


class Model:
    """One instance of engine.asm. call(frames, pblock) runs one proc on [(left, right)] with the parameter block
    (offset -> word: page 1 at 0-5, page 2 at $c-$e, the track record beyond) and returns [(left, right)]."""

    def __init__(self, r7=0x6200):
        self.x = [0] * 0x50          # X:(r7+$00..$4f), as init leaves it
        for k, word in enumerate(TABLE):
            self.x[0x30 + k] = s24(word)
        self.x[0x2e] = tempo_offset(r7)

    def call(self, frames, p):
        x = self.x
        # STGS (slot 6): 4, 6, 8 or 12 stages; a change clears every stage and the feedback
        st = s24(p.get(0xc, 0) & 0xff0000)
        n = 12 if st >= 0x030000 else 8 if st >= 0x020000 else 6 if st >= 0x010000 else 4
        if n != x[0x2d]:
            x[0x2d] = n
            for k in range(0x20):
                x[k] = 0
        x[0x22] = p.get(1, 0) & 0x7fffff
        x[0x20] = p.get(3, 0) & 0x7fffff
        f = s24(p.get(2, 0) & 0x7fffff)
        x[0x24] = lim(w56(mpy(lim(ld(f) - ld(0x400000)), FB_MAX) << 1))
        m = p.get(4, 0) & 0x7fffff
        x[0x26] = 0x7fffff if m >= 0x7f0000 else m
        # the rate, 48 bits: FREE from SPD, BEAT from the track's tempo and SPD's division
        if p.get(0xd, 0) & 0xff0000:
            a = ld(p.get(x[0x2e], 0)) >> 8
            t = hi(a)
            t = T_DEFAULT if t < T_LOW else T_HIGH if t > T_HIGH else t
            a = w56(mpy(t, K_BEAT) << 2)
            i = (p.get(0, 0) & 0x700000) >> 20
            a >>= 8 - i
        else:
            k = p.get(0, 0) & 0x7fffff
            a = w56(mpy(lim(mpy(k, k)), FREE_TOP) + ld(FREE_FLOOR))
        x[0x2a], x[0x2b] = s24(a >> 24), a & MASK
        if x[0x2c] == 0:
            for g in range(4):
                x[0x21 + 2 * g] = x[0x20 + 2 * g]
            x[0x2c] = 1
        for g in range(4):
            tg, rn = 0x20 + 2 * g, 0x21 + 2 * g
            if abs(ld(x[tg]) - ld(x[rn])) < ld(64):
                x[rn] = x[tg]
        out = []
        for left, right in frames:
            for g in range(4):
                tg, rn = 0x20 + 2 * g, 0x21 + 2 * g
                x[rn] = hi(((ld(x[tg]) - ld(x[rn])) >> 6) + ld(x[rn]))
            a = w56(ld(x[0x28]) + (x[0x29] & MASK) + ld(x[0x2a]) + (x[0x2b] & MASK))
            x[0x28], x[0x29] = s24(a >> 24), a & MASK
            # the triangle |phase|, centred, times DEP, plus CENT, kept inside 0 .. 1
            a = lim(abs(ld(x[0x28])) - ld(0x400000))
            a = w56(mpy(a, x[0x23]) + ld(x[0x21]))
            xv = lim(0 if a < 0 else a)
            i = xv >> 19
            frac = (xv & 0x07ffff) << 4
            t0, t1 = x[0x30 + i], x[0x31 + i]
            x[0x41] = lim(mpy(lim(ld(t1) - ld(t0)), frac) + ld(t0))
            out.append((lim(self.channel(0x00, left)), lim(self.channel(0x10, right))))
        return out

    def channel(self, base, sample):
        """ph_ch: the chain at half scale with its feedback, then MIX: s + m (y - s/2)."""
        x = self.x
        c = x[0x41]
        u = lim(mac(ld(sample) >> 1, x[base + 0xc], x[0x25]))
        for k in range(x[0x2d]):
            y = lim(rnd(mac(ld(x[base + k]), u, c)))
            x[base + k] = lim(rnd(w56(ld(u) - 2 * y * c)))
            u = y
        x[base + 0xc] = u
        d = lim(ld(u) - (ld(sample) >> 1))
        return w56(mpy(d, x[0x27]) + ld(sample))


def pblock(values, raw=None):
    """dsp_host's parameter block for twelve slot values (0-127) and raw words {offset: word} written after."""
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, r7=0x6200):
    """dsp_host's schedule in the model: blocks of `frames`, a knob row per block (block -> knob values from then
    on), and a split call first when split > 0. raw: {offset: word} written after the knobs every call."""
    m = Model(r7)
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
