"""Pitchbox's reference, imported by gen_engine.py, verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). gen_engine.py writes engine.asm from the same constants.

The design is original and standard: a delay-line pitch shifter. The track goes, at half scale, into a stereo ring
in the FX2 slot's buffer; each voice reads it with two heads half a window apart whose delay sweeps at (1 - ratio)
a sample and wraps by the window. One head plays at a time, crossfading near the other's wrap; while a head is silent
it searches nearby offsets for the one whose waveform best matches the playing head (a waveform-matched splice), so
long notes warble less. A second voice at its own interval, optionally delayed, makes it a harmonizer; ARP steps voice
1 through a figure at the project tempo, restarting on the track's trigs. No product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

# The knobs in slot order. PTCH and INTV are stepped -12..+12 semitones (index 0-24); MODE is slot 6.
KNOBS = ("PTCH", "FINE", "INTV", "VOC2", "FDBK", "MIX", "MODE", "TONE", "WIDE", "GLID", "DTUN", "DLY2")
DEFAULTS = (24, 64, 19, 0, 0, 64, 0, 100, 0, 0, 0, 0)
DEAREST = (24, 127, 0, 127, 127, 127, 0, 127, 127, 127, 127, 127)   # no branch in the sample loop: every setting costs the same
MODE_SLOT = 6
MODE_NAMES = ("SMTH", "TIGHT", "GRIT", "ARP")
ARP = 3
SEMIS = tuple(("+" if i > 12 else "") + str(i - 12) for i in range(25))

N = 7680            # frames in the ring; a frame is L then R, so the ring is 2N words
GUARD = 2 * N       # frames 0-31 again after the ring (a head's older sample, the splice's reads past the end)
GUARDN = 32
DUMMY = GUARD + 2 * GUARDN  # the frame every other write's second copy goes to
R = DUMMY + 2       # the buffer words the effect claims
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
SPLICE = ((256, 16), (128, 16), (128, 8))  # the splice's search: offsets +-K samples in steps; a head's delay carries K
# The crossfade as 2S (tri/2 - (S - 1) / 4S), limited to 0..1: M = 2S / 128 (then x128), C = (S - 1) / 4S.
MODES = tuple((q23(2 / L), q23(L / 4096), q23(2 * s / 128), k, st, q23((s - 1) / (4 * s)))
              for L, s, (k, st) in zip(WINDOWS, SHARP, SPLICE))
MODES = MODES + (MODES[0],)  # ARP plays SMTH's window

# 0.5 x 2^(2 yh) for yh in [-0.534, 0.034], least squares, 4th order: 0.025 cents at worst.
EXP_C = (0.500001, 0.693081, 0.479029, 0.21314, 0.054793)
EXPQ = tuple(q23(c) for c in EXP_C)
K_SEMI = q23(2 / 3)         # (index / 128) x 2/3 x 8 = index / 24
K_FINE = q23(1 / 24)        # (FINE - 0.5) / 24: +-50 cents in units of 2400 cents
K_DTUN = q23(30 / 2400)     # DTUN: up to +-30 cents, voice 1 up, voice 2 down
FB_MAX = q23(0.75)         # x (1 - VOC2 / 2): the loop gain stays under 0.85 with both voices fed back
GMIN = 0x000800             # GLID's slowest step a call, 1/4096 (about 1.5 s)
TONE_K0 = q23(onepole(1000))
TONE_KD = q23(onepole(18000) - onepole(1000))
HALF, ONE = 0x400000, 0x7fffff
DLY_K = q23(4410 * 256 / (1 << 21))   # DLY2: up to 100 ms, in samples x 256 (glided)
THETA = 0x00001c            # the drift's phase a sample: about 0.15 Hz (a cycle is 2^24)
DRIFT0, DRIFTA = q23(0.6), q23(0.4)   # DTUN's depth swings 0.2-1.0, voice 1 on a sine, voice 2 on a cosine
SIXTEENTH = 0x1e47f40       # 2 x a sixteenth's samples x tempo24 (a beat is 63,504,000 / tempo24 samples)
TRIG = 0x8000               # the FX2 track's frame word r6+$12: bit 15 set in a trig's frame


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


def div(n, d):
    """The 24-step div routine: floor(N / 2D), N the 48-bit dividend."""
    return n // (2 * d)


def wave(theta):
    """4 t (1 - |t|): a sine's shape from a phase in [-1, 1)."""
    return lim(w56(mpy(theta, lim(ld(ONE) - abs(ld(theta)))) << 2))


def crossfade(phi, m, c):
    """The head at phase phi's gain: 2S (tri/2 - (S - 1) / 4S), limited to 0..1 (S (tri - 1/2) + 1/2)."""
    u = lim(ld(HALF) - abs(ld(phi) - ld(HALF)) - ld(c))
    g = lim(w56(mpy(u, m) << 7))
    return 0 if g < 0 else g


# State, X:(r7+...): $00 the ring's base (Y), $01 live (an FX2-sized slot), $02 the write frame (it counts down, so
# older frames sit at higher addresses); $09 Lr, $0a LQ, $0b M (the crossfade's slope; $3f C, its offset; $33 the tempo last divided for); $0c TONE's k, $0d/$0e its states; runs (value, step a
# sample) $0f/$10 MIX, $11/$12 the wet's level; $13 VOC2 (a call); $15 the feedback, $16 voice 1's right gain, $17 voice
# 2's left gain, $18 the call's input OR'd (nonzero: something came in), $19 its loudest wet; $1a-$1f scratch. Once a
# call: $20 the mode in use (index << 16), $21 a change pending, $22 seeded, $25 GLID's step, $26 quiet, $27 the mode
# asked for; $34 a full call (16 frames since the last, or the first), $35 frames since the last full call; $28-$33 scratch; $36/$37 the guard's address and the dummy frame's; $38 K, $39 the search's step; ARP
# $3a its step, $3b samples into it, $3c a sixteenth's samples; $3d the drift's phase; $3e voice 2's base target (DMIN + K + DLY2), which +c of voice 2 slides to a sample a sample.
# Voice 1 at $40, voice 2 at $50: +0 phase (+1 unused), +2 its step, +3/+4 heads A/B's offsets, +5 the phase last call,
# +6 the head searching (0 none, 1 A, 2 B), +7 the next offset tried, +8 the best so far, +9 its mismatch, +a the
# write frame + DMIN + K + the voice's delay (a sample), +b the step's target, +c DMIN + K + the voice's delay.
RUNS = (0x0f, 0x11)
VOICES = (0x40, 0x50)


class Model:
    def __init__(self):
        self.x = [0] * 0x60
        self.x[0x36], self.x[0x37] = GUARD, DUMMY
        self.y = [0] * R
        self.x[0x01] = 1

    def mode(self, m):
        x = self.x
        x[0x20] = m << 16
        x[0x09], x[0x0a], x[0x0b], x[0x38], x[0x39], x[0x3f] = MODES[m]
        for v in VOICES:
            x[v + 3] = x[v + 4] = x[v + 6] = 0

    def call(self, frames, p):
        x = self.x
        if not x[0x01]:
            return list(frames)
        n = len(frames)
        k = [p.get(i, 0) & 0x7fffff for i in range(6)]
        m = min((p.get(0xc, 0) & 0x7f0000) >> 16, 3)
        tone = (p.get(0xc, 0) & 0x00ff00) << 8
        wide = p.get(0xd, 0) & 0x7f0000
        glid = (p.get(0xd, 0) & 0x00ff00) << 8
        dtun = p.get(0xe, 0) & 0x7f0000
        dly = (p.get(0xe, 0) & 0x00ff00) << 8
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
        # ARP: a sixteenth at the tempo; a trig restarts the figure 0, PTCH, INTV, +12
        t = s24(s24(p.get(0x13, 0)) >> 8)
        t = 0xb40 if t < 0x2d0 else t
        t = 0x1c20 if t > 0x1c20 else t
        if t != x[0x33]:                                   # the division only when the tempo moves; the count
            x[0x33], x[0x3c] = t, div(SIXTEENTH, t)         # starts the sixteenth again (no burst of steps)
            x[0x3b] = 0
        trig = p.get(0x12, 0)
        if trig & TRIG and (trig & 15) < n:                 # a trig in this call: the figure starts at its sample
            x[0x3a], x[0x3b] = 0, n - (trig & 15)
        else:
            x[0x3b] += n
            if x[0x3b] >= x[0x3c]:
                x[0x3b] -= x[0x3c]
                x[0x3a] = (x[0x3a] + 1) & 3
        # a full call is the first, or one that brings 16 frames since the last full one; a light call only counts:
        # every target, step and the splice stay as the last full call left them and the runs hold, so a trig split's
        # two calls never do the work twice in a block
        x[0x34] = 1 if (x[0x35] + n >= 16 or x[0x22] == 0) else 0
        x[0x35] = 0 if x[0x34] else x[0x35] + n
        x[0x3d] = (x[0x3d] + n * THETA) & 0xffffff
        if not x[0x34]:
            x[0x10] = x[0x12] = 0
            return [self.sample(l, r) for l, r in frames]
        p1 = k[0]
        if x[0x20] == ARP << 16:
            p1 = (12 << 16, k[0], k[2], 24 << 16)[x[0x3a]]
        if x[0x34]:
            # the drift: DTUN's depth swings, voice 1 on a sine, voice 2 on a cosine
            sw, cw = wave(x[0x3d]), wave((x[0x3d] + HALF) & 0xffffff)
            dt = lim(mpy(dtun, K_DTUN))
            dt1 = lim(mpy(dt, lim(ld(DRIFT0) + mpy(sw, DRIFTA))))
            dt2 = lim(mpy(dt, lim(ld(DRIFT0) + mpy(cw, DRIFTA))))
            # the pitch of each voice in units of 2400 cents, its phase step's target
            fine = lim(mpy(lim(ld(k[1]) - ld(HALF)), K_FINE))
            x1 = lim(w56(mpy(p1, K_SEMI) << 3) - ld(HALF) + ld(fine) + ld(dt1))
            x2 = lim(w56(mpy(k[2], K_SEMI) << 3) - ld(HALF) + ld(fine) - ld(dt2))
            x[0x4b], x[0x5b] = shift_word(x1), shift_word(x2)
        u = lim(ld(ONE) - ld(glid))
        g = lim(mpy(u, lim(mpy(u, u))))
        x[0x25] = GMIN if g < GMIN else g
        # quiet: the last call's input silent and its wet faint: no feedback, TONE's states cleared
        x[0x26] = 1 if (x[0x18] == 0 and x[0x19] < QUIET) else 0
        x[0x18] = x[0x19] = 0
        if x[0x26]:
            x[0x0d] = x[0x0e] = 0
        v2h = lim(ld(ONE) - (ld(k[3]) >> 1))
        fb = lim(mpy(lim(mpy(k[4], FB_MAX)), v2h))
        x[0x15] = 0 if (x[0x26] or x[0x21]) else fb        # none when quiet or while a MODE change is pending
        x[0x0c] = lim(mpy(lim(mpy(tone, tone)), TONE_KD) + ld(TONE_K0))
        x[0x16] = x[0x17] = lim(ld(ONE) - ld(wide))
        mix = ONE if k[5] >= 0x7f0000 else k[5]
        wl = 0 if x[0x21] else ONE
        x[0x13] = k[3]
        dtgt = hi(w56(mpy(dly, DLY_K)) >> 2)
        x[0x3e] = DMIN + x[0x38] + (dtgt >> 8)              # voice 2's base, which its delay slides to
        if x[0x22] == 0:
            x[0x42], x[0x52] = x[0x4b], x[0x5b]
            for r, tg in zip(RUNS, (mix, wl)):
                x[r] = tg
            x[0x5c] = x[0x3e]
            x[0x22] = 1
        else:
            for v in VOICES:
                x[v + 2] = lim(mac(ld(x[v + 2]), lim(ld(x[v + 11]) - ld(x[v + 2])), x[0x25]))
        x[0x10] = lim(w56((ld(mix) - ld(x[0x0f])) >> 4))
        x[0x12] = lim(w56((ld(wl) - ld(x[0x11])) >> 8))
        x[0x4c] = DMIN + x[0x38]
        if x[0x34]:
            for v in VOICES:
                self.search(v, 1)
        return [self.sample(l, r) for l, r in frames]

    def whole(self, phi):
        a = w56(mpy(phi, self.x[0x0a]) >> 11)
        return s24(a >> 24), (a & 0xffffff) >> 1

    def frame(self, d):
        """A frame's word: wrapped once (a later frame up to 32 on reads into the guard)."""
        return 2 * (d - N if d >= N else d)

    def search(self, v, count):
        """A head silent since its wrap tries `count` more offsets against the playing head's waveform."""
        x, y = self.x, self.y
        pa = x[v]
        pb = (pa + HALF) & 0x7fffff
        da = abs(s24(pa - x[v + 5]))
        db = abs(s24(pb - ((x[v + 5] + HALF) & 0x7fffff)))
        if da > HALF:
            x[v + 6], x[v + 7], x[v + 9] = 1, 0, ONE
        elif db > HALF:
            x[v + 6], x[v + 7], x[v + 9] = 2, 0, ONE
        x[v + 5] = pa
        if x[v + 6] == 0:
            return
        ga = crossfade(pa, x[0x0b], x[0x3f])
        if (ga if x[v + 6] == 1 else lim(ld(ONE) - ld(ga))) != 0:
            x[v + 6] = 0
            return
        me, other = (pa, pb) if x[v + 6] == 1 else (pb, pa)
        oo = x[v + 4] if x[v + 6] == 1 else x[v + 3]
        wd = x[0x02] + x[v + 12]
        ao = self.frame(wd + self.whole(other)[0] + s24(oo))
        dc0 = wd + self.whole(me)[0]
        for _ in range(count):
            if s24(x[v + 7]) > x[0x38]:
                x[v + 6] = 0
                return
            ac = self.frame(dc0 + s24(x[v + 7]))
            a = 0
            for j in range(0, 64, 16):
                a = w56(a + abs(ld(y[ao + j]) - ld(y[ac + j])))
            score = lim(a)
            if score < x[v + 9]:
                x[v + 9], x[v + 8] = score, x[v + 7]
                x[v + 3 + x[v + 6] - 1] = x[v + 7]
            c = s24(x[v + 7])                                # outward from 0: 0, +st, -st, +2st, ...
            x[v + 7] = ((-c + x[0x39]) if c <= 0 else -c) & 0xffffff

    def head(self, v, phi, off):
        """The frame wD + p L + off back and the one older, interpolated: four words in a row."""
        x, y = self.x, self.y
        whole, frac = self.whole(phi)
        at = self.frame(x[v + 10] + whole + s24(off))
        l0, r0, l1, r1 = y[at:at + 4]
        return [lim(mac(ld(l0), lim(ld(l1) - ld(l0)), frac)), lim(mac(ld(r0), lim(ld(r1) - ld(r0)), frac))]

    def voice(self, v):
        x = self.x
        # the phase is 24 bits; its step x Lr is rounded to 24 once a call (at most 0.21 cents off, in SMTH)
        inc = hi(w56((1 << 23) + mpy(x[v + 2], x[0x09])))
        x[v] = (x[v] + inc) & 0x7fffff
        x[v + 10] = x[0x02] + x[v + 12]
        pa = x[v]
        pb = (pa + HALF) & 0x7fffff
        ga = crossfade(pa, x[0x0b], x[0x3f])
        gb = lim(ld(ONE) - ld(ga))
        al, ar = self.head(v, pa, x[v + 3])
        pl, pr = lim(mpy(al, ga)), lim(mpy(ar, ga))
        bl, br = self.head(v, pb, x[v + 4])
        return lim(mac(ld(pl), bl, gb)), lim(mac(ld(pr), br, gb))

    def sample(self, left, right):
        x, y = self.x, self.y
        for r in RUNS:
            x[r] = run_add(x[r], x[r + 1])
        x[0x18] = (x[0x18] | left | right) & 0xffffff
        v1l, v1r = self.voice(0x40)
        d = x[0x3e] - x[0x5c]                                # voice 2's delay slides a sample a sample (no jump)
        x[0x5c] += 1 if d > 0 else (-1 if d < 0 else 0)
        v2l, v2r = self.voice(0x50)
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
        g = GUARD + 2 * w if w < GUARDN else DUMMY              # frames 0-31 again after the ring, else the dummy
        y[g], y[g + 1] = fl, fr
        x[0x02] = N - 1 if w == 0 else w - 1
        dry = lim(ld(ONE) - ld(x[0x0f]))
        mw = lim(mpy(x[0x0f], x[0x11]))                         # MIX x the wet's level (a MODE change's fade)
        out = []
        for d, tt in ((left, tl), (right, tr)):
            wet = lim(w56(ld(tt) << 1))
            out.append(lim(mac(mpy(wet, mw), d, dry)))
        return tuple(out)


def pblock(values, raw=None):
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, live=True, raws=None):
    """raws: {block: {offset: word}} written for that block only (a trig's frame word, say)."""
    m = Model()
    m.x[0x01] = 1 if live else 0
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        rw = dict(raw or {})
        rw.update((raws or {}).get(blk, {}))
        p = pblock(cur, rw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            if not part:
                continue
            for l, r in m.call(part, p):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
