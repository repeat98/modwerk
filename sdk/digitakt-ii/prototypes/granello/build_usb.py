# SPDX-License-Identifier: GPL-3.0-or-later
"""Build a private Granello USB package with the four-slot Modwerk SDK."""

import argparse
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory

HERE = Path(__file__).resolve().parent
USB = HERE / 'usb'

LAYOUT = """
.equ GRANELLO_ENTRY_CODE, 0x200f3000
.equ GRANELLO_CODE, 0x200f4c00
.equ GRANELLO_EPOCH, 0x200f5800
.equ GRANELLO_JOBS, 0x200f5a00
.equ GRANELLO_KEYS, 0x200f5b00
.equ GRANELLO_CACHE, 0x200f5c00
.equ GRANELLO_ENTRY_SCRATCH, 0x200f6c00
.equ NATIVE_STATE, 0x200f6e00
.equ NATIVE_PLAN, 0x200f7e00
"""


def source():
    entry = (HERE / 'voice-entry.sharc').read_text()
    before = '  IF GE JUMP entry_return\n  R1 = 1'
    if entry.count(before) != 1:
        raise ValueError('Check the Granello voice entry before attaching the native scheduler.')
    entry = entry.replace(before, '''  IF GE JUMP entry_return
  CALL granello_native_frame
  R0 = 32
  R14 = DM(entry_save+17)
  R0 = R0 - R14
  R1 = 1''')
    return LAYOUT + entry + (USB / 'native.sharc').read_text() + (HERE / 'grain-kernel.sharc').read_text()


def build(sdk, output):
    tool = sdk / 'sdk/machines/digitakt-ii/tools/build_package.py'
    with TemporaryDirectory(prefix='granello-usb-') as name:
        module = Path(name) / 'granello'
        src = module / 'src'
        src.mkdir(parents=True)
        for file in ('build.json', 'modwerk.module.json'):
            shutil.copyfile(USB / file, module / file)
        for file in ('dt2-src.h', 'granello.h'):
            shutil.copyfile(HERE / file, src / file)
        shutil.copyfile(USB / 'controller.c', src / 'controller.c')
        (src / 'player.sharc').write_text(source())
        subprocess.run([sys.executable, '-B', tool, module, '--machine-preview', '-o', output],
                       cwd=sdk, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--sdk', required=True, type=Path, help='Modwerk worktree with the four-slot base.')
    parser.add_argument('--out', required=True, type=Path, help='Private .mwrm file.')
    args = parser.parse_args()
    output = args.out.resolve()
    try:
        root = subprocess.check_output(['git', 'rev-parse', '--show-toplevel'],
                                       cwd=HERE, text=True).strip()
    except subprocess.CalledProcessError:
        root = str(HERE)
    if output.suffix != '.mwrm' or output.is_relative_to(Path(root)) or output.is_relative_to(args.sdk.resolve()):
        parser.error('Choose a private .mwrm path outside both worktrees.')
    if output.exists():
        parser.error('Choose a new output file.')
    build(args.sdk.resolve(), output)


if __name__ == '__main__':
    main()
