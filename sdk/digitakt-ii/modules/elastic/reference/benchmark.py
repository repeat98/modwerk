# SPDX-License-Identifier: GPL-3.0-or-later
"""Make a stereo timing and pitch probe or measure a Digikit stereo capture.

Usage from the Elastic directory (Python 3 and NumPy)
    python3 -B reference/benchmark.py make probe.wav
    python3 -B reference/benchmark.py measure take.f32 --busy take.busy
    python3 -B reference/benchmark.py compare before.f32 after.f32

Compare expects the same timed panel input on both builds. It never shifts
or normalizes the audio, so a change in attack timing also shows up.

The raw files start just before a trig. The audio is the 48 kHz stereo mix
(interleaved little-endian floats), the optional busy file one little-endian
uint32 FrameStat.busy for every 32 frames, including leading silence.
"""
import argparse
from array import array
import json
import math
from pathlib import Path
import random

import numpy as np

if __package__:
    from .render import RATE, write
else:
    from render import RATE, write


def probe():
    # A two-second bar at 120 BPM. One channel isolates the attacks, the
    # other reveals pitch changes even when a transient moves or disappears.
    rng = random.Random(137)
    src = array('f')
    for i in range(2 * RATE):
        j = i % 12000
        amp = min(j / 24, 1) * math.exp(-j / 500)
        left = amp * (.55 * math.sin(2 * math.pi * 155 * j / RATE) + .35 * rng.uniform(-1, 1))
        right = .32 * math.sin(math.tau * i / 48)
        src.extend((round(left * 32767) / 32768, round(right * 32767) / 32768))
    return src


def measure(audio, step, busy=None):
    if not audio.size or not np.isfinite(audio).all() or step <= 0:
        raise ValueError('Invalid capture or step duration')
    left, right = audio.T
    audible = np.flatnonzero(abs(right) >= .02 * np.max(abs(right)))
    if not len(audible) or not np.any(left) or not np.any(right):
        raise ValueError('Both channels must have signal')
    # A trimmed probe starts on the sine's zero crossing. Within the first
    # block there is no complete pre-roll block to discard.
    start = int(audible[0]) if audible[0] >= 32 else 0
    stop = start + step * 16
    if len(audio) < stop or stop - start < RATE:
        raise ValueError('Capture must cover one bar of at least one second')
    # One second centred on the bar gives 1 Hz FFT bins. Keep sidebands
    # separate from the strongest frequency, which can itself be off pitch.
    middle = (start + stop - RATE) // 2
    power = abs(np.fft.rfft(right[middle:middle + RATE] * np.hanning(RATE))) ** 2
    if not power.sum():
        raise ValueError('No sustained tone in the central second')
    # Peak position within +/- one half eighth-note of each target. Reject
    # energy below -40 dB of the strongest hit. This does not count flams.
    env = np.sqrt(np.mean(left[:len(left)//48*48].reshape(-1, 48).astype(float)**2, axis=1))
    errors = []
    for i in range(8):
        target = start + i * 2 * step
        lo, hi = max(0, (target - step)//48), (target + step)//48
        pos = lo + int(np.argmax(env[lo:hi]))
        if env[pos] >= .01 * env.max():
            errors.append((pos * 48 + 24 - target) / 48)
    result = dict(peak_hz=int(power.argmax()), tone_percent=round(float(
        100 * power[995:1006].sum() / power.sum()), 2),
        hits=len(errors), offsets_ms=[round(x, 2) for x in errors],
        worst_ms=round(max(map(abs, errors)), 2) if errors else None)
    if busy is not None:
        if len(busy) * 32 != len(audio):
            raise ValueError('Instruction log and audio have different lengths')
        # Whole-engine estimates, quantized by the emulator in 1024s.
        blocks = busy[(start + 31)//32:stop//32]
        result.update(blocks=len(blocks), mean_busy=round(float(blocks.mean())),
                      peak_busy=int(blocks.max()))
    return result


def compare(before, after):
    """Measure changes across the complete raw stereo takes, including tails."""
    if before.shape != after.shape or before.ndim != 2 or before.shape[1] != 2:
        raise ValueError('Compare two stereo captures of the same length')
    if not before.size or not np.any(before) or not np.isfinite(before).all() or not np.isfinite(after).all():
        raise ValueError('Need finite audio and a non-silent reference')
    diff = after.astype(float) - before
    changed = np.flatnonzero(np.any(diff != 0, axis=1))
    return dict(frames=len(diff), changed=len(changed),
                first=int(changed[0]) if len(changed) else None,
                peak=float(np.abs(diff).max()), rms=float(np.sqrt(np.mean(diff**2))))


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    actions = cli.add_subparsers(dest='task', required=True)
    actions.add_parser('make').add_argument('output', type=Path)
    pair = actions.add_parser('compare')
    pair.add_argument('before', type=Path)
    pair.add_argument('after', type=Path)
    capture = actions.add_parser('measure')
    capture.add_argument('audio', type=Path)
    capture.add_argument('--step', type=int, default=7058, help='frames per sixteenth')
    capture.add_argument('--busy', type=Path)
    args = cli.parse_args()
    if args.task == 'make':
        if args.output.exists():
            cli.error('Choose an unused output path')
        write(args.output, probe())
    elif args.task == 'compare':
        print(json.dumps(compare(np.fromfile(args.before, '<f4').reshape(-1, 2),
                                 np.fromfile(args.after, '<f4').reshape(-1, 2))))
    else:
        data = np.fromfile(args.audio, '<f4').reshape(-1, 2)
        log = np.fromfile(args.busy, '<u4') if args.busy else None
        print(json.dumps(measure(data, args.step, log)))
