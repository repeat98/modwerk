# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the assembled Granello grain and mix routines in a bare Digikit core."""

import argparse
import ctypes as ct
import json
import math
from pathlib import Path
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory

from render import Controls, load_renderer


BLOCK = 32
SPANS = 15
WORK = 0x200D1000
MIX = (0x200D2000, 0x200D2100)
WEIGHTS = 0x200D2200
PCM = (0x85000000, 0x85004000)


class Span(ct.Structure):
    _fields_ = [(name, ct.c_double) for name in ('cursor', 'stride', 'window', 'advance')] + [
        ('offset', ct.c_uint), ('frames', ct.c_uint),
    ]


class Sample(ct.Structure):
    _fields_ = [(name, ct.c_uint32) for name in ('left', 'right', 'frames', 'rate', 'generation')]


class TrackBlock(ct.Structure):
    _fields_ = [('sample', Sample), ('level', ct.c_double), ('count', ct.c_size_t), ('grains', Span * SPANS)]


def assemble(origin, extra_source=''):
    kernel = Path(__file__).with_name('grain-kernel.sharc')
    js = """
import { readFileSync } from 'node:fs'
import { assembleSharc } from './src/engine/elektron/sharc-asm.ts'
const text = readFileSync(process.argv[1], 'utf8')
const p = assembleSharc(`.equ GRANELLO_CODE, ${process.argv[2]}\\n${text}\\nfixture_stop:\\n  NOP\\n${process.argv[3]}`)
console.log(JSON.stringify({symbols:Object.fromEntries(p.symbols),
  blocks:p.blocks.map(b=>[b.address,Buffer.from(b.bytes).toString('hex')])}))
"""
    return json.loads(subprocess.check_output(
        ['node', '--input-type=module', '-e', js, str(kernel), hex(origin), extra_source], cwd=kernel.resolve().parents[4]))


def pack_grain(source, last, cursor, step, phase, advance, count):
    cursor_whole, step_whole = int(cursor), int(step)
    return struct.pack('<IIIfIfIffI', *source, cursor_whole, cursor - cursor_whole,
                       step_whole, step - step_whole, last * 2, phase * 2 - 1, advance * 2, count)


class SharcKernel:
    def __init__(self, digikit, library, origin, extra_source=''):
        sys.path.insert(0, str(digikit.resolve()))
        from tools.sharc_dev import sharc_trace as trace, sharc_transpile_run as native

        self.trace = trace
        self.core = native.NativeCore(native.pack_image(None), str(library.resolve()))
        program = assemble(origin, extra_source)
        self.symbols = program['symbols']
        for address, encoded in program['blocks']:
            self.write(address, bytes.fromhex(encoded), width=2)
        for key, value in ((native.OPT_BLOCKS, 0), (native.OPT_RUNTIME_DECODE, 1),
                           (native.OPT_FOLLOW_LOADED_CALLS, 1), (native.OPT_MAX_CALL_DEPTH, 4),
                           (native.OPT_STOP_PC, self.symbols['fixture_stop'])):
            self.core.set_option(key, value)
        self.registers(MODE1=0, ASTATX=0, STKYX=0, L0=0, L1=0, L2=0, L3=0, L4=0, L5=0)
        self.peak_mix = 0
        self.finish_cost = 0
        self.peak_stereo = 0

    def write(self, address, data, width=4):
        assert self.core.poke(address, data, width) * width == len(data), hex(address)

    def floats(self, address, count):
        words = [self.core.peek(address + 4 * offset) for offset in range(count)]
        assert None not in words, (hex(address), words)
        return struct.unpack(f'<{count}f', struct.pack(f'<{count}I', *words))

    def registers(self, **words):
        for name, value in words.items():
            self.core.set_reg(self.trace.UREG_CODES[name], self.trace.Const(value))

    def call(self, symbol, **registers):
        self.registers(**registers)
        self.core.fresh_call(self.symbols[symbol], self.symbols['fixture_stop'])
        count = self.core.run(8000)
        assert self.core.pc() == self.symbols['fixture_stop'], (symbol, self.core.pc(), count)
        return count

    def load_pcm(self, address, pcm):
        padding = (0,) if len(pcm) % 2 else ()
        self.write(address, struct.pack(f'<{len(pcm) + len(padding)}h', *pcm, *padding))

    def start_stereo(self):
        self.stereo_cost = 0
        self.write(MIX[0], struct.pack('<34f', 123, *([0] * BLOCK), 456))
        self.write(MIX[1], struct.pack('<34f', 234, *([0] * BLOCK), 567))
        self.write(WEIGHTS, struct.pack('<34f', 789, *([0] * BLOCK), 987))

    def mix(self, last, cursor, step, phase, advance, count, offset, source=PCM):
        self.write(WORK, pack_grain(source, last, cursor, step, phase, advance, count))
        block_offset = 4 * (1 + offset)
        used = self.call('granello_mix_grain', R4=WORK, R8=MIX[0] + block_offset, R9=MIX[1] + block_offset,
                         R5=WEIGHTS + block_offset)
        self.stereo_cost += used
        self.peak_mix = max(used, self.peak_mix)
        new_cursor = self.core.peek(WORK + 8) + self.floats(WORK + 12, 1)[0]
        new_phase = (self.floats(WORK + 28, 1)[0] + 1) * 0.5
        return new_cursor, new_phase

    def finish(self):
        used = self.call('granello_finish_stereo', R8=MIX[0] + 4, R9=MIX[1] + 4, R5=WEIGHTS + 4)
        self.finish_cost = max(used, self.finish_cost)
        self.peak_stereo = max(self.peak_stereo, self.stereo_cost + used)
        left, right = (self.floats(address, BLOCK + 2) for address in MIX)
        weights = self.floats(WEIGHTS, BLOCK + 2)
        assert (left[0], left[-1], right[0], right[-1], weights[0], weights[-1]) == (123, 456, 234, 567, 789, 987)
        return (left[1:-1], right[1:-1]), weights[1:-1]


def close(actual, expected):
    assert math.isclose(actual, expected, rel_tol=0.0, abs_tol=4e-6), (actual, expected)


def check_stereo(kernel, channels, grains):
    for address, pcm in zip(PCM, channels):
        kernel.load_pcm(address, pcm)
    kernel.start_stereo()
    expected = [[0.0] * BLOCK for _ in channels]
    weights = [0.0] * BLOCK
    last = len(channels[0]) - 1
    for cursor, step, phase, advance, frames, offset in grains:
        new_cursor, new_phase = kernel.mix(last, cursor, step, phase, advance, frames, offset)
        close(new_cursor, (cursor + frames * step) % (2 * last) if last else 0)
        close(new_phase, phase + frames * advance)
        for frame in range(frames):
            folded = (cursor + frame * step) % (2 * last) if last else 0
            sample_position = min(folded, 2 * last - folded)
            index = int(sample_position)
            fraction = sample_position - index
            age = phase + frame * advance
            window = (4 * age * (1 - age)) ** 2
            for side, pcm in enumerate(channels):
                sample = pcm[index] + fraction * (pcm[min(index + 1, last)] - pcm[index])
                expected[side][offset + frame] += window * sample / 32768
            weights[offset + frame] += window
    actual, actual_weights = kernel.finish()
    for weight, want_weight in zip(actual_weights, weights):
        close(weight, want_weight)
    for channel, want in zip(actual, expected):
        for sample, want_sample, weight in zip(channel, want, weights):
            close(sample, want_sample / max(1.0, weight))
    return actual


def compare_voice(kernel, reference):
    reference.granello_plan_block.argtypes = [ct.c_void_p, ct.POINTER(Controls), ct.POINTER(Span), ct.c_uint]
    reference.granello_plan_block.restype = ct.c_size_t
    reference.granello_note_off.argtypes = [ct.c_void_p]
    reference.granello_note_off.restype = None
    frames = 4093
    channels = [tuple(round(12000 * math.sin(n * pitch) + 6000 * math.cos(n * 0.037)) for n in range(frames))
                for pitch in (0.017, 0.029)]
    for address, pcm in zip(PCM, channels):
        kernel.load_pcm(address, pcm)
    samples = (ct.c_float * (frames * 2))(*(value / 32768 for pair in zip(*channels) for value in pair))
    planned, rendered = (ct.create_string_buffer(reference.granello_voice_bytes()) for _ in range(2))
    for voice in (planned, rendered):
        assert reference.granello_init(voice, samples, frames, 48000, 48000)

    controls = Controls(0, 12, 0.6, 0.16, 0, 1, 0, 1)
    spans = (Span * SPANS)()
    expected = (ct.c_float * (BLOCK * 2))()
    max_error = 0.0
    kernel.peak_stereo = 0
    for block in range(105):
        if block == 18:  # hold the point reached by forward scan
            controls.scan = 0
        if block == 28:
            controls.tune = 7
            controls.scan = -0.5
        if block == 38:  # move only future grains
            controls.position = 0.74
            controls.spray = 0.23
        if block == 53:
            controls.size_ms = 24
            controls.density = 0.6
        controls.position_mod = 0.06 * math.sin(block / 11) if block > 38 else 0
        if block in (0, 62, 72):
            if block:  # one POS lock and then a step with the base POS
                controls.position = 0.92 if block == 62 else 0.16
            for voice in (planned, rendered):
                reference.granello_note_on(voice, controls.position, 13507 + block)
        if block == 80:
            for voice in (planned, rendered):
                reference.granello_note_off(voice)

        count = reference.granello_plan_block(planned, ct.byref(controls), spans, BLOCK)
        reference.granello_render(rendered, ct.byref(controls), expected, BLOCK)
        kernel.start_stereo()
        for span in spans[:count]:
            kernel.mix(frames - 1, span.cursor, span.stride, span.window, span.advance, span.frames, span.offset)
        actual, _ = kernel.finish()
        for side, channel in enumerate(actual):
            max_error = max(max_error, *(abs(sample - expected[frame * 2 + side]) for frame, sample in enumerate(channel)))
    assert max_error < 2e-5, max_error
    print(f'105 stereo blocks matched the C voice with maximum absolute error {max_error:.2g}; '
          f'peak {kernel.peak_stereo} instructions for a 32-frame stereo block')


def check_long_sample_cursor(kernel):
    start = 1 << 24  # beyond the consecutive-integer range of float32
    for side, address in enumerate(PCM):
        kernel.load_pcm(address + start * 2, tuple((1 - 2 * side) * i * 1000 for i in range(6)))
    kernel.start_stereo()
    cursor, _ = kernel.mix(start + 5, start + 1.25, 0.5, 0.5, 0, 8, 0)
    close(cursor, start + 5.25)
    actual, _ = kernel.finish()
    for frame in range(8):
        close(actual[0][frame], (1250 + 500 * frame) / 32768)
        close(actual[1][frame], -actual[0][frame])


def check_dense_cross_word_reads(kernel):
    # An octave of pitch from these fractional positions crosses a packed-word
    # boundary on every frame. Two grains also read from the reflected side.
    channels = [tuple(round(24000 * math.sin(n * pitch)) for n in range(161)) for pitch in (0.17, 0.29)]
    grains = [(position, 2, 0.45 + index * 0.05, 0.002, BLOCK, 0)
              for index, position in enumerate((9.125, 21.5, 180.25, 192.75))]
    kernel.peak_stereo = 0
    check_stereo(kernel, channels, grains)
    assert kernel.peak_stereo <= 8000, kernel.peak_stereo
    print(f'Four full fractional grains crossing packed words: {kernel.peak_stereo} instructions per stereo block')


def bind_voice_adapter(api):
    api.granello_track_bytes.argtypes = []
    api.granello_track_bytes.restype = ct.c_size_t
    api.granello_track_init.argtypes = [ct.c_void_p, ct.POINTER(Controls), ct.c_double, ct.c_uint32]
    api.granello_track_init.restype = ct.c_bool
    api.granello_track_controls.argtypes = [ct.c_void_p, ct.POINTER(Controls)]
    api.granello_track_controls.restype = None
    api.granello_track_sample.argtypes = [ct.c_void_p, ct.POINTER(Sample)]
    api.granello_track_sample.restype = ct.c_bool
    api.granello_track_trig.argtypes = [ct.c_void_p, ct.c_uint32, ct.c_double, ct.c_uint32, ct.POINTER(Controls)]
    api.granello_track_trig.restype = ct.c_bool
    api.granello_track_stop.argtypes = [ct.c_void_p]
    api.granello_track_stop.restype = None
    api.granello_track_plan.argtypes = [ct.c_void_p, ct.c_uint, ct.POINTER(TrackBlock)]
    api.granello_track_plan.restype = None
    api.granello_track_release.argtypes = [ct.c_void_p, ct.c_uint32]
    api.granello_track_release.restype = None


def check_voice_adapter(kernel, api):
    bind_voice_adapter(api)

    def track(controls, sample, seed):
        state = ct.create_string_buffer(api.granello_track_bytes())
        assert api.granello_track_init(state, ct.byref(controls), 48000, seed)
        assert api.granello_track_sample(state, ct.byref(sample))
        return state

    def render_track(state, frames):
        work = TrackBlock()
        api.granello_track_plan(state, frames, ct.byref(work))
        if not work.count:
            return ((0.0,) * frames,) * 2
        kernel.start_stereo()
        source = (work.sample.left, work.sample.right)
        for span in work.grains[:work.count]:
            kernel.mix(work.sample.frames - 1, span.cursor, span.stride, span.window,
                       span.advance, span.frames, span.offset, source)
        actual, _ = kernel.finish()
        return tuple(tuple(value * work.level for value in channel[:frames]) for channel in actual)

    sample = Sample(*PCM, 1001, 48000, 1)
    mono = Sample(0x85008000, 0, 1001, 48000, 1)
    kernel.load_pcm(sample.left, tuple(-15000 + i * 24 for i in range(sample.frames)))
    kernel.load_pcm(sample.right, tuple(6000 - i * 6 for i in range(sample.frames)))
    kernel.load_pcm(mono.left, (14000,) * mono.frames)

    controls = Controls(0, 12, 0, 0.35, 0, 0, 0, 0.75)
    other_controls = Controls(7, 16, -0.5, 0.49, 0, 1, 0.15, 0.8)
    lead = track(controls, sample, 13)
    other = track(other_controls, sample, 701)
    other_reference = track(other_controls, sample, 701)
    for state in (other, other_reference):
        assert api.granello_track_trig(state, 1, 0, 0, None)

    for note, position in enumerate((0.08, 0.25, 0.57, 0.92, controls.position), 1):
        locked = Controls(0, 12, 0, position, 0, 0, 0, 1)
        lock_mask = 1 << 3 if note < 5 else 0
        assert api.granello_track_trig(lead, note, 0, lock_mask, ct.byref(locked) if lock_mask else None)
        left, right = render_track(lead, BLOCK)
        frame = 24
        origin = round(position * (sample.frames - 1)) + frame
        age = frame / 575  # 12 ms at 48 kHz
        gain = controls.level * (4 * age * (1 - age)) ** 2 / 32768
        close(left[frame], (-15000 + origin * 24) * gain)
        close(right[frame], (6000 - origin * 6) * gain)
        assert render_track(other, BLOCK) == render_track(other_reference, BLOCK)

    # Split the audio block at a hard STOP, preserving samples before the event.
    assert any(render_track(lead, 11)[0])
    assert render_track(other, 11) == render_track(other_reference, 11)
    api.granello_track_stop(lead)
    assert render_track(lead, 21) == ((0.0,) * 21,) * 2
    after_stop = render_track(other, 21)
    assert any(after_stop[0]) and after_stop == render_track(other_reference, 21)

    assert api.granello_track_trig(lead, 6, 0, 0, None)
    assert any(render_track(lead, 16)[0])
    assert api.granello_track_sample(lead, ct.byref(mono))
    assert render_track(lead, 16) == ((0.0,) * 16,) * 2
    assert api.granello_track_trig(lead, 7, 0, 0, None)
    left, right = render_track(lead, BLOCK)
    assert left == right and max(left) > 0
    assert render_track(other, BLOCK) == render_track(other_reference, BLOCK)
    print('Voice events through SHARC passed: four POS locks plus base, mid-block STOP, sample replacement and track isolation')


def check_native_pos_lfo(kernel, api, replay=None):
    api.granello_dt2_frame_controls.argtypes = [ct.POINTER(Controls), ct.POINTER(ct.c_int16), ct.c_int, ct.c_uint,
                                               ct.c_uint16]
    api.granello_dt2_frame_controls.restype = ct.c_bool
    api.granello_dt2_scan_turn.argtypes = [ct.POINTER(Controls), ct.c_bool, ct.c_uint, ct.c_int]
    api.granello_dt2_scan_turn.restype = ct.c_bool
    # Use a small fixture by default. A local ColdFire capture can drive
    # every observed frame of the locked step, in the order it reached the DSP.
    anchor_values = (0x2F00, 0x3070)
    positions = [0x33F6] * 4 + [0x55B5]
    if replay:
        from test_dt2_frame import LOCK_5, observations
        anchor_values = LOCK_5
        rows = observations(json.loads(replay.read_text())['results'])
        positions = [after[1] for before, after in rows if before == LOCK_5]
        assert len(set(positions)) > 1
    frame = (ct.c_int16 * 71)()
    frame[27], frame[31] = anchor_values
    packet_0 = positions[0]
    sample = Sample(*PCM, 1001, 48000, 1)
    for side, address in enumerate(PCM):
        kernel.load_pcm(address, tuple((1 - 2 * side) * (n * 24 - 12000) for n in range(sample.frames)))
    controls = Controls(0, 0, 0, 0, 0, 1, 0, 1)
    assert api.granello_dt2_scan_turn(ct.byref(controls), True, 2, 8)
    assert api.granello_dt2_frame_controls(ct.byref(controls), frame, 71, 0, packet_0)
    anchor = controls.position
    tracks = [ct.create_string_buffer(api.granello_track_bytes()) for _ in range(2)]
    for track in tracks:
        assert api.granello_track_init(track, ct.byref(controls), 48000, 417)
        assert api.granello_track_sample(track, ct.byref(sample))
        assert api.granello_track_trig(track, 1, 0, 0, None)

    def render(track):
        block = TrackBlock()
        api.granello_track_plan(track, BLOCK, ct.byref(block))
        spans = block.grains[:block.count]
        kernel.start_stereo()
        for span in spans:
            kernel.mix(sample.frames - 1, span.cursor, span.stride, span.window,
                       span.advance, span.frames, span.offset)
        return spans, kernel.finish()[0]

    launch_frame = None
    for block in range(50):
        packet = positions[min(block, len(positions) - 1)]
        assert api.granello_dt2_frame_controls(ct.byref(controls), frame, 71, 0, packet)
        assert controls.position == anchor
        api.granello_track_controls(tracks[0], ct.byref(controls))
        moved, audio = render(tracks[0])
        fixed, control_audio = render(tracks[1])
        if block == 0:
            close(moved[0].cursor, packet_0 / 0x7800 * (sample.frames - 1))
        elif not any(span.window == 0 for span in moved):
            assert audio == control_audio  # POS modulation cannot move a grain already playing.
        else:
            new = next(span for span in moved if span.window == 0)
            old = next(span for span in fixed if span.window == 0)
            launch_frame = block * BLOCK + new.offset
            assert new.offset == old.offset and new.offset < BLOCK - 1
            for span, source_position in ((new, packet), (old, packet_0)):
                close(span.cursor, source_position / 0x7800 * (sample.frames - 1) + launch_frame * controls.scan)
            assert audio[0][:new.offset + 1] == control_audio[0][:new.offset + 1]
            assert audio != control_audio
            break
    assert launch_frame is not None
    print(f'Native POS LFO through Granello SHARC passed ({len(set(positions))} positions, new grain at frame {launch_frame})')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--digikit', type=Path, required=True)
    parser.add_argument('--native-lib', type=Path, required=True)
    parser.add_argument('--frame-results', type=Path, help='Private lfo-pos.json from test_dt2_frame.py.')
    args = parser.parse_args()
    for origin in (0x200D0000, 0x200D0800):
        kernel = SharcKernel(args.digikit, args.native_lib, origin)
        schedule = [(1.25, 1.5, 0, 1 / 64, 32, 0), (8, 0.75, 0.25, 1 / 64, 22, 10),
                    (15.5, 2.75, 0.5, 1 / 64, 16, 16), (4.5, 0, 0.5, 0, 5, 20)]
        left, right = check_stereo(kernel, ((2300, -18000, 6400, 29000, -700, 16000, 300, -23000, 5200),
                                            (-3100, 4000, -6200, 1000, -16000, -4000, -7000, 1400, -29500)), schedule)
        assert left != right
        left, right = check_stereo(kernel, ((-32768,), (8192,)), [(0, 0, 0.5, 0, 8, 8)])
        assert left[8:16] == (-1.0,) * 8 and right[8:16] == (0.25,) * 8
        assert check_stereo(kernel, ((32767,), (-32768,)), [(0, 0, 0.25, 0, 0, 0)]) == ((0.0,) * BLOCK,) * 2
        check_long_sample_cursor(kernel)
        print(f'{origin:#x}: packed stereo, long-sample interpolation, reflection, overlap and partial blocks passed '
              f'(up to {kernel.peak_mix} instructions per grain and {kernel.finish_cost} to normalize)')
    with TemporaryDirectory(prefix='granello-reference-') as build:
        api = load_renderer(build, Path(__file__).with_name('voice-adapter.c'), Path(__file__).with_name('dt2-src.c'))
        compare_voice(kernel, api)
        check_voice_adapter(kernel, api)
        check_native_pos_lfo(kernel, api, args.frame_results)
    check_dense_cross_word_reads(kernel)


if __name__ == '__main__':
    main()
