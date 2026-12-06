# SPDX-License-Identifier: MIT
"""Tapekeys, the reference model: an original tape-replay keyboard effect for FX1 or FX2 of any track.

Each trig of the track starts a note on its own strip of tape. The effect plays the track through a short stereo ring
with a read head that starts on the input at the trig and then falls behind it:
- the get-up: the note starts flat (up to 4 %, GTUP) and rises to pitch over about 60 ms, as the pinch roller grabs;
- the note's own offset: each note plays slightly flat by its own random amount and at its own level (SPRD), as each
  key had its own worn tape; the offset is limited so the head never outruns the ring over the whole TAPE length;
- a swell (SWEL) brings the note in, from 2 ms to half a second;
- the tape runs out: TAPE seconds after the trig the note ends, cut or faded (END), and the track's own sound comes
  back as the note goes (5 ms or 250 ms, END's own pace), so a trig that does not fire (a condition, a sparse pattern) never leaves the track silent;
- mechanics: MECH, the running machine under the note: a little hiss and rumble, the motor's hum, a soft tick and a
  slight level wobble at each turn of the capstan, the tape's sparse scrape, and a clunk when the tape runs out and
  springs back; CLIK, the roller's thunk at each trig, rounded (it rises over about 3 ms and dies over 40 ms);
- TONE rolls off the top; MIX blends with the dry track.

Before the track's first trig it passes dry. Integer arithmetic as the DSP does it: engine.asm matches it bit for bit.
"""
import math

FS = 44100.0
Q = 1 << 23

KNOBS = ("TAPE", "SWEL", "GTUP", "SPRD", "MECH", "MIX", "END", "TONE", "CLIK")
COUNTS = (12, 128, 128, 128, 128, 128, 2, 128, 128)
DEFAULTS = (7, 30, 40, 50, 30, 127, 0, 90, 30)
DEAREST = (11, 127, 127, 127, 127, 64, 1, 127, 127)
END_SLOT = 6
TAPE_LABELS = tuple(f"{i + 1}s" for i in range(12))
END_NAMES = ("CUT", "FADE")

NF = 1500                 # frames in the ring (L then R); a guard frame after it repeats frame 0
GUARD = 2 * NF
R = 2 * NF + 2            # the buffer words the effect claims (an FX1 slot gives 3,072)
DMAXQ = (NF - 2) << 12    # the head's furthest delay, frames in Q12
TRIG = 0x8000             # the track's frame word: bit 15 in a trig's frame, the low nibble its sample
FULL = 0x7fffff


def q23(v):
    return max(-Q, min(Q - 1, int(round(v * Q))))


def onepole(hz):
    return 1.0 - math.exp(-2 * math.pi * hz / FS)


GDEP = 164                                   # the get-up's start: 164 / 4096 of a frame a sample, 4 % flat
KG = q23(math.exp(-1 / (0.06 * FS)))         # the get-up decays over about 60 ms
SPRK = 29                                    # SPRD: a note's offset up to 28 / 4096 a sample (about 12 cents)
LVK = q23(0.126)                             # SPRD: a note's level up to +-0.125 about 0.5 (about +-2 dB)
GT = int(GDEP / (1 - KG / Q)) + 1            # the most the get-up adds to the delay
CAPN = (DMAXQ - GT) // 44100
CAPS = tuple(CAPN // (t + 1) for t in range(12))   # a note's offset at most, so the head stays in the ring
KS_SLOW = q23(1 / (0.5 * FS))
KS_D = q23(1 / (0.002 * FS)) - KS_SLOW       # SWEL: k = slow + (1 - SWEL)^4 (fast - slow)
KCUT = q23(1 / (0.005 * FS))
KFADE = q23(1 / (0.25 * FS))
KT_LO = q23(onepole(1500))
KT_D = q23(onepole(16000)) - KT_LO
KH = q23(onepole(4000))                      # head noise: white noise through 4 kHz
NKH = FULL - KH
KTL = q23(onepole(150))                      # the rumble: noise through 150 Hz; the thunk: through it twice
NKTL = FULL - KTL
KTH = q23(math.exp(-1 / (0.04 * FS)))        # the thunk dies over about 40 ms
KTA = q23(math.exp(-1 / (0.0025 * FS)))      # and rises over about 3 ms (the difference of two decays)
HEADK = q23(0.0075)
RUMK = q23(0.1)
THK = q23(0.2)
HUMK = q23(0.004)                            # the motor: a 48 Hz hum and a little of its octave
H2K = q23(0.4)
HINC = int(round(48 / FS * (1 << 24)))
CINC = int(round(5.3 / FS * (1 << 23)))      # the capstan turns about 5.3 times a second
CAPA = q23(0.6)                              # its tick's size; a scrape's is random, up to 0.5
KTK = q23(math.exp(-1 / (0.005 * FS)))       # a tick dies over 5 ms and rises over 0.7 ms
KTK2 = q23(math.exp(-1 / (0.0007 * FS)))
TICKK = q23(0.05)
SCRK = 4800                                  # scrapes: up to 4800 / 2^23 a sample (about 25 a second)
WDK = q23(0.04)                              # the capstan's level wobble: up to +-4 %
CLUNKK = q23(0.15)                           # the return clunk's size at MECH full
ONE = FULL
LCG_K = 0x01f2d5
LCG_C = 0x0002b5
SILENT = 0x2000                              # a faded note under this is cut to 0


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


def wave(t):
    """4 t (1 - |t|): a sine's shape from a phase in [-1, 1)."""
    return lim(w56(mpy(t, lim(ld(ONE) - abs(ld(t)))) << 2))


# state words, X:(r7 + offset)
BASE, FX1, W, D, O, G, ENV, TGT, STARTED, CNT, TH, HL, TL, FL, FR, LVL, NOISE, POS = range(18)
TS, KS, KE, KT, NKT, HM, TM, MX, DRY, G0, SPR, TAPE = range(0x12, 0x1e)
RM, TL2, TA, HP, CP, TK, TK2, THR, WD, HUM, TKL, CM, TLV = range(0x2c, 0x39)
LATCH, PEND = 0x3b, 0x3c
U = 0x3d                                     # the dry's dip under full: 0 = the whole dry (as init clears it)
STATE = 0x3e


class Model:
    def __init__(self, base=0x4000):
        self.x = [0] * STATE
        self.x[BASE] = base
        self.x[FX1] = 1 if base < 0x4000 else 0
        self.y = [0] * R

    def lcg(self):
        x = self.x
        x[NOISE] = (s24(x[NOISE]) * LCG_K + LCG_C) & 0xffffff
        return x[NOISE]

    def knobs(self, p):
        x = self.x
        t = min((p.get(0, 0) & 0x7f0000) >> 16, 11)
        x[TAPE] = t
        x[TS] = (t + 1) * 44100
        u = (127 << 16) - (p.get(1, 0) & 0x7f0000)
        u2 = hi(mpy(u, u))
        u4 = hi(mpy(u2, u2))
        x[KS] = KS_SLOW + hi(mpy(u4, KS_D))
        x[G0] = p.get(2, 0) & 0x7f0000
        x[SPR] = p.get(3, 0) & 0x7f0000
        m = p.get(4, 0) & 0x7f0000
        x[HM] = hi(mpy(m, HEADK))
        x[RM] = hi(mpy(m, RUMK))
        x[HUM] = hi(mpy(m, HUMK))
        x[TKL] = hi(mpy(m, TICKK))
        x[THR] = hi(mpy(m, SCRK))
        x[WD] = hi(mpy(m, WDK))
        x[CM] = hi(mpy(m, CLUNKK))
        x[TM] = hi(mpy(p.get(0xd, 0) & 0x7f0000, THK))
        mx = p.get(5, 0) & 0x7f0000
        x[MX] = FULL if mx == 0x7f0000 else mx + (mx >> 7)     # 127 is the tape alone
        x[DRY] = FULL - x[MX]
        x[KT] = KT_LO + hi(mpy((p.get(0xc, 0) & 0x00ff00) << 8, KT_D))
        x[NKT] = FULL - x[KT]
        x[KE] = KFADE if p.get(0xc, 0) & 0x7f0000 else KCUT

    def trig(self):
        x = self.x
        r1 = self.lcg()
        r2 = self.lcg()
        o = hi(mpy(r1 & 0x7fffff, hi(mpy(x[SPR], SPRK))))
        x[O] = min(o, CAPS[x[TAPE]])
        x[LVL] = 0x400000 + hi(mpy(r2, hi(mpy(x[SPR], LVK))))
        x[D], x[G], x[ENV], x[TGT], x[CNT], x[TH], x[STARTED] = 0, x[G0], 0, FULL, 0, FULL, 1
        x[TA] = FULL
        x[TLV] = x[TM]
        x[CP] = 0

    def segment(self, frames, out):
        x = self.x
        if x[CNT] >= x[TS] and x[TGT]:
            x[TGT] = 0                                # the tape runs out: it springs back with a clunk
            x[TH] = x[TA] = FULL
            x[TLV] = x[CM]
        if x[TGT] == 0 and x[ENV] < SILENT:
            x[ENV] = 0
        k = x[KS] if x[TGT] else x[KE]
        # the dry: down to DRY within 5 ms while a note plays; back to the whole dry at END's pace once the tape ran out
        if x[TGT] == 0 and x[U] < SILENT:
            x[U] = 0
        ut, ku = (x[MX], KCUT) if x[TGT] else (0, x[KE])
        for l, r in frames:
            out.append(self.sample(l, r, k, ut, ku))
        x[CNT] = min(x[CNT] + len(frames), 0x400000)

    def sample(self, l, r, k, ut=0, ku=0):
        x, y = self.x, self.y
        w = x[W]
        y[2 * w], y[2 * w + 1] = l, r
        if w == 0:
            y[GUARD], y[GUARD + 1] = l, r
        n = self.lcg()
        gd = hi(mpy(x[G], GDEP))
        x[G] = hi(mpy(x[G], KG))
        x[D] = min(x[D] + x[O] + gd, DMAXQ)
        i = w + (x[D] >> 12)
        if i >= NF:
            i -= NF
        f = (x[D] & 0xfff) << 11
        nf = FULL - f
        wl = lim(mac(mpy(y[2 * i], nf), y[2 * i + 2], f))
        wr = lim(mac(mpy(y[2 * i + 1], nf), y[2 * i + 3], f))
        x[FL] = lim(mac(mpy(x[FL], x[NKT]), wl, x[KT]))
        x[FR] = lim(mac(mpy(x[FR], x[NKT]), wr, x[KT]))
        x[ENV] = lim(mac(ld(x[ENV]), lim(ld(x[TGT]) - ld(x[ENV])), k))
        g = hi(mpy(x[ENV], x[LVL]))
        x[HP] = (x[HP] + HINC) & 0xffffff
        hum = lim(ld(wave(s24(x[HP]))) + mpy(wave(s24(x[HP] << 1)), H2K))
        c = x[CP] + CINC
        turn = c >= 1 << 23
        x[CP] = c - (1 << 23) if turn else c
        if (n & 0x7fffff) < x[THR]:
            x[TK] = x[TK2] = n & 0x3fffff
        if turn:
            x[TK] = x[TK2] = CAPA
        x[TK] = hi(mpy(x[TK], KTK))
        x[TK2] = hi(mpy(x[TK2], KTK2))
        wob = hi(mpy(wave(s24((x[CP] << 1) - (1 << 23))), x[WD]))
        g = g + hi(mpy(g, wob))
        x[HL] = lim(mac(mpy(x[HL], NKH), n, KH))
        x[TL] = lim(mac(mpy(x[TL], NKTL), n, KTL))
        x[TL2] = lim(mac(mpy(x[TL2], NKTL), x[TL], KTL))
        x[TH] = hi(mpy(x[TH], KTH))
        x[TA] = hi(mpy(x[TA], KTA))
        thump = lim(w56(mpy(x[TL2], hi(mpy(x[TH] - x[TA], x[TLV]))) << 3))
        a = mac(mac(ld(thump), x[HL], hi(mpy(x[ENV], x[HM]))), x[TL], hi(mpy(x[ENV], x[RM])))
        a = mac(a, hum, hi(mpy(x[ENV], x[HUM])))
        nz = lim(mac(a, x[HL], hi(mpy(x[TK] - x[TK2], hi(mpy(x[ENV], x[TKL]))))))
        x[U] = lim(mac(ld(x[U]), lim(ld(ut) - ld(x[U])), ku))
        dg = FULL - x[U]
        out = []
        for dry, wet in ((l, x[FL]), (r, x[FR])):
            v = lim(w56(mpy(wet, g) << 1))
            v = lim(ld(v) + ld(nz))
            out.append(lim(mac(mpy(dry, dg), v, x[MX])) if x[STARTED] else dry)
        x[W] = w - 1 if w else NF - 1
        return tuple(out)

    def call(self, frames, p, first=False):
        """first: the dispatcher's a = 0 call, frames 0 up to the split; otherwise the a = 1 call, the block's last
        frames (16 - n on). Each call places the trig by itself: no count runs from call to call."""
        x = self.x
        n = len(frames)
        if n == 0:
            return []
        self.knobs(p)
        word = p.get(0x18 if x[FX1] else 0x12, 0)
        # A trig fires once, whichever calls carry its bit: at its sample when it lands in this call, at once when it
        # is already past, and at the next call's start when it lands after this one (that call may not carry it).
        fire = None
        if word & TRIG:
            if not x[LATCH]:
                off = max((word & 15) - (0 if first else 16 - n), 0)
                if off < n:
                    fire, x[LATCH], x[PEND] = off, 1, 0
                else:
                    x[PEND] = 1
        else:
            x[LATCH] = 0
            if x[PEND]:
                fire, x[PEND] = 0, 0
        out = []
        if fire is not None:
            off = fire
            if off:
                self.segment(frames[:off], out)
            self.trig()
            self.segment(frames[off:], out)
        else:
            self.segment(frames, out)
        return out


def pblock(values, raw=None):
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, raws=None, base=0x4000):
    """raws: {block: {offset: word}} written for that block only (a trig's frame word, say). split: the block's first
    call has this many frames, the second the rest (stock splits at a trig's sample)."""
    m = Model(base)
    out_l, out_r = [], []
    cur = knob_rows.get(0, DEFAULTS)
    for blk in range((len(left) + frames - 1) // frames):
        cur = knob_rows.get(blk, cur)
        rw = dict(raw or {})
        rw.update((raws or {}).get(blk, {}))
        p = pblock(cur, rw)
        lo = blk * frames
        fr = list(zip(left[lo:lo + frames], right[lo:lo + frames]))
        for first, part in ([(True, fr[:split]), (False, fr[split:])] if split else [(False, fr)]):
            if not part:
                continue
            for l, r in m.call(part, p, first):
                out_l.append(l)
                out_r.append(r)
    return out_l, out_r, m


def trigs(every, sample=0, count=None, start=0, word=0x12):
    """raws for a trig every `every` blocks, at `sample`, on the FX2 word (0x12) or FX1's (0x18)."""
    out, b, k = {}, start, 0
    while count is None and b < 100000 or count is not None and k < count:
        out[b] = {word: TRIG | sample}
        b += every
        k += 1
    return out
