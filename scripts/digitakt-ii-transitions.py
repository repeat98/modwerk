# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare A02 on entry and repeat in a 120 BPM USB recording of scratch 023.

Record just before PLAY. A01 is quiet, A02 starts with a loud hit, every pattern
lasts two seconds and plays twice. Use --patterns 4 for the A01 to A04 chain.
"""
import argparse
import wave
from pathlib import Path

import numpy as np


RATE = 48000
STEP = RATE // 8
PATTERN = RATE * 2


def compare(take, patterns):
    with wave.open(str(take), 'rb') as wav:
        if (wav.getframerate(), wav.getnchannels(), wav.getsampwidth()) != (RATE, 2, 2):
            raise ValueError('Expected 48 kHz stereo 16-bit PCM')
        changes = range(2 * PATTERN, wav.getnframes() - PATTERN - 3 * STEP + 1,
                        2 * patterns * PATTERN)
        def read(start, length):
            wav.setpos(start)
            return np.frombuffer(wav.readframes(length), dtype='<i2').reshape(-1, 2).astype(float) / 32768

        # Lock to one grid for the entire take. Aligning each change to its
        # first transient would move a missing first step out of sight.
        offsets = []
        for pos in changes:
            # A02 can keep looping with perfectly continuous USB audio. An entry
            # is only meaningful after the quiet end of A01 in this fixture.
            before = read(pos - 4 * STEP, 4 * STEP)
            if np.sqrt(np.mean(before ** 2)) >= 0.05:
                raise ValueError(f'No quiet A01 before {pos / RATE:.3f} s. Check that the chain is still advancing.')
            hits = np.flatnonzero(np.max(np.abs(read(pos, STEP // 2)), axis=1) > 2400 / 32768)
            if hits.size:
                offsets.append(int(hits[0]))
        if not offsets or max(offsets) - min(offsets) > 32:
            raise ValueError('No stable A02 onset within 62.5 ms. Check the recording start and pattern lengths.')
        offset = min(offsets)
        for pos in changes:
            start = pos + offset
            entry = read(start, 2 * STEP)
            repeat = read(start + PATTERN, 2 * STEP)
            def levels(audio):
                return np.sqrt(np.mean(audio.reshape(2, -1) ** 2, axis=1))
            first, second = levels(entry)
            reference, _ = levels(repeat)
            if reference < 0.1:
                raise ValueError(f'No loud repeat at frame {start + PATTERN}')
            delta = 20 * np.log10(max(first, 1e-12) / reference)
            yield start, first, second, reference, delta


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('take', type=Path)
    args.add_argument('--patterns', type=int, choices=(2, 4), default=2)
    opts = args.parse_args()
    rows = list(compare(opts.take, opts.patterns))
    print('entry_frame  step1_rms  step2_rms  repeat_rms  step1_vs_repeat_dB')
    for start, first, second, reference, delta in rows:
        print(f'{start:11d}  {first:9.5f}  {second:9.5f}  {reference:10.5f}  {delta:+18.2f}')
    print(f'{sum(row[-1] < -6 for row in rows)} of {len(rows)} entries more than 6 dB below repeat')
