# SPDX-License-Identifier: MIT
"""Wavebox's built-in wavetables: eight tables of 64 single-cycle waves, 64 samples each, 8-bit.

Every table is generated here from a formula (additive spectra, sweeps, folds, vowel formants): no wave is taken from
another instrument. A wave is normalised to a peak of 127 with its DC removed, then rounded to 8 bits, which is part of
the sound: stepped through without interpolation, the tables keep a gritty, low-resolution character.
"""
import math

WAVES = 64      # waves in a table
POINTS = 64     # samples in a wave
NAMES = ("HARM", "PULS", "SYNC", "FORM", "FOLD", "ORGN", "DIGI", "VOX", "USER")
USER = 8


def _additive(amps, phases=None):
    """One cycle from harmonic amplitudes (index 0 is the fundamental)."""
    out = []
    for i in range(POINTS):
        x = 2 * math.pi * i / POINTS
        s = 0.0
        for h, a in enumerate(amps, 1):
            if a:
                s += a * math.sin(h * x + (phases[h - 1] if phases else 0.0))
        out.append(s)
    return out


def quantise(wave):
    """DC removed, peak 127, rounded to signed 8-bit. A silent wave stays silent."""
    mean = sum(wave) / len(wave)
    w = [v - mean for v in wave]
    peak = max(abs(v) for v in w)
    if peak < 1e-9:
        return [0] * len(w)
    return [max(-128, min(127, int(round(127 * v / peak)))) for v in w]


MAXH = 31   # harmonics kept: below the 64-point table's Nyquist


def _harm(k):
    # harmonics added one at a time: a sine growing into a bright saw-like stack
    n = 1 + k * (MAXH - 1) // (WAVES - 1)
    return _additive([1.0 / h if h <= n else 0 for h in range(1, MAXH + 1)])


def _puls(k):
    # pulse width from square (50 %) down to a thin 3 % pulse, band-limited
    d = 0.5 - 0.47 * k / (WAVES - 1)
    return _additive([math.sin(math.pi * h * d) / h for h in range(1, MAXH + 1)])


def _sync(k):
    # a sine reset each cycle, its ratio sweeping 1 to 7: the hard-sync sweep, smoothed at the reset
    r = 1.0 + 6.0 * k / (WAVES - 1)
    out = []
    for i in range(POINTS):
        t = i / POINTS
        win = min(1.0, (1.0 - t) * 12)          # fade into the reset
        out.append(math.sin(2 * math.pi * r * t) * win)
    return out


def _form(k):
    # a resonant peak walking up the harmonics from the 2nd to the 24th
    c = 2.0 + 22.0 * k / (WAVES - 1)
    return _additive([1.0 / (1.0 + ((h - c) / 1.6) ** 2) * (1.0 / math.sqrt(h)) for h in range(1, MAXH + 1)])


def _fold(k):
    # a sine pushed through a wavefolder with rising gain, then band-limited by its own resynthesis
    g = 1.0 + 6.0 * k / (WAVES - 1)
    raw = []
    for i in range(1024):
        v = g * math.sin(2 * math.pi * i / 1024)
        while abs(v) > 1.0:
            v = (2.0 if v > 0 else -2.0) - v
        raw.append(v)
    amps, phases = [], []
    for h in range(1, MAXH + 1):
        re = sum(raw[i] * math.cos(2 * math.pi * h * i / 1024) for i in range(0, 1024, 2))
        im = sum(raw[i] * math.sin(2 * math.pi * h * i / 1024) for i in range(0, 1024, 2))
        amps.append(math.hypot(re, im))
        phases.append(math.atan2(re, im))
    return _additive(amps, phases)


# Organ registrations: harmonic numbers of nine footages (sub, fifth, unison, octave, ...), stepped through 64
# combinations, each a different pull of the nine levels.
_ORGAN_H = (0.5, 1.5, 1, 2, 3, 4, 5, 6, 8)


def _orgn(k):
    levels = [((k * (3 + 2 * j) + j * 5) % 17) / 16.0 for j in range(9)]
    levels[2] = max(levels[2], 0.5)               # always some unison
    out = []
    for i in range(POINTS):
        x = 2 * math.pi * i / POINTS
        # the sub and fifth footages fold onto the cycle: an octave-lower tone needs two cycles, so use
        # their nearest whole harmonic instead (1 and 2), keeping the table single-cycle
        out.append(sum(levels[j] * math.sin(max(1, round(_ORGAN_H[j])) * x) for j in range(9)))
    return out


def _lcg(seed):
    s = seed & 0xffffffff
    while True:
        s = (s * 1664525 + 1013904223) & 0xffffffff
        yield s / 4294967296.0


def _digi(k):
    # eight random spectra, seeded, and the waves between them morphing from one to the next
    g = _lcg(0x5eed)
    keys = [[next(g) ** 2 / h ** 0.6 for h in range(1, MAXH + 1)] for _ in range(9)]
    pk = [[next(g) * 2 * math.pi for _ in range(MAXH)] for _ in range(9)]
    seg = k * 8 / (WAVES - 1)
    a, f = int(seg), seg - int(seg)
    b = min(a + 1, 8)
    amps = [keys[a][h] * (1 - f) + keys[b][h] * f for h in range(MAXH)]
    phases = [pk[a][h] * (1 - f) + pk[b][h] * f for h in range(MAXH)]
    return _additive(amps, phases)


# Vowel formants (Hz) for a voice around 110 Hz, through A, E, I, O and U.
_VOWELS = ((800, 1150, 2900), (400, 1600, 2700), (300, 2300, 3000), (450, 800, 2830), (325, 700, 2700))


def _vox(k):
    seg = k * 4 / (WAVES - 1)
    a, f = int(seg), seg - int(seg)
    b = min(a + 1, 4)
    fm = [_VOWELS[a][j] * (1 - f) + _VOWELS[b][j] * f for j in range(3)]
    f0 = 110.0
    amps = []
    for h in range(1, MAXH + 1):
        hz = h * f0
        a_ = sum(g / (1.0 + ((hz - c) / (0.12 * c)) ** 2) for c, g in zip(fm, (1.0, 0.6, 0.25)))
        amps.append(a_)
    return _additive(amps)


_GEN = (_harm, _puls, _sync, _form, _fold, _orgn, _digi, _vox)


def build():
    """The eight built-in tables: tables[t][wave][point], signed 8-bit."""
    return [[quantise(g(k)) for k in range(WAVES)] for g in _GEN]


if __name__ == "__main__":
    t = build()
    for name, tab in zip(NAMES, t):
        print(name, tab[0][:8], tab[63][:8])
