"""Drivebox's reference, imported by verify.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render must
match it to the bit (verify.py). The design is original: four voicings of one heavy distortion, each a standard circuit
technique built from one-pole filters and the cubic c + W (c - c^3):

    CRNCH  a single stage into a hard knee (a nearly hard clip), a slight mid bump before it
    SAW    a strong upper-mid push into two cascaded stages, the lows and highs lifted after
    METAL  a tight low cut into two high-gain stages, a full three-band EQ after
    TUBE   a biased single soft stage (even harmonics), which SAG squashes and blooms with the level

Per channel: the input (halved) through TIGHT's high-pass, the mode's pre-emphasis band (a one-pole band added
back), a band-limit into the clipper that narrows as GAIN rises, the drive, the stage(s), a three-band EQ split around
MIDF (low, mid, high at LOW, MID and HIGH x the mode's voicing; PRES lifts the highs), a two-pole cabinet roll-off (PRES
opens it), LEVL, a DC blocker after it (the biased voicings), the gate, and MIX against the dry. LEVL, MIX and the gate
glide to their targets over a call. A MODE change fades the effect out and swaps the voicing once it is silent. No
product's code, tables or names.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("GAIN", "LOW", "MID", "HIGH", "LEVL", "MIX", "MODE", "MIDF", "TIGHT", "GATE", "PRES", "SAG")
DEFAULTS = (64, 64, 64, 64, 64, 127, 0, 64, 32, 0, 32, 0)
DEAREST = (127, 127, 127, 127, 127, 96, 2, 127, 127, 127, 127, 127)
MODE_SLOT = 6
MODE_NAMES = ("CRNCH", "SAW", "METAL", "TUBE")


def onepole(hz):
    """A one-pole's coefficient at 44.1 kHz."""
    return 1 - math.exp(-2 * math.pi * hz / FS)


def q23(v):
    return round(v * Q) & 0xffffff


# Knob sweeps: TIGHT's high-pass from 20 Hz to 900 Hz; MIDF's centre from 200 Hz to 3 kHz, the EQ's splits at it / 2.2
# and x 2.2.
def sweep(f0, f1, n):
    """A knob's sweep as k0 + (k1 - k0) t^n: exact at both ends (the README's figures), n chosen for the closest fit
    to an even sweep in Hz between them."""
    return (q23(onepole(f0)), q23(onepole(f1) - onepole(f0)), n)


TIGHT_FIT = sweep(20, 900, 3)
SPLIT_LO = sweep(200 / 2.2, 3000 / 2.2, 2)
SPLIT_HI = sweep(200 * 2.2, 3000 * 2.2, 2)
KD = q23(onepole(10))       # the DC blocker
LV = 0x200000               # LEVL: v/128 x 0.25 x 8, so 64 is x 1 and 127 about x 2 (+6 dB)
GATE_MAX = q23(0.12)        # GATE 127's threshold on the level follower
SAG_G = 0x600000            # SAG 127 at full level takes 0.75 of the drive away
SAG_B = 0x400000            # and, on TUBE (SB_ON), shifts the bias by 0.5 x the level
PRES_H = q23(0.35 / 2)      # PRES 127 adds this to the high band's gain (/4, so HIGH and PRES never saturate)
KB0 = q23(onepole(12000))   # the band into the clipper: 12 kHz at GAIN 0, narrowing to 5 kHz at 127 (less fizz)
KBR = q23(onepole(12000) - onepole(5000))
HOLD = 2048                 # the gate holds open this many samples (about 46 ms) after the level falls below half

# Mode constants, offset -> word, as engine.asm's dbmd stores them.
KPL, KPH, PB, G0, G1, W, BIAS, G2, VL, VM, VH, KC0, KCR = range(0x40, 0x4d)
SB_ON = 0x4e                # the mode's share of SAG's bias shift: TUBE whole, the others none (they stay symmetric)
_MODE = {
    # pre-band lo/hi Hz, band x, drive G0/G1, W, bias, stage 2 (/256), voicing L/M/H (x2), cabinet Hz at PRES 0 / 127
    0: dict(pl=500, ph=4000, pb=0.15, g0=0.02, g1=0.25, w=0.05, bias=0.0, g2=0, vl=0.5, vm=0.55, vh=0.5, c0=5500, c1=9500),
    1: dict(pl=700, ph=2500, pb=0.6, g0=0.04, g1=0.3, w=0.5, bias=0.0, g2=8, vl=0.9, vm=0.35, vh=0.85, c0=6000, c1=10000),
    2: dict(pl=250, ph=1500, pb=0.25, g0=0.05, g1=0.4, w=0.5, bias=0.0, g2=12, vl=0.6, vm=0.5, vh=0.6, c0=6500, c1=11000),
    3: dict(pl=300, ph=3000, pb=0.1, g0=0.01, g1=0.15, w=0.6, bias=0.35, g2=0, vl=0.55, vm=0.5, vh=0.45, c0=4500, c1=8000),
}
MODES = {}
for _m, _d in _MODE.items():
    MODES[_m] = {KPL: q23(onepole(_d["pl"])), KPH: q23(onepole(_d["ph"])), PB: q23(_d["pb"]), G0: q23(_d["g0"]),
                 G1: q23(_d["g1"]), W: q23(_d["w"]), BIAS: q23(_d["bias"]), G2: (_d["g2"] << 16) & 0xffffff,
                 VL: q23(_d["vl"] / 2), VM: q23(_d["vm"] / 2), VH: q23(_d["vh"] / 2), KC0: q23(onepole(_d["c0"])),
                 KCR: q23(onepole(_d["c1"]) - onepole(_d["c0"])), SB_ON: SAG_B if _m == 3 else 0}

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


def curve(a, w):
    """The clamp and the cubic, from an accumulator: c + W (c - c^3), c = the limited value of a."""
    c = lim(a)
    b = lim(mpy(c, c))
    b = mpy(c, b)
    t = lim(ld(c) - b)
    return ld(c) + mpy(w, t)


def sweep_k(t, p):
    """k0 + d t^n (n 2 or 3), from a sweep()."""
    tn = lim(mpy(t, t))
    if p[2] == 3:
        tn = lim(mpy(t, tn))
    return lim(mpy(tn, p[1]) + ld(p[0]))


# State, X:(r7+...). Per channel at base 0 (left) or $10 (right): +0/+1 TIGHT's low-pass (48-bit), +2 the pre band's
# low one-pole, +4 its high one-pole, +5 the EQ's low split, +7 its high split, +8 and +3 the cabinet's two poles, +9/+a the DC blocker
# (48-bit; one stage only), +b the dry, +c the band into the clipper. Once a call: $20 the drive, $22 low, $24 mid, $26 high. Runs (value, step a
# sample): $28 level, $2a MIX, $2c the gate. $2e the clipper band's k, $2f the gate's hold. $30 TIGHT's k, $31/$32 the splits' k, $33 the cabinet's k, $34 the effective bias,
# $35 curve(bias), $36 the mode in use, $37 a mode change pending, $38 seeded, $39 the level follower, $3a the call's
# peak (halved), $3b the gate's threshold. $40-$4c the mode's constants.
RUNS = (0x28, 0x2a, 0x2c)    # glided a sample; the drive and the EQ's gains ($20-$26) are set once a call


class Model:
    def __init__(self):
        self.x = [0] * 0x50

    def mode(self, m):
        x = self.x
        x[0x36] = m
        x[0x09] = x[0x0a] = x[0x19] = x[0x1a] = 0                                  # the DC blockers start clean
        for off, word in MODES[m].items():
            x[off] = s24(word)

    def call(self, frames, p):
        x = self.x
        n = len(frames)
        k = [p.get(i, 0) & 0x7fffff for i in range(6)]
        m = min((p.get(0xc, 0) & 0x7f0000) >> 16, 3)
        midf = (p.get(0xc, 0) & 0x00ff00) << 8
        tight = p.get(0xd, 0) & 0x7f0000
        gate = (p.get(0xd, 0) & 0x00ff00) << 8
        pres = p.get(0xe, 0) & 0x7f0000
        sag = (p.get(0xe, 0) & 0x00ff00) << 8
        # the mode: at the first call at once; a change fades the effect out this call and applies at the next
        if x[0x38] == 0:
            self.mode(m)
            x[0x37] = 0
        elif x[0x37]:
            if x[0x28] <= 0:                                                      # faded out: swap now
                self.mode(m)
                x[0x37] = 0
        elif m != x[0x36]:
            x[0x37] = 1
        # the level follower: the last call's peak, a quarter of the way up, a 32nd down
        pk = lim(w56(ld(x[0x3a]) << 1))
        x[0x39] = hi(((ld(pk) - ld(x[0x39])) >> (2 if pk > x[0x39] else 5)) + ld(x[0x39]))
        x[0x3a] = 0
        env = x[0x39]
        # targets
        sq = lambda v: lim(mpy(v, v))                                              # noqa: E731
        drive = lim(mpy(k[0], x[G1]) + ld(x[G0]))
        drive = lim(mpy(drive, lim(ld(0x7fffff) - mpy(env, lim(mpy(sag, SAG_G))))))   # SAG squashes the drive
        lo = lim(mpy(sq(k[1]), x[VL]))
        mid = lim(mpy(sq(k[2]), x[VM]))
        high = lim(mpy(sq(k[3]), x[VH]) + mpy(pres, PRES_H))
        lvl = 0 if x[0x37] else lim(mpy(k[4], LV))
        mix = 0x7fffff if k[5] >= 0x7f0000 else k[5]
        x[0x30] = sweep_k(tight, TIGHT_FIT)
        x[0x31] = sweep_k(midf, SPLIT_LO)
        x[0x32] = sweep_k(midf, SPLIT_HI)
        x[0x33] = lim(mpy(pres, x[KCR]) + ld(x[KC0]))
        x[0x34] = lim(mpy(env, lim(mpy(sag, x[SB_ON]))) + ld(x[BIAS]))        # SAG blooms TUBE's bias with the level
        x[0x35] = lim(curve(ld(x[0x34]), x[W]))
        # the gate: open (1) with GATE 0 or the follower above its threshold, else shut
        x[0x3b] = lim(mpy(sq(gate), GATE_MAX))
        x[0x2e] = lim(ld(KB0) - mpy(k[0], KBR))                                  # the band into the clipper
        # the gate: open above the threshold (and held), staying open down to half of it, closing after the hold
        if env > x[0x3b]:
            x[0x2f] = HOLD
        elif x[0x2f] > 0 and not env > (x[0x3b] >> 1):
            x[0x2f] = max(x[0x2f] - n, 0)
        g = 0x7fffff if (gate == 0 or x[0x2f] > 0) else 0
        x[0x20], x[0x22], x[0x24], x[0x26] = drive, lo, mid, high
        tg = (lvl, mix, g)
        if x[0x38] == 0:
            for r, t in zip(RUNS, tg):
                x[r] = t
            x[0x38] = 1
        for r, t in zip(RUNS[:2], tg[:2]):
            x[r + 1] = lim(w56((ld(t) - ld(x[r])) >> 4))
        x[0x2d] = lim(w56((ld(g) - ld(x[0x2c])) >> (4 if g > x[0x2c] else 9)))
        out = [self.sample(l, r) for l, r in frames]
        return out

    def op48(self, base, inp, kk):
        x = self.x
        b = ld(x[base]) + (x[base + 1] & 0xffffff)
        b = mac(b, lim(ld(inp) - ld(x[base])), kk)
        x[base], x[base + 1] = hi(b), b & 0xffffff
        return x[base]

    def op24(self, at, inp, kk):
        x = self.x
        x[at] = hi(mac(ld(x[at]), lim(ld(inp) - ld(x[at])), kk))
        return x[at]

    def sample(self, left, right):
        x = self.x
        for r in RUNS:
            x[r] = lim(ld(x[r]) + ld(x[r + 1]))
        return tuple(self.channel(b, s) for b, s in ((0x00, left), (0x10, right)))

    def channel(self, b, s):
        x = self.x
        x[b + 0xb] = s
        h = hi(ld(s) >> 1)
        x[0x3a] = max(x[0x3a], hi(abs(ld(s) >> 1)))                              # the call's peak (halved, its fraction kept)
        hp = lim(ld(h) - ld(self.op48(b + 0, h, x[0x30])))                       # TIGHT
        bl = self.op24(b + 2, hp, x[KPL])
        bh = self.op24(b + 4, hp, x[KPH])
        pre = lim(ld(hp) + w56(mpy(lim(ld(bh) - ld(bl)), x[PB]) << 3))           # the pre-emphasis band, x8
        pre = self.op24(b + 0xc, pre, x[0x2e])                                    # band-limited into the clipper
        a = w56(mpy(pre, x[0x20]) << 9)                                           # the drive, x512
        if x[G2]:                                                                  # two stages: soft, then a hard clip
            s1 = lim(curve(a, x[W]) >> 1)
            q = lim(ld(lim(w56(mpy(s1, x[G2]) << 9))) >> 2)
        else:                                                                      # one, biased, less the bias's curve
            q = lim((curve(w56(a + ld(x[0x34])), x[W]) - ld(x[0x35])) >> 2)
        el = self.op24(b + 5, q, x[0x31])
        eh = self.op24(b + 7, q, x[0x32])
        e = mpy(el, x[0x22])
        e = mac(e, lim(ld(eh) - ld(el)), x[0x24])
        e = mac(e, lim(ld(q) - ld(eh)), x[0x26])
        e = lim(w56(e << 4))                                                      # the EQ, x16
        c = self.op24(b + 8, e, x[0x33])                                          # the cabinet: two poles, 12 dB/oct
        c = self.op24(b + 3, c, x[0x33])
        v = lim(w56(mpy(c, x[0x28]) << 3))                                        # LEVL x8 (it may clip)
        if not x[G2]:                                                              # biased: block the DC after the
            v = lim(ld(v) - ld(self.op48(b + 9, v, KD)))                          # level, so clipping adds none
        wet = lim(mpy(v, x[0x2c]))                                                 # the gate
        return lim(ld(x[b + 0xb]) + mpy(lim(ld(wet) - ld(x[b + 0xb])), x[0x2a]))  # MIX


def pblock(values, raw=None):
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None):
    m = Model()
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
