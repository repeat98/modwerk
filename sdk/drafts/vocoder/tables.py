"""Vocoder's P table: every constant the DSP reads, computed here (textbook formulas, no measured data).

TABLE layout (offsets from the table's base, the source's one $fab1e0):
  BAND  0..74    25 band positions p, three words each: g, c1h, c2 of the two-pole band-pass
                 H(z) = g (1 - z^-2) / (1 - 2 c1h z^-1 - c2 z^-2), centre F0 * R^((p - 3) / 2),
                 constant Q, g set for exactly 0 dB at the centre. The analysis bands are p = 3 + 2k
                 (k = 0..9, 200 Hz to 6.4 kHz); the synthesis bands p = 3 + 2k + s, SHFT's s in -3..3.
  INC   75..196  the carrier's phase step for semitones 0..121 (A = 69 = 440 Hz): 2 f / FS, the phase
                 running -1..1.
  ATK   197..324 the followers' rise coefficient for ATK 0..127: 1 - exp(-1 / (tau FS)), tau 0.5 to 50 ms.
  REL   325..452 the fall coefficient for REL 0..127, tau 5 ms to 1 s.
"""
import math

FS = 44100
Q24 = 1 << 23
BANDS = 10
POSITIONS = 25
F0 = 200.0                      # the lowest analysis band's centre
R = 32 ** (1 / 9)               # adjacent analysis bands, about 0.56 octave apart (200 Hz to 6.4 kHz)
QF = 4.0                        # every band's Q
SEMIS = 122

BAND, INC, ATK, REL = 0, 3 * POSITIONS, 3 * POSITIONS + SEMIS, 3 * POSITIONS + SEMIS + 128


def word(x):
    """A fraction in [-1, 1) as a 24-bit word."""
    v = round(x * Q24)
    if not -Q24 <= v < Q24:
        raise ValueError(f"{x} is outside a 24-bit fraction")
    return v & 0xffffff


def centre(p):
    return F0 * R ** ((p - 3) / 2)


def band(p):
    """(g, c1h, c2) as floats for position p."""
    fc = centre(p)
    r = math.exp(-math.pi * fc / (QF * FS))
    w = 2 * math.pi * fc / FS
    c1h, c2 = r * math.cos(w), -r * r
    z = complex(math.cos(w), math.sin(w))
    g = 1 / abs((1 - z ** -2) / (1 - 2 * c1h / z - c2 / z ** 2))
    return g, c1h, c2


def note_hz(n):
    return 440.0 * 2 ** ((n - 69) / 12)


def coef(tau):
    return 1 - math.exp(-1 / (tau * FS))


def taper(lo, hi, v):
    return lo * (hi / lo) ** (v / 127)


TABLE = tuple(
    [word(c) for p in range(POSITIONS) for c in band(p)]
    + [word(2 * note_hz(n) / FS) for n in range(SEMIS)]
    + [word(coef(taper(0.0005, 0.050, v))) for v in range(128)]
    + [word(coef(taper(0.005, 1.0, v))) for v in range(128)]
)

assert len(TABLE) == REL + 128
