# SPDX-License-Identifier: GPL-3.0-or-later
"""BREAK_LAB's host test: compiles the FX steps with steps_test.c (no firmware, no emulator) and runs it
under ASan and UBSan where the compiler has them.

    python3 -B sdk/digitakt/modules/break-lab/tests/test_steps.py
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


class Steps(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'host C compiler unavailable')
    def test_steps(self):
        with tempfile.TemporaryDirectory() as folder:
            program = Path(folder) / 'steps_test'
            subprocess.run(['cc', '-std=c99', '-O1', '-g', '-Wall', '-Wextra', '-Werror', *SANITIZE,
                            str(HERE / 'steps_test.c'), str(HERE.parent / 'src/steps.c'), '-o', str(program)],
                           check=True)
            result = subprocess.run([str(program)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn(' 0 failures', result.stdout)


if __name__ == '__main__':
    unittest.main()
