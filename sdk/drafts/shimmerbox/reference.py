"""Shimmerbox's reference, imported by gen_engine.py, verify.py, perf.py and test_reference.py.

Model is engine.asm instruction by instruction, on 24-bit words and a 56-bit accumulator, so dsp_host's render must
match it to the bit (verify.py). gen_engine.py writes engine.asm from the same constants and layout.

The design is original: a shimmer reverb, a pitch shifter in a reverb's feedback. The track's mono sum is low-passed,
taken to half rate (22.05 kHz: one tick every two samples), DC-blocked, held in a pre-delay and passed through four
input diffusers into a tank: two halves in a figure of eight, each a modulated allpass, a delay, a damping low-pass,
the decay gain, a second allpass and a delay into the other half (the left half also blocks DC). The two halves run
on alternate samples, so each sample does half a tick. The left half's end, low-passed, feeds a delay-line pitch
shifter (two crossfading heads a voice, one or two voices by INTV) whose output, high-passed by LOW, is the shimmer:
on its way into the right half the left's end becomes end + SHIM (shimmer - end), so every pass climbs (or falls)
another interval while the loop's gain stays the decay's (under 1). Eight taps make the left and right wet; it returns
to 44.1 kHz by a four-point midpoint and is mixed with the dry track. Every delay line lives in one ring of 15,870 Y
words in the FX2 slot's buffer (it stops at +$3DFD, so Sidechain Compressor's key window stays free), all moving with
one write position. No product's code, tables or names.
"""
import math

FS = 44100.0
FS2 = FS / 2
Q = 1 << 23
ONE, HALF = 0x7fffff, 0x400000

# ---- the fixed-point model -------------------------------------------------


def s24(v):
    v &= 0xffffff
    return v - (1 << 24) if v & 0x800000 else v


def w56(a):
    a &= (1 << 56) - 1
    return a - (1 << 56) if a >> 55 else a


def lim(a):
    """An accumulator moved to a register or memory: limited, the low word dropped (floor)."""
    return max(-0x800000, min(0x7fffff, a >> 24))


def hi(a):
    """a1 moved raw (no limiting)."""
    return s24(a >> 24)


def ld(x):
    """A word loaded into an accumulator."""
    return s24(x) << 24


def mac(a, x, y):
    return w56(a + 2 * s24(x) * s24(y))


def mpy(x, y):
    return mac(0, x, y)


def msub(a, x, y):
    """mac -x0,y1: the product subtracted (negating the product, not the word)."""
    return w56(a - 2 * s24(x) * s24(y))


def q23(v):
    return max(-Q, min(Q - 1, round(v * Q))) & 0xffffff


def onepole(hz, fs):
    return 1 - math.exp(-2 * math.pi * hz / fs)


# ---- the knobs -------------------------------------------------------------

KNOBS = ("SIZE", "DCY", "SHIM", "TONE", "PDLY", "MIX", "INTV", "MOD", "LOW", "GLIT", "WIDE", "FRZE")
DEFAULTS = (90, 90, 50, 70, 20, 64, 0, 40, 40, 30, 100, 0)
INTV_SLOT = 6
INTV_NAMES = ("OCT", "5TH", "OC+5", "2OCT", "-OCT", "-5TH", "-2OCT", "+-OCT")
# Every knob at its dearest: a two-voice interval (the loop runs both voices whatever INTV says, so every setting
# costs the same in the samples), the longest everything, GLIT moving the grain while it plays.
DEAREST = (127, 127, 127, 127, 127, 127, 7, 127, 0, 127, 127, 0)
FRZE_ON = 64            # FRZE 64 and above holds the tail

# ---- the ring: one modulo buffer, every line a segment moving with one write position ----------------------------

N = 15870               # Y words from the slot's base; modulus $3dfd (the base is 16K-aligned), ends at +$3DFD
CLEAR = 256             # ring words a call clears while it clears (the first calls, and every call while quiet)
NCH = (N + CLEAR - 1) // CLEAR   # 62 chunks; the last one overlaps the one before
PDK = 3328              # PDLY: pre-delay ticks = PDLY x 3328 / 128 (127: 3302 ticks, 149.7 ms)
PDMAX = (127 * PDK) // 128
LMAX, LSTEP = 1536, 10  # GLIT: the shifter's window, 1536 ticks (69.7 ms) at 0 down to 266 (12.1 ms) at 127
DMIN = 2                # the heads' shortest delay, ticks
MODMAX = 8              # MOD 127 swings each modulated allpass up to 8 ticks either way
MODC = (MODMAX + 1) << 12
INAP = ((113, q23(0.70)), (83, q23(0.70)), (271, q23(0.58)), (199, q23(0.58)))   # the input diffusers
GM = q23(-0.62)         # the tank's modulated allpasses
GA2 = q23(0.45)         # and its second allpasses
# The tank at SIZE 1 (ticks): left half then right half, each modulated allpass, delay 1, allpass 2, delay 2.
MLMAX, D1LMAX, A2LMAX, D2LMAX = 353, 2197, 811, 1747
MRMAX, D1RMAX, A2RMAX, D2RMAX = 461, 1973, 1163, 1601
# The eight output taps (ticks at SIZE 1) and the lines they read: left from the right half, right from the left.
TAPS = (("D1R", 241), ("D1R", 1597), ("A2R", 431), ("D2R", 899),
        ("D1L", 373), ("D1L", 1627), ("A2L", 227), ("D2L", 1103))
TAPSIGN = (1, 1, -1, 1)  # within each four: + + - +

SEGMENTS = (            # (name, words)
    ("PD", PDMAX + 1),
    ("AP1", INAP[0][0] + 1), ("AP2", INAP[1][0] + 1), ("AP3", INAP[2][0] + 1), ("AP4", INAP[3][0] + 1),
    ("ML", MLMAX + 2 * MODMAX + 3), ("D1L", D1LMAX + 1), ("A2L", A2LMAX + 1), ("D2L", D2LMAX + 1),
    ("MR", MRMAX + 2 * MODMAX + 3), ("D1R", D1RMAX + 1), ("A2R", A2RMAX + 1), ("D2R", D2RMAX + 1),
    ("PIT", LMAX + DMIN + 2),
)
SEG = {}
_o = 0
for _name, _size in SEGMENTS:
    SEG[_name] = _o
    _o += _size
RING_USED = _o
assert RING_USED <= N, RING_USED

# Each tick's ring accesses in order: (name, segment, variable, constant): the word at w + SEG + variable + constant.
# Variables change once a full call: 'pd' the pre-delay, 'iL'/'iR' the modulated allpasses' whole read, the lines'
# lengths and the taps (x SIZE). The pointer walks them by deltas; at each phase's end it rests where the next
# phase's first move starts (A: the pre-delay's write; B: delay 2 left's write, which B leaves by its length).
ACCESS_A = (
    ("PDw", "PD", None, 0), ("PDr", "PD", "pd", 0),
    ("A1r", "AP1", None, INAP[0][0]), ("A1w", "AP1", None, 0),
    ("A2r", "AP2", None, INAP[1][0]), ("A2w", "AP2", None, 0),
    ("A3r", "AP3", None, INAP[2][0]), ("A3w", "AP3", None, 0),
    ("A4r", "AP4", None, INAP[3][0]), ("A4w", "AP4", None, 0),
    ("D2Rr", "D2R", "lD2R", 0),
    ("MLr0", "ML", "iL", 0), ("MLr1", "ML", "iL", 1), ("MLw", "ML", None, 0),
    ("D1Lw", "D1L", None, 0), ("D1Lr", "D1L", "lD1L", 0),
    ("A2Lr", "A2L", "lA2L", 0), ("A2Lw", "A2L", None, 0),
    ("D2Lw", "D2L", None, 0),
)
ACCESS_B = (
    ("D2Lr", "D2L", "lD2L", 0),
    ("MRr0", "MR", "iR", 0), ("MRr1", "MR", "iR", 1), ("MRw", "MR", None, 0),
    ("D1Rw", "D1R", None, 0), ("D1Rr", "D1R", "lD1R", 0),
    ("A2Rr", "A2R", "lA2R", 0), ("A2Rw", "A2R", None, 0),
    ("D2Rw", "D2R", None, 0),
) + tuple((f"T{k + 1}", line, f"t{k + 1}", 0) for k, (line, _) in enumerate(TAPS)) + (
    ("Pw", "PIT", None, 0),
)
ACCESS = ACCESS_A + ACCESS_B
LENGTHS = {"lD1L": D1LMAX, "lA2L": A2LMAX, "lD2L": D2LMAX, "lD1R": D1RMAX, "lA2R": A2RMAX, "lD2R": D2RMAX}
LENGTHS.update({f"t{k + 1}": t for k, (_, t) in enumerate(TAPS)})
MODLINES = {"iL": MLMAX, "iR": MRMAX}
# A delay is needed between each pair whose offset can change, in order; B's first move (D2Lw -> D2Lr) is one too.
DELTAS = tuple(k for k in range(len(ACCESS) - 1)
               if (ACCESS[k][2] or ACCESS[k + 1][2]) and ACCESS[k][2] != ACCESS[k + 1][2])
B_FIRST = len(ACCESS_A) - 1          # the delta from D2Lw (A's last) to D2Lr (B's first)
WRAP = SEG["PD"] - SEG["PIT"] - 1    # Pw -> the next tick's PDw
KV1 = SEG["PIT"] + DMIN - SEG["D2L"]       # voice 1 (phase A): the heads from the pointer at D2Lw
KV2 = SEG["PIT"] + DMIN + 1 - SEG["PD"]    # voice 2 (phase B): from the pointer at the next tick's PDw


def offset(name):
    """An access's segment start plus constant (its variable added at run time)."""
    for nm, seg, var, c in ACCESS:
        if nm == name:
            return SEG[seg] + c
    raise KeyError(name)


# ---- the coefficients ------------------------------------------------------

KI = q23(onepole(9000, FS))       # the input's low-pass before half rate (44.1 kHz)
KDC = q23(onepole(10, FS2))       # the input's DC blocker
KDC2 = q23(onepole(3, FS2))       # the tank's (left half)
KP = q23(onepole(4500, FS2))      # the shifter's input low-pass (keeps a rising shimmer from folding)
S0, S1 = q23(0.3), q23(0.7)       # SIZE: 0.3 + 0.7 x SIZE / 128 of the longest lines
SSTEP = 0x000800                  # SIZE glides at most 1/4096 a block (0.3 to 1 in about a second)
GMAX, GSPAN = q23(0.99), q23(0.7)    # DCY: the decay gain 0.99 - 0.7 (1 - DCY / 128)^2 (0.29 to 0.99)
GFRZ = 0x7fff00                   # FRZE: the gain a hair under 1 (bounded), damping open, input and shimmer muted
KD0, KDSPAN = q23(onepole(1200, FS2)), q23(0.69)   # TONE: damping from 1.2 kHz at 0 to nearly open at 127
KH0, KHSPAN = q23(onepole(40, FS2)), q23(0.50)     # LOW: the shimmer's high-pass, 40 Hz to about 2.5 kHz
SHMAX = q23(0.9)                  # SHIM 127: 0.9 of the left half's end crosses to the right half shifted
MODK = MODMAX << 12               # MOD: depth in 1/4096 ticks
LFOR = round(0.7 * 16 / FS * Q)   # the tank's slow modulation, 0.7 Hz (a phase step a block; right a quarter on)
QUARTER = 0x200000
IGS = 0x100000                    # FRZE's input fade, an eighth a block
GFS = 0x080000                    # GLIT's grain change: the shimmer fades out over 16 blocks, the window swaps, back in
VG = q23(0.5)                     # two voices: each at a half (the loop never gains)
WG = q23(0.7)                     # the wet's level
# INTV: (voice 1's (1 - ratio) / 4, voice 2's, voice 1's gain, voice 2's)
INTERVALS = (
    (q23(-1 / 4), q23(-1 / 4), ONE, 0),              # OCT    x2
    (q23(-1 / 8), q23(-1 / 8), ONE, 0),              # 5TH    x1.5
    (q23(-1 / 4), q23(-1 / 8), VG, VG),              # OC+5   x2 and x1.5
    (q23(-3 / 4), q23(-3 / 4), ONE, 0),              # 2OCT   x4
    (q23(1 / 8), q23(1 / 8), ONE, 0),                # -OCT   x0.5
    (q23(1 / 12), q23(1 / 12), ONE, 0),              # -5TH   x2/3
    (q23(3 / 16), q23(3 / 16), ONE, 0),              # -2OCT  x0.25
    (q23(-1 / 4), q23(1 / 8), VG, VG),               # +-OCT  x2 and x0.5
)
RATIOS = ((2.0,), (1.5,), (2.0, 1.5), (4.0,), (0.5,), (2 / 3,), (0.25,), (2.0, 0.5))
QTHR = 0x80                       # the wet under this (-96 dBFS) ...
INH, TH, CAP = 16384, 24576, 0x100000   # ... for TH samples, the input silent for INH: quiet (the ring is cleared)

# ---- the state, X:(r7+...) ---------------------------------------------------

_NAMES = """BASE LIVE R5S CLK DONE PH QUIET SEED SILI SILT ORW PK FULL SINCE FRZ SZ G KD SHIM KH VG1 VG2 INC1 INC2
LCUR LINV P1 P2 GF PD LFO DEP W IG DRY DST WET WST C1 C2 FL FR SNL SNR HA
LPI DCS DCSL S V1 U LPL LPR DCL DCLL HP HPL PLP HL HR H2L H2R H3L H3R OL OR""".split()
X = {name: k for k, name in enumerate(_NAMES)}
TICK0, TICKN = X["LPI"], len(_NAMES) - X["LPI"]   # the states quiet zeroes (filters, holds, the shimmer)
DELTA0 = len(_NAMES)
DSLOT = {k: DELTA0 + j for j, k in enumerate(DELTAS)}
NX = DELTA0 + len(DELTAS)        # state words (init clears them all)
assert NX <= 0x70, NX


def sine(ph):
    """A sine from a phase (Q23 cycles): the triangle t (4 (1/4 - |ph - 1/2|)), then 1.5 t - 0.5 t^3."""
    a = w56(ld(0x200000) - abs(ld(ph & 0x7fffff) - ld(HALF)))
    t = lim(w56(a << 2))
    t3 = lim(mpy(lim(mpy(t, t)), t))
    b = msub(mac(ld(t), t, HALF), t3, HALF)
    return lim(b)


class Model:
    """One instance: the r7 block and the ring. call(frames, p) runs one call on [(left, right)] with the parameter
    block p (offset -> word) and returns [(left, right)]."""

    def __init__(self, base=0x4000):
        self.x = [0] * NX
        self.y = [0] * N
        self.x[X["BASE"]] = base
        self.x[X["LIVE"]] = 1 if base >= 0x4000 else 0
        self.w = 0              # the ticks' write position (the asm keeps the pointer instead)

    # -- the ring --
    def clear(self):
        x = self.x
        k = x[X["CLK"]]
        start = min(k << 8, N - CLEAR)
        self.y[start:start + CLEAR] = [0] * CLEAR
        k += 1
        if k >= NCH:
            k = 0
            x[X["DONE"]] = 1
        x[X["CLK"]] = k

    def at(self, name, var=0):
        return (self.w + offset(name) + var) % N

    # -- a call --
    def call(self, frames, p):
        x = self.x
        n = len(frames)
        if not x[X["LIVE"]]:
            return list(frames)
        if not x[X["DONE"]]:
            self.clear()
            return list(frames)
        if x[X["QUIET"]]:
            o = 0
            for l, r in frames:
                o |= (l | r) & 0xffffff
            if o == 0:
                self.clear()
                return list(frames)
            x[X["QUIET"]] = x[X["SILI"]] = x[X["SILT"]] = 0
            x[X["SINCE"]] = 16
        if not x[X["SEED"]]:
            self.w = 0
            x[X["PH"]] = 0
        since = x[X["SINCE"]] + n
        full = 1 if (since >= 16 or not x[X["SEED"]]) else 0
        x[X["SINCE"]] = 0 if full else since
        x[X["FULL"]] = full
        if full:
            self.params(p)
        else:
            x[X["DST"]] = x[X["WST"]] = 0
        out = [self.sample(l, r) for l, r in frames]
        # silence watch: the input and the wet; quiet once both have rested (never while FRZE holds)
        a = min(x[X["SILI"]] + n, CAP)
        x[X["SILI"]] = 0 if x[X["ORW"]] else a
        a = min(x[X["SILT"]] + n, CAP)
        x[X["SILT"]] = 0 if x[X["PK"]] >= QTHR else a
        x[X["ORW"]] = x[X["PK"]] = 0
        if not x[X["FRZ"]] and x[X["SILI"]] >= INH and x[X["SILT"]] >= TH:
            x[X["QUIET"]] = 1
            for k in range(TICK0, TICK0 + TICKN):
                x[k] = 0
        return out

    def params(self, p):
        x = self.x
        seeded = x[X["SEED"]]

        def snap(v, t):
            return v if seeded else t

        def glide(name, t, sh):
            x[X[name]] = snap(lim(ld(x[X[name]]) + ((ld(t) - ld(x[X[name]])) >> sh)), t)

        m7 = 0x7f0000
        w0c, w0d, w0e = p.get(0xc, 0), p.get(0xd, 0), p.get(0xe, 0)
        frz = 1 if ((w0e & 0x7f00) << 8) >= (FRZE_ON << 16) else 0
        x[X["FRZ"]] = frz
        # SIZE: glides at most SSTEP a block
        k = p.get(0, 0) & m7
        t = lim(mpy(k, S1) + ld(S0))
        d = max(-SSTEP, min(SSTEP, t - x[X["SZ"]]))
        x[X["SZ"]] = snap(x[X["SZ"]] + d, t)
        # DCY: the decay gain
        k = p.get(1, 0) & m7
        u = lim(ld(ONE) - ld(k))
        t = GFRZ if frz else lim(ld(GMAX) - mpy(lim(mpy(u, u)), GSPAN))
        glide("G", t, 4)
        # TONE: the damping
        k = p.get(3, 0) & m7
        t = ONE if frz else lim(mpy(lim(mpy(k, k)), KDSPAN) + ld(KD0))
        glide("KD", t, 3)
        # PDLY: a tick a block toward its target
        k = p.get(4, 0) & m7
        t = hi(mpy(k, PDK))
        d = max(-1, min(1, t - x[X["PD"]]))
        x[X["PD"]] = snap(x[X["PD"]] + d, t)
        # LOW, WIDE, MOD
        k = w0d & m7
        glide("KH", lim(mpy(lim(mpy(k, k)), KHSPAN) + ld(KH0)), 3)
        glide("W", w0e & m7, 3)
        k = (w0c & 0x7f00) << 8
        glide("DEP", 0 if frz else hi(mpy(k, MODK)), 4)
        # FRZE: the input fades
        if not seeded:
            x[X["IG"]] = 0 if frz else ONE
        elif frz:
            x[X["IG"]] = max(x[X["IG"]] - IGS, 0)
        else:
            x[X["IG"]] = min(x[X["IG"]] + IGS, ONE)
        # INTV
        iv = min((w0c & m7) >> 16, 7)
        x[X["C1"]], x[X["C2"]], g1, g2 = INTERVALS[iv]
        glide("VG1", g1, 3)
        glide("VG2", g2, 3)
        # GLIT: the window; a change fades the shimmer out, swaps the window, fades it back in
        k = (w0d & 0x7f00) << 8
        lt = LMAX - hi(mpy(k, LSTEP * 128))
        if not seeded:
            x[X["LCUR"]], x[X["LINV"]], x[X["GF"]] = lt, (1 << 31) // lt, ONE
        elif lt != x[X["LCUR"]]:
            x[X["GF"]] = max(x[X["GF"]] - GFS, 0)
            if x[X["GF"]] == 0:
                x[X["LCUR"]], x[X["LINV"]] = lt, (1 << 31) // lt
        else:
            x[X["GF"]] = min(x[X["GF"]] + GFS, ONE)
        # each voice's phase step (1 - ratio) x 2^23 / L, rounded: c x LINV (2^31 / L) / 2^29
        x[X["INC1"]] = hi((mpy(x[X["C1"]], x[X["LINV"]]) + (1 << 29)) >> 6)
        x[X["INC2"]] = hi((mpy(x[X["C2"]], x[X["LINV"]]) + (1 << 29)) >> 6)
        # SHIM
        k = p.get(2, 0) & m7
        glide("SHIM", 0 if frz else lim(mpy(lim(mpy(k, SHMAX)), x[X["GF"]])), 3)
        # MIX: dry whole up to 64, wet whole from 64
        k = p.get(5, 0) & m7
        m = ONE if k >= 0x7f0000 else k
        dt = lim(w56((ld(ONE) - ld(m)) << 1))
        wt = lim(mpy(lim(w56(ld(m) << 1)), WG))
        if not seeded:
            x[X["DRY"]], x[X["WET"]] = dt, wt
        x[X["DST"]] = lim(w56((ld(dt) - ld(x[X["DRY"]])) >> 4))
        x[X["WST"]] = lim(w56((ld(wt) - ld(x[X["WET"]])) >> 4))
        # the tank's modulation
        x[X["LFO"]] = (x[X["LFO"]] + LFOR) & 0x7fffff
        x[X["SNL"]] = sine(x[X["LFO"]])
        x[X["SNR"]] = sine((x[X["LFO"]] + QUARTER) & 0x7fffff)
        # the ring's deltas, from SIZE, the pre-delay and the modulation
        prev = 0
        vals = {}
        for j in range(len(ACCESS) - 1):
            var = ACCESS[j + 1][2]
            if var is None:
                v = 0
            elif var in vals:
                v = vals[var]
            elif var == "pd":
                v = x[X["PD"]]
            elif var in MODLINES:
                sn = x[X["SNL"] if var == "iL" else X["SNR"]]
                dq = hi(mpy(x[X["SZ"]], MODLINES[var] << 12)) + MODC + hi(mpy(x[X["DEP"]], sn))
                v = dq >> 12
                x[X["FL" if var == "iL" else "FR"]] = 0 if frz else (dq & 0xfff) << 11   # FRZE: whole ticks, no blur
            else:
                v = hi(mpy(x[X["SZ"]], LENGTHS[var]))
            vals[var] = v
            if j in DSLOT:
                c = (SEG[ACCESS[j + 1][1]] + ACCESS[j + 1][3]) - (SEG[ACCESS[j][1]] + ACCESS[j][3])
                x[DSLOT[j]] = s24(v - prev + c)
            prev = v
        self.vals = vals
        x[X["SEED"]] = 1

    def onepole(self, st, inp, k):
        """st += k (inp - st), the state limited; returns the accumulator."""
        x = self.x
        a = mac(ld(x[X[st]]), lim(ld(inp) - ld(x[X[st]])), k)
        x[X[st]] = lim(a)
        return a

    def wide(self, st, e, k):
        """A slow one-pole's state in 48 bits (the word and its low word st + 'L'): st += k e; a 24-bit state would
        stick up to 1/k LSB off its input (a DC blocker's dead zone)."""
        x = self.x
        a = mac(ld(x[X[st]]) + (x[X[st + "L"]] & 0xffffff), e, k)
        x[X[st]] = lim(a)
        x[X[st + "L"]] = a & 0xffffff

    def allpass(self, acc, rd, wr, g):
        """v = in - g d into the line, out = d + g v (accumulators in and out)."""
        y = self.y
        d = y[rd]
        a = msub(acc, d, g)
        y[wr] = lim(a)
        return mac(ld(d), lim(a), g)

    def voice(self, pn, inc, kv_base):
        """A voice's two heads, from the phase at X[pn]; kv_base is the ring index of the head's delay 0."""
        x, y = self.x, self.y
        p = (x[X[pn]] + x[X[inc]]) & 0x7fffff
        x[X[pn]] = p
        out = []
        for ph in (p, p ^ HALF):
            a = mpy(ph, x[X["LCUR"]])
            i = hi(a)
            f = (a & 0xffffff) >> 1
            j = (kv_base + i) % N
            s0, s1 = y[j], y[(j + 1) % N]
            out.append(lim(mac(ld(s0), lim(ld(s1) - ld(s0)), f)))
        ha, hb = out
        gb = lim(w56(abs(ld(p) - ld(HALF)) << 1))
        ga = lim(ld(ONE) - ld(gb))
        return mac(mpy(hb, gb), ha, ga)

    def sample(self, left, right):
        x, y = self.x, self.y
        x[X["ORW"]] = (x[X["ORW"]] | left | right) & 0xffffff
        m = lim((ld(left) + ld(right)) >> 1)
        old = x[X["LPI"]]
        lpi = self.onepole("LPI", m, KI)
        if x[X["PH"]] == 0:
            # ---- phase A: the input, the diffusers and the tank's left half; voice 1
            xd = lim((lpi + ld(old)) >> 1)
            e = lim(ld(xd) - ld(x[X["DCS"]]))
            self.wide("DCS", e, KDC)
            v = self.vals
            y[self.at("PDw")] = e
            pre = y[self.at("PDr", v["pd"])]
            a = mpy(pre, x[X["IG"]])
            for k, (ln, g) in enumerate(INAP):
                a = self.allpass(a, self.at(f"A{k + 1}r"), self.at(f"A{k + 1}w"), g)
            x[X["U"]] = lim(a)
            end = y[self.at("D2Rr", v["lD2R"])]
            a = mac(ld(x[X["U"]]), end, x[X["G"]])
            s0, s1 = y[self.at("MLr0", v["iL"])], y[self.at("MLr1", v["iL"])]
            d = lim(mac(ld(s0), lim(ld(s1) - ld(s0)), x[X["FL"]]))
            a = msub(a, d, GM)
            y[self.at("MLw")] = lim(a)
            b = mac(ld(d), lim(a), GM)
            y[self.at("D1Lw")] = lim(b)
            t = y[self.at("D1Lr", v["lD1L"])]
            a = self.onepole("LPL", t, x[X["KD"]])
            e = lim(ld(lim(a)) - ld(x[X["DCL"]]))
            self.wide("DCL", e, KDC2)
            a = mpy(e, x[X["G"]])
            b = self.allpass(a, self.at("A2Lr", v["lA2L"]), self.at("A2Lw"), GA2)
            y[self.at("D2Lw")] = lim(b)
            x[X["V1"]] = lim(self.voice("P1", "INC1", (self.w + SEG["PIT"] + DMIN) % N))
            x[X["OL"]], x[X["OR"]] = x[X["H2L"]], x[X["H2R"]]
            x[X["PH"]] = 1
        else:
            # ---- phase B: the tank's right half, the taps, the shifter's input; voice 2 and the shimmer
            x[X["PH"]] = 0
            v = self.vals
            end = y[self.at("D2Lr", v["lD2L"])]
            self.onepole("PLP", end, KP)
            mix = lim(mac(ld(end), lim(ld(x[X["S"]]) - ld(end)), x[X["SHIM"]]))
            a = mac(ld(x[X["U"]]), mix, x[X["G"]])
            s0, s1 = y[self.at("MRr0", v["iR"])], y[self.at("MRr1", v["iR"])]
            d = lim(mac(ld(s0), lim(ld(s1) - ld(s0)), x[X["FR"]]))
            a = msub(a, d, GM)
            y[self.at("MRw")] = lim(a)
            b = mac(ld(d), lim(a), GM)
            y[self.at("D1Rw")] = lim(b)
            t = y[self.at("D1Rr", v["lD1R"])]
            a = self.onepole("LPR", t, x[X["KD"]])
            a = mpy(lim(a), x[X["G"]])
            b = self.allpass(a, self.at("A2Rr", v["lA2R"]), self.at("A2Rw"), GA2)
            y[self.at("D2Rw")] = lim(b)
            acc = [0, 0]
            for k in range(8):
                tv = y[self.at(f"T{k + 1}", v[f"t{k + 1}"])]
                acc[k // 4] = w56(acc[k // 4] + TAPSIGN[k % 4] * ld(tv))
            aq, bq = lim(acc[0] >> 1), lim(acc[1] >> 1)
            dd = (ld(aq) - ld(bq)) >> 1
            mm = (ld(aq) + ld(bq)) >> 1
            dw, mw = lim(dd), lim(mm)
            yl = mac(mm, dw, x[X["W"]])
            yr = msub(ld(mw), dw, x[X["W"]])
            y[self.at("Pw")] = x[X["PLP"]]
            ylw, yrw = lim(yl), lim(yr)
            pk = max(abs(yl), abs(yr))
            if pk < ld(x[X["PK"]]):
                pk = ld(x[X["PK"]])
            x[X["PK"]] = lim(pk)
            for yw, h1, h2, h3, o in ((ylw, "HL", "H2L", "H3L", "OL"), (yrw, "HR", "H2R", "H3R", "OR")):
                # back to 44.1 kHz: this sample half way between the last two ticks, a four-point (cubic) midpoint
                # (9 (h2 + h1) - (h3 + new)) / 16; phase A's sample the tick itself
                a = (ld(x[X[h2]]) + ld(x[X[h1]])) >> 1
                b = (ld(x[X[h3]]) + ld(yw)) >> 1
                x[X[o]] = lim(a - ((b - a) >> 3))
                x[X[h3]], x[X[h2]], x[X[h1]] = x[X[h2]], x[X[h1]], yw
            self.w = (self.w - 1) % N
            v2 = self.voice("P2", "INC2", (self.w + 1 + SEG["PIT"] + DMIN) % N)
            sr = mac(mpy(lim(v2), x[X["VG2"]]), x[X["V1"]], x[X["VG1"]])
            e = lim(sr - ld(x[X["HP"]]))
            self.wide("HP", e, x[X["KH"]])
            x[X["S"]] = e
        # ---- every sample: the runs, the mix
        x[X["DRY"]] = lim(ld(x[X["DRY"]]) + ld(x[X["DST"]]))
        x[X["WET"]] = lim(ld(x[X["WET"]]) + ld(x[X["WST"]]))
        return tuple(lim(mac(mpy(x[X[o]], x[X["WET"]]), dry, x[X["DRY"]])) for dry, o in ((left, "OL"), (right, "OR")))



def pblock(values, raw=None):
    """dsp_host's parameter block for slot values (0-127) and raw words {offset: word} written after."""
    v = list(values) + [0] * (12 - len(values))
    p = {i: (v[i] & 0x7f) << 16 for i in range(6)}
    for w in range(3):
        p[0xc + w] = ((v[6 + 2 * w] & 0x7f) << 16) | ((v[7 + 2 * w] & 0x7f) << 8)
    p.update(raw or {})
    return p


def render(left, right, knob_rows, frames=16, split=0, raw=None, base=0x4000, model=None):
    """knob_rows: {block: knobs} from that block on. Returns (left out, right out, the model)."""
    m = model or Model(base)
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
