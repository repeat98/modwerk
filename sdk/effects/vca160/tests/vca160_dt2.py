#!/usr/bin/env python3
"""VCA160 on the Digitakt II: the reference model of the C port (float64, 48 kHz, 32-frame blocks).

The law is the Octatrack module's float model, `VCA160` in sdk/octatrack/modules/vca160/vca160_ref.py (MaMarko's
VCA160 from octabam, MIT): one true-RMS detector on (L^2 + R^2) / 2 through one pole of tau = 34.7 ms (a release of
125 dB a second), its level in dB less the threshold, a hard knee or a 10 dB soft one, a fraction k of the dB over
taken off, OUT added, the gain clamped to -96..+24 dB, one gain for both channels, MIX against the dry track.

What this adds for the Digitakt II, and the C port does the same:
- 48 kHz: alpha = 1 - exp(-1 / (fs tau)), the same tau in seconds.
- The values arrive as the dispatcher passes them: a row of 16 words a track, each a knob's value << 8 with fraction
  bits under an LFO; slots 0 THRS, 1 RATI, 2 OUT, 4 MIX, 6 KNEE (STEPPED, two zones: 0-63 HARD, 64-127 OVER).
  Slot 3 (KEY on the Octatrack) is unused: the Digitakt II has no key bus.
- The block's values are reached by a straight line over its 32 frames from the last block's (the Octatrack steps
  them every 16 frames); the first block after init starts on them. KNEE switches at the block's start.
- Safety: the mean square is capped at 2^20 (+60 dBFS; an inf or NaN input reads as the cap, so the state stays
  finite) and below 2^-60 counts as 0, and the state is set to 0 at a block's end when below 2^-60, so silence ends in
  an exact zero state.
"""
import math

import numpy as np

FS = 48000.0
FRAMES = 32
WORDS = 16

RELEASE_DB_S = 125.0
TAU = 10 * math.log10(math.e) / RELEASE_DB_S    # 34.7 ms
THR_LO, THR_HI = -50.0, 0.0
OUT_DB = 20.0
K_160 = 0.992
RATI_160 = 100
KNEE_DB = 10.0
G_MIN, G_MAX = -96.0, 24.0
DB_MS = 10 * math.log10(2.0)     # dB per bit of mean square
DB_AMP = 20 * math.log10(2.0)    # dB per bit of gain
MS_FLOOR = 2.0 ** -23            # the log's floor (the Octatrack model's)
MS_CAP = 2.0 ** 20
MS_TINY = 2.0 ** -60

SLOTS = {"THRS": 0, "RATI": 1, "OUT": 2, "MIX": 4, "KNEE": 6}
DEFAULTS = {"THRS": 96, "RATI": 50, "OUT": 64, "MIX": 127, "KNEE": 0}


def alpha(fs):
    return 1.0 - math.exp(-1.0 / (fs * TAU))


def row(frac=0, **knobs):
    """A track's 16-word row for these knob values, each 0..127 as the base sends it (KNEE too: 0-63 HARD,
    64-127 OVER), with `frac` in every word's low byte as an LFO leaves it."""
    r = [0] * WORDS
    v = dict(DEFAULTS)
    for k, x in knobs.items():
        v[k.upper()] = x
    for name, slot in SLOTS.items():
        r[slot] = (int(v[name]) << 8) | (frac & 0xFF)
    return r


def controls(r):
    """A row -> (T dB, k, OUT dB, mix, soft)."""
    def val(slot):
        w = int(r[slot])
        w = 0 if w < 0 else 32767 if w > 32767 else w
        return w, w / 256.0
    _, v = val(0)
    t_db = THR_LO + (THR_HI - THR_LO) * min(v, 127.0) / 127.0
    _, v = val(1)
    v = min(v, 127.0)
    k = K_160 * v / RATI_160 if v <= RATI_160 else 1.0 + (v - RATI_160) / (127.0 - RATI_160)
    _, v = val(2)
    out_db = (v - 64.0) * OUT_DB / 63.5
    _, v = val(4)
    mix = 1.0 if v >= 127.0 else v / 128.0
    w, _ = val(6)
    soft = (w >> 8) >= 64
    return t_db, k, out_db, mix, soft


class VCA160DT2:
    def __init__(self, first_row, fs=FS):
        self.fs = fs
        self.a = alpha(fs)
        self.S = 0.0
        self.prev = controls(first_row)[:4]

    def block(self, L, R, r):
        """One block (FRAMES samples a channel) with this block's row. Returns (L', R', gains)."""
        L = np.asarray(L, float)
        R = np.asarray(R, float)
        n = len(L)
        t1, k1, o1, m1, soft = controls(r)
        t0, k0, o0, m0 = self.prev
        frac = np.arange(1, n + 1) / float(n)
        T = t0 + (t1 - t0) * frac
        K = k0 + (k1 - k0) * frac
        O = o0 + (o1 - o0) * frac
        MX = m0 + (m1 - m0) * frac
        self.prev = (t1, k1, o1, m1)
        S = self.S
        Ss = np.empty(n)
        with np.errstate(over="ignore", invalid="ignore"):
            ms = (L * L + R * R) / 2.0
        for i in range(n):
            m = ms[i]
            if not m < MS_CAP:
                m = MS_CAP
            if not m > MS_TINY:
                m = 0.0
            S += self.a * (m - S)
            Ss[i] = S
        if S < MS_TINY:
            S = 0.0
        self.S = S
        lvl = 10.0 * np.log10(np.maximum(Ss, MS_FLOOR))
        over = lvl - T
        if soft:
            W = KNEE_DB
            d = np.clip(over + W / 2, 0.0, W)
            oe = np.where(over > W / 2, over, d * d / (2 * W))
        else:
            oe = np.maximum(over, 0.0)
        g_db = np.clip(-K * oe + O, G_MIN, G_MAX)
        g = 10.0 ** (g_db / 20.0)
        gm = g * MX + (1.0 - MX)
        return L * gm, R * gm, g

    def run(self, L, R, rows):
        """Whole signals, a row per block (len(rows) blocks)."""
        oL, oR, gs = [], [], []
        for b, r in enumerate(rows):
            a, c, g = self.block(L[b * FRAMES:(b + 1) * FRAMES], R[b * FRAMES:(b + 1) * FRAMES], r)
            oL.append(a); oR.append(c); gs.append(g)
        return np.concatenate(oL), np.concatenate(oR), np.concatenate(gs)


def static_out_db(in_db, thrs=96, rati=50, out=64, knee=0):
    """The steady-state law: output level (dB) of a level in_db (dB RMS of the detector's mean square)."""
    t_db, k, out_db, _, soft = controls(row(THRS=thrs, RATI=rati, OUT=out, KNEE=knee))
    over = in_db - t_db
    if soft:
        W = KNEE_DB
        d = min(max(over + W / 2, 0.0), W)
        oe = over if over > W / 2 else d * d / (2 * W)
    else:
        oe = max(over, 0.0)
    return in_db + min(max(-k * oe + out_db, G_MIN), G_MAX)
