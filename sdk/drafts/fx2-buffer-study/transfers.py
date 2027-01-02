#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Optional local 1.40C check. Nothing is written back to the OS."""
import argparse
import hashlib
from pathlib import Path
import struct
import tempfile

from verify import HEAD, END, WORDS, base, gate
import dsp_loader


def replay(work, read, first, end, which, references):
    """Run one bounded sequence at its original PC. Check the entire shared X window."""
    n, old, target = WORDS[which], HEAD[which], END[which] - WORDS[which]
    driver = gate.assemble(f"""init:
        rts
proc:
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    #>$1b8,r0
        move    #>$1b8,r1
        move    #>${first:x},r4
        nop
        jmp     (r4)
""", work, name='driver')
    back = gate.assemble('        nop\n        nop\n        nop\n        rts\n', work, name='back')
    marker = [0x112200 + i for i in range(n)]
    scratch = [0x220000 + i for i in range(0x400)]
    if first == 0x8f:
        # B loads a split count from Y:$294 into n7. A marker here makes the
        # stock control itself overrun the frame. Use its actual startup count.
        scratch[0x294] = read(2, 0x294)
        assert 0 <= scratch[0x294] <= gate.FRAMES
    dump = work / 'snapshot'

    def run(address):
        assert [references[pc] for pc in range(first, end) if pc in references] == [old]
        code = [address if pc in references else read(0, pc) for pc in range(first, end)]
        initial = [0x123456] * 0x10000
        offset = address - HEAD[0]
        initial[offset:offset + n] = marker
        image = driver.image(extra=[(gate.P, first, code + back.words), (gate.X, HEAD[0], initial),
                                    (gate.Y, 0, scratch)])

        def memory(spec):
            gate.run(driver, [gate.Instance([0] * 16)], image=image,
                     extra=['-dumpy', spec + str(dump)], timeout=15)
            return list(struct.unpack(f'<{dump.stat().st_size // 4}I', dump.read_bytes()))

        shared = memory('30000,40000,@')
        result = shared[offset:offset + n]
        shared[offset:offset + n] = marker
        if shared != initial:
            changed = [hex(HEAD[0] + i) for i, word in enumerate(shared) if word != initial[i]]
            raise AssertionError(f'Unexpected shared write at {first:#x}, {address:#x}, {changed[:8]}')
        return result, memory('0,400,')

    control = run(old)
    assert control == run(target), f'Transfer mismatch at {first:#x}'
    assert control[0] != marker or any(word in marker for word in control[1]), f'No transfer at {first:#x}'
    print(f'{first:#x} matched at {target:#x} with no other shared writes')


def inspect(path):
    base.firmware_codec.use_elekloader()
    from elekloader import dsp, formats

    stock, device, release = formats.load(str(path))
    if device.key != 'octatrack' or release.version != '1.40C':
        raise ValueError('This study only covers Octatrack 1.40C')
    image = formats.main_image(stock, device)
    if hashlib.sha256(image).hexdigest() != release.main_sha256:
        raise ValueError('Use the original MAIN image')

    for core, tag in enumerate('AB'):
        read, _, records = dsp_loader.payload_words(image, device, dsp, tag)
        # Only private P. Boot programs in shared P and allocator data in X must stay put.
        matches = {pc: read(0, pc) for space, lo, count, _ in records if space == 0 and lo < 0x2000
                   for pc in range(lo, lo + count)
                   if any(addr <= read(0, pc) < addr + n for addr, n in zip(HEAD, WORDS))}
        assert matches.pop(0x45) == HEAD[core]  # boot clear
        assert read(1, 0x25a) == HEAD[core]     # FX2 block 2
        staging, mailbox = (([0xa9, 0xb1, 0x36b], [0x9c]) if tag == 'A'
                            else ([0x90], [0x4c, 0x173]))
        assert matches == {**dict.fromkeys(staging, HEAD[0]), **dict.fromkeys(mailbox, HEAD[1])}
        print(f'{tag} private P references, staging {len(staging)}, mailbox {len(mailbox)}')
        # Isolate frame sections using the shared areas. No boot or track dispatcher.
        loops = ([(0x9b, 0xa3, 1), (0xa8, 0xb0, 0), (0xb0, 0xb7, 0), (0x36a, 0x372, 0)]
                 if tag == 'A' else [(0x4b, 0x57, 1), (0x172, 0x17a, 1), (0x8f, 0x151, 0)])
        with tempfile.TemporaryDirectory() as work:
            for first, end, which in loops:
                replay(Path(work), read, first, end, which, matches)


if __name__ == '__main__':
    if not __debug__:
        raise SystemExit('Run with Python assertions enabled')
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('stock', type=Path)
    inspect(parser.parse_args().stock)
