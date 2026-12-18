"""Measure a steady 48 kHz tone. A join that goes out of phase shifts its pitch."""
# SPDX-License-Identifier: GPL-3.0-or-later
import argparse
import math
from pathlib import Path

if __package__:
    from .render import RATE, read
else:
    from render import RATE, read


def measure(channel, expected):
    """Return rising-crossing frequency and power outside the expected tone."""
    if len(channel) < 2 or not 0 < expected < RATE / 2:
        raise ValueError('Need audio and an expected frequency below Nyquist')
    crossings = []
    real = imag = power = weight = 0.
    for i, current in enumerate(channel):
        if i and channel[i - 1] <= 0 < current:
            crossings.append(i - current / (current - channel[i - 1]))
        window = .5 - .5 * math.cos(math.tau * i / (len(channel) - 1))
        angle = math.tau * expected * i / RATE
        real += window * current * math.cos(angle)
        imag += window * current * math.sin(angle)
        weight += window
        power += window * current * current
    if len(crossings) < 3 or not (power > 0):
        raise ValueError('No steady tone in this interval')
    hz = RATE * (len(crossings) - 1) / (crossings[-1] - crossings[0])
    residual = max(0, 1 - 2 * (real * real + imag * imag) / (weight * power))
    return hz, residual


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('capture', type=Path, help='48 kHz PCM16 mono or stereo WAV')
    cli.add_argument('--hz', type=float, default=1000, help='expected frequency after TUNE')
    cli.add_argument('--frames', type=int, default=24800, help='last steady frames to measure')
    args = cli.parse_args()
    audio = read(args.capture)
    if not 1 <= args.frames <= len(audio) // 2:
        cli.error('Choose an interval inside the capture')
    passed = True
    for side, name in enumerate(('Left', 'Right')):
        freq, residual = measure(audio[-2 * args.frames + side::2], args.hz)
        print(f'{name} {freq:.3f} Hz, {residual:.3%} residual power')
        passed &= abs(freq - args.hz) <= 1 and residual <= .05
    raise SystemExit(0 if passed else 1)
