#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""LOW MONO's corner curve: the two tables in src/ and a model of the filter in the arithmetic the unit uses.

  lowmono_tables.py check   the tables in src/lowmono.s and src/audio-in-fx.c are the ones this file makes
  lowmono_tables.py s       lm_ftab's lines for src/lowmono.s
  lowmono_tables.py c       lm_hz's rows for src/audio-in-fx.c
  lowmono_tables.py model   the side's response at five corners, the mid's exactness and what stays after sound
                            (a few minutes of plain Python)

No firmware, unit or emulator.
"""
import math
import os
import random
import re
import sys

FS = 48000
K_Q = 0x3504F334        # lowmono.s: 1/Q - 1 in Q31
ONE = 0x7FFFFFFF
SNAP_LM = 86            # audio-in-fx.c: FUNC + turn's middle stop, 100 Hz


def fc(v):
    """The corner in Hz at knob value v (1..127): 10 Hz, 100 Hz at 86, 300 Hz at 127, 2.7 % a step."""
    return 10 * 10 ** ((v - 1) / 85) if v <= SNAP_LM else 100 * 3 ** ((v - SNAP_LM) / 41)


def coefficient(hz):
    """The state-variable filter's f = 2 sin(pi fc / fs) in Q31."""
    return round(2 * math.sin(math.pi * hz / FS) * 2 ** 31)


def s_lines():
    return ['        .long   0           | 0: OFF'] + [
        f'        .long   {coefficient(fc(v)):<10d} | {v}: {fc(v):.1f} Hz' for v in range(1, 128)]


def c_values():
    return [0] + [round(fc(v)) for v in range(1, 128)]


def c_rows():
    rows, row = [], '    '
    for i, hz in enumerate(c_values()):
        item = f'{hz}' + (',' if i < 127 else '')
        if len(row) + len(item) + 1 > 116:
            rows.append(row.rstrip())
            row = '    '
        row += item + ' '
    return rows + [row.rstrip()]


def check():
    src = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src')
    asm = open(os.path.join(src, 'lowmono.s')).read()
    table = asm[asm.index('lm_ftab:'):]
    have = [int(n) for n in re.findall(r'^\s+\.long\s+(\d+)', table, re.M)][:128]
    want = [0] + [coefficient(fc(v)) for v in range(1, 128)]
    c = open(os.path.join(src, 'audio-in-fx.c')).read()
    body = c[c.index('lm_hz[128] = {') + len('lm_hz[128] = {'):]
    hz = [int(n) for n in re.findall(r'\d+', body[:body.index('}')])]
    snap = int(re.search(r'#define SNAP_LM (\d+)', c).group(1))
    problems = []
    if have != want:
        problems.append('src/lowmono.s: lm_ftab differs')
    if hz != c_values():
        problems.append('src/audio-in-fx.c: lm_hz differs')
    if snap != SNAP_LM or c_values()[snap] != 100:
        problems.append('src/audio-in-fx.c: SNAP_LM is not the 100 Hz step')
    for problem in problems:
        print(problem)
    if not problems:
        print('lm_ftab, lm_hz and SNAP_LM match this file: 10 Hz at 1, 100 Hz at 86, 300 Hz at 127')
    return 1 if problems else 0


# ---- the filter as src/lowmono.s runs it: MACSR 0xa0, fractional, saturating, truncating ----
# An accumulator holds Q31 with 8 more fraction bits. A product is floored to those 40 bits before it is added or
# subtracted. A register moved into an accumulator clears the low byte; a read floors to Q31 and saturates.
def sat(x):
    return max(-2 ** 31, min(2 ** 31 - 1, x))


def product(a, b):
    return (a * b) >> 23


def read(acc):
    return sat(acc >> 8)


def run(f, frames, g=ONE):
    lp = bp = 0
    out = []
    for left, right in frames:
        low = read((lp << 8) + product(bp, ONE) + product(bp, K_Q))
        side = (left >> 1) - (right >> 1)
        acc3 = (bp << 8) + product(side, f)
        low_g = read(product(low, g))
        acc3 -= product(low, f)
        out.append((sat(left - low_g), sat(right + low_g)))
        bp = read(acc3)
        lp = read((lp << 8) + product(bp, f))
    return out, (lp, bp)


def side_of(frames):
    return [(left >> 1) - (right >> 1) for left, right in frames]


def db(x):
    return float('-inf') if x <= 0 else 20 * math.log10(x / 2 ** 31)


def side_tone(hz, n, amp):
    return [(int(amp * 2 ** 31 * math.sin(2 * math.pi * hz * i / FS)),
             -int(amp * 2 ** 31 * math.sin(2 * math.pi * hz * i / FS))) for i in range(n)]


def model():
    n = FS * 3
    print('The side through the filter, in dB, at fc/4, fc/2, fc, 2 fc and 8 fc; tones at -10 dBFS, then at -70 dBFS')
    for v in (1, 26, 52, SNAP_LM, 127):
        f = coefficient(fc(v))
        cells = []
        for amp in (0.316, 0.000316):
            for hz in (fc(v) / 4, fc(v) / 2, fc(v), fc(v) * 2, fc(v) * 8):
                frames = side_tone(hz, n, amp)
                out, _ = run(f, frames)
                before = max(abs(x) for x in side_of(frames)[n // 2:])
                after = max(abs(x) for x in side_of(out)[n // 2:])
                cells.append(f'{20 * math.log10(max(after, 1) / before):6.1f}')
            cells.append('|')
        print(f'  step {v:3d}, {fc(v):6.1f} Hz:', ' '.join(cells))
    random.seed(1)
    frames = [(random.randint(-2 ** 30, 2 ** 30), random.randint(-2 ** 30, 2 ** 30)) for _ in range(40000)]
    out, _ = run(coefficient(fc(1)), frames)
    print('The mid, L + R, word for word on 40,000 random frames at step 1:',
          all(a + b == c + d for (a, b), (c, d) in zip(frames, out)))
    print('What stays: half a second of a 50 Hz side tone at -6 dBFS, then 20 s of the input named; the side of the')
    print('output over the last 5 s (a return of exact zeros is never filtered: lowmono.s leaves it and clears its states)')
    tails = (('L = 1, R = 0 (one LSB)', lambda i: (1, 0)),
             ('a side of 64 LSB, steady', lambda i: (64, -64)),
             ('noise of +-2 LSB', None))
    for name, tail in tails:
        for label, hz in (('step 1, 10 Hz', fc(1)), ('40 Hz', 40.0), ('step 127, 300 Hz', fc(127))):
            random.seed(2)
            m = FS * 20
            rest = ([(random.randint(-2, 2), random.randint(-2, 2)) for _ in range(m)] if tail is None
                    else [tail(i) for i in range(m)])
            out, _ = run(coefficient(hz), side_tone(50, FS // 2, 0.5) + rest)
            last = side_of(out)[-FS * 5:]
            print(f'  {name:26s} {label:17s} peak {max(abs(x) for x in last):5d} of 2^31 ({db(max(abs(x) for x in last)):7.1f} dBFS), '
                  f'mean {sum(last) / len(last):8.1f}')
    return 0


if __name__ == '__main__':
    command = sys.argv[1] if len(sys.argv) == 2 else ''
    if command == 's':
        print('\n'.join(s_lines()))
    elif command == 'c':
        print('\n'.join(c_rows()))
    elif command == 'check':
        sys.exit(check())
    elif command == 'model':
        sys.exit(model())
    else:
        sys.exit(__doc__)
