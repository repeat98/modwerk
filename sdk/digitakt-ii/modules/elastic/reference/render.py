"""Render one or more bars of 48 kHz PCM16 audio through the stereo reference."""
# SPDX-License-Identifier: GPL-3.0-or-later
import argparse
from array import array
import ctypes as ct
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import wave

RATE = 48000
MODES = ('beat', 'flow', 'grain')
XFADES = ('full', 'half')


def library(work):
    path = Path(work) / 'elastic.so'
    subprocess.run(['cc', '-std=c11', '-O3', '-Wall', '-Wextra', '-Werror', '-shared',
                    '-fPIC', str(Path(__file__).with_name('stretch.c')), '-o', str(path), '-lm'], check=True)
    fn = ct.CDLL(str(path)).elastic_render
    fn.argtypes = [ct.c_void_p, ct.c_int, ct.c_void_p, ct.c_int, ct.c_double,
                   ct.c_double, ct.c_int, ct.c_float, ct.c_int, ct.c_int, ct.c_int]
    fn.restype = ct.c_int
    return fn


def check_grain(mode, grn, xfade):
    if grn is not None and (mode != 'grain' or type(grn) is not int or not 0 <= grn <= 127):
        raise ValueError('--grn needs --mode grain and an integer from 0 to 127')
    if xfade is not None and (mode != 'grain' or xfade not in XFADES):
        raise ValueError('--xfade needs --mode grain and full or half')


def render(fn, audio, frames, period, tune=0, mode='beat', sensitivity=.6, sinc=False,
           grn=None, xfade=None):
    if audio.typecode != 'f' or len(audio) % 2 or not (1 <= frames <= 100000000):
        raise ValueError('Expected interleaved float stereo and a valid frame count')
    check_grain(mode, grn, xfade)
    result = array('f', [0]) * (frames * 2)
    hits = fn(audio.buffer_info()[0], len(audio) // 2, result.buffer_info()[0], frames,
              period, 2 ** (tune / 12), MODES.index(mode), sensitivity, int(sinc),
              -1 if grn is None else grn, int(xfade == 'half'))
    if hits < 0:
        raise ValueError('Invalid stretch parameters or insufficient memory')
    return result, hits


def read(path):
    with wave.open(str(path), 'rb') as wav:
        if wav.getframerate() != RATE or wav.getsampwidth() != 2 or wav.getnchannels() not in (1, 2):
            raise ValueError('Use a 48 kHz mono or stereo 16-bit PCM WAV')
        pcm = array('h', wav.readframes(wav.getnframes()))
        if sys.byteorder == 'big':
            pcm.byteswap()
        return array('f', (v / 32768 for v in pcm for _ in range(3 - wav.getnchannels())))


def write(path, audio):
    pcm = array('h', (min(32767, max(-32768, round(v * 32768))) for v in audio))
    if sys.byteorder == 'big':
        pcm.byteswap()
    with wave.open(str(path), 'wb') as wav:
        wav.setparams((2, 2, RATE, 0, 'NONE', ''))
        wav.writeframes(pcm.tobytes())


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('source', type=Path)
    cli.add_argument('output', type=Path)
    cli.add_argument('--mode', choices=MODES, default='beat')
    cli.add_argument('--grn', type=int, help='GRAIN cycle length, 0 to 127 (default 256 frames, 5.33 ms)')
    cli.add_argument('--xfade', choices=XFADES, help='GRAIN crossfade, smooth full cycle (default) or linear half cycle')
    cli.add_argument('--bpm', type=float, required=True)
    cli.add_argument('--bars', type=float, default=1, help='source length in 4/4 bars')
    cli.add_argument('--tune', type=float, default=0, help='semitones')
    cli.add_argument('--rate', type=float, default=1, help='negative reverses, zero freezes')
    cli.add_argument('--sinc', action='store_true', help='use a 32-tap windowed sinc for playback')
    cli.add_argument('--sensitivity', type=float, default=.6)
    cli.add_argument('--start', type=float, default=0, help='fraction of full sample')
    cli.add_argument('--length', type=float, default=1, help='fraction of full sample')
    args = cli.parse_args()
    try:
        check_grain(args.mode, args.grn, args.xfade)
    except ValueError as error:
        cli.error(str(error))
    if args.output.exists():
        cli.error('Choose an unused output path')
    if not (30 <= args.bpm <= 300 and 0 < args.bars <= 128 and -8 <= args.rate <= 8
            and -60 <= args.tune <= 60 and 0 <= args.start < 1 and 0 < args.length <= 1
            and 0 <= args.sensitivity <= 1):
        cli.error('Invalid tempo, bars, rate, tuning or region')
    source = read(args.source)
    n = len(source) // 2
    region = source[2 * round(n * args.start):2 * round(n * (args.start + args.length))]
    if not region:
        cli.error('Choose a region at least one frame long')
    if args.rate < 0:
        region = array('f', (region[i + k] for i in range(len(region) - 2, -1, -2) for k in (0, 1)))
    duration = RATE * 240 * args.bars / args.bpm
    period = duration / abs(args.rate) if args.rate else math.inf
    mode = args.mode if args.rate or args.mode == 'grain' else 'flow'
    with tempfile.TemporaryDirectory() as work:
        result, markers = render(library(work), region, round(duration), period,
                                 args.tune, mode, args.sensitivity, args.sinc, args.grn, args.xfade)
    if args.sinc:
        peak = max(map(abs, result))
        if peak > 32767 / 32768:
            gain = (32767 / 32768) / peak
            result = array('f', (x * gain for x in result))
            print(f'Applied {20 * math.log10(gain):.2f} dB to both channels to avoid clipping')
    write(args.output, result)
    detail = f'{markers} protected segments'
    if mode == 'grain':
        cycle = '256 frames' if args.grn is None else f'GRN {args.grn}'
        detail = f'GRAIN {cycle}, {args.xfade or "full"} crossfade'
    print(f'{len(result)//2} frames, {detail}')
