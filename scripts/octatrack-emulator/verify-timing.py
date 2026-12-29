#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Compare two private Octatrack builds in the native ColdFire port, including EMAC."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
OT = HERE.parents[1] / 'sdk/machines/octatrack'
sys.path.insert(0, str(OT))
sys.path.insert(0, str(OT / 'elekloader'))
import events  # noqa: E402
import run_pack  # noqa: E402


def inputs(build, dest):
    image = build / 'MAIN.raw'
    main = image.read_bytes()
    manifest = json.loads((build / 'proofs.json').read_text())['manifest']
    symbols = json.loads((build / 'symbols.json').read_text())
    if hashlib.sha256(main).hexdigest() != manifest['main_sha256']:
        raise ValueError(f'{image} does not match the build')
    plain = run_pack.unpack(main, manifest['link']['layout'], symbols, 0x40000400)
    dest.write_bytes(plain[symbols['__run_load'] - 0x40000400:])
    row = 4 * (events.index('ev_fm_lfo_depth_frame') - events.FIRST)
    return [image, dest, hex(symbols['__run_start']), hex(symbols['modwerk_runtime_event_row'] + row)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('native', type=Path, help='Octabam checkout with built out/emu')
    parser.add_argument('before', type=Path)
    parser.add_argument('after', type=Path)
    args = parser.parse_args()
    native = args.native.resolve()
    emu = native / 'out/emu'
    libs = [emu / 'libot_machine.a', emu / 'mc68k/lib68kEmu.a']
    libs += [emu / f'dsp56300/{name}/lib{name}.a' for name in ('dsp56kEmu', 'dsp56kBase', 'asmjit')]
    vtune = emu / 'dsp56300/vtuneSdk/libvtuneSdk.a'
    if vtune.is_file():
        libs.append(vtune)
    with tempfile.TemporaryDirectory() as work:
        tmp = Path(work)
        exe = tmp / 'timing'
        subprocess.run(['c++', '-O3', '-DNDEBUG', '-flto', '-std=c++17', '-DASMJIT_STATIC',
                        '-DDSP56300_DEBUGGER=0', '-I', native / 'tools/emu/ot_emu', '-I', native / 'vendor',
                        '-I', native / 'vendor/dsp56300/source', HERE / 'timing.cpp', *libs,
                        '-ldl', '-lpthread', *(['-lrt'] if sys.platform.startswith('linux') else []), '-o', exe], check=True)
        # The native port keeps EMAC accumulators in process-global storage.
        # Give each image a fresh process with identical initial state.
        for mode, build in [('record', args.before), ('compare', args.after)]:
            subprocess.run([exe, mode, tmp / 'reference', *inputs(build, tmp / 'run')], check=True)


if __name__ == '__main__':
    main()
