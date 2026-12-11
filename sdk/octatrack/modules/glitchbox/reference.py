"""Glitchbox's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). The design is original: a capture ring in the FX2 slot's buffer, a slice
clock at the project tempo, and at each slice a decision (ACT) to replay RPT slices of the ring as CHOP (one of
the last slices), STUT (the latest, rolled, cut, reversed or slowing) or ARPG (the latest, stepped through
pitches), with variations A-D. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("TIME", "ACT", "SHAP", "RPT", "MIX", "TAIL", "TYPE", "DIRT", "VAR", "WIDE", "RAND", "DGRD")
TYPE_SLOT, VAR_SLOT = 6, 8
DEFAULTS = (2, 64, 32, 3, 64, 64, 0, 0, 0, 0, 0, 0)
DEAREST = (0, 127, 127, 7, 127, 127, 0, 127, 3, 127, 127, 127)
TYPE_NAMES = ("CHOP", "STUT", "ARPG")
VAR_NAMES = ("A", "B", "C", "D")
TIME_LABELS = ("1/64", "1/32", "1/16", "1/8", "1/4", "1/2")

R = 15870               # the ring: words of the FX2 slot's buffer, ending at +$3DFD
FRESH_MAX = R - 16      # captured samples counted up to this
LMAX = 7900             # a chunk: a slice longer than this plays as 2, 4, 8, 16 or 32 chunks that fit (two and a margin in the ring)
# 2 x samples-per-note x tempo24 for each TIME (samples a beat = 63,504,000 / tempo24): (high word, low word)
TIME_DIVIDENDS = ((0, 0x791fd0), (0, 0xf23fa0), (1, 0xe47f40), (3, 0xc8fe80), (7, 0x91fd00), (15, 0x23fa00))
T0 = (0x080000, 0x100000, 0x400000, 0x600000)        # random pitch: 0.25, 0.5, 2, 3 (Q21)
T1 = (0x200000, 0x285146, 0x2ff222, 0x400000)        # major arpeggio: 1, a major third, a fifth, an octave (Q21)
T2 = (0x200000, 0x260dfc, 0x2ff222, 0x400000)        # minor arpeggio: 1, a minor third, a fifth, an octave
T3 = (0x400000, 0x100000, 0x400000, 0x080000)        # leaps over two octaves: 2, 0.5, 2, 0.25
ACT_SCALE = 0x5a0000    # ACT 127 glitches about 70 % of the slices
MASKS = (0xffffff, 0xfff000, 0xffc000, 0xff8000, 0xff0000, 0xfe0000, 0xfc0000, 0xf80000)  # DIRT's crush, by DIRT / 16
DRIVE = 0x600000        # DIRT's drive: x (1 + 3 DIRT), as (1/4 + 3/4 DIRT) x 4, then x (1 - DIRT / 2)
THIRD = 0x2aaaab        # 1/3: D = MIX + MIX/3, whole at MIX 96
CRUSH = 0xfe0000        # D's crush: 7 bits of the quarter-scale replay
TAIL_MIN, TAIL_RANGE = 0x1b6, 0x64ea   # the tail's decay a sample: about 3 s to -60 dB at TAIL 127, 50 ms near 0
TAIL_END = 0x2000       # -72 dB: the tail is over
DECAY = 0x5fe443        # five semitones down a repeat (Q23)
REVERSE = 0xe00000      # -1 (Q21)
REVERSE_SLOW = 0xf00000 # -1/2: CHOP C, reversed an octave down
SILENT, SILENT_STOP, SILENT_MAX = 44100, 176400, 0x100000   # the silence watch: no new glitch, then nothing
SEED = 0x123456
MAKEUP = 0x7fffff       # the glitch at half the mono sum: x 0.99999 then x 2, level with a mono sample
LFSR_TAPS = 0xe10000


def notes():
    """The constants' formulas, for test_reference.py."""
    return {
        "dividends": [2 * round(63504000 / d) for d in (16, 8, 4, 2, 1, 0.5)],
        "T0": [round(r * (1 << 21)) for r in (0.25, 0.5, 2, 3)],
        "T1": [round(2 ** (s / 12) * (1 << 21)) for s in (0, 4, 7, 12)],
        "T2": [round(2 ** (s / 12) * (1 << 21)) for s in (0, 3, 7, 12)],
        "T3": [round(r * (1 << 21)) for r in (2, 0.5, 2, 0.25)],
        "DECAY": round(2 ** (-5 / 12) * Q),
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


class Model:
    """One instance of engine.asm on a buffer at `base`. call(frames, p) runs one proc on [(left, right)] with the
    parameter block p (offset -> word) and returns [(left, right)]."""

    def __init__(self, base=0x4000, ring=None):
        self.x = [0] * 0x60
        self.ring = ring if ring is not None else [0] * R
        x = self.x
        x[0x00] = x[0x0b] = base
        x[0x01] = 1 if ld(base) - ld(0x4000) >= 0 else 0
        x[0x03] = 1
        x[0x15] = x[0x2d] = 0x7fffff
        x[0x05] = SEED
        x[0x24:0x28] = list(T0)
        x[0x28:0x2c] = list(T1)
        x[0x36:0x3a] = list(T2)
        x[0x3a:0x3e] = list(T3)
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
        x[0x20] = div((0x1ffff << 24) | 0xfffffe, 0x20000 + hi(mpy(p[0x2] & 0x7fffff, 0x3e0000)))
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
                x[0x18] = x[0x12] = x[0x17] = 0
                x[0x15] = x[0x2d] = 0x7fffff
            elif x[0x03]:
                d = (x[0x0b] - x[0x00]) - x[0x02]
                if d < 0:
                    d += R
                if d <= 32:
                    x[0x03] = 0
        if x[0x03] == 0 and x[0x06] == 0 and x[0x18] == 0:
            x[0x03] = 1
            x[0x04] = 0
        if x[0x53] >= SILENT_STOP:          # four seconds of silence in: no glitch, no tail, record again
            x[0x18] = x[0x12] = x[0x06] = x[0x17] = x[0x04] = 0
            x[0x15] = x[0x2d] = 0x7fffff
            x[0x03] = 1
        if x[0x07] >= x[0x19]:
            self.event()
        # P: 1 while a glitch plays, else 0 (a tail echoes over the whole track)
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
            if x[0x42] > 0:                 # the glitch goes on through its slice of TIME
                self.start()
                return
            x[0x06] = 0                     # the glitch is over
            if x[0x32] == 0:
                x[0x12] = 0
            else:                           # its tail: the last repeat loops on, decaying
                x[0x17] = x[0x32]
                x[0x18] = 1
                x[0x2d] = 0x400000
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
            x[0x18] = x[0x12] = x[0x17] = x[0x04] = 0
            x[0x15] = x[0x2d] = 0x7fffff
            x[0x03] = 1
            return
        x[0x42] = x[0x40]
        self.start()

    def chunk(self):
        x = self.x
        x[0x41] += 1
        if x[0x41] >= x[0x40]:
            x[0x41] = 0

    def start(self):
        x = self.x
        x[0x06] = x[0x03] = 1               # a glitch always records: its window lies behind the writer
        x[0x0a] = x[0x18] = x[0x17] = 0
        x[0x15] = x[0x2d] = 0x7fffff
        x[0x45] = x[0x21]                   # RAND: a random number of repeats
        if x[0x4f] and x[0x4f] - self.rand() > 0:
            x[0x45] = hi(mpy(self.rand(), 8)) + 1
        x[0x09] = x[0x45]
        x[0x35] = x[0x02]
        x[0x34] = x[0x3e] = x[0x08]
        x[0x16] = div(2 * x[0x08], x[0x45])
        x[0x0f] = 0x200000
        self.setrep()

    def setrep(self):
        x = self.x
        if x[0x1d] == 1:                    # STUT ratchets: half of what is left, or all of it
            rem = x[0x3e]
            lev = rem if (x[0x09] == 1 or rem < 128) else rem >> 1
            x[0x16] = lev
            x[0x3e] = rem - lev
            if x[0x3e] == 0:
                x[0x09] = 1
        else:                               # CHOP and ARPG: the slice over RPT; the last, or one longer than what
            if x[0x09] == 1 or x[0x3e] < x[0x16]:   # is left (TYPE changed mid-glitch), takes what is left (no drift)
                x[0x16] = x[0x3e]
            x[0x3e] -= x[0x16]
            if x[0x3e] == 0:
                x[0x09] = 1
        lev, slice_ = x[0x16], x[0x34]
        x[0x0c] = lev - 1
        off = slice_
        if x[0x1d] == 0:
            jmax = 1
            for jj in (2, 3, 4):
                if jj * lev <= x[0x04] and jj * lev + slice_ <= FRESH_MAX:
                    jmax = jj
                else:
                    break
            off = (hi(mpy(self.rand(), jmax)) + 1) * lev
        s = x[0x35] - off
        if s < 0:
            s += R
        x[0x0b] = x[0x00] + s
        kind, var, k = x[0x1d], x[0x1e], x[0x0a]
        if kind == 0:
            x[0x0f] = 0x200000
            if var in (1, 3):
                x[0x0f] = T0[hi(mpy(self.rand(), 4))]
            elif var == 2:
                x[0x0f] = REVERSE_SLOW
        elif kind == 1:
            if var == 2:
                x[0x0f] = REVERSE
            elif var == 3:
                x[0x0f] = 0x200000 if k == 0 else lim(mpy(x[0x0f], DECAY))
            else:
                x[0x0f] = 0x200000
        else:
            if var == 0:
                x[0x0f] = T1[k & 3]
            elif var == 1:
                x[0x0f] = T2[3 - (k & 3)]
            elif var == 2:
                x[0x0f] = T3[k & 3]
            else:
                x[0x0f] = T1[hi(mpy(self.rand(), 4))]
        if x[0x4f]:                         # RAND: a random pitch, and half as often reversed
            if x[0x4f] - self.rand() > 0:
                x[0x0f] = T0[hi(mpy(self.rand(), 4))]
            if (x[0x4f] >> 1) - self.rand() > 0:
                x[0x0f] = lim(-ld(x[0x0f]))
        x[0x0e] = x[0x10] = 0
        x[0x0d] = x[0x0c] - 1 if s24(x[0x0f]) < 0 else 0
        x[0x11] = div(0x800000, x[0x0c])
        am = x[0x20]
        if kind == 0 and var == 2:
            am = 0x40000 if (ld(am) >> 1) < ld(0x40000) else am >> 1
        x[0x12] = am
        gate = kind == 1 and var == 1
        x[0x13] = 0x100000 if gate else 0x400000
        x[0x14] = s24(CRUSH) if var == 3 else s24(0xffffff)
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
        x[0x19] = lev

    def sample(self, left, right):
        x, ring = self.x, self.ring
        x[0x1b] = hi(((ld(x[0x1a]) - ld(x[0x1b])) >> 6) + ld(x[0x1b]))
        m = x[0x1b]
        x[0x43] = lim(mpy(m, THIRD) + ld(m))                  # D: the glitch's gain, whole at MIX 96
        x[0x44] = lim(w56((ld(0x7fffff) - ld(m)) << 2))       # K: the dry's ceiling, none at MIX 127
        x[0x2e], x[0x2f] = left, right
        ring[x[0x02]] = v = lim((ld(left) + ld(right)) >> 2)
        x[0x54] = max(x[0x54], abs(v))      # the mono ring word: what a glitch can replay
        x[0x02] = (x[0x02] + x[0x03]) % R
        a = ld(x[0x0d]) + (x[0x0e] & 0xffffff)
        a = w56(a + (ld(x[0x0f]) >> 21))
        w = x[0x0c]
        if a - ld(w) >= 0:
            a -= ld(w)
        if a < 0:
            a += ld(w)
        x[0x0d], x[0x0e] = hi(a), a & 0xffffff
        fh = (a & 0xffffff) >> 1
        i = (x[0x0b] - x[0x00] + hi(a)) % R
        s0, s1 = ring[i], ring[(i + 1) % R]
        a = mac(ld(s0), lim(ld(s1) - ld(s0)), fh)
        rep = s24((hi(a) & 0xffffff) & (x[0x46] & 0xffffff))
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
        env = min(e1, e2)                   # the whole repeat's envelope: the dry follows it
        if env < 0:
            env = 0
        # the dry ducks under the repeat as it swells and comes back in its fades
        a = ld(0x7fffff) - ld(lim(mpy(lim(mpy(x[0x3f], env)), x[0x43])))
        if a - ld(x[0x44]) > 0:
            a = ld(x[0x44])
        x[0x1c] = lim(a)
        eg = lim(w56(mpy(lim(ld(x[0x13]) - ld(u)), x[0x12]) << 7))
        if env > eg:                        # the glitch's own: STUT B's gate cuts the glitch, not the duck
            env = eg
        if env < 0:
            env = 0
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
