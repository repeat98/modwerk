#!/usr/bin/env python3
"""The Resonator at 48 kHz in float64: the definition the C port (src/fx_resonator.c) is tested against.

It is the Octatrack module's effect (resonator.asm, tables.py in sdk/octatrack/modules/resonator) with its numbers carried over by meaning:
pitches in Hz, ring times in seconds, filter corners in Hz, and the input gain so that a ring's level on the same
signal (a hit, a band-limited noise) is the Octatrack's; everything else (chords, bodies, voices, scales, the
Colundi snap, the soft clip, the mix, the stereo layout, the 1/16 headroom) is the Octatrack's arithmetic in
reals. Where the Octatrack interpolates its tables between every fourth knob value, this uses the curve itself.

    m = Resonator(); out_l, out_r = m.block(in_l, in_r, words)   # one 32-sample block, words = 16 param words
    run(in_l, in_r, rows) -> out_l, out_r, model                 # rows: a list of 16-word rows, one a block
    words(PTCH=.., ...) -> a 16-word row of knob values << 8 (with an optional fraction under GAIN etc.)
"""
import cmath
import math
import os
import pathlib
from runpy import run_path

import numpy as np
from scipy.signal import lfilter

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent                                  # the effect's folder (src/, tests/)
# The Octatrack module: $RZ_OT, else ot/ beside tests/ (the port's scratch copy), else the repository's.
OT = pathlib.Path(os.environ.get("RZ_OT") or (ROOT / "ot" if (ROOT / "ot").is_dir() else
                                                HERE.parents[2] / "octatrack/modules/resonator"))
BUILD = pathlib.Path(os.environ.get("RZ_BUILD") or ROOT / "build")   # the host build (rz48.so) and work files
T = run_path(str(OT / "tables.py"))
FS = 48000
FS44 = T["FS"]
FR = 32
MODES = 8
MUTE_HZ = 0.9 * FS44 / 2          # 19,845 Hz: the Octatrack mutes a partial at 0.9 of its Nyquist
FLUSH = 2.0 ** -33                # a ring state (at 1/16) below this is set to zero at the start of a block
EXC_LIMIT = 4.0                   # the exciter (L+R)/8 is limited to +-4 (a float bus can exceed full scale)


def r48(d):
    """The pole radius for DCAY d: T60 = 25 ms x 400^(d/127) at 48 kHz."""
    return 10 ** (-3 / (FS * T["t60"](d)))


def g48(d):
    """The input gain: the Octatrack's (at its 44.1 kHz radius) x 44100/48000, so G x fs is kept."""
    return T["in_gain"](d) * FS44 / FS


def tone_k48(v):
    return 1 - math.exp(-2 * math.pi * T["tone_hz"](v) / FS)


def note_theta(n):
    return 2 * T["note_hz"](n) / FS


COL = [2 * hz / FS for hz in T["COLUNDI_HZ"]]
MUTE = 2 * MUTE_HZ / FS

SLOTS = {"PTCH": 0, "CHRD": 1, "DCAY": 2, "TONE": 3, "GAIN": 4, "MIX": 5,
         "COLN": 6, "TYPE": 7, "VOIC": 8, "SCAL": 9}
INITIAL = {"PTCH": 57, "CHRD": 37, "DCAY": 64, "TONE": 64, "GAIN": 32, "MIX": 64,
           "COLN": 0, "TYPE": 19, "VOIC": 64, "SCAL": 0}         # fx-fixture.c's dt2_fx_resonator
COUNTS = {"CHRD": 14, "COLN": 2, "TYPE": 7, "VOIC": 4, "SCAL": 121}


def zone_value(name, index):
    """The smallest knob value whose zone is index (value * count / 128)."""
    n = COUNTS[name]
    return next(v for v in range(128) if v * n // 128 == index)


def words(frac=None, **kw):
    """A 16-word param row: values << 8; frac: {name: 0..255} fraction bits (an LFO's)."""
    row = [0] * 16
    for name, v in {**INITIAL, **kw}.items():
        row[SLOTS[name]] = v << 8 | ((frac or {}).get(name, 0))
    return row


def snap(n, scale):
    if scale:
        s = scale - 1
        key, degrees = s // 10, T["SCALES"][s % 10][1]
        n += T["snap_steps"](degrees)[(n - key + 12) % 12]
    return max(0, min(127, n))


def colundi(target):
    i = 0
    for step in (64, 32, 16, 8, 4, 2, 1):
        if COL[i + step] <= target:
            i += step
    if i < 127 and target * target > COL[i] * COL[i + 1]:
        i += 1
    return COL[i]


class Resonator:
    """coef_hook(words) -> 8 x (c, s, g): for the tests only, replaces the live modes' coefficients by another's
    (the C build's float32 ones), so that a comparison sees the recursion and the output stage alone."""

    def __init__(self, coef_hook=None):
        self.c = [0.0] * MODES
        self.s = [0.0] * MODES
        self.g = [0.0] * MODES
        self.z = [0j] * MODES       # u + j v
        self.lp = 0.0
        self.key = None
        self.coef_hook = coef_hook
        self.mute_mismatch = 0

    def inject(self, cs):
        for m in range(MODES):
            c, s, g = cs[3 * m:3 * m + 3]
            if (g == 0) != (self.g[m] == 0):
                self.mute_mismatch += 1
            if g != 0:
                self.c[m], self.s[m], self.g[m] = float(c), float(s), float(g)

    def tune(self, ptch, chrd, dcay, col, typ, voic, scale):
        nv = voic + 1
        if col:
            vt = [colundi(COL[ptch] * 2 ** (([0] + list(T["CHORDS"][chrd][1]))[v] / 12)) for v in range(nv)]
        else:
            root = snap(ptch, scale)
            semi = [0] + list(T["CHORDS"][chrd][1])
            vt = [note_theta(snap(root + semi[v], scale)) for v in range(nv)]
        parts = T["partials"](typ)
        for m in range(MODES):
            v, p = m % nv, m // nv
            ratio, level = parts[p]
            t = vt[v] * ratio
            if ratio == 0 or t >= MUTE:
                self.g[m] = 0.0
                continue
            d = max(0, dcay - 4 * p)
            r = r48(d)
            self.c[m] = r * math.cos(math.pi * t)
            self.s[m] = r * math.sin(math.pi * t)
            self.g[m] = g48(d) * level

    def block(self, xl, xr, w):
        k = [max(0, min(127, x >> 8)) for x in w[:10]]
        chrd, col, typ, voic = k[1] * 14 >> 7, k[6] >> 6, k[7] * 7 >> 7, k[8] >> 5
        scale = k[9] * 121 >> 7
        key = (k[0], chrd, k[2], col, typ, voic, scale)
        if key != self.key:
            self.tune(k[0], chrd, k[2], col, typ, voic, scale)
            self.key = key
        gw = max(0, min(32767, w[4])) / 512
        tone, mix = k[3], k[5]
        tk = tone_k48(tone)
        wl, wd = (1.0, 0.0) if tone < 64 else (0.0, 1.0) if tone == 64 else (-1.0, 1.0)
        dg, wg = T["dry_gain"](mix), T["ring_gain"](mix)

        xl = np.asarray(xl, dtype=np.float64)
        xr = np.asarray(xr, dtype=np.float64)
        x = (xl + xr) * 0.125
        x = np.clip(np.where(np.isnan(x), 0.0, x), -EXC_LIMIT, EXC_LIMIT)   # a NaN sample excites nothing
        lp0 = 0.0 if abs(self.lp) < FLUSH else self.lp
        lp, _ = lfilter([tk], [1, -(1 - tk)], x, zi=[(1 - tk) * lp0])
        self.lp = float(lp[-1])
        e = wl * lp + wd * x
        silent = float(np.max(np.abs(e))) < FLUSH       # below -190 dBFS a block excites nothing new
        if self.coef_hook is not None:
            self.inject(self.coef_hook(w))
        left = np.zeros(FR)
        right = np.zeros(FR)
        for m in range(MODES):
            z = self.z[m]
            if abs(z.real) < FLUSH and abs(z.imag) < FLUSH:
                z = 0j
                if self.g[m] == 0 or silent:
                    self.z[m] = 0j
                    continue
            p = complex(self.c[m], self.s[m])
            y, _ = lfilter([self.g[m]], [1, -p], e.astype(complex), zi=[p * z])
            self.z[m] = complex(y[-1])
            u = y.real
            if m < 2:
                left += u
                right += u
            elif m & 1:
                right += u
            else:
                left += u
        out = []
        for dry, ring in ((xl, left), (xr, right)):
            a = np.clip(gw * ring, -1.0, 1.0)
            out.append(dry * dg + wg * (a - a ** 3 / 3))
        return out[0], out[1]


def run(xl, xr, rows, model=None):
    m = model or Resonator()
    n = len(rows)
    ol, orr = np.zeros(n * FR), np.zeros(n * FR)
    for b in range(n):
        sl = slice(b * FR, (b + 1) * FR)
        ol[sl], orr[sl] = m.block(xl[sl], xr[sl], rows[b])
    return ol, orr, m
