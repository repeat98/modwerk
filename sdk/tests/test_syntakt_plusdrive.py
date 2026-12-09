# SPDX-License-Identifier: GPL-3.0-or-later
"""Exercise the Syntakt A/B store on a sector fixture without firmware or a device."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from host_flags import SANITIZE

SDK = Path(__file__).resolve().parents[1]
CORE = SDK / 'syntakt/core'
UPLOAD = SDK / 'runtime/upload'
LOADER = SDK / 'runtime/loader'
CC = os.environ.get('CC') or shutil.which('cc') or shutil.which('gcc')


@unittest.skipUnless(CC, 'host C compiler unavailable')
class SyntaktPlusDriveTest(unittest.TestCase):
    def test_syntakt_plusdrive_transactions(self):
        with tempfile.TemporaryDirectory() as work:
            binary = Path(work) / ('plusdrive.exe' if os.name == 'nt' else 'plusdrive')
            subprocess.run([CC, '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror', '-pedantic',
                            *SANITIZE, '-DMODWERK_RUNTIME_SETS', '-I', UPLOAD, CORE / 'tests/plusdrive_test.c',
                            CORE / 'plusdrive.c', CORE / 'plusdrive-native.c',
                            CORE / 'module-store.c', CORE / 'module-midi.c', LOADER / 'loader.c',
                            UPLOAD / 'upload.c', UPLOAD / 'wire.c', UPLOAD / 'sha256.c',
                            '-o', binary], check=True)
            subprocess.run([binary], check=True)


if __name__ == '__main__':
    unittest.main()
