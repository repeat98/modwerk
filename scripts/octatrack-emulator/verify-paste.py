#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the linked Part judge on a booted base with a disposable blank card and no installed modules."""
import argparse
import hashlib
import json
from pathlib import Path
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'sdk/machines/octatrack/elekloader/stock-fixes'))
from verify_stock_fixes import Port, BLOB_PTR, PART_STRIDE, SCRATCH  # noqa: E402


def check_paste(port, target):
    bank = port.int(BLOB_PTR)
    part = bank + 0x8ed80
    if port.int(bank + 36439, 1) != 0:
        raise ValueError('Expected A01 to use Part 1 on a blank card')
    original = port.mem(part, PART_STRIDE)

    def verify(data, index, t, page, expected):
        port.poke(SCRATCH, data)
        error = port.call(target, SCRATCH, index, t, page)
        result = port.mem(error, 24).split(b'\0')[0].decode('ascii') if error else 'OK'
        if port.mem(part, PART_STRIDE) != original or port.mem(SCRATCH, len(data)) != data:
            raise AssertionError('The preflight changed the Part or the clipboard')
        if result != expected:
            raise AssertionError(f'Part {index}, track {t}, page {page}: got {result}, expected {expected}')

    verify(original, 0, 8, 0, 'OK')
    clip = bytearray(original)
    clip[34] = 1
    clip[60:63] = b'FM\x01'
    verify(clip, 0, 8, 0, 'MISSING MACHINE')
    clip = bytearray(original)
    clip[0] = 255
    verify(clip, 0, 8, 0, 'MISSING FX')

    track = bytearray(2600)
    track[2330:2332] = original[0:1] + original[8:9]
    track[2332:2334] = original[18:20]
    track[2334] = original[34]
    track[2335:2365] = original[42:72]
    verify(track, 0, 0, 0, 'OK')
    track[2334] = 1
    track[2353:2356] = b'FM\x01'
    verify(track, 0, 0, 0, 'MISSING MACHINE')
    page = bytearray(32)
    page[19] = original[34]
    verify(page, 0, 0, 1, 'OK')
    verify(page, 0, 8, 1, 'BAD PART')
    verify(track, 16, 0, 0, 'BAD PATTERN')
    print('PASS eight preflight decisions with the live Part and source intact')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('emulator', type=Path)
    parser.add_argument('build', type=Path)
    args = parser.parse_args()
    image = (args.build / 'MAIN.raw').resolve()
    manifest = json.loads((args.build / 'proofs.json').read_text())['manifest']
    if hashlib.sha256(image.read_bytes()).hexdigest() != manifest['main_sha256']:
        raise ValueError('MAIN does not match the build')
    target = json.loads((args.build / 'symbols.json').read_text())['mw_paste']
    with tempfile.TemporaryDirectory() as work:
        port = Port(args.emulator.resolve(), image, Path(work), ('--max', '4000000000'))
        try:
            check_paste(port, target)
        finally:
            port.close()


if __name__ == '__main__':
    main()
