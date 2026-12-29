# SPDX-License-Identifier: GPL-3.0-or-later
"""Run Granello from a firmware-free fixture using the Digitakt II's voice-call ABI."""

import argparse
import ctypes as ct
from pathlib import Path
import struct
from tempfile import TemporaryDirectory

from render import Controls, load_renderer
from test_sharc import BLOCK, Sample, SharcKernel, TrackBlock, bind_voice_adapter, pack_grain


EPOCH = 0x200D6000
JOBS = 0x200D6010
KEYS = 0x200D6110
CACHE = 0x200D6200
SCRATCH = 0x200D7300
RECORDS = 0x200D8000
OUTPUT = 0x8045C000


def source():
    entry = Path(__file__).with_name('voice-entry.sharc').read_text()
    return f'''
.equ GRANELLO_ENTRY_CODE, 0x200d4000
.equ GRANELLO_EPOCH, {EPOCH:#x}
.equ GRANELLO_JOBS, {JOBS:#x}
.equ GRANELLO_KEYS, {KEYS:#x}
.equ GRANELLO_CACHE, {CACHE:#x}
.equ GRANELLO_ENTRY_SCRATCH, {SCRATCH:#x}
{entry}
.code 0x200d5000
entry_abi_call:
  R2 = I6
  CCALL granello_voice_entry
entry_abi_done:
  NOP
'''


def schedule(api, sample, position, splits):
    base = Controls(0, 12, 0.6, position, 0, 1, 0.15, 1)
    track = ct.create_string_buffer(api.granello_track_bytes())
    assert api.granello_track_init(track, ct.byref(base), 48000, 417)
    assert api.granello_track_sample(track, ct.byref(sample))
    assert api.granello_track_trig(track, 2, 0, 0, None)
    # Give the first note time to develop overlapping grains before the test block.
    block = TrackBlock()
    for _ in range(14):
        api.granello_track_plan(track, BLOCK, ct.byref(block))
    spans = []
    first_frame = 0
    for frames in splits:
        api.granello_track_plan(track, frames, ct.byref(block))
        spans.extend((sample.frames - 1, grain.cursor, grain.stride, grain.window, grain.advance,
                      grain.frames, first_frame + grain.offset, (block.sample.left, block.sample.right))
                     for grain in block.grains[:block.count])
        first_frame += frames
    assert first_frame == BLOCK
    return spans


def publish(kernel, track, epoch, revision, spans):
    address = RECORDS + track * 0x400
    data = b''.join(struct.pack('<I', offset) + pack_grain(src, last, cursor, step, phase, advance, count)
                    for last, cursor, step, phase, advance, count, offset, src in spans)
    if data:
        kernel.write(address, data)
    kernel.write(JOBS + track * 16, struct.pack('<4I', epoch, revision, len(spans), address))
    return address, data


def reference(kernel, spans):
    kernel.start_stereo()
    for span in spans:
        kernel.mix(*span)
    return kernel.finish()[0]


def invoke_voice(kernel, voice, frames=BLOCK, record=None):
    from tools.sharc_dev import sharc_transpile_run as native

    destination = OUTPUT + voice * 0x100
    kernel.write(destination, struct.pack('<34f', 111, *([-1] * BLOCK), 222))
    registers = {f'R{i}': 0x100 + i for i in range(16)}
    registers.update({f'I{i}': 0x200DC000 + i * 0x100 for i in range(6)})
    registers.update({f'M{i}': i + 1 for i in range(6)})
    registers.update({f'L{i}': 0x20 for i in range(6)})
    # The hardware maintains STKYX bit 22 from the call-stack depth.
    registers.update(R8=destination + 4, R12=frames, R14=32 - voice, MODE1=0x8000, ASTATX=1, STKYX=1 << 22)
    if record is not None:
        registers['R4'] = record
    kernel.registers(**registers, I6=0x200DB100, I7=0x200DB000, M7=0xFFFFFFFF, L6=0, L7=0)
    stop = kernel.symbols['entry_abi_done']
    kernel.core.set_option(native.OPT_STOP_PC, stop)
    try:
        kernel.core.fresh_call(kernel.symbols['entry_abi_call'])
        cost = kernel.core.run(20000)
        assert kernel.core.pc() == stop, (voice, kernel.core.pc(), cost)
    finally:
        kernel.core.set_option(native.OPT_STOP_PC, kernel.symbols['fixture_stop'])

    # CCALL uses R2 in its stack setup. All other seeded registers belong to the caller.
    registers['R2'] = 0x200DB100
    registers.update(I6=0x200DB100, I7=0x200DB000)
    for name, value in registers.items():
        actual = kernel.core.get_reg(kernel.trace.UREG_CODES[name])
        assert actual == kernel.trace.Const(value), (name, value, actual)
    data = kernel.floats(destination, BLOCK + 2)
    assert (data[0], data[-1]) == (111, 222)
    return data[1:-1], cost


def check_entry(kernel, api):
    bind_voice_adapter(api)
    kernel.write(JOBS, bytes(16 * 16))
    kernel.write(KEYS, bytes(16 * 8))
    kernel.write(EPOCH, struct.pack('<I', 1))
    a = Sample(0x85000000, 0x85004000, 1001, 48000, 1)
    b = Sample(0x85008000, 0x8500C000, 1001, 48000, 1)
    for address, start, step in ((a.left, -15000, 24), (a.right, 8000, -6),
                                 (b.left, 4000, 15), (b.right, -9000, 9)):
        kernel.load_pcm(address, tuple(start + step * i for i in range(1001)))
    spans_a = schedule(api, a, 0.35, (11, 21))
    spans_b = schedule(api, b, 0.61, (32,))
    expected_a, expected_b = reference(kernel, spans_a), reference(kernel, spans_b)
    saved_records = publish(kernel, 0, 1, 1, spans_a)
    publish(kernel, 1, 1, 1, spans_b)

    # Request the first right side before its left, with another track in between.
    right, first = invoke_voice(kernel, 1)
    assert right == expected_a[1]
    assert invoke_voice(kernel, 2)[0] == expected_b[0]
    left, sibling = invoke_voice(kernel, 0)
    assert left == expected_a[0] and sibling < first
    assert invoke_voice(kernel, 3)[0] == expected_b[1]
    address, data = saved_records
    assert [kernel.core.peek(address + offset) for offset in range(0, len(data), 4)] == list(
        struct.unpack(f'<{len(data) // 4}I', data))

    # A STOP at frame 11 leaves the previous eleven samples in the submitted block.
    stopped = [span for span in spans_a if span[6] < 11]
    publish(kernel, 0, 1, 2, stopped)
    silence = (0.0,) * BLOCK
    assert any(expected_a[0][:11])
    for channel, voice in enumerate((0, 1)):
        assert invoke_voice(kernel, voice)[0] == expected_a[channel][:11] + silence[11:]

    # Clear one job, then publish its replacement without invalidating the other track.
    publish(kernel, 0, 1, 3, [])
    assert invoke_voice(kernel, 0)[0] == silence
    assert invoke_voice(kernel, 3)[0] == expected_b[1]
    publish(kernel, 0, 1, 4, spans_b)
    assert invoke_voice(kernel, 0)[0] == expected_b[0]
    assert invoke_voice(kernel, 1)[0] == expected_b[1]

    # An out-of-block plan must produce silence. A new epoch must not reuse stale audio.
    broken = list(spans_a)
    last, cursor, step, phase, advance, _, _, channels = broken[-1]
    broken[-1] = (last, cursor, step, phase, advance, 2, 31, channels)
    publish(kernel, 0, 1, 5, broken)
    assert invoke_voice(kernel, 0)[0] == silence and invoke_voice(kernel, 1)[0] == silence
    kernel.write(EPOCH, struct.pack('<I', 2))
    assert invoke_voice(kernel, 3)[0] == silence
    untouched = (-1.0,) * BLOCK
    assert invoke_voice(kernel, 3, 16)[0] == untouched
    print(f'Voice entry passed: register preservation, stereo cache, interleaved tracks, STOP, replacement and stale '
          f'plans ({first} instructions for first side, {sibling} for cached sibling)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--digikit', type=Path, required=True)
    parser.add_argument('--native-lib', type=Path, required=True)
    args = parser.parse_args()
    kernel = SharcKernel(args.digikit, args.native_lib, 0x200D0000, source())
    with TemporaryDirectory(prefix='granello-voice-entry-') as build:
        api = load_renderer(build, Path(__file__).with_name('voice-adapter.c'))
        check_entry(kernel, api)


if __name__ == '__main__':
    main()
