#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""SIDE HPF's corner curve: the two tables in src/ and a model of the filter in the arithmetic the unit uses.

  shpf_tables.py check   the tables and the two Q constants in src/shpf.s and src/audio-in-fx.c are this file's
  shpf_tables.py s       shpf_ftab's lines for src/shpf.s
  shpf_tables.py c       shpf_hz's rows for src/audio-in-fx.c
  shpf_tables.py model   the side's response at five corners, the mid's exactness, full scale and what stays after
                         sound
                            (about a minute of plain Python)

No firmware, unit or emulator.
"""
import math
import os
import random
import re
import sys

FS = 48000
K_A = 0x7641AF3D        # shpf.s: cos(pi/8), half of the first stage's 1/Q (Q 0.541), in Q31
K_B = 0x61F78A9B        # shpf.s: 2 cos(3 pi/8), the second stage's 1/Q (Q 1.307), in Q31
ONE = 0x7FFFFFFF
SNAP_SHPF = 86          # audio-in-fx.c: FUNC + turn's middle stop, 100 Hz


def fc(v):
    """The corner in Hz at knob value v (1..127): 10 Hz, 100 Hz at 86, 300 Hz at 127, 2.7 % a step."""
    return 10 * 10 ** ((v - 1) / 85) if v <= SNAP_SHPF else 100 * 3 ** ((v - SNAP_SHPF) / 41)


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
    asm = open(os.path.join(src, 'shpf.s')).read()
    table = asm[asm.index('shpf_ftab:'):]
    have = [int(n) for n in re.findall(r'^\s+\.long\s+(\d+)', table, re.M)][:128]
    want = [0] + [coefficient(fc(v)) for v in range(1, 128)]
    c = open(os.path.join(src, 'audio-in-fx.c')).read()
    body = c[c.index('shpf_hz[128] = {') + len('shpf_hz[128] = {'):]
    hz = [int(n) for n in re.findall(r'\d+', body[:body.index('}')])]
    snap = int(re.search(r'#define SNAP_SHPF (\d+)', c).group(1))
    problems = []
    if have != want:
        problems.append('src/shpf.s: shpf_ftab differs')
    for name, want_k in (('K_A', K_A), ('K_B', K_B)):
        m = re.search(r'\.equ\s+' + name + r',\s*(0x[0-9a-fA-F]+)', asm)
        if not m or int(m.group(1), 16) != want_k:
            problems.append(f'src/shpf.s: {name} differs')
    if hz != c_values():
        problems.append('src/audio-in-fx.c: shpf_hz differs')
    if snap != SNAP_SHPF or c_values()[snap] != 100:
        problems.append('src/audio-in-fx.c: SNAP_SHPF is not the 100 Hz step')
    for problem in problems:
        print(problem)
    if not problems:
        print('shpf_ftab, K_A, K_B, shpf_hz and SNAP_SHPF match this file: 10 Hz at 1, 100 Hz at 86, 300 Hz at 127')
    return 1 if problems else 0


# ---- the filter as src/shpf.s runs it: MACSR 0xa0, fractional, saturating, truncating ----
# An accumulator holds Q31 with 8 more fraction bits below and 8 guard bits above. A product is floored to the 40
# bits before it is added or subtracted. A register moved into an accumulator clears the low byte. A sum past full
# scale goes on into the guard bits and is not saturated then; a read floors to Q31 and saturates (MACSR's OMC). Only
# a sum past the guard bits (128 x full scale, which these filters never reach) would saturate the accumulator and
# leave it deaf to later MACs (its PAV flag): Acc refuses that case rather than model it. rytm-emu's EMAC does the same
# (cpu.rs, mac_saturate and mac_read), and shpf.s ran there word for word as this model (TESTING.md, 0.4.1).
GUARD = 1 << 47


def sat(x):
    return max(-2 ** 31, min(2 ** 31 - 1, x))


def product(a, b):
    return (a * b) >> 23


class Acc:
    def __init__(self, word=0):
        self.v = word << 8

    def mac(self, a, b, sign=1):
        self.v += sign * product(a, b)
        assert -GUARD <= self.v < GUARD, 'past the guard bits'

    def read(self):
        return sat(self.v >> 8)


def run(f, frames, g=ONE >> 1, states=(0, 0, 0, 0), step=0):
    """shpf_return's loop: two Chamberlin stages on the side S, Q 0.541 then Q 1.307 (Butterworth, 24 dB an octave).
    The second stage's input, S - lowA, is never formed: its band-pass takes f S - f lowA - f lowB. g is the fade
    halved: L and R lose h = g (lowA + lowB) twice, one word for both, each step saturating (2h in one word while it
    fits, which is the same)."""
    lpa, bpa, lpb, bpb = states
    out = []
    for left, right in frames:
        side = (left >> 1) - (right >> 1)
        a0 = Acc(lpa)
        a0.mac(bpa, K_A)
        a0.mac(bpa, K_A)                    # lowA = lpA + 1.848 bpA
        a2 = Acc(lpb)
        a2.mac(bpb, K_B)                    # lowB = lpB + 0.765 bpB
        low_a, low_b = a0.read(), a2.read()
        a3 = Acc(bpa)
        a3.mac(side, f)
        a3.mac(low_a, f, -1)                # bpA + f (S - lowA)
        a0 = Acc(bpb)
        a0.mac(side, f)
        a0.mac(low_a, f, -1)
        a0.mac(low_b, f, -1)                # bpB + f (S - lowA - lowB)
        a1 = Acc(0)
        a1.mac(low_a, g)
        a1.mac(low_b, g)                    # h = g/2 (lowA + lowB)
        g += step
        bpa, bpb = a3.read(), a0.read()
        a2 = Acc(lpa)
        a2.mac(bpa, f)
        a0 = Acc(lpb)
        a0.mac(bpb, f)
        lpa, lpb = a2.read(), a0.read()
        h = a1.read()
        out.append((sat(sat(left - h) - h), sat(sat(right + h) + h)))
    return out, (lpa, bpa, lpb, bpb)


G_STEP = 0x400000      # shpf.s: the fade's step a frame, 1 over 16 blocks of 32 frames


class Handler:
    """shpf_render_out block by block: the knob's engine word, the fade, the all-zero rule and both returns."""

    def __init__(self):
        self.g, self.f, self.states = 0, 0, [(0, 0, 0, 0), (0, 0, 0, 0)]

    def block(self, word, returns):
        """word: the engine word (8.8, a signed 16-bit value); returns: the delay's and the reverb's 32 (L, R)."""
        v = ((((word & 0xFFFF) ^ 0x8000) - 0x8000) >> 8)
        if v > 0:
            self.f, target = coefficient(fc(min(v, 127))), 1
        elif self.g:
            target = 0
        else:
            return returns
        start = self.g
        end = start + (G_STEP if target else -G_STEP) * 32
        self.g = min(end, ONE) if target else max(end, 0)
        start, step = start >> 1, ((self.g >> 1) - (start >> 1)) >> 5
        out = []
        for i, frames in enumerate(returns):
            if not any(left or right for left, right in frames):
                self.states[i] = (0, 0, 0, 0)
                out.append(frames)
                continue
            done, self.states[i] = run(self.f, frames, g=start, states=self.states[i], step=step)
            out.append(done)
        if not self.g:
            self.states = [(0, 0, 0, 0), (0, 0, 0, 0)]
        return out


def float_run(hz, frames):
    """The same two stages in floating point, the side of the output clipped where the words would be."""
    f = 2 * math.sin(math.pi * hz / FS)
    qa, qb = 2 * K_A / 2 ** 31, K_B / 2 ** 31
    lpa = bpa = lpb = bpb = 0.0
    sides = []
    for left, right in frames:
        side = (left >> 1) - (right >> 1)
        low_a, low_b = lpa + qa * bpa, lpb + qb * bpb
        bpa += f * (side - low_a)
        bpb += f * (side - low_a - low_b)
        lpa += f * bpa
        lpb += f * bpb
        rem = low_a + low_b
        sides.append((max(-2 ** 31, min(2 ** 31 - 1, left - rem)) - max(-2 ** 31, min(2 ** 31 - 1, right + rem))) / 2)
    return sides


def side_of(frames):
    return [(left >> 1) - (right >> 1) for left, right in frames]


def db(x):
    return float('-inf') if x <= 0 else 20 * math.log10(x / 2 ** 31)


def side_tone(hz, n, amp):
    return [(int(amp * 2 ** 31 * math.sin(2 * math.pi * hz * i / FS)),
             -int(amp * 2 ** 31 * math.sin(2 * math.pi * hz * i / FS))) for i in range(n)]


def model():
    print('The side through the filter, in dB, at fc/8, fc/4, fc/2, fc, 2 fc and 8 fc; tones at -10 dBFS, then at -70 dBFS')
    for v in (1, 26, 52, SNAP_SHPF, 127):
        f = coefficient(fc(v))
        cells = []
        for amp in (0.316, 0.000316):
            n = FS * 3 if fc(v) >= 20 else FS * 6         # two periods of fc/8 at least in the half measured
            for hz in (fc(v) / 8, fc(v) / 4, fc(v) / 2, fc(v), fc(v) * 2, fc(v) * 8):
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
    print('Near full scale: a square side (L = +A, R = -A, then the other way) for 1 s, then a 1 kHz side tone at')
    print('-20 dBFS. Below -3 dBFS against the same filter in floating point; at full scale, how many frames clip (on 0.4.0')
    print("these squares at -3 and 0 dBFS clipped 833 and 3266, 5388 and 13173, 474 and 1733 times) and the tone's")
    print('distance from a clean start after 0.25 s')
    for label, hz, sq in (('step 86, 100 Hz', fc(SNAP_SHPF), 25.0), ('step 127, 300 Hz', fc(127), 300.0),
                          ('step 127, 300 Hz', fc(127), 40.0)):
        half = round(FS / sq / 2)
        cells = []
        for amp in (0.35, 0.7, 1.0):
            a = int(amp * (2 ** 31 - 1))
            frames = [((a, -a) if (i // half) % 2 == 0 else (-a, a)) for i in range(FS)]
            out, states = run(coefficient(hz), frames)
            if amp < 0.5:
                ref = float_run(hz, frames)
                worst = max(abs(((x >> 1) - (y >> 1)) - r) for (x, y), r in zip(out, ref))
                cells.append(f'at {db(a):5.1f} dBFS off the float by {db(worst):6.1f} dBFS at most')
                continue
            clipped = sum(1 for x, y in out if abs((x >> 1) - (y >> 1)) >= 2 ** 30 * 2 - 2)
            tone = side_tone(1000, FS // 2, 0.1)
            after, _ = run(coefficient(hz), tone, states=states)
            clean, _ = run(coefficient(hz), tone)
            drift = max(abs(x - y) for (x, _), (y, _) in zip(after[FS // 4:], clean[FS // 4:]))
            cells.append(f'at {db(a):5.1f} dBFS {clipped:5d} clipped, then {drift} LSB')
        print(f'  a {sq:3.0f} Hz square, {label:16s}', '; '.join(cells))
    print('A side sine just above the corner (1.16 fc, where the filter takes out the most: 1.82 x the side), L = -R,')
    print('1 s, against the same filter in floating point; 0.4.0 stayed within -149 dBFS here up to -2 dBFS')
    for label, v in (('step 86, 100 Hz', SNAP_SHPF), ('step 127, 300 Hz', 127)):
        cells = []
        for level in (-6, -4, -2, -0.5):
            amp = 10 ** (level / 20)
            frames = [(x, -x) for x, _ in side_tone(fc(v) * 1.16, FS, amp)]
            out, _ = run(coefficient(fc(v)), frames)
            ref = float_run(fc(v), frames)
            worst = max(abs(((x >> 1) - (y >> 1)) - r) for (x, y), r in zip(out[FS // 2:], ref[FS // 2:]))
            cells.append(f'{level:4} dBFS: {db(worst):6.1f}')
        print(f'  {label:16s}', '; '.join(cells))
    print('What stays: half a second of a 50 Hz side tone at -6 dBFS, then 20 s of the input named; the side of the')
    print('output over the last 5 s (a return of exact zeros is never filtered: shpf.s leaves it and clears its states)')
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
