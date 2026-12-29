"""Reproduce the two-core stress render and optional fx:audit renders."""
import argparse
import math
import random
import struct
from pathlib import Path

from verify import G, HERE, stream


def locks(track, blocks):
    rng = random.Random(127 + track)
    rows = {}
    for block in range(blocks):
        if block % 32 == 0:
            locked = [rng.randrange(128) for _ in range(12)]
            locked[3] %= 3
            locked[4] = 1 + (track + block//32) % 8
            locked[5] = 0
            locked[6] %= 2
        row = locked.copy()
        for i, period in enumerate((31, 57, 113)):
            row[i] = round(50 + 50 * math.sin(math.tau * (block + track) / period))
        rows[block] = row
    return rows


def stress(asm):
    n = 44100 * 2
    tracks = [G.Instance(G.noise(n, .95, i+1), G.noise(n, .95, i+9),
                         rows=locks(i, n//16), core=i//4) for i in range(8)]
    bus = [(2, 0x3bdfe, [0x10000, 0]), (2, 0x33dfe, [0x10000, 0]),
           (2, 0x7e00, [2000000]*512), (2, 0x33e00, [2000000]*512),
           (2, 0x3be00, [2000000]*512)]
    for phase, cores in ((4096, 2), (31900, 2), (31900, 1)):
        if cores == 1:
            for track in tracks:
                track.core = 0
        for split in ((0, 1, 5, 15) if cores == 2 else (5,)):
            result = G.run(asm, tracks, image=asm.image(extra=bus, x=stream(phase=phase)),
                           dirty=0x5acdf1, guard=True, split=split)
            if any(result.stray) or any(result.clobbers) or not all(result.nonzero):
                raise RuntimeError(result.stdout[-1500:])
            print('8 tracks', phase, split, result.meters, result.per_instance, flush=True)
    # Force the release and the pre-beat fade on every block, without rate resets.
    for rate in range(3):
        phase = round((8192 << rate)*.97)
        single = G.Instance(tracks[0].left[:4096], knobs=(100, 5, 100, rate))
        for split in (0, 1, 5, 15):
            out = G.run(asm, [single], image=asm.image(x=stream(phase=phase)), split=split)
            print('overlap', rate, split, out.meter)


def audit(asm, directory):
    # A fixed phase makes the gain constant for the aliasing measurement.
    # Three quarters of the cycle, halfway along a 50% release after 50% hold.
    target = directory / 'renders'
    target.mkdir(exist_ok=True)
    image = asm.image(x=stream(phase=12288))
    for src in sorted((directory / 'signals').glob('*.raw')):
        data = src.read_bytes()
        samples = struct.unpack(f'<{len(data)//4}i', data)
        cell = G.Instance(samples, knobs=(100, 50, 50, 1))
        left, right = G.run(asm, [cell], image=image).outputs[0]
        stereo = [v for pair in zip(left, right) for v in pair]
        (target / src.name).write_bytes(struct.pack(f'<{len(stereo)}i', *stereo))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--audit', type=Path)
    args = parser.parse_args()
    with G.workdir('duck-perf-') as tmp:
        assembly = G.assemble(HERE/'engine.asm', Path(tmp))
        if args.audit:
            audit(assembly, args.audit)
        else:
            stress(assembly)
