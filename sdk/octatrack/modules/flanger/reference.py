"""Flanger's reference: engine.asm's arithmetic, word for word, in Python.

An accumulator is an int in units of 2^-47 (a1:a0, a2 above them). A word is a signed 24-bit int.
verify.py holds engine.asm to render() bit for bit in dsp_host.
"""

KNOBS = ("SPD", "DEP", "FB", "MAN", "-", "MIX", "SYNC", "-", "POL")
DEFAULTS = (40, 64, 64, 0, 0, 127, 0, 0, 0)
DEAREST = (127, 127, 120, 127, 0, 127, 8, 0, 1)
SYNC_LABELS = ("FREE", "8BAR", "4BAR", "2BAR", "1BAR", "1/2", "1/4", "1/8", "1/16")
POL_LABELS = ("POS", "NEG")
LINE = 1024
D0 = 128
FX2_FROM = 0x4000


def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def load(w):
    return s24(w) << 24


def hi(a):                      # move a1,... (no limit)
    return s24(a >> 24)


def lo(a):                      # move a0,...
    return a & 0xffffff


def lim(a):                     # move a,... (the store's limiter)
    if a >= 1 << 47:
        return 0x7fffff
    if a < -(1 << 47):
        return -0x800000
    return a >> 24


def mpy(x, y):
    return (x * y) << 1


def ktab():
    a, t = load(4432412), [0] * 8
    for k in range(7, -1, -1):
        t[k] = lim(a)
        a >>= 1
    return t


class Flanger:
    def __init__(self, base=FX2_FROM):
        self.base = base
        self.toff = 0x13 if base >= FX2_FROM else 0x19
        self.line = [0] * (2 * LINE)
        self.s = [0] * 0x40
        self.k = ktab()

    def call(self, knobs, frames, words=None):
        """knobs: the r6 words (dict offset -> word, page 1 at 0..5, slot 6 +$c, slot 8 +$d); frames: [(l, r)]."""
        w = lambda o: (words or {}).get(o, 0)
        s = self.s
        sync = min(hi(load(w(0xc) & 0x7f0000) >> 16), 8)
        if sync:
            t = hi(load(w(self.toff) & 0xffff00) >> 8)
            t = 2880 if t < 720 else t
            t = 7200 if t > 7200 else t
            a = mpy(t, self.k[sync - 1]) << 1
        else:
            x = s24(w(0) & 0x7fffff)
            a = mpy(x, lim(mpy(x, x)))
            a = mpy(lim(a), 3804) + mpy(0x7fffff, 11)
        s[2], s[3] = hi(a), lo(a)
        x = s24(w(1) & 0x7fffff)
        s[8] = lim(mpy(lim(mpy(x, x)), 0x3f8000))
        s[0xa] = lim(mpy(s24(w(3) & 0x7fffff), 0x300000))
        a = load(w(2) & 0x7fffff) - load(0x400000)
        s[0xc] = lim(mpy(lim(a), 0x733333) << 1)
        h = lim(mpy(s24(w(5) & 0x7fffff), 0x408102))
        s[0xe] = h
        s[0x10] = lim(-load(h)) if (w(0xd) & 0x7f0000) else h
        return [self.sample(l, r) for l, r in frames]

    def sample(self, xl, xr):
        s, L = self.s, self.line
        for run in (7, 9, 0xb, 0xd, 0xf):
            s[run] = hi(((load(s[run + 1]) - load(s[run])) >> 6) + load(s[run]))
        s[0x15] = lim(-load(s[0xd]))
        b = (load(s[0]) | lo(s[1] << 0)) + ((load(s[2]) | lo(s[3])))
        s[0], s[1] = hi(b), lo(b)
        p = s[0]
        y = lim(mpy(p, lim(load(0x7fffff) - abs(load(p)))))
        x1 = lim(mpy(y, lim(abs(load(y)))))
        lfo = lim(mpy(y, 0x633333) + mpy(x1, 0x733333))
        d = lim(mpy(lfo, s[7]) + load(s[9]) + load(0x100000))
        s[0x16] = hi(load(d & 0x1fff) << 10)
        i = hi(load(d) >> 13)
        wp = s[4]
        i0 = (wp - i) & 0x3ff
        i1 = (i0 - 1) & 0x3ff
        ir = (wp - D0) & 0x3ff
        out = []
        for ch, xin, lp in ((0, xl, 0x11), (LINE, xr, 0x13)):
            t0 = load(L[ch + i0])
            m = lim(mpy(lim(load(L[ch + i1]) - t0), s[0x16]) + t0)
            hp = lim(load(m) - load(s[lp]))
            b = ((load(s[lp]) | lo(s[lp + 1])) + mpy(hp, 5976))
            s[lp], s[lp + 1] = hi(b), lo(b)
            L[ch + wp] = lim(load(xin) + mpy(hp, s[0xb]))
            ref = L[ch + ir]
            out.append(lim(load(ref) + mpy(ref, s[0x15]) + mpy(m, s[0xf])))
        s[4] = (wp + 1) & 0x3ff
        return tuple(out)


def words_of(knobs):
    """Knob values (KNOBS order, 0-127) as the r6 words dsp_host writes."""
    k = list(knobs) + [0] * (9 - len(knobs))
    w = {i: k[i] << 16 for i in range(6)}
    w[0xc] = k[6] << 16
    w[0xd] = k[8] << 16
    return w


def render(left, right, rows, *, base=FX2_FROM, frames=16, extra=None):
    """rows: block -> knob values from that block on. extra: r6 offset -> word (the tempo, LFO bits)."""
    f, out_l, out_r = Flanger(base), [], []
    cur = None
    n = len(left)
    for blk in range((n + frames - 1) // frames):
        if blk in rows:
            cur = words_of(rows[blk])
            cur.update(extra or {})
        seg = list(zip(left[blk * frames:(blk + 1) * frames], right[blk * frames:(blk + 1) * frames]))
        for l, r in f.call(None, seg, cur):
            out_l.append(l)
            out_r.append(r)
    return out_l, out_r
