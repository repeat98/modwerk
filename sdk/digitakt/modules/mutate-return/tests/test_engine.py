# SPDX-License-Identifier: GPL-3.0-or-later
"""Mutate Return's host test: compiles the engine with engine_test.c (no firmware, no emulator) and runs it
under ASan and UBSan where the compiler has them.

    python3 -B sdk/digitakt/modules/mutate-return/tests/test_engine.py
"""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[4]
sys.path.insert(0, str(ROOT / 'sdk/tests'))
from host_flags import SANITIZE  # noqa: E402


class Engine(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
    def test_engine(self):
        with tempfile.TemporaryDirectory() as folder:
            program = Path(folder) / 'engine_test'
            subprocess.run(['cc', '-std=c99', '-O1', '-g', '-Wall', '-Wextra', '-Werror', *SANITIZE,
                            str(HERE / 'engine_test.c'), str(HERE.parent / 'src/engine.c'), '-o', str(program)],
                           check=True)
            result = subprocess.run([str(program)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn(' 0 failures', result.stdout)


if __name__ == '__main__':
    unittest.main()
