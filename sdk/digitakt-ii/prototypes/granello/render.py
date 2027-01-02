# SPDX-License-Identifier: GPL-3.0-or-later
"""Audition the Granello reference renderer with a local PCM WAV file."""

import argparse
from array import array
import ctypes as ct
import math
import os
from pathlib import Path
import subprocess
import sys
from tempfile import NamedTemporaryFile, TemporaryDirectory
import wave


class Controls(ct.Structure):
    _fields_ = [(name, ct.c_double) for name in (
        'tune', 'size_ms', 'scan', 'position', 'position_mod', 'density', 'spray', 'level',
    )]


def load_renderer(directory, *extra_sources):
    code = Path(__file__).with_name('granello.c')
    library = Path(directory) / 'granello.so'
    subprocess.run(['cc', '-std=c17', '-O2', '-shared', '-fPIC', code, *extra_sources, '-lm', '-o', library], check=True)
    engine = ct.CDLL(str(library))
    engine.granello_voice_bytes.restype = ct.c_size_t
    engine.granello_init.argtypes = [ct.c_void_p, ct.POINTER(ct.c_float), ct.c_size_t, ct.c_double, ct.c_double]
    engine.granello_init.restype = ct.c_bool
    engine.granello_note_on.argtypes = [ct.c_void_p, ct.c_double, ct.c_uint32]
    engine.granello_note_on.restype = None
    engine.granello_render.argtypes = [ct.c_void_p, ct.POINTER(Controls), ct.POINTER(ct.c_float), ct.c_size_t]
    engine.granello_render.restype = None
    return engine


def read_pcm(path):
    with wave.open(str(path), 'rb') as recording:
        rate = recording.getframerate()
        channels = recording.getnchannels()
        width = recording.getsampwidth()
        frame_count = recording.getnframes()
        if channels not in (1, 2) or width not in (2, 3, 4) or not frame_count:
            raise ValueError('Choose a nonempty mono or stereo 16-, 24-, or 32-bit PCM WAV.')
        pcm = memoryview(recording.readframes(frame_count))

    if len(pcm) != frame_count * channels * width:
        raise ValueError('The WAV ended before its declared frame count.')
    source = (ct.c_float * (frame_count * 2))()
    scale = 1 << (width * 8 - 1)
    for frame in range(frame_count):
        start = frame * channels * width
        left = int.from_bytes(pcm[start:start + width], 'little', signed=True) / scale
        right = left if channels == 1 else int.from_bytes(pcm[start + width:start + 2 * width], 'little', signed=True) / scale
        source[frame * 2] = left
        source[frame * 2 + 1] = right
    return source, frame_count, rate


def render(engine, args, source, source_frames, rate, output):
    voice = ct.create_string_buffer(engine.granello_voice_bytes())
    if not engine.granello_init(voice, source, source_frames, rate, rate):
        raise ValueError('The sample rate must lie between 1,000 and 384,000 Hz.')

    controls = Controls(args.tune, args.size_ms, args.scan, args.position, 0, args.density, args.spray, args.level)
    block_size = 32
    samples = (ct.c_float * (block_size * 2))()
    total = max(1, round(args.seconds * rate))
    step_frames = max(1, round(min(args.step_seconds, args.seconds) * rate))
    freeze_frame = None if args.freeze_at is None else round(args.freeze_at * rate)
    next_trig = 0
    step = 0
    first_frame = 0
    while first_frame < total:
        if first_frame == next_trig:
            position = args.position if not args.locks else args.locks[step % len(args.locks)]
            controls.position = position
            engine.granello_note_on(voice, position, (123456 + step * 2654435761) & 0xFFFFFFFF)
            step += 1
            next_trig = first_frame + step_frames if args.locks else total

        end = min(first_frame + block_size, total, next_trig)
        if freeze_frame is not None:
            if first_frame < freeze_frame:
                end = min(end, freeze_frame)
            else:
                controls.scan = 0
        controls.position_mod = args.lfo_depth * math.sin(math.tau * args.lfo_hz * first_frame / rate)
        frames = end - first_frame
        engine.granello_render(voice, ct.byref(controls), samples, frames)
        pcm = array('h', (max(-32768, min(32767, round(value * 32768))) for value in samples[:frames * 2]))
        if sys.byteorder == 'big':
            pcm.byteswap()
        output.writeframesraw(pcm.tobytes())
        first_frame = end


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('output', type=Path, help='New stereo 16-bit WAV to create')
    parser.add_argument('--seconds', type=float, default=4)
    parser.add_argument('--tune', type=float, default=0, help='Semitones, -48 to 48')
    parser.add_argument('--size-ms', type=float, default=90, help='Grain length, 12 to 240 ms')
    parser.add_argument('--scan', type=float, default=0, help='Source seconds per output second, -1 to 1')
    parser.add_argument('--position', type=float, default=0.25)
    parser.add_argument('--density', type=float, default=0.9)
    parser.add_argument('--spray', type=float, default=0)
    parser.add_argument('--level', type=float, default=0.8)
    parser.add_argument('--freeze-at', type=float, help='Output time in seconds at which SCAN returns to zero')
    parser.add_argument('--locks', help='Repeat a comma-separated POS pattern using 0 to 1 or base, e.g. 0.1,0.3,0.6,0.9,base')
    parser.add_argument('--step-seconds', type=float, default=0.5, help='Time between demo trigs when using --locks')
    parser.add_argument('--lfo-hz', type=float, default=0)
    parser.add_argument('--lfo-depth', type=float, default=0, help='POS offset as a fraction of the source length')
    args = parser.parse_args()
    bounds = (
        ('seconds', 0, math.inf), ('step_seconds', 0, math.inf), ('tune', -48, 48), ('size_ms', 12, 240),
        ('scan', -1, 1), ('position', 0, 1), ('density', 0, 1), ('spray', 0, 1), ('level', 0, 1),
        ('lfo_hz', 0, 15), ('lfo_depth', 0, 1),
    )
    for key, low, high in bounds:
        value = getattr(args, key)
        if not math.isfinite(value) or not low <= value <= high:
            parser.error(f'--{key.replace("_", "-")} must be between {low:g} and {high:g}')
    if args.seconds == 0 or args.step_seconds == 0:
        parser.error('--seconds and --step-seconds must be positive')
    if args.freeze_at is not None and not 0 <= args.freeze_at <= args.seconds:
        parser.error('--freeze-at must be between zero and --seconds')

    if args.locks is not None:
        try:
            args.locks = [args.position if step.strip() == 'base' else float(step) for step in args.locks.split(',')]
            if not all(0 <= position <= 1 for position in args.locks):
                raise ValueError
        except ValueError:
            parser.error('--locks takes a comma-separated sequence of positions from 0 to 1 or base')
    return args


def main():
    args = parse_args()
    try:
        if args.output.exists():
            raise FileExistsError(f'Choose a new output file. {args.output} already exists.')
        source, frames, rate = read_pcm(args.source)
        if args.seconds >= ((1 << 32) - 36) / (4 * rate):
            raise ValueError('The requested output is too long for a PCM WAV.')
        with TemporaryDirectory(prefix='granello-') as build, NamedTemporaryFile(dir=args.output.parent) as temp:
            engine = load_renderer(build)
            with wave.open(temp, 'wb') as output:
                output.setparams((2, 2, rate, 0, 'NONE', 'not compressed'))
                render(engine, args, source, frames, rate, output)
            temp.flush()
            os.link(temp.name, args.output)
    except (OSError, ValueError, wave.Error, subprocess.CalledProcessError) as error:
        raise SystemExit(f'Granello: {error}') from error


if __name__ == '__main__':
    main()
