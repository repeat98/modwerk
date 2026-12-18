# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare A02 on entry and repeat in a 120 BPM USB recording of scratch 023.

Record just before PLAY. A01 is quiet, A02 starts with a loud hit, every pattern
lasts two seconds and plays twice. Use --patterns 4 for the A01 to A04 chain.
If every entry is missing, use --reference with a separate good recording
of the same chain to align to the repeats instead. With four patterns,
--check-a03 also compares the first A03 hit with its repeat on that grid.
"""
import argparse
import wave
from pathlib import Path

import numpy as np


RATE = 48000
STEP = RATE // 8
PATTERN = RATE * 2


def repeat_template(take, patterns):
    # A previous take of the same chain supplies a repeat at a known frame.
    # Require at least one full-level entry and validate the whole reference.
    rows = list(compare(take, patterns))
    for start, _, _, _, delta in rows:
        if abs(delta) <= 6:
            with wave.open(str(take), 'rb') as wav:
                wav.setpos(start + PATTERN)
                return np.frombuffer(wav.readframes(STEP), dtype='<i2').reshape(-1, 2).astype(float) / 32768
    raise ValueError('Reference needs an A02 entry within 6 dB of its repeat.')


def repeat_offset(audio, template, pos):
    # Reject weak and ambiguous matches. A constant tone or repeated short
    # loop can be loud enough but gives no unique position on the grid.
    energy = np.r_[0., np.cumsum(np.sum(audio ** 2, axis=1))]
    spans = energy[STEP:] - energy[:-STEP]
    dots = sum(np.correlate(audio[:, c], template[:, c], 'valid') for c in range(2))
    scores = dots / np.sqrt(np.maximum(1e-12, spans * np.sum(template ** 2)))
    best = int(np.argmax(scores))
    competing = scores[np.abs(np.arange(len(scores)) - best) > 32]
    if scores[best] < 0.95 or scores[best] - competing.max() < 0.10:
        raise ValueError(f'No unique matching A02 repeat at {pos / RATE:.3f} s. Check the reference and chain.')
    return best


def compare(take, patterns, reference_take=None):
    template = repeat_template(reference_take, patterns) if reference_take is not None else None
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
            if template is not None:
                repeat = pos + PATTERN
                offsets.append(repeat_offset(read(repeat, STEP + STEP // 2 - 1), template, repeat))
                continue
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


def compare_a03(take, rows):
    # In 023 the next trigger lands 5,984 frames after the first. Keep
    # whole 32-sample blocks and never realign an individual hit.
    length = STEP // 32 * 32
    with wave.open(str(take), 'rb') as wav:
        for a02, *_ in rows:
            start = a02 + 2 * PATTERN
            pair = []
            for pos in (start, start + PATTERN):
                if pos + length > wav.getnframes():
                    raise ValueError(f'Incomplete A03 pair at frame {start}.')
                wav.setpos(pos)
                data = wav.readframes(length)
                if len(data) != length * 4:
                    raise ValueError(f'Incomplete A03 pair at frame {start}.')
                pair.append(np.frombuffer(data, dtype='<i2').astype(float) / 32768)
            entry, repeat = pair
            first, reference = (np.sqrt(np.mean(hit ** 2)) for hit in pair)
            if reference < 0.02:
                raise ValueError(f'Too quiet A03 repeat at frame {start + PATTERN}.')
            delta = 20 * np.log10(max(first, 1e-12) / reference)
            similarity = np.mean(entry * repeat) / (first * reference) if first else None
            yield start, delta, similarity


if __name__ == '__main__':
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument('take', type=Path)
    args.add_argument('--patterns', type=int, choices=(2, 4), default=2)
    args.add_argument('--reference', type=Path,
                      help='Time silent entries from repeats matching a good take of the same chain')
    args.add_argument('--check-a03', action='store_true',
                      help='Compare A03 entry and repeat waveforms on the four-pattern grid')
    opts = args.parse_args()
    if opts.check_a03 and opts.patterns != 4:
        args.error('--check-a03 requires --patterns 4')
    try:
        rows = list(compare(opts.take, opts.patterns, opts.reference))
        pairs = list(compare_a03(opts.take, rows)) if opts.check_a03 else []
    except (ValueError, wave.Error, OSError, EOFError) as exc:
        args.error(str(exc) or 'Incomplete WAV recording.')
    print('entry_frame  step1_rms  step2_rms  repeat_rms  step1_vs_repeat_dB')
    for start, first, second, reference, delta in rows:
        print(f'{start:11d}  {first:9.5f}  {second:9.5f}  {reference:10.5f}  {delta:+18.2f}')
    print(f'{sum(row[-1] < -6 for row in rows)} of {len(rows)} entries more than 6 dB below repeat')

    if opts.check_a03:
        print('A03_frame  entry_vs_repeat_dB  waveform_similarity')
        for start, delta, similarity in pairs:
            label = 'silent' if similarity is None else f'{similarity:.4f}'
            print(f'{start:9d}  {delta:+18.2f}  {label:>19}')
        flagged = sum(score is None or score < 0.90 for _, _, score in pairs)
        print(f'{flagged} of {len(pairs)} A03 entries silent or below 0.90 similarity to repeat')
