# SPDX-License-Identifier: GPL-3.0-or-later
"""Check all four PLAY choices on a generated stereo ramp in Digikit.

Supply a matching OS 1.17 image and DSP state with a playing track as
described for multitrack.py. Only the emulator reads the owner's image.
"""
import argparse
from pathlib import Path
import struct

import numpy as np

from multitrack import CONTROLS, FRAMES, MODULE, OUTPUT, Player, SAMPLES, STEPS, VOICE, WORDS


def check(player, reverse, repeat, control, expected):
    for address, data in player.initial:
        player.write(address, data)
    # 1/4 bar, 12,000 frames per pass. The source has only 9,600
    # frames, so the audible duration must follow the musical playhead.
    blocks = 375
    player.word(STEPS, 3000)
    player.word(CONTROLS, control << 8)
    player.write(0x250738 + 4*0x25, struct.pack('<fff', 0., 1., 4096/30720))
    player.word(0x250738 + 4*0x35, reverse + 256*repeat)
    words = 4800
    for side in range(2):
        voice = player.seed.copy()
        voice[0] = SAMPLES + side * 0x40000
        voice[0x61] = 48000
        voice[0x62] = words * 2
        voice[0x69] = words
        # A stock loop start inside the sample must never shorten LOOP.
        voice[0x64:0x66] = [0, words//3 if repeat else 0]
        voice[0x6a:0x70] = [
            0xc0000000 if reverse else 0x40000000, 0xffffffff if reverse else 0,
            0x80000000 if reverse else 0, words-1 if reverse else 0,
            1 + (0x1000000 if reverse else 0), int(repeat)]
        player.write(VOICE + 4*WORDS*side, struct.pack('<118I', *voice))
        pcm = np.linspace(1800, 23000, 2*words) * (1 if side == 0 else -1)
        player.write(voice[0], pcm.astype('<i2').tobytes())

    peek = player.core.peek
    passes = 2 if repeat else 1
    audio = np.empty((passes * blocks + 15, 2, 3), dtype='<u4')
    for block in range(len(audio)):
        heads = []
        for side in range(2):
            address = VOICE + 4*WORDS*side
            output = OUTPUT + 4*FRAMES*side
            player.play(side, address, output)
            audio[block, side] = [peek(output + 4*i) for i in (3, 11, 22)]
            heads.append([peek(address + 4*j) for j in (0x6c, 0x6d, 0x6e, 0x6f)])
        if heads[0] != heads[1] or (heads[0][2] & 1) != int(repeat or block < blocks) or heads[0][3] != repeat:
            raise ValueError(f'PLAY state at block {block}: {heads}')
        if peek(0x200ee900) != expected:
            raise ValueError(f'Wrong mode for C={control}')
    samples = audio.view('<f4')
    if not np.isfinite(samples).all() or (not repeat and samples[blocks+3:].any()):
        raise ValueError('Nonfinite output or sound after one shot')
    for first in range(0, passes * blocks, blocks):
        middle = samples[first+20:first+blocks-20]
        values = middle[:, 0].mean(axis=-1)
        slope = np.corrcoef(values, np.arange(len(values)))[0, 1]
        if not (slope * (-1 if reverse else 1) > .98):
            raise ValueError(f'Wrong sample order: {slope}')
        np.testing.assert_allclose(middle.sum(axis=1), 0, atol=1e-4)
    print('reverse', reverse, 'loop', repeat, 'C', control, 'passes', passes)


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--image', type=Path, required=True)
    cli.add_argument('--state', type=Path, required=True)
    args = cli.parse_args()
    player = Player(MODULE / 'src/player.sharc', args.image.read_bytes(), args.state.read_bytes())
    for direction in (False, True):
        for looping in (False, True):
            for value, mode in ((0, 0), (42, 0), (43, 2), (84, 2), (85, 4), (127, 4)):
                check(player, direction, looping, value, mode)
