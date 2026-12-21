# SPDX-License-Identifier: GPL-3.0-or-later
"""Play a real loop through player.sharc in a local Digikit SHARC core and check its seams.

A clean LOOP pass ends on the sequencer's loop and restarts without a jump. This
reports, for each seam, the largest frame-to-frame step next to it (in units of the
take's median step; the source's own end-to-start step for comparison) and, for a
free-running FWD.L, where each pass starts against the sequencer. Use a trimmed
48 kHz PCM16 loop and a matching stock OS 1.17 image and DSP state, as for
multitrack.py. All writes are to the emulator's memory.

    python3 -B reference/seams.py --image image.bin --state boot.snap.dsp \\
        loop.wav --bars 4 --bpm 140 --mode beat --retrig 4 --passes 3

The base sends whole samples per step (7,200,000 / tenths of a BPM, rounded down);
--bpm gives the sequencer's exact tempo and the wire's rounded step.
"""
import argparse
from pathlib import Path
import struct
import wave

import numpy as np

import multitrack as mt

SIDES = (0x85000000, 0x85800000)
BAR = 2048


def pack_span(span):
    base = 8192
    while span < BAR:
        span *= 2
        base -= 2048
    while span >= 2 * BAR:
        span >>= 1
        base += 2048
    return base + span - BAR


def read(path):
    with wave.open(str(path)) as w:
        if w.getframerate() != 48000 or w.getsampwidth() != 2:
            raise SystemExit('Use a 48 kHz PCM16 WAV')
        pcm = np.frombuffer(w.readframes(w.getnframes()), '<i2').reshape(-1, w.getnchannels())
    return (pcm if pcm.shape[1] == 2 else np.repeat(pcm, 2, axis=1))[:len(pcm) & ~1]


def take(player, pcm, bars, bpm, mode, retrig, passes):
    tenths = round(bpm * 10)
    step = 7200000 // tenths
    bar = 16 * 7200000 / tenths
    for side in range(2):
        player.write(SIDES[side], pcm[:, side].astype('<i2').tobytes())
    params = 0x250738
    player.write(params + 4 * 0x25, struct.pack('<f', 0))
    player.write(params + 4 * 0x27, struct.pack('<f', pack_span(round(bars * BAR)) / 30720))
    player.word(0x200c2c20, step)
    player.word(mt.STEPS, step)
    player.word(mt.CONTROLS, {'beat': 0, 'flow': 64, 'grain': 127}[mode] << 8)
    for address, data in player.initial:
        player.write(address, data)
    period = bar * bars
    blocks = int(period * passes + 4800) // 32
    trigs = {0} | ({round(k * retrig * bar / 32) for k in range(1, int(blocks * 32 / (retrig * bar)) + 1)}
                   if retrig else set())
    out = np.zeros(blocks * 32, np.float32)
    n = len(pcm)
    for block in range(blocks):
        for side in range(2):
            address = mt.VOICE + 4 * mt.WORDS * side
            if block in trigs:  # as the stock note-on: empty reader, position zero, playing
                seed = player.seed.copy()
                seed[0] = SIDES[side]
                seed[0x61] = seed[0x62] = n
                seed[0x69:0x70] = [n // 2, 0x40000000, 0, 0, 0, 1, 1]
                player.write(address, struct.pack('<118I', *seed))
            player.play(side, address, mt.OUTPUT + 4 * mt.FRAMES * side)
        out[block * 32:(block + 1) * 32] = np.array(
            [player.core.peek(mt.OUTPUT + 4 * i) for i in range(32)], '<u4').view('<f4')
    return out, period


def report(out, src, period, passes, free):
    out = np.array(out, np.float32)
    step = np.abs(np.diff(out))
    typical = np.median(step) + 1e-9
    own = abs(src[0] - src[-1]) / typical
    for k in range(1, passes):
        seam = round(k * period / 32) * 32
        line = f'seam {k}: largest step x{step[seam - 48:seam + 48].max() / typical:.0f} (source x{own:.0f})'
        if free:
            head, at = src[2000:6000], int(k * period) + 2000
            if at + 4300 <= len(out):
                lag = max(range(-300, 301), key=lambda d: float(np.dot(out[at + d:at + d + 4000], head)))
                line += f', pass starts {lag:+d} frames from the sequencer'
        print(line)


def main():
    cli = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    cli.add_argument('--image', type=Path, required=True)
    cli.add_argument('--state', type=Path, required=True)
    cli.add_argument('--player', type=Path, default=mt.MODULE / 'src/player.sharc')
    cli.add_argument('wav', type=Path)
    cli.add_argument('--bars', type=float, required=True)
    cli.add_argument('--bpm', type=float, required=True)
    cli.add_argument('--mode', choices=('beat', 'flow', 'grain'), default='beat')
    cli.add_argument('--retrig', type=float, default=0, help='trig every N bars; 0 lets FWD.L run free')
    cli.add_argument('--passes', type=int, default=3)
    args = cli.parse_args()
    pcm = read(args.wav)
    player = mt.Player(args.player, args.image.read_bytes(), args.state.read_bytes())
    out, period = take(player, pcm, args.bars, args.bpm, args.mode, args.retrig, args.passes)
    report(out, pcm[:, 0].astype(np.float32) / 32768, period, args.passes, not args.retrig)


if __name__ == '__main__':
    main()
