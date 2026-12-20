# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare two assembled Elastic players in a local Digikit SHARC interpreter.

Use a stock OS 1.17 image and a matching DSP state captured after boot
(a playing voice is not needed). See TESTING.md. All writes are to the emulator's memory.
"""
import argparse
import json
import os
from pathlib import Path
import struct
import subprocess

import numpy as np

from benchmark import probe

MODULE = Path(__file__).resolve().parents[1]
ROOT = MODULE.parents[3]
VOICE = 0x2412cc
OUTPUT = 0x8045b3c0
STEPS = 0x200c2c24
CONTROLS = 0x200c2d34
SAMPLES = 0x85000000
TRACKS = 16
WORDS = 118
FRAMES = 32

# C's three mode bits and the simulated track duration in frames per step.
CASES = {
    'beat': (0, 7058), 'flow': (2, 7058), 'grain': (4, 7058),
    'beat1': (0, 6000), 'flow1': (2, 6000), 'grain1': (4, 6000),
    'small': (4, 6400), 'fast': (4, 5000), 'tempo': (4, 7058),
    'tune': (4, 7058), 'tune1': (4, 6000), 'mixed': (0, 7058),
    'delay2': (4, 7058), 'delay34': (4, 7058),
    'g24': (5, 7058), 'g64': (6, 7058), 'g112': (7, 7058),
}


def assemble(source):
    # The wrapper makes a linked call with the same frame as the render pass.
    js = """
import { readFileSync } from 'node:fs'
import { assembleSharc } from './src/engine/elektron/sharc-asm.ts'
const { blocks, symbols } = assembleSharc(readFileSync(process.argv[1], 'utf8') + `
.code 0x200f8000
start:
  R2 = I6
  CCALL elastic_play
stop:
  NOP
`)
console.log(JSON.stringify({
  start: symbols.get('start'), stop: symbols.get('stop'),
  segments: blocks.map(b => [b.address, Buffer.from(b.bytes).toString('hex')])
}))
"""
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', js, str(source.resolve())], cwd=ROOT))


class Player:
    def __init__(self, source, image, dump):
        from tools.sharc_dev import sharc_diff, sharc_native_lib, sharc_trace
        from tools.sharc_dev import sharc_transpile_run as native

        program = assemble(source)
        self.start, self.stop = program['start'], program['stop']
        self.trace = sharc_trace
        fields = sharc_diff.unpack_state(dump[dump.index(b'SHRD'):])
        for address, data in program['segments']:
            fields['memory_ranges'][address] = {'length': len(data)//2, 'data': data}
        library = os.environ.get('SHARC_NATIVE_LIB') or str(sharc_native_lib.library_path())
        self.core = native.NativeCore(image, library)
        self.core.load_state(fields)
        for key, value in [(native.OPT_BLOCKS, 0), (native.OPT_RUNTIME_DECODE, 1),
                           (native.OPT_FOLLOW_LOADED_CALLS, 1), (native.OPT_MAX_CALL_DEPTH, 32),
                           (native.OPT_STOP_PC, self.stop)]:
            self.core.set_option(key, value)
        self.word(0x200c2018, 0)  # standard forward reader
        self.seed = [self.core.peek(VOICE + 4*i) for i in range(WORDS)]
        # A state captured after boot holds the reader's constants (0x41-0x44)
        # in every voice. Seed a playing voice from them.
        if None in self.seed or not any(self.seed[0x41:0x45]):
            raise ValueError('Use a DSP state captured after boot')
        self.seed[0], self.seed[0x6e] = SAMPLES, 1
        # Retain the reader settings. Start both sides at the first frame.
        self.seed[1:0x41] = [0]*64
        self.seed[0x45:0x51] = [0]*12
        self.seed[0x61] = self.seed[0x62] = 96000
        self.seed[0x69:0x6e] = [48000, 0x40000000, 0, 0, 0]
        pcm = (np.array(probe()).reshape(-1, 2)*32768).astype('<i2')
        noise = np.random.default_rng(42).integers(-28000, 28001, pcm.shape, dtype='<i2')
        for side in range(2):
            self.write(SAMPLES + side*0x40000, pcm[:, side].tobytes())
            self.write(SAMPLES + 0x80000 + side*0x40000, noise[:, side].tobytes())
        self.initial = [(a, bytes.fromhex(h)) for a, h in program['segments'] if a == 0x200ea000]
        if not self.initial:
            raise ValueError('Missing Elastic voice state')

    def write(self, address, data):
        if self.core.poke(address, data, 4)*4 != len(data):
            raise RuntimeError(f'Incomplete emulator write at {address:#x}')

    def word(self, address, value):
        self.write(address, struct.pack('<I', value))

    def play(self, voice, address, output):
        for name, value in [('R4', address), ('R13', address), ('R8', output),
                            ('R12', FRAMES), ('R14', 32-voice)]:
            self.core.set_reg(self.trace.UREG_CODES[name], self.trace.Const(value))
        self.core.fresh_call(self.start)
        count = self.core.run(50000)
        if self.core.pc() != self.stop:
            raise RuntimeError(f'Voice {voice} failed to return at {self.core.pc():#x} after {count} instructions')
        return count

    def check_hold(self):
        # HOLD must repeat both sides exactly after the first crossfade.
        # Alternate voices at opposite ends of the bank to expose state leaks.
        for address, data in self.initial:
            self.write(address, data)
        for mode, (value, length) in enumerate(zip(
                (1, 16, 32, 48, 64, 80, 96, 120), (4, 8, 16, 24, 32, 48, 64, 96))):
            track = 15 if mode % 2 else 0
            samples = []
            self.word(STEPS + 4*track, 6000)
            for block in range(4*length + 4):
                held = value if block < 4*length else 0
                self.word(CONTROLS + 4*track, (mode << 10) | (held << 24))
                pair = []
                for side in range(2):
                    voice = 2*track + side
                    address = VOICE + 4*WORDS*voice
                    output = OUTPUT + 4*FRAMES*voice
                    if block == 0:
                        seed = self.seed.copy()
                        seed[0] = SAMPLES + 0x80000 + side*0x40000
                        seed[0x6d] = value*400  # inherited start before the player takes over
                        self.write(address, struct.pack('<118I', *seed))
                        self.write(0x250738 + 0x1b8*track + 4*0x25, struct.pack('<fff', value/120, 1, 0))
                    self.play(voice, address, output)
                    phase = self.core.peek(0x200ea100 + 32*voice + 12)
                    active = self.core.peek(0x200ea600 + 4*voice)
                    if active != (length if held else 0) or phase != 128*max(0, block - 4*length + 1):
                        raise ValueError(f'HOLD {value} failed on voice {voice}, block {block}')
                    pair.append([self.core.peek(output + 4*i) for i in range(FRAMES)])
                samples.append(pair)
            audio = np.array(samples, dtype='<u4').view('<f4')
            if not np.isfinite(audio).all() or not np.any(audio, axis=(0, 2)).all():
                raise ValueError(f'HOLD {value} has silent or nonfinite output')
            if not np.array_equal(audio[2*length:3*length], audio[3*length:4*length]):
                raise ValueError(f'HOLD {value} failed to repeat after {length} blocks')

        # Engage in flight, shorten, then release on a moving stereo pair.
        # Neither the playback rate nor TUNE should move a held anchor.
        for block in range(84):
            value = 0 if block < 19 or block >= 71 else 120 if block < 50 else 1
            self.word(CONTROLS, (4 << 10) | (value << 24))
            for voice in range(2):
                address = VOICE + 4*WORDS*voice
                if block == 0:
                    seed = self.seed.copy()
                    seed[0] = SAMPLES + voice*0x40000
                    self.write(address, struct.pack('<118I', *seed))
                    self.write(0x250738 + 4*0x25, struct.pack('<fff', 0, 1, 0))
                self.word(address + 4*0x6a, 0x40500000 if block in (33, 54) else 0x40000000)
                self.play(voice, address, OUTPUT + 4*FRAMES*voice)
                phase = self.core.peek(0x200ea100 + 32*voice + 12)
                if voice == 0 and block == 30:
                    anchor = phase
                if 30 <= block <= 70 and phase != anchor:
                    raise ValueError(f'HOLD moved on voice {voice} at block {block}')
                if block in (30, 60, 83):
                    length = self.core.peek(0x200ea600 + 4*voice)
                    if length != {30: 96, 60: 4, 83: 0}[block] or (block == 83 and phase <= anchor):
                        raise ValueError(f'HOLD transition failed on voice {voice} at block {block}')

    def render(self, name, blocks, *, ahead=False, baseline=False):
        mode, step = CASES[name]
        first_delay = {'delay2': 2, 'delay34': 34}.get(name)
        costs = np.empty((blocks, 2*TRACKS), dtype=np.int32)
        audio = np.empty((*costs.shape, FRAMES), dtype='<u4')
        positions = np.empty((*costs.shape, 3), dtype='<u4')
        for address, data in self.initial:
            self.write(address, data)
        for block in range(blocks):
            for voice in range(2*TRACKS):
                track, side = divmod(voice, 2)
                address = VOICE + 4*WORDS*voice
                output = OUTPUT + 4*FRAMES*voice
                mixed = name == 'mixed'
                if block == 0 or (mixed and block == 27 + track*2):
                    noise = (mixed or first_delay) and track%2
                    self.seed[0] = SAMPLES + side*0x40000 + (0x80000 if noise else 0)
                    self.write(address, struct.pack('<118I', *self.seed))
                    duration = (6000, 7058, 6300, 4500)[track%4] if mixed else step
                    if first_delay:
                        # The first join follows 256 frames at unity pitch.
                        lag = first_delay + 2*track
                        if ahead:
                            lag = -lag
                        duration = round(6000*256/(256-lag))
                    selected = (track + int(block != 0))%8 if mixed else mode
                    self.word(STEPS + 4*track, duration)
                    self.word(CONTROLS + 4*track, selected << 10)
                    self.write(0x250738 + 0x1b8*track + 4*0x25, struct.pack('<fff', 0, 1, 0))
                if name.startswith('tune') or mixed:
                    raised = block%24 in (9 + track%7, 10 + track%7)
                    self.word(address + 4*0x6a, 0x40500000 if raised else 0x40000000)
                if first_delay and block == 26 + track%6:
                    self.word(address + 4*0x6a, 0x40500000)
                if name == 'tempo' and block in (18, 44, 68):
                    self.word(STEPS + 4*track, {18: 6000, 44: 6400, 68: 7058}[block])
                costs[block, voice] = self.play(voice, address, output)
                if first_delay and block == 8:
                    tap = self.core.peek(0x200ee900 + 16*voice + 12)
                    expected = 0x200ea800 - 4*(first_delay + 2*track)
                    if ahead:
                        expected = 0 if baseline else (-expected) & 0xffffffff
                    if tap != expected:
                        raise ValueError(f'{name} missed the intended tap on voice {voice}')
                positions[block, voice] = [self.core.peek(address + 4*i) for i in (0x6c, 0x6d, 0x6e)]
                audio[block, voice] = [self.core.peek(output + 4*i) for i in range(FRAMES)]
        samples = audio.view('<f4')
        if not np.isfinite(samples).all() or not np.any(samples, axis=(0, 2)).all():
            raise ValueError(f'{name} has a silent or nonfinite channel')
        if not np.array_equal(positions[:, ::2], positions[:, 1::2]):
            raise ValueError(f'{name} has mismatched stereo positions')
        return costs, audio, positions


def check_forward_taps(before, after):
    # The outgoing interpolator may be reconstructed on a live TUNE turn.
    # Require identical pre-turn audio and exact positions even after the
    # turn. Bound the new reconstruction error to 1/32 of a PCM16 step.
    for name in ('delay2', 'delay34'):
        _, reference, positions = before.render(name, 34, ahead=True, baseline=True)
        _, actual, heads = after.render(name, 34, ahead=True)
        np.testing.assert_array_equal(positions, heads)
        np.testing.assert_array_equal(reference[:26], actual[:26])
        np.testing.assert_allclose(reference[26:].view('<f4'), actual[26:].view('<f4'),
                                   rtol=0, atol=2**-20)


def compare(name, blocks, before, after):
    old, reference, positions = before.render(name, blocks)
    new, actual, heads = after.render(name, blocks)
    for label, a, b in [('audio', reference, actual), ('position', positions, heads)]:
        if not np.array_equal(a, b):
            block, voice, index = np.unravel_index((a != b).argmax(), a.shape)
            raise ValueError(f'{name} changed {label} at block {block}, voice {voice}, index {index}')
    for tracks in (1, 4, 8, 16):
        # Sum simultaneous calls before taking the peak. These are prefixes
        # of one render, not independent whole-engine runs.
        a, b = (cost[:, :2*tracks].sum(axis=1) for cost in (old, new))
        print(name, blocks, tracks, round(a.mean()), round(b.mean()), a.max(), b.max(), flush=True)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--image', type=Path, required=True)
    cli.add_argument('--state', type=Path, required=True)
    cli.add_argument('--baseline', type=Path, required=True, help='EL07 player.sharc')
    cli.add_argument('--full-bar', action='store_true', help='extend BEAT, FLOW and GRAIN at 102 BPM')
    args = cli.parse_args()
    image, state = args.image.read_bytes(), args.state.read_bytes()
    baseline = Player(args.baseline, image, state)
    current = Player(MODULE / 'src/player.sharc', image, state)
    current.check_hold()
    check_forward_taps(baseline, current)
    print('case blocks tracks mean_before mean_after peak_before peak_after')
    for case in CASES:
        blocks = 180 if case in ('g64', 'g112') else 96
        if case.startswith('delay'):
            blocks = 34
        if args.full_bar and case in ('beat', 'flow', 'grain'):
            blocks = 3528
        compare(case, blocks, baseline, current)
