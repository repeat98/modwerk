#!/usr/bin/env python3
"""Host test: runs SLICE MEM's gate (verify.py) and fails if any of its checks fail.

    python3 -B sdk/octatrack/modules/slice-mem/test_slice_mem.py
"""
import pathlib
import shutil
import subprocess
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent


@unittest.skipUnless(shutil.which('gcc') or shutil.which('cc') or shutil.which('clang'), 'no host C compiler')
class SliceMemGate(unittest.TestCase):
    def test_gate(self):
        r = subprocess.run([sys.executable, '-B', str(HERE / 'verify.py')], capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn('[FAIL]', r.stdout)


if __name__ == '__main__':
    unittest.main()
