"""Loopbox's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). The design is original: a capture ring in the FX2 slot's buffer, a slice
clock at the project tempo, and at each slice a decision (ACT) to loop the latest audio with three read heads on
one window, as LAYER (heads at different speeds over one loop), SHUFL (the loop cut into slices and replayed in a
new order) or SLIDE (two overlapping heads gliding in pitch), each with variations A-D. Each head fades in and out
of the window by its own position, so heads at any speed loop without a click. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("TIME", "ACT", "SHAP", "RPT", "MIX", "TAIL", "TYPE", "DIRT", "VAR", "WIDE", "RAND", "DGRD")
TYPE_SLOT, VAR_SLOT = 6, 8
DEFAULTS = (2, 64, 32, 1, 64, 64, 0, 0, 0, 0, 0, 0)
DEAREST = (0, 127, 127, 7, 127, 127, 1, 127, 3, 127, 127, 127)
TYPE_NAMES = ("LAYER", "SHUFL", "SLIDE")
VAR_NAMES = ("A", "B", "C", "D")
TIME_LABELS = ("1/64", "1/32", "1/16", "1/8", "1/4", "1/2")
LAYER, SHUFL, SLIDE = 0, 1, 2

R = 15870               # the ring: words of the FX2 slot's buffer, ending at +$3DFD
FRESH_MAX = R - 16      # captured samples counted up to this
LMAX = 7900             # a chunk: a slice longer than this plays as 2, 4, 8, 16 or 32 chunks that fit (two and a margin in the ring)
# 2 x samples-per-note x tempo24 for each TIME (samples a beat = 63,504,000 / tempo24): (high word, low word)
TIME_DIVIDENDS = ((0, 0x791fd0), (0, 0xf23fa0), (1, 0xe47f40), (3, 0xc8fe80), (7, 0x91fd00), (15, 0x23fa00))
ONE = 0x200000          # a rate of 1 (Q21)
T0 = (0x080000, 0x100000, 0x400000, 0x600000)        # random rates: 0.25, 0.5, 2, 3 (Q21)
# LAYER's second and third heads for VAR A-C (Q21): an octave up and down; a fifth up and a fourth down; reversed and an octave down
LAYERS = (0x400000, 0x100000, 0x2ff222, 0x17f911, 0xe00000, 0x100000)
REVERSE = 0xe00000      # -1 (Q21)
SLIDE_UP, SLIDE_DOWN = 0x400000, 0x100000            # SLIDE's targets: an octave up, an octave down
ACT_SCALE = 0x5a0000    # ACT 127 loops about 70 % of the slices
MASKS = (0xffffff, 0xfff000, 0xffc000, 0xff8000, 0xff0000, 0xfe0000, 0xfc0000, 0xf80000)  # DIRT's crush, by DIRT / 16
DRIVE = 0x600000        # DIRT's drive: x (1 + 3 DIRT), as (1/4 + 3/4 DIRT) x 4, then x (1 - DIRT / 2)
THIRD = 0x2aaaab        # 1/3: D = MIX + MIX/3, whole at MIX 96
TAIL_MIN, TAIL_RANGE = 0x1b6, 0x64ea   # the tail's decay a sample: about 3 s to -60 dB at TAIL 127, 50 ms near 0
TAIL_END = 0x2000       # -72 dB: the tail is over
SILENT, SILENT_STOP, SILENT_MAX = 44100, 176400, 0x100000   # the silence watch: no new loop, then nothing
FADE_MIN = 64           # a head's fade is at least 64 samples: K = 2^28 / F stays a word, and min(p, W - p) x K x 2^19 a 56-bit sum
HALF, QUARTER = 0x400000, 0x200000
SEED = 0x123456
MAKEUP = 0x7fffff       # the loop at half the mono sum: x 0.99999 then x 2, level with a mono sample
LFSR_TAPS = 0xe10000


def notes():
    """The constants' formulas, for test_reference.py."""
    return {
        "dividends": [2 * round(63504000 / d) for d in (16, 8, 4, 2, 1, 0.5)],
        "T0": [round(r * (1 << 21)) for r in (0.25, 0.5, 2, 3)],
        "LAYERS": [round(r * (1 << 21)) & 0xffffff for r in (2, 0.5, 2 ** (7 / 12), 2 ** (-5 / 12), -1, 0.5)],
    }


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


def div(n, d):
    """The 24-step div routine: floor(N / 2D), N the 48-bit dividend (effects.md, Traps)."""
    return n // (2 * d)


def stepped(word, top):
    return min((word & 0x7f0000) >> 16, top)


# The three heads' state words: position high and low, rate, its change a sample, gain.
HEADS = ((0x0d, 0x0e, 0x0f, 0x6a, 0x6b), (0x60, 0x61, 0x62, 0x63, 0x64), (0x65, 0x66, 0x67, 0x68, 0x69))
PERM = 0x6f             # SHUFL's slice order, 8 words


class Model:
    """One instance of engine.asm on a buffer at `base`. call(frames, p) runs one proc on [(left, right)] with the
    parameter block p (offset -> word) and returns [(left, right)]."""

    def __init__(self, base=0x4000, ring=None):
        self.x = [0] * 0x78
        self.ring = ring if ring is not None else [0] * R
        x = self.x
        x[0x00] = x[0x0b] = base
        x[0x01] = 1 if ld(base) - ld(0x4000) >= 0 else 0
        x[0x03] = 1
        x[0x15] = x[0x2d] = 0x7fffff
        x[0x14] = s24(0xffffff)
        x[0x05] = SEED
        x[0x24:0x28] = list(T0)
        x[0x36:0x3c] = [s24(v) for v in LAYERS]
        x[0x58:0x60] = [s24(v) for v in MASKS]

    def rand(self):
        x = self.x
        v = x[0x05] & 0xffffff
        carry = v & 1
        v >>= 1
        if carry:
            v ^= LFSR_TAPS
        x[0x05] = s24(v)
        return v & 0x7fffff

    def call(self, frames, p):
        x = self.x
        if x[0x01] == 0:
            return list(frames)
        x[0x22] = stepped(p[0x0], 5)
        x[0x1f] = lim(mpy(p[0x1] & 0x7fffff, ACT_SCALE))
        f = 0x20000 + hi(mpy(p[0x2] & 0x7fffff, 0x3e0000))
        x[0x33] = f                                     # the fade's share of a window: 1/64 to 1/2
        x[0x20] = div((0x1ffff << 24) | 0xfffffe, f)
        x[0x21] = stepped(p[0x3], 7) + 1
        t5 = p[0x5] & 0x7fffff
        s = lim(ld(0x7fffff) - ld(t5))
        c = lim(mpy(lim(mpy(s, lim(mpy(s, s)))), TAIL_RANGE) + ld(TAIL_MIN))
        x[0x32] = 0 if t5 < 0x10000 else c
        m = p[0x4] & 0x7fffff
        x[0x1a] = 0x7fffff if m >= 0x7f0000 else m
        x[0x1d] = stepped(p[0xc], 2)
        x[0x1e] = stepped(p[0xd], 3)
        x[0x51] = (p[0xc] & 0x00ff00) << 8              # DIRT, slot 7
        x[0x4e] = (p[0xd] & 0x00ff00) << 8              # WIDE, slot 9
        x[0x4f] = p[0xe] & 0x7f0000                     # RAND, slot 10
        x[0x50] = (p[0xe] & 0x00ff00) << 8              # DGRD, slot 11
        t = s24(p.get(0x13, 0)) >> 8
        t = s24(t)
        if t < 0x2d0:
            t = 0xb40
        if t > 0x1c20:
            t = 0x1c20
        x[0x23] = t
        h, l = TIME_DIVIDENDS[x[0x22]]
        length = div((h << 24) | l, t)
        chunks = 1
        for _ in range(5):                  # up to 32 chunks: a 1/2 at 30 BPM still fits
            if length > LMAX:
                length >>= 1
                chunks <<= 1
        x[0x08] = length                    # a chunk
        x[0x40] = chunks                    # chunks in a slice of TIME
        if x[0x2c] == 0:
            x[0x1b] = x[0x1a]
            x[0x1c] = 0x7fffff
            x[0x19] = x[0x08]
            x[0x2c] = 1
        if abs(ld(x[0x1a]) - ld(x[0x1b])) < ld(64):
            x[0x1b] = x[0x1a]
        if x[0x18]:
            if x[0x15] < TAIL_END:
                self.quiet()
            elif x[0x03]:
                d = x[0x6e] - x[0x02]           # the loop's window, from where the writer is
                if d < 0:
                    d += R
                if d <= 32:
                    x[0x03] = 0
        if x[0x03] == 0 and x[0x06] == 0 and x[0x18] == 0:
            x[0x03] = 1
            x[0x04] = 0
        if x[0x53] >= SILENT_STOP:          # four seconds of silence in: no loop, no tail, record again
            self.quiet()
            x[0x06] = x[0x04] = 0
            x[0x03] = 1
        if x[0x07] >= x[0x19]:
            self.event()
        # P: 1 while a loop plays, else 0 (a tail echoes over the whole track)
        x[0x3f] = 0x7fffff if x[0x06] else 0
        # DIRT, and in a tail DGRD x how far it has faded: the crush, the hold, the drive
        d = x[0x51]
        if x[0x18]:
            d = lim(ld(d) + mpy(lim(ld(0x7fffff) - ld(x[0x15])), x[0x50]))
        x[0x46] = s24((x[0x14] & 0xffffff) & (x[0x58 + (d >> 20)] & 0xffffff))
        x[0x47] = (d >> 19) + 1
        x[0x4a] = lim(mpy(d, DRIVE) + ld(0x200000))
        x[0x4b] = lim(ld(0x7fffff) - ld(d >> 1))
        out = [self.sample(left, right) for left, right in frames]
        n = len(frames)
        x[0x07] += n
        x[0x53] = min(x[0x53] + n, SILENT_MAX)
        if x[0x54] >= 64:
            x[0x53] = 0
        x[0x54] = 0
        if x[0x03]:
            x[0x04] = min(x[0x04] + n, FRESH_MAX)
        return out

    def quiet(self):
        """No tail: the gains and the tail's flags back to rest."""
        x = self.x
        x[0x18] = x[0x12] = x[0x17] = x[0x77] = 0
        x[0x15] = x[0x2d] = 0x7fffff

    def event(self):
        x = self.x
        x[0x07] -= x[0x19]
        if x[0x07] >= x[0x19]:
            x[0x07] = 0
        if x[0x06]:
            x[0x09] -= 1
            if x[0x09] != 0:
                x[0x0a] += 1
                self.setrep()
                return
            self.chunk()                    # a chunk is over
            x[0x42] -= 1
            if x[0x42] > 0:                 # the loop goes on through its slice of TIME
                self.start()
                return
            x[0x06] = 0                     # the loop is over
            if x[0x32] == 0:
                x[0x12] = 0
            else:                           # its tail: the heads loop on, decaying, steady in pitch
                x[0x17] = x[0x32]
                x[0x18] = 1
                x[0x77] = 0x7fffff
                x[0x6a] = x[0x63] = x[0x68] = 0
        else:
            self.chunk()
        x[0x19] = x[0x08]
        if x[0x41] != 0:                    # decided only on TIME's grid
            return
        if x[0x53] >= SILENT:               # and not after a second of silence in
            return
        if x[0x04] < x[0x08]:
            return
        r = self.rand()
        if x[0x1f] - r <= 0:
            return
        if x[0x03] == 0:                    # a tail froze the ring: end it, record again, wait for a fresh chunk
            self.quiet()
            x[0x04] = 0
            x[0x03] = 1
            return
        x[0x42] = x[0x40]
        self.start()

    def chunk(self):
        x = self.x
        x[0x41] += 1
        if x[0x41] >= x[0x40]:
            x[0x41] = 0

    def fade(self):
        """A head's fade for the window now: F = W x SHAP's share, at least FADE_MIN; K = 2^28 / F."""
        x = self.x
        f = hi(mpy(x[0x0c] + 1, x[0x33]))
        if f < FADE_MIN:
            f = FADE_MIN
        x[0x13] = div(0x20 << 24, f)

    def start(self):
        """A chunk of the loop starts: the latest audio becomes its window, and the heads are set by TYPE and VAR."""
        x = self.x
        x[0x06] = x[0x03] = 1               # a loop always records: its window lies behind the writer
        x[0x0a] = x[0x18] = x[0x17] = x[0x77] = 0
        x[0x15] = x[0x2d] = 0x7fffff
        x[0x45] = x[0x21]                   # RAND: a random number of loops, 1-8
        if x[0x4f] and x[0x4f] - self.rand() > 0:
            x[0x45] = hi(mpy(self.rand(), 8)) + 1
        x[0x34] = x[0x08]
        x[0x16] = lev = div(2 * x[0x08], x[0x45])   # the loop: a chunk / RPT
        s = x[0x02] - lev
        if s < 0:
            s += R
        x[0x6e] = s
        x[0x0b] = x[0x00] + s
        x[0x0c] = lev - 1
        x[0x10] = 0                         # the chunk's own envelope, over the whole chunk
        x[0x11] = div(0x800000, x[0x34] - 1)
        x[0x12] = x[0x20]
        kind, var = x[0x1d], x[0x1e]
        # every head at rest, then TYPE's
        for ph, pl, rt, dr, gn in HEADS:
            x[ph] = x[pl] = x[dr] = x[gn] = 0
            x[rt] = ONE
        x[0x6c] = 1
        x[0x6d] = lev
        if kind == LAYER:
            x[0x6b], x[0x64], x[0x69] = HALF, QUARTER, QUARTER
            if var == 3:
                x[0x62] = x[0x24 + hi(mpy(self.rand(), 4))]
                x[0x67] = x[0x24 + hi(mpy(self.rand(), 4))]
            else:
                x[0x62] = x[0x36 + 2 * var]
                x[0x67] = x[0x37 + 2 * var]
            if x[0x4f] and x[0x4f] - self.rand() > 0:   # RAND: the second head at a random speed
                x[0x62] = x[0x24 + hi(mpy(self.rand(), 4))]
            if x[0x62] < 0:
                x[0x60] = x[0x0c] - 1
            self.fade()
        elif kind == SLIDE:
            x[0x6b] = x[0x64] = HALF
            x[0x60] = x[0x0c] >> 1          # the second head half a loop on: two overlapping loops
            up = SLIDE_UP
            down = SLIDE_DOWN if var != 0 else SLIDE_UP
            if var == 0:
                up = down = SLIDE_UP
            elif var == 1:
                up = down = SLIDE_DOWN
            elif var == 3:
                up = down = x[0x24 + hi(mpy(self.rand(), 4))]
            if x[0x4f] and x[0x4f] - self.rand() > 0:   # RAND: a random target
                up = x[0x24 + hi(mpy(self.rand(), 4))]
            x[0x6a] = self.glide(up)
            x[0x63] = self.glide(down)
            self.fade()
        else:                               # SHUFL: N slices of the loop in a new order, played RPT times
            x[0x6b] = 0x7fffff
            n = 8 if var in (1, 3) else 4
            x[0x6c] = n
            x[0x6d] = div(2 * lev, n)
            for i in range(8):
                x[PERM + i] = i
            for i in range(n - 1, 0, -1):
                j = hi(mpy(self.rand(), i + 1))
                x[PERM + i], x[PERM + j] = x[PERM + j], x[PERM + i]
            x[0x45] = x[0x45] * n
        x[0x09] = x[0x45]
        self.setrep()

    def glide(self, target):
        """The change a sample that takes a rate of 1 to target over the chunk (Q21)."""
        x = self.x
        d = s24(target - ONE)
        q = div(2 * abs(d), x[0x34])
        return -q if d < 0 else q

    def setrep(self):
        """An event within the chunk: SHUFL's next slice; for every TYPE, WIDE's side."""
        x = self.x
        k = x[0x0a]
        if x[0x1d] == SHUFL:
            j = x[PERM + (k & (x[0x6c] - 1))]
            sl = x[0x6d]
            s = x[0x6e] + j * sl
            if s >= R:
                s -= R
            x[0x0b] = x[0x00] + s
            w = sl
            if x[0x1e] == 3:
                w = sl >> 1                 # D: the slice's first half twice, a ratchet
            x[0x0c] = w - 1
            x[0x0e] = 0
            x[0x0f] = ONE
            x[0x0d] = 0
            if x[0x1e] == 2 and k & 1:      # C: every other slice reversed
                x[0x0f] = REVERSE
                x[0x0d] = x[0x0c] - 1
            self.fade()
            x[0x19] = sl
        else:
            x[0x19] = x[0x16]
        p = x[0x4e] if k & 1 == 0 else lim(-ld(x[0x4e]))   # WIDE: left, right, left; with RAND anywhere in it
        if x[0x4f] and x[0x4f] - self.rand() > 0:
            r = self.rand()
            p = lim(mpy(lim(w56((ld(r) - ld(0x400000)) << 1)), x[0x4e]))
        x[0x52] = p
        a = ld(0x7fffff) - ld(p)
        if a - ld(0x7fffff) >= 0:
            a = ld(0x7fffff)
        b = ld(0x7fffff) + ld(p)
        if b - ld(0x7fffff) >= 0:
            b = ld(0x7fffff)
        x[0x4d], x[0x4c] = lim(a), lim(b)

    def head(self, ph, pl, rt, dr, gn, acc):
        """One read head: its position wraps inside the window at its rate, an interpolated read, faded by how far it
        is from the window's ends, into the accumulator at its gain."""
        x, ring = self.x, self.ring
        a = ld(x[ph]) + (x[pl] & 0xffffff)
        a = w56(a + (ld(x[rt]) >> 21))
        w = x[0x0c]
        if a - ld(w) >= 0:
            a -= ld(w)
        if a < 0:
            a += ld(w)
        x[ph], x[pl] = hi(a), a & 0xffffff
        x[rt] = hi(ld(x[rt]) + ld(x[dr]))
        fh = (a & 0xffffff) >> 1
        i = (x[0x0b] - x[0x00] + hi(a)) % R
        s0, s1 = ring[i], ring[(i + 1) % R]
        v = hi(mac(ld(s0), lim(ld(s1) - ld(s0)), fh))
        m = x[ph]
        q = w - m
        if m - q > 0:
            m = q
        e = lim(w56(mpy(m, x[0x13]) << 18))
        return mac(acc, lim(mpy(v, e)), x[gn])

    def sample(self, left, right):
        x, ring = self.x, self.ring
        x[0x1b] = hi(((ld(x[0x1a]) - ld(x[0x1b])) >> 6) + ld(x[0x1b]))
        m = x[0x1b]
        x[0x43] = lim(mpy(m, THIRD) + ld(m))                  # D: the loop's gain, whole at MIX 96
        x[0x44] = lim(w56((ld(0x7fffff) - ld(m)) << 2))       # K: the dry's ceiling, none at MIX 127
        x[0x2e], x[0x2f] = left, right
        ring[x[0x02]] = v = lim((ld(left) + ld(right)) >> 2)
        x[0x54] = max(x[0x54], abs(v))      # the mono ring word: what a loop can replay
        x[0x02] = (x[0x02] + x[0x03]) % R
        acc = 0
        for h in HEADS:
            acc = self.head(*h, acc)
        rep = s24((hi(acc) & 0xffffff) & (x[0x46] & 0xffffff))
        x[0x30] = rep
        c = x[0x48] - 1                     # DIRT's hold: a new sample every N
        if c <= 0:
            x[0x49] = rep
            c = x[0x47]
        x[0x48] = c
        rep = x[0x49]
        u = ld(x[0x10]) + ld(x[0x11])
        if u - ld(x[0x2d]) >= 0:
            u -= ld(x[0x2d])
        u = hi(u)
        x[0x10] = u
        e1 = lim(w56(mpy(u, x[0x12]) << 7))
        e2 = lim(w56(mpy(lim(ld(0x400000) - ld(u)), x[0x12]) << 7))
        env = min(e1, e2)                   # the chunk's envelope; a tail holds it whole
        if env < 0:
            env = 0
        if env < x[0x77]:
            env = x[0x77]
        # the dry ducks under the loop as it swells and comes back in its fades
        a = ld(0x7fffff) - ld(lim(mpy(lim(mpy(x[0x3f], env)), x[0x43])))
        if a - ld(x[0x44]) > 0:
            a = ld(x[0x44])
        x[0x1c] = lim(a)
        w = lim(w56(mpy(lim(mpy(rep, env)), MAKEUP) << 1))
        w = lim(w56(mpy(w, x[0x4a]) << 2))  # DIRT's drive, clipped at full scale
        w = lim(mpy(w, x[0x4b]))
        wet = lim(mpy(w, x[0x15]))
        x[0x31] = wet
        x[0x15] = hi(ld(x[0x15]) - mpy(x[0x15], x[0x17]))
        x[0x52] = wd = lim(mpy(wet, x[0x43]))
        return (lim(mac(mpy(wd, x[0x4c]), left, x[0x1c])), lim(mac(mpy(wd, x[0x4d]), right, x[0x1c])))


def pblock(values, raw=None):
    """dsp_host's parameter block for slot values (0-127) and raw words {offset: word} written after."""
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, base=0x4000):
    m = Model(base)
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
