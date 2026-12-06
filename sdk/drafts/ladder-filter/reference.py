"""Ladder Filter's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render
must match it to the bit (verify.py). Every constant engine.asm loads is here, and FORMULAS says where each one
comes from, so test_reference.py can hold the hex to the design without any tools.

The design is Modwerk's own, from textbook parts:
  LADR  four one-pole low-passes in a row with the fourth fed back through a soft clipper (the transistor-ladder
        layout, as in Stilson and Smith's analysis of the analog ladder for digital implementation,
        ICMC 1996, with the one-sample feedback delay they describe), 24 dB an octave;
  LP12, BP12, HP12  the trapezoidal state-variable filter (Zavalishin, "The Art of VA Filter Design", 2012;
        Simper, "Linear Trapezoidal Integrated State Variable Filter", 2013), 12 dB an octave.
The cutoff is an octave value: FREQ, plus an envelope follower (ENV, signed) and a triangle LFO at the project's
tempo (LFO depth, RATE in note lengths). Coefficients are worked out once a call and ramp over the call's
samples; MIX glides per sample. At the defaults the effect is an exact passthrough.

Units: the cutoff c is in octaves / 16 above 20 Hz (one octave is $080000).
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("FREQ", "RES", "DRIV", "ENV", "LFO", "MIX", "MODE", "RATE")
DEFAULTS = (127, 0, 0, 64, 0, 127, 0, 4)
DEAREST = (64, 127, 127, 127, 127, 64, 1, 0)       # the 12 dB loop is the dearer one; everything moves
MODES = ("LADR", "LP12", "BP12", "HP12")
RATES = ("1/16", "1/8", "1/4", "1/2", "1BAR", "2BAR", "4BAR", "8BAR")
RATE_BEATS = tuple(0.25 * 2 ** i for i in range(8))

G0 = math.pi * 20 / FS                     # g = tan(pi fc / fs) ~ pi fc / fs at 20 Hz
TOP_OCT = math.log2(math.tan(math.pi * 16000 / FS) / G0)   # FREQ 127: g of 16 kHz, 10.58 octaves up
CF = 0x55460c            # FREQ word x CF = c: FREQ 127 lands on TOP_OCT
CTOP = 0x549b80          # c's ceiling, TOP_OCT / 16
T = tuple(round(G0 * 2 ** n / 2 * Q) for n in range(11))   # g / 4 = T[n] x (2^f / 2)
E1H, E2H = 0x2a41b3, 0x15be4d          # 2^f / 2 ~ 1/2 + f (E1H + E2H f), exact at both ends (0.27 % at worst)
HALF = 0x400000
KL = 0x7ccccd            # 0.975: LADR's feedback k = 4 x 0.975 x RES; LP12..HP12's k = 2 (0.025 + 0.975 (1-RES)^2)
KH0 = 0x033333           # 0.025
NTHIRD = 0xd55555        # -1/3, the soft clipper's cube
RS32 = 0x00edc6          # 32 / (0.1 s x fs): the envelope lets go over about 100 ms
D2 = tuple(0x080000 << n for n in range(4))    # DRIV: x D / 32, D = 2^(4 DRIV / 128), 1 to 16
# The LFO's phase is 48 bits, one cycle; a call adds (2 tempo24 n7) K[RATE] twice over, so K = 2^48 / (60 fs 24
# beats) / 4 per tempo24-sample.
K = tuple(round(2 ** 48 / (60 * FS * 24 * b) / 4) for b in RATE_BEATS)
REST = 22050             # half a second of digital silence in: the filter rests (states cleared)
TEMPO_DEFAULT, TEMPO_LO, TEMPO_HI = 2880, 720, 7200     # tempo24: 120 BPM when none, 30 to 300 BPM

FORMULAS = {
    "CF": (CF, TOP_OCT / 16 * 128 / 127),
    "CTOP": (CTOP, TOP_OCT / 16),
    "E1H": (E1H, 0.33013), "E2H": (E2H, 0.16987),
    "KL": (KL, 0.975), "KH0": (KH0, 0.025), "NTHIRD": (NTHIRD, -1 / 3),
    "RS32": (RS32, 32 / (0.1 * FS)),
    **{f"T{n}": (T[n], G0 * 2 ** n / 2) for n in range(11)},
}

# state words, offsets from r7
S_D2, S_T, S_K = 0x00, 0x04, 0x0f
S_MODE, S_TOFF, S_ENV, S_PK, S_PHI, S_PLO = 0x17, 0x18, 0x19, 0x1a, 0x1b, 0x1c
S_MT, S_MR, S_NMR = 0x1d, 0x1e, 0x1f
S_IDLE = 0x35          # samples since the input was last non-zero, up to REST
S_TGT, S_RUN, S_STEP, S_W = 0x20, 0x26, 0x2c, 0x32
S_L, S_R, S_END = 0x36, 0x3e, 0x46


# ---- the fixed-point arithmetic ---------------------------------------------

def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def lim(a):
    """move a,x0: the limiter."""
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    """move a1,x0: the middle word, unlimited."""
    return s24(a >> 24)


def ld(x):
    return s24(x) << 24


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def exp2h(fr):
    """2^fr / 2 for fr in [0, 1) as a word."""
    y = lim(mpy(fr, E2H) + ld(E1H))
    return lim(mpy(fr, y) + ld(HALF))


def div(n, d):
    """24 div steps of n (in a1) by d: floor(n 2^23 / d), 0 <= n < d."""
    return (n << 23) // d


def clip3(v):
    """v - v^3 / 3: the soft clipper, 2/3 at full scale."""
    v2 = lim(mpy(v, v))
    v3 = lim(mpy(v2, v))
    return lim(mpy(v3, NTHIRD) + ld(v))


class Model:
    """One instance of engine.asm. call(frames, words) runs one proc on [(left, right)] with the twelve knob words
    as dsp_host lays them out (page 1 at 0-5, page 2 at $c-$e) and returns [(left, right)]."""

    def __init__(self, fx2=True):
        self.x = [0] * S_END
        x = self.x
        for n in range(4):
            x[S_D2 + n] = D2[n]
        for n in range(11):
            x[S_T + n] = T[n]
        for n in range(8):
            x[S_K + n] = K[n]
        x[S_TOFF] = 0x13 if fx2 else 0x19

    def call(self, frames, p, tempo_word=0):
        x = self.x
        n7 = len(frames)
        f, r, d, e, lfo, m = (s24(w) & 0x7fffff for w in p[:6])
        page2 = s24(p[0xc])
        mode = (page2 & 0x7f0000) >> 16
        mode = 0 if mode > 3 else mode
        rate = (page2 & 0x007f00) >> 8
        rate = 7 if rate > 7 else rate
        # MIX: 0 at the defaults (an exact passthrough), else the knob
        idle = ((f & 0x7f0000) == 0x7f0000 and (r & 0x7f0000) == 0 and (d & 0x7f0000) == 0
                and (e & 0x7f0000) == 0x400000 and (lfo & 0x7f0000) == 0)
        mt = 0 if idle else (0x7fffff if m >= 0x7f0000 else m)
        x[S_MT] = mt
        # tempo24 and the LFO's phase
        t = (s24(tempo_word) >> 8)
        t = TEMPO_DEFAULT if t < TEMPO_LO else t
        t = TEMPO_HI if t > TEMPO_HI else t
        tn = mpy(t, n7) & 0xffffff                   # a0: 2 t n7
        inc = mpy(tn, x[S_K + rate])
        ph = ((x[S_PHI] & 0xffffff) << 24) + x[S_PLO] + inc
        x[S_PHI], x[S_PLO] = s24(ph >> 24), ph & 0xffffff
        a = abs(ld(x[S_PHI]))
        tri = lim(w56(a << 1) - ld(HALF) - ld(HALF))
        cl = lim(mpy(tri, lfo) >> 2)
        # the envelope: the last call's peak, then it lets go
        env = x[S_ENV]
        env = x[S_PK] if x[S_PK] > env else env
        # rest: after REST samples of digital silence in, the filter states go to 0 (no fixed-point limit cycle)
        idle_n = 0 if x[S_PK] else x[S_IDLE] + n7
        x[S_IDLE] = REST if idle_n > REST else idle_n
        if x[S_IDLE] == REST:
            for i in range(S_L, S_END):
                x[i] = 0
        rel = lim(mpy(n7 << 18, RS32))
        env = lim(mac(ld(env), env, lim(-ld(rel))))
        x[S_ENV], x[S_PK] = env, 0
        # the cutoff, clamped; g / 4 = T[n] (2^fr / 2)
        c = mac(mac(ld(cl), f, CF), lim(ld(e) - ld(HALF)), env)
        c = 0 if c < 0 else c
        c = ld(CTOP) if c > ld(CTOP) else c
        cw = lim(c)
        n = cw >> 19
        fr = (cw & 0x07ffff) << 4
        gq = lim(mpy(x[S_T + n], exp2h(fr)))
        # DRIV: D / 32
        dn = d >> 21
        dw = lim(mpy(x[S_D2 + dn], exp2h((d & 0x1fffff) << 2)))
        gw = 0x7fffff - d                           # the output gain: 1 - DRIV, at least 0.7
        gw = 0x59999a if gw < 0x59999a else gw
        tg = [0] * 6
        tg[5] = gw
        if mode == 0:
            kq = lim(mpy(r, KL))
            tg[0] = div(gq, gq + 0x100000)            # G = 2g / (1 + 2g)
            tg[1] = lim(-ld(kq))
            tg[2] = lim(mpy(lim((ld(kq) >> 1) + ld(0x200000)), gw))   # (1 + k/2) / 4 x out
            w = (0, 0, 0)
        else:
            om = 0x7fffff - r
            kh = lim(mpy(lim(mpy(om, om)), KL) + ld(KH0))
            den = lim((mpy(gq, gq) >> 1) + (mpy(gq, kh) >> 2) + ld(0x040000))
            a1 = div(0x040000, den)                    # 1 / (1 + g^2 + g k)
            a2 = lim(w56(mpy(gq, a1) << 2))
            tg[0], tg[1] = a1, a2
            tg[2] = lim(w56(mpy(gq, a2) << 2))
            tg[3] = lim(-ld(kh))
            w = ((0x7fffff, 0, 0), (0, 0x7fffff, 0), (0, 0, 0x7fffff))[mode - 1]
        tg[4] = dw
        for i in range(6):
            x[S_TGT + i] = tg[i]
        x[S_W], x[S_W + 1], x[S_W + 2] = w
        # a new MODE (or the first call): coefficients and MIX start on their targets, the filter from rest
        if x[S_MODE] != mode + 1:
            for i in range(6):
                x[S_RUN + i] = tg[i]
            for i in range(S_L, S_END):
                x[i] = 0
            if x[S_MODE] == 0:
                x[S_MR] = mt
            else:
                x[S_MR] = 0
            x[S_MODE] = mode + 1
        for i in range(6):
            x[S_STEP + i] = hi((ld(x[S_TGT + i]) - ld(x[S_RUN + i])) >> 4)
        if abs(ld(x[S_MT]) - ld(x[S_MR])) < ld(64):
            x[S_MR] = x[S_MT]
        out = []
        for left, right in frames:
            for i in range(6):
                x[S_RUN + i] = hi(ld(x[S_RUN + i]) + ld(x[S_STEP + i]))
            x[S_MR] = hi(((ld(x[S_MT]) - ld(x[S_MR])) >> 6) + ld(x[S_MR]))
            x[S_NMR] = lim(-ld(x[S_MR]))
            chan = self.ladder if mode == 0 else self.svf
            out.append((chan(left, S_L), chan(right, S_R)))
        return out

    def peak(self, v):
        x = self.x
        a = abs(ld(v))
        x[S_PK] = lim(a) if a > ld(x[S_PK]) else x[S_PK]

    def mix(self, dry, wet):
        x = self.x
        return lim(mac(mac(ld(dry), wet, x[S_MR]), dry, x[S_NMR]))

    def ladder(self, dry, b):
        x, run = self.x, self.x[S_RUN:S_RUN + 6]
        self.peak(dry)
        a = w56(mpy(dry, run[4]) << 1)
        a = mac(a, x[b + 6], run[1])
        v = lim(w56(a << 3))
        u = clip3(v)
        inp = ld(u) >> 1
        for i in range(4):
            s = b + 2 * i
            acc = ld(x[s]) + (x[s + 1] & 0xffffff)
            dd = lim(inp - ld(x[s]))
            acc = mac(acc, dd, run[0])
            x[s], x[s + 1] = hi(acc), acc & 0xffffff
            inp = ld(x[s])
        wet = lim(w56(mpy(x[b + 6], run[2]) << 4))
        return self.mix(dry, wet)

    def svf(self, dry, b):
        x, run = self.x, self.x[S_RUN:S_RUN + 6]
        self.peak(dry)
        xd = lim(w56(mpy(dry, run[4]) << 4))
        u16 = ld(clip3(xd)) >> 4
        ic1, ic2 = x[b], x[b + 1]
        v3 = lim(u16 - ld(ic2))
        v1 = lim(mac(mpy(ic1, run[0]), v3, run[1]))
        v2 = lim(mac(mac(ld(ic2), ic1, run[1]), v3, run[2]))
        x[b] = lim(w56(ld(v1) << 1) - ld(ic1))
        x[b + 1] = lim(w56(ld(v2) << 1) - ld(ic2))
        hp = lim(mac(mac(u16 - ld(v2), v1, run[3]), v1, run[3]))
        y = lim(mac(mac(mpy(v2, x[S_W]), v1, x[S_W + 1]), hp, x[S_W + 2]))
        wet = lim(w56(mpy(y, run[5]) << 5))
        return self.mix(dry, wet)


def words(values, pw=None):
    """dsp_host's knob words: page 1 value << 16 (plus any fraction bits in pw), page 2 at $c-$e."""
    v = list(values) + [0] * (12 - len(values))
    pw = pw or {}
    out = [(v[i] << 16) | pw.get(i, 0) for i in range(6)] + [0] * 9
    for w in range(3):
        out[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    return out


def render(left, right, knob_rows, frames=16, split=0, pwords=None, tempo=0, fx2=True):
    """dsp_host's schedule: blocks of `frames`, a knob row per block (block -> values from then on), a split call
    first when split > 0. tempo: BPM as dsp_host -tempo publishes it (0: none)."""
    m = Model(fx2)
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    tw = ((int(tempo * 24 + 0.5) & 0xffff) << 8) if tempo else 0
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        p = words(cur, pwords)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for part in ([fr[:split], fr[split:]] if split else [fr]):
            for l, r in m.call(part, p, tw):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m
