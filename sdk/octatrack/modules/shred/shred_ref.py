"""SHRED's laws, in one place: the P table the DSP reads (TABLE), and the float reference of each law.

Every law here was measured on the user's Octatrack (26 November 2026) from noise recorded through the stock EQUALIZER
and FILTER, so SHRED's knobs land where the stock ones do; no stock code or table was read (TESTING.md, "Measured").

- Frequency, EQ and filter alike: f(v) = 19.2 Hz * 2^((v - 20) / 10.64), v the stock knob value 0..127, a least-squares
  fit to the bells' centres (20 Hz at 20, 47 at 34, 64 at 39, 256 at 60, 1.35 kHz at 85, 6.8 kHz at 110; the filter's
  WIDTH with BASE 0 follows the same law within 5 %).
- EQ Q, as the bandwidth between the half-gain points: Q(v) = 3 * 2^((v - 85) / 34.4) (3 at 85 boosting, 7 at 127
  cutting); the bells boost +24 dB (bands 1 and 3) and cut -24 dB (band 2).
- Filter resonance, as the peak gain at the cutoff: Q(v) = 0.52 * 2^(v / 24.2) (0.52 at 0, 3.3 at 64, 20 at 127).

The DSP's filters are zero-delay-feedback state-variable filters (g = tan(pi f / fs), k = 1 / Q): stable at every
setting, so no knob combination can blow up. Their coefficients are worked out once a block, never per sample.
"""
import math

FS = 44100.0
Q23 = float(1 << 23)
KS = tuple(range(0, 129, 4))              # 33 points, interpolated in between (a word's bits 22-18 and 17-8)


def freq_hz(v):
    return 19.2 * 2.0 ** ((v - 20.0) / 10.64)


def eq_q(v):
    return 3.0 * 2.0 ** ((v - 85.0) / 34.4)


def lp_q(v):
    return 0.52 * 2.0 ** (v / 24.2)


BOOST_DB, CUT_DB = 24.0, -24.0
G_MAX = 4.0                               # g is kept as g / 4: up to 18.6 kHz


def g_of(v):
    return min(math.tan(math.pi * min(freq_hz(v), 0.45 * FS) / FS), G_MAX * 0.9999)


def bell(k, gain_db, g, f):
    """|H| of y = x + k (A - 1) v1 at f, a ZDF SVF tuned by g (A the linear peak gain)"""
    a = 10 ** (gain_db / 20)
    w = 2 * math.pi * f / FS
    z = complex(math.cos(w), math.sin(w))
    # bilinear: s = (z - 1) / (z + 1) / g ; band = k s / (s^2 + k s + 1) normalised so v1 = s / (s^2 + k s + 1)
    s = (z - 1) / (z + 1) / g
    v1 = s / (s * s + k * s + 1)
    return abs(1 + k * (a - 1) * v1)


def k_for_halfgain(q_target, gain_db, fc=1000.0):
    """the SVF damping whose bell spans fc / q_target between its half-gain (in dB) points"""
    g = math.tan(math.pi * fc / FS)
    half = 10 ** (gain_db / 40)               # half the gain in dB, as a linear ratio
    lo, hi = 0.005, 8.0
    for _ in range(60):
        k = math.sqrt(lo * hi)
        # find the half-gain points by scanning
        pts = []
        prev = None
        f = fc / 8
        while f < fc * 8:
            m = bell(k, gain_db, g, f)
            inside = m >= half if gain_db > 0 else m <= half
            if prev is not None and inside != prev:
                pts.append(f)
            prev = inside
            f *= 1.002
        if len(pts) < 2:
            lo = k            # too narrow to find: widen
            continue
        q = fc / (pts[-1] - pts[0])
        if q > q_target:
            lo = k            # too narrow: more damping
        else:
            hi = k
    return math.sqrt(lo * hi)


# DIST, measured on the unit from sines through the stock FILTER (27 November 2026, STEP100.WAV): a gain of
# 0 dB up to 32 and 0.37 dB a step above (+11.7 dB at 64, +19.6 at 85, about +35 at 127), then a HARD clip at -2 dB
# below a track's full scale; at 0 no clip at all. A track's full scale is 0.257 of a DSP word (SHRED's own path,
# measured the same day), so the clip sits at 0.2018 of a word. The stock EQ clips at 0.80 of a word.
TRACK_FS = 0.257
CLIP = 0.2018
EQ_CLIP = 0.80


def dist_gain_db(v):
    return 0.37 * max(0.0, v - 32.0)


def dist_ceiling(v):
    return 1.0 if v < 1 else CLIP


# ENV: the envelope's fall, a time constant of 2 ms .. 2 s, exponential; the table holds its fall a block (16 samples)
def env_tau_s(v):
    return 0.002 * 1000.0 ** (v / 127.0)


def word(v):
    return max(0, min(0x7FFFFF, int(round(v * Q23))))


GW = tuple(word(g_of(k) / G_MAX) for k in KS)                                   # g / 4
KB = tuple(word(k_for_halfgain(eq_q(k), BOOST_DB) / 8.0) for k in KS)          # k / 8, boosting bells
KC = tuple(word(k_for_halfgain(eq_q(k), CUT_DB) / 8.0) for k in KS)            # k / 8, the cutting bell
# Bell 3's boost, read from HDCR: +16 dB at 0 to +23 dB at 127, rising fast at first (half the way, +19.5 dB, by HDCR
# 16; +21.3 by 32, +22.1 by 48), so a short HDCR already bites; the table holds (A - 1) / 32. Its last point (128)
# lies on the line through 124 and 127, so the interpolation hits +23 dB at 127 exactly.
G3_BASE_DB, G3_TOP_DB, G3_HALF = 16.0, 23.0, 16.0


def g3_db(k):
    return G3_BASE_DB + (G3_TOP_DB - G3_BASE_DB) * (1 - 2 ** (-k / G3_HALF)) / (1 - 2 ** (-127 / G3_HALF))


def a3(k):
    return (10 ** (g3_db(k) / 20) - 1) / 32


A3 = tuple(word(a3(k)) for k in KS[:-1]) + (word(a3(124) + (a3(127) - a3(124)) * 4 / 3),)
# the drive's multiplier on the EQ's limited output (1.25 x the signal, so 1.0 is the EQ's clip): gain / ceiling / 640
DRV = tuple(word(10 ** (dist_gain_db(k) / 20) / dist_ceiling(k) / 640.0) for k in KS)
DRVC = tuple(word(dist_ceiling(k) / 32.0) for k in KS)                              # the ceiling / 32
ENV = tuple(word(math.exp(-16.0 / (env_tau_s(k) * FS))) for k in KS)            # fall a block

TABLE = GW + KB + KC + A3 + DRV + ENV + DRVC  # the manifest's ptable, in this order: 7 x 33 words
OFF_G, OFF_KB, OFF_KC, OFF_A3, OFF_DRV, OFF_ENV, OFF_DRVC = 0, 33, 66, 99, 132, 165, 198

if __name__ == '__main__':
    import pathlib
    lines = ['# SPDX-License-Identifier: MIT', '# Generated by shred_ref.py: do not edit. The P table of SHRED, seven laws of 33 words.',
             'TABLE = (']
    for i in range(0, len(TABLE), 11):
        lines.append('    ' + ', '.join('0x%06x' % w for w in TABLE[i:i + 11]) + ',')
    lines.append(')')
    pathlib.Path(__file__).with_name('shred_table.py').write_text('\n'.join(lines) + '\n', newline='\n')
    for name, t in (('G', GW), ('KB', KB), ('KC', KC), ('A3', A3), ('DRV', DRV), ('ENV', ENV), ('DRVC', DRVC)):
        print(name, ' '.join('%06x' % w for w in t))
    for v in (20, 34, 39, 60, 85, 110, 127):
        print('v %3d  %8.1f Hz  eqQ %.2f  kB %.3f  kC %.3f' % (
            v, freq_hz(v), eq_q(v), k_for_halfgain(eq_q(v), BOOST_DB), k_for_halfgain(eq_q(v), CUT_DB)))
