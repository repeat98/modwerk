# SPDX-License-Identifier: GPL-2.0-or-later
"""Exercise the actual empty-menu overlay, including a build without Remote Ctrl."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

APP = Path(__file__).resolve().parents[2]
BASE = APP / 'sdk/machines/digitakt-ii/elekloader'


@unittest.skipUnless(shutil.which('cc') and shutil.which('git'), 'needs a host C compiler and Git')
class MenuTests(unittest.TestCase):
    def test_empty_and_populated_lists(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            shutil.copytree(BASE / 'base', out / 'base')
            subprocess.run(['git', 'apply', '--whitespace=error', BASE / 'menu-empty.patch'], cwd=out, check=True)
            link = '-Wl,-dead_strip' if sys.platform == 'darwin' else '-Wl,--gc-sections'
            for flags in ([], ['-DMODWERK_DEV']):
                with self.subTest(flags=flags):
                    subprocess.run(['cc', '-std=c11', '-O2', '-ffunction-sections', '-fdata-sections', link,
                                    *(['-flto', '-fwhole-program'] if sys.platform == 'win32' else []),
                                    *flags, '-I', out, '-Isdk/runtime/loader', '-Isdk/runtime/upload',
                                    'sdk/tests/dt2_empty_menu_host.c', '-o', out / 'menu'], cwd=APP, check=True)
                    subprocess.run([out / 'menu'], check=True)


if __name__ == '__main__':
    unittest.main()
