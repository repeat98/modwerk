"""FET76 for the Digitakt II: the reference model of the C port (float64, any sample rate, 32-frame blocks).

The Octatrack module's float model (sdk/octatrack/modules/fet76/fet76_ref.py, class FET76, method "dsp") is the
definition of the effect; this file imports its constants and knob laws from there and adds only what the Digitakt II
changes:

- the values arrive as a parameter row (16 words a track, the knob's value << 8 with an LFO's fraction in the low
  eight bits; slots 0-5 main, 6-11 setup) and are decoded once a block. A PLAIN or BIPOLAR value's fraction moves it
  linearly between its two neighbouring knob values; a STEPPED value (RATI, REV) is cut into the record's equal zones
  (value * count / 128), the fraction ignored;
- the Octatrack's 30 dB of input headroom (fet76.asm: a = x GIN / 32) becomes a limit of the gained input at +-32;
- MIX: out = y mix + dry (1 - mix), so MIX 127 is the limiter alone and MIX 0 the dry track, exactly;
- once a block, a state below 2^-50 is set to zero (silence in ends in exact silence out), and a state that is not a
  finite number in its range is reset (a NaN or infinity on the bus cannot stay in the effect).

Every time constant is the Octatrack model's in seconds (attack, release, the capacitor coupling, the residue's
8 Hz DC block), recomputed at the given rate.

Ported from the Octatrack module FET76 (MaMarko, written with Claude in octabam; octabam is MIT, Copyright (c) 2026
Sam Banks). Same licence.
"""
import math
import os
import pathlib
import sys

# The Octatrack module in this repository (sdk/effects/fet76/tests -> sdk/octatrack/modules/fet76), or $FET76_REF.
REF_DIR = pathlib.Path(os.environ.get("FET76_REF") or pathlib.Path(__file__).resolve().parents[3] / "octatrack/modules/fet76")
if str(REF_DIR) not in sys.path:
    sys.path.insert(0, str(REF_DIR))
import fet76_ref as R  # noqa: E402

FRAMES = 32
IN_LIMIT = 32.0          # the Octatrack's headroom: x GIN / 32 limited at full scale
FLUSH = 2.0 ** -50
RATIOS = ("4", "8", "12", "20", "ALL")
DEFAULTS = {0: 64, 1: 64, 2: 100, 3: 64, 4: 77, 5: 127, 6: 0}   # the fx-fixture.c record's initials
WORD_MAX = 127 << 8


def row(INPT=64, OUTP=64, ATK=100, REL=64, RATI=77, MIX=127, REV=0, frac=None):
    """A parameter row as the dispatcher passes it: 16 words, value << 8 (frac: {slot: 0..255})."""
    w = [0] * 16
    for slot, v in enumerate((INPT, OUTP, ATK, REL, RATI, MIX, REV)):
        w[slot] = (v & 0x7F) << 8
    for slot, f in (frac or {}).items():
        w[slot] |= f & 0xFF
    return w


def split(word):
    """A word -> (value 0..127, fraction 0..255), the word clamped to 0 .. 127 << 8."""
    w = 0 if word < 0 else WORD_MAX if word > WORD_MAX else word
    return w >> 8, w & 0xFF


def zone(word, count):
    return (split(word)[0] * count) >> 7


# The knob laws at integer values; a fraction interpolates linearly between v and v + 1 (v = 127 has no fraction).
def gain_at(v, fs):
    return 10.0 ** (R.knob_db(v) / 20.0)


def ka_at(v, fs, all_in):
    tau = R.attack_tau(max(v, 1)) * (3.0 if all_in else 1.0)
    return 1.0 - math.exp(-1.0 / (fs * tau))


def kr_at(v, fs):
    rr = R.release_tau(v) / (R.CA + R.CB)
    return 1.0 - math.exp(-1.0 / (fs * rr * R.CB))


def interp(fn, word, *a):
    v, f = split(word)
    if f == 0 or v >= 127:
        return fn(v, *a)
    t0, t1 = fn(v, *a), fn(v + 1, *a)
    return t0 + (f / 256.0) * (t1 - t0)


def button(z):
    S, T = R.button(RATIOS[z])
    return S, T


def eps_d(rev_blue, all_in):
    e = (R.EPS_BLUE if rev_blue else R.EPS_LN) * (8.0 if all_in else 1.0)
    return min(e, R.EPS_CAP) * R.D_SCALE


def decode(words, fs):
    """The per-block constants from a row."""
    w = list(words) + [0] * (16 - len(words))
    z = zone(w[4], 5)
    all_in = z == 4
    S, T = button(z)
    on = split(w[2])[0] > 0
    v, f = split(w[5])
    return {
        "gin": interp(gain_at, w[0], fs),
        "gout": interp(gain_at, w[1], fs),
        "ka": interp(lambda vv, ffs: ka_at(vv, ffs, all_in), w[2], fs),
        "kr": interp(kr_at, w[3], fs),
        "S": S if on else 0.0,
        "T": T,
        "ed": eps_d(zone(w[6], 2) == 1, all_in),
        "mix": 1.0 if v >= 127 else (v + f / 256.0) / 127.0,
    }


class FET76DT2:
    def __init__(self, fs=48000.0, frames=FRAMES):
        self.fs = float(fs)
        self.frames = frames
        self.kxa = 1.0 - math.exp(-1.0 / (self.fs * R.RX * R.CA))
        self.kxb = 1.0 - math.exp(-1.0 / (self.fs * R.RX * R.CB))
        self.kdc = 1.0 - math.exp(-2.0 * math.pi * 8.0 / self.fs)
        self.init()

    def init(self):
        self.uA = self.uB = self.mL = self.mR = 0.0

    def block(self, L, Rr, words):
        """One block of len(L) frames in place of lists L, Rr; returns the gain (G) a sample."""
        c = decode(words, self.fs)
        gin, gout, ka, kr, S, T, ed, mix = (c[k] for k in ("gin", "gout", "ka", "kr", "S", "T", "ed", "mix"))
        kxa, kxb, kdc = self.kxa, self.kxb, self.kdc
        uA, uB, mL, mR = self.uA, self.uB, self.mL, self.mR
        gr = []
        for i in range(len(L)):
            xl, xr = L[i], Rr[i]
            aL = max(-IN_LIMIT, min(IN_LIMIT, xl * gin))
            aR = max(-IN_LIMIT, min(IN_LIMIT, xr * gin))
            A = max(abs(aL), abs(aR))
            d = uA - uB
            uA -= d * kxa
            uB += d * kxb - uB * kr
            g0 = 1.0 / (1.0 + uA)
            if S * A * g0 - T > uA:
                w = ka * S * A * g0 * g0
                lam = w / (1.0 + w)
                u = (1.0 - lam) * ((1.0 - ka) * uA - ka * T) + lam * (1.0 + 2.0 * uA)
                rail = (1.0 - ka) * uA + ka * R.E_MAX
                if u > rail:
                    u = rail
                uA = max(u, uA)
            g = 1.0 / (1.0 + uA)
            dist = ed * uA * g * g * g
            eL, eR = dist * aL * aL, dist * aR * aR
            mL += (eL - mL) * kdc
            mR += (eR - mR) * kdc
            yL = R.FET76.ceiling((aL * g + eL - mL) * gout)
            yR = R.FET76.ceiling((aR * g + eR - mR) * gout)
            L[i] = yL * mix + xl * (1.0 - mix)
            Rr[i] = yR * mix + xr * (1.0 - mix)
            gr.append(g)
        if not (0.0 <= uA <= 8.0 and 0.0 <= uB <= 8.0 and abs(mL) < 64.0 and abs(mR) < 64.0):
            uA = uB = mL = mR = 0.0
        uA = 0.0 if abs(uA) < FLUSH else uA
        uB = 0.0 if abs(uB) < FLUSH else uB
        mL = 0.0 if abs(mL) < FLUSH else mL
        mR = 0.0 if abs(mR) < FLUSH else mR
        self.uA, self.uB, self.mL, self.mR = uA, uB, mL, mR
        return gr

    def run(self, L, Rr, rows):
        """Whole signals: rows is one row for every block, or a single row (a list of ints)."""
        L = [float(v) for v in L]
        Rr = [float(v) for v in Rr]
        n = len(L)
        gr = []
        single = not isinstance(rows[0], (list, tuple))
        for b0 in range(0, n, self.frames):
            words = rows if single else rows[b0 // self.frames]
            bl, br = L[b0:b0 + self.frames], Rr[b0:b0 + self.frames]
            gr += self.block(bl, br, words)
            L[b0:b0 + self.frames], Rr[b0:b0 + self.frames] = bl, br
        return L, Rr, gr
