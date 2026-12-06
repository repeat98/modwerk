# SPDX-License-Identifier: MIT
"""Wavebox's voice, the reference model: integer arithmetic as the DSP voice will do it, one voice a track.

A 24-bit phase steps through a 64-point wave; the top six bits pick the point. A scan position (Q16, 0..63 waves) picks
the wave. With EVOL up the position moves by itself, a step at the end of every cycle (so a higher note evolves faster,
as a long multi-cycle wave would), inside the window WAVE..WAVE+SPAN, forward, back and forth, or to a random wave.

MODE GRIT steps through points and waves with no interpolation, the wave latched at the cycle's start, 8-bit; SMTH
interpolates between points and crossfades between neighbouring waves; LOFI is GRIT held over two samples at 6 bits.
SUB adds a square an octave down. RTRG restarts the phase and the scan on every trig.

Pitch: the PTCH halfword in Flex units (raw << 8 plus a fraction: 64 is the note, 5 raw a semitone), FINE +-64 cents
and OCT -3..+3 octaves; C3 at PTCH 64, FINE 64, OCT 3.
"""
import math

from tables import WAVES, POINTS, NAMES, USER, build

# slots (stored byte values); slot 0 is stock's PTCH
KNOBS = ("PTCH", "TABL", "WAVE", "EVOL", "SPAN", "SUB", "FINE", "OCT", "MODE", "GRAB", "EDIR", "RTRG")
COUNTS = (128, len(NAMES), 128, 128, 128, 128, 128, 7, 3, 2, 3, 2)
DEFAULTS = (64, 0, 0, 0, 32, 0, 64, 3, 0, 0, 0, 1)
MODES = ("GRIT", "SMTH", "LOFI")
EDIRS = ("FWD", "PING", "RAND")
GRIT, SMTH, LOFI = 0, 1, 2
FWD, PING, RAND = 0, 1, 2

SR = 44100
C3 = 440.0 * 2 ** ((48 - 69) / 12)            # 130.81 Hz
INC_C3 = int(round(C3 * POINTS / SR * (1 << 18)))
PHASE = 1 << 24
MASK = PHASE - 1
ONE16 = 1 << 16
TOP = (WAVES - 1) << 16

# 2^(i/768) for one octave in 768 steps (a 64th of a semitone), Q23: generated, used for the pitch.
EXP768 = [int(round((1 << 23) * 2 ** (i / 768))) for i in range(768)]


def pitch_inc(ptch_hw, fine, octv):
    """The phase increment a sample for the PTCH halfword, FINE and OCT bytes."""
    # in 64ths of a semitone: PTCH's 5 raw units (1280 in the halfword) a semitone, FINE's 64 a cent each
    st64 = ((ptch_hw - (64 << 8)) * 64) // 1280 + ((fine - 64) * 64) // 100 + (octv - 3) * 768
    o, r = divmod(st64, 768)
    v = (INC_C3 * EXP768[r]) >> 23
    return v << o if o >= 0 else v >> -o


def window(wave, span):
    lo = wave * (WAVES - 1) // 127
    hi = min(WAVES - 1, lo + span * (WAVES - 1) // 127)
    return lo << 16, hi << 16


def evol_step(evol):
    """Scan movement a cycle, Q16 waves: 0 stops; 127 moves a whole wave every cycle."""
    return (evol * evol * ONE16) // (127 * 127)


class Voice:
    def __init__(self, tables, seed=0x1d872b41):
        self.tables = tables
        self.ph = 0
        self.pos = 0
        self.dir = 1
        self.latched = 0
        self.sub = 1
        self.held = 0
        self.lfsr = seed

    def rand(self):
        x = self.lfsr
        x ^= (x << 13) & 0xffffffff
        x ^= x >> 17
        x ^= (x << 5) & 0xffffffff
        self.lfsr = x
        return x

    def trig(self, k):
        if k[11]:
            lo, _ = window(k[2], k[4])
            self.ph, self.pos, self.dir, self.sub = 0, lo, 1, 1
            self.latched = lo >> 16

    def _advance_scan(self, k):
        lo, hi = window(k[2], k[4])
        step = evol_step(k[3])
        if step == 0 or hi == lo:
            self.pos, self.dir = lo, 1
            return
        if self.pos < lo or self.pos > hi:
            self.pos = lo
        if k[10] == FWD:
            self.pos += step
            if self.pos > hi:
                self.pos = lo + (self.pos - hi - 1) % (hi - lo + ONE16)
                self.pos = min(self.pos, hi)
        elif k[10] == PING:
            self.pos += step * self.dir
            if self.pos > hi:
                self.pos, self.dir = 2 * hi - self.pos, -1
            elif self.pos < lo:
                self.pos, self.dir = 2 * lo - self.pos, 1
            self.pos = max(lo, min(hi, self.pos))
        else:
            old = self.pos >> 16
            self.pos += step
            if (self.pos >> 16) != old or self.pos > hi:
                n = ((hi - lo) >> 16) + 1
                self.pos = lo + ((self.rand() % n) << 16)

    def render(self, k, n, ptch_hw=None):
        """n samples for the bytes k (12, stored values); ptch_hw defaults to PTCH's byte << 8. Q23 ints."""
        hw = (k[0] << 8) if ptch_hw is None else ptch_hw
        inc = pitch_inc(hw, k[6], k[7])
        tab = self.tables[k[1]]
        mode = k[8]
        sub_lvl = (k[5] * (1 << 23) // 127) >> 2           # SUB 127: a quarter of full scale
        out = []
        lo, hi = window(k[2], k[4])
        if evol_step(k[3]) == 0:
            self.pos = lo
            if mode != SMTH:
                self.latched = lo >> 16
        for _ in range(n):
            if mode == LOFI and self.held & 1:
                out.append(out[-1] if out else 0)
                self.held += 1
                self._step(inc, k, mode)
                continue
            i = self.ph >> 18
            if mode == SMTH:
                w = self.pos >> 16
                wn = min(w + 1, WAVES - 1)
                wf = self.pos & 0xffff
                f = self.ph & 0x3ffff
                j = (i + 1) & (POINTS - 1)
                a = tab[w][i] * 0x40000 + (tab[w][j] - tab[w][i]) * f
                b = tab[wn][i] * 0x40000 + (tab[wn][j] - tab[wn][i]) * f
                v = (a + (((b - a) * wf) >> 16)) >> 3       # Q21 of the 8-bit value -> Q23 / 2 (-6 dB)
            else:
                s = tab[self.latched][i]
                if mode == LOFI:
                    s &= ~3                                    # six bits
                v = s << 15                                    # 127 << 15: -6 dB of full scale
            v += sub_lvl if self.sub > 0 else -sub_lvl
            out.append(max(-(1 << 23), min((1 << 23) - 1, v)))
            self.held += 1
            self._step(inc, k, mode)
        return out

    def _step(self, inc, k, mode):
        self.ph += inc
        if self.ph >= PHASE:
            wraps = self.ph >> 24
            self.ph &= MASK
            for _ in range(wraps):
                self.sub = -self.sub
                self._advance_scan(k)
            self.latched = self.pos >> 16


def grab(sample, tables_out=None):
    """The USER table from a sample (16-bit ints): the sample cut into 64 equal slices, each slice resampled to one
    64-point wave by averaging, its ends joined (a ramp removes the jump between them), normalised. A silent slice
    repeats the wave before it. Runs on a key press, one wave per UI tick."""
    n = len(sample)
    table = []
    prev = [0] * POINTS
    for k in range(WAVES):
        a, b = k * n // WAVES, (k + 1) * n // WAVES
        sl = sample[a:b] if b > a else [0]
        L = len(sl)
        pts = []
        for p in range(POINTS):
            u, v = p * L // POINTS, max(p * L // POINTS + 1, (p + 1) * L // POINTS)
            seg = sl[u:v] if u < L else [sl[-1]]
            pts.append(sum(seg) / len(seg))
        jump = pts[-1] - pts[0]
        pts = [x - jump * p / (POINTS - 1) + jump / 2 for p, x in enumerate(pts)]
        mean = sum(pts) / POINTS
        pts = [x - mean for x in pts]
        peak = max(abs(x) for x in pts)
        if peak < 64:                                # under about -54 dBFS: keep the wave before
            table.append(list(prev))
            continue
        w = [max(-128, min(127, int(round(127 * x / peak)))) for x in pts]
        table.append(w)
        prev = w
    return table


def all_tables(user=None):
    t = build()
    t.append(user if user else [[0] * POINTS for _ in range(WAVES)])
    return t
