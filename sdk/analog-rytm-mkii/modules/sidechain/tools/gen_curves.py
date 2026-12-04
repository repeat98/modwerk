#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-2.0-or-later
"""Writes src/curves.h: SIDECHAIN's eight gain curves, one quarter note each, 129 points in Q15 (0 silence,
32767 unity; the last point repeats the end so the reader can interpolate up to it).

Every curve is made here from a few numbers and textbook easing functions, so the table can be read and
changed as design, not as data. Ducking curves start at silence on the beat, hold, then rise back with an
easing of their own; the module's own slew (half a millisecond) keeps the drop from clicking.

    python3 tools/gen_curves.py           # rewrite src/curves.h
    python3 tools/gen_curves.py --check   # exit 1 if src/curves.h is not what this writes
"""
import math
import sys
from pathlib import Path

POINTS = 128


def smoothstep(u):
    return u * u * (3 - 2 * u)


def smootherstep(u):
    return u * u * u * (u * (6 * u - 15) + 10)


def ease_out(p):
    return lambda u: 1 - (1 - u) ** p


def expo(k):
    return lambda u: (1 - math.exp(-k * u)) / (1 - math.exp(-k))


def duck(hold, rise, ease):
    """Silence from the beat until hold, back to unity by rise with ease, unity to the end."""
    def f(t):
        if t < hold:
            return 0.0
        if t >= rise:
            return 1.0
        return ease((t - hold) / (rise - hold))
    return f


def swell(t):
    """The reverse: from silence up over the beat, then quickly down before the next one."""
    if t < 0.88:
        return (t / 0.88) ** 2
    return max(0.0, 1 - (t - 0.88) / 0.11)


def twice(f):
    """The same duck twice a quarter note: an eighth-note pump."""
    return lambda t: f((t * 2) % 1.0)


CURVES = [
    ('SOFT', duck(0.01, 0.30, smoothstep)),         # short and gentle: the bass makes room, nothing more
    ('PUMP', duck(0.04, 0.45, smoothstep)),         # the classic four-on-the-floor pump
    ('DEEP', duck(0.10, 0.52, smoothstep)),         # a longer hole for a long kick
    ('SUB', duck(0.08, 0.72, smootherstep)),        # a slow return, for sub bass
    ('SNAP', duck(0.12, 0.24, smoothstep)),         # a short gate-like cut that comes back fast
    ('EXP', duck(0.02, 0.62, expo(5))),             # fast first, then a long tail, as a compressor's release
    ('SWEL', swell),                                # reverse: rises over the beat, cut before the next
    ('8TH', twice(duck(0.03, 0.40, ease_out(2)))),  # two pumps a quarter note
]


def table():
    rows = []
    for name, f in CURVES:
        vals = [max(0, min(32767, round(f(i / POINTS) * 32767))) for i in range(POINTS)]
        vals.append(vals[-1] if name != 'SWEL' else 0)
        rows.append((name, vals))
    return rows


def header():
    out = ['/* SPDX-License-Identifier: GPL-2.0-or-later */',
           '/* Written by tools/gen_curves.py: edit that, not this. SIDECHAIN\'s curves, a quarter note each,',
           ' * 129 points Q15 (the last repeats the end, for interpolation). */',
           '#define CURVES %d' % len(CURVES),
           '#define CURVE_POINTS %d' % POINTS,
           'static const char curve_name[CURVES][5] = { %s };' % ', '.join('"%s"' % n for n, _ in CURVES),
           'static const unsigned short curve_table[CURVES][CURVE_POINTS + 1] = {']
    for name, vals in table():
        out.append('    { /* %s */' % name)
        for i in range(0, len(vals), 16):
            out.append('        ' + ', '.join(str(v) for v in vals[i:i + 16]) + ',')
        out.append('    },')
    out.append('};')
    return '\n'.join(out) + '\n'


def main():
    path = Path(__file__).resolve().parent.parent / 'src' / 'curves.h'
    text = header()
    if '--check' in sys.argv:
        if path.read_text() != text:
            print('src/curves.h is stale: run python3 tools/gen_curves.py')
            return 1
        return 0
    path.write_text(text)
    return 0


if __name__ == '__main__':
    sys.exit(main())
