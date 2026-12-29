# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the packaged Granello SHARC voice with OS 1.17 voice and wire records."""

import argparse
import math
from pathlib import Path
import struct

from test_sharc import BLOCK, SharcKernel
from test_voice_entry import invoke_voice

SLOT = 0x200F3000
CAPACITY = 0x5000
VOICE = 0x2412CC
PARAMS = 0x250738
KNOBS = 0x200C2D34
STATE = 0x200F6E00
PCM = 0x85004000
SOURCE_FRAMES = 8000

CALLER = """
.equ granello_voice_entry, 0xb80000 + (0x200f3000 - 0x20000000) / 2
.code 0x200d5000
entry_abi_call:
  R2 = I6
  CCALL granello_voice_entry
entry_abi_done:
  NOP
"""


def engine(path):
    data = path.read_bytes()
    length, = struct.unpack_from('>I', data, 8)
    image = data[96:96 + length]
    magic, machine = struct.unpack_from('>4sI', image, len(image) - 24)
    assert data[:8] == b'MWRM\0\x09\0\0' and (magic, machine) == (b'DMC2', 7)
    return image[-CAPACITY - 24:-24]


def number(value):
    return struct.unpack('<I', struct.pack('<f', value))[0]


def word(kernel, address, value):
    kernel.write(address, struct.pack('<I', value))


def voice_record(kernel, voice, pcm, active=True):
    address = VOICE + 0x1D8 * voice
    words = [0] * 118
    words[0] = pcm
    words[0x62] = SOURCE_FRAMES
    words[0x6A] = 0x40000000
    words[0x6E] = int(active)
    kernel.write(address, struct.pack('<118I', *words))


def controls(kernel, track, *, anchor=0x3400, effective=0x3400, size=0x0C00, scan=0, density=120, spray=0):
    word(kernel, KNOBS + 4 * track, size | anchor << 16)
    params = PARAMS + 0x1B8 * track
    word(kernel, params + 0x25 * 4, number(effective / 0x7800))
    word(kernel, params + 0x26 * 4, number((((scan + 64) << 7) | density) / 0x7800))
    word(kernel, params + 0x27 * 4, number(spray))


def render(kernel, track):
    return tuple(invoke_voice(kernel, voice, record=VOICE + 0x1D8 * voice)[0]
                 for voice in range(2 * track, 2 * track + 2))


def read_launch(kernel, track):
    # The first grain's cursor is written back after one rendered block.
    return kernel.core.peek(STATE + 0x100 * track + 64)


def run(args):
    kernel = SharcKernel(args.digikit, args.native_lib, 0x200D0000, CALLER)
    kernel.write(SLOT, engine(args.package), width=2)
    for side in range(4):
        address = PCM + 0x4000 * side
        kernel.load_pcm(address, tuple((1 if side % 2 == 0 else -1) * (2000 + i) for i in range(SOURCE_FRAMES)))
        voice_record(kernel, side, address)
    controls(kernel, 0, scan=24)
    controls(kernel, 1, anchor=0x1000, effective=0x1000)
    left, right = render(kernel, 0)
    assert left != right and any(left)
    assert all(math.isclose(a, -b, abs_tol=1e-6) for a, b in zip(left, right))
    other = render(kernel, 1)
    assert any(other[0]) and other != (left, right)
    first = read_launch(kernel, 0)
    assert first == int(0x3400 / 0x7800 * (SOURCE_FRAMES - 1)) + BLOCK, first
    head = kernel.floats(STATE + 16, 1)[0]
    for _ in range(12):
        render(kernel, 0)
    assert kernel.floats(STATE + 16, 1)[0] > head
    controls(kernel, 0, scan=0, effective=0x5000)
    head = kernel.floats(STATE + 16, 1)[0]
    old = read_launch(kernel, 0)
    render(kernel, 0)
    assert read_launch(kernel, 0) == old + BLOCK
    for _ in range(48):
        render(kernel, 0)
        new = next((STATE + 64 + 32 * voice for voice in range(4)
                    if kernel.core.peek(STATE + 64 + 32 * voice + 12) == 1), None)
        if new is not None:
            break
    assert new is not None, 'The next grain did not start.'
    expected = head + (0x5000 - 0x3400) / 0x7800 * (SOURCE_FRAMES - 1) + BLOCK
    cursor = kernel.core.peek(new) + kernel.floats(new + 4, 1)[0]
    assert math.isclose(cursor, expected, abs_tol=0.002)
    assert kernel.floats(STATE + 16, 1)[0] == head
    controls(kernel, 0, scan=-24)
    for _ in range(8):
        render(kernel, 0)
    assert kernel.floats(STATE + 16, 1)[0] < head
    assert kernel.core.peek(STATE + 0x100 + 28) == 1
    voice_record(kernel, 0, PCM)  # native retrigger clears the phase fraction
    controls(kernel, 0, anchor=0x1000, effective=0x1000)
    render(kernel, 0)
    assert kernel.core.peek(STATE + 28) == 2 and read_launch(kernel, 0) < first

    # Two locks separated by an unlocked trig. The controller's wire brings
    # the fixed anchor and C, while native START brings the modulated E.
    observed = []
    for size, anchor, effective in [(0x1200, 0x2000, 0x2000), (0x4C00, 0x4700, 0x5100),
                                    (0x1200, 0x2000, 0x2000), (0x0800, 0x1200, 0x1800)]:
        voice_record(kernel, 0, PCM)
        controls(kernel, 0, size=size, anchor=anchor, effective=effective)
        render(kernel, 0)
        cursor = read_launch(kernel, 0)
        blocks = kernel.core.peek(STATE + 64 + 8)
        assert abs(cursor - (effective / 0x7800 * (SOURCE_FRAMES - 1) + BLOCK)) < 1
        observed.append((cursor, blocks))
    assert observed[0] == observed[2] and observed[1][1] > observed[0][1] > observed[3][1]

    voice_record(kernel, 0, PCM, False)
    assert render(kernel, 0) == ((0.0,) * BLOCK,) * 2
    assert any(render(kernel, 1)[0])
    print('Packaged Granello voice passed: stereo, native buffers, two tracks, scan, freeze, live POS, locks, fallback and retrigger')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--digikit', type=Path, required=True)
    parser.add_argument('--native-lib', type=Path, required=True)
    parser.add_argument('package', type=Path)
    run(parser.parse_args())


if __name__ == '__main__':
    main()
