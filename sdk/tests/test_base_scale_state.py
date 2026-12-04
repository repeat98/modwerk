#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Compile the address-free base-scale state controls using the delivered SDK translation."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from test_shared_scale import shared_translation

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / 'sdk/machines/octatrack/elekloader'


class State(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_migration_and_project_round_trip(self):
        with tempfile.TemporaryDirectory(prefix='modwerk-base-scale-') as folder:
            work = Path(folder)
            table = work / 'translation.c'
            table.write_text('#include <stdint.h>\nconst uint8_t modwerk_scale_from_quantizer[25] = {' +
                             ','.join(map(str, shared_translation())) + '};\n')
            exe = work / 'state'
            built = subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', '-O2', '-I', str(BASE.parent / 'include'),
                                    str(BASE / 'scale_state.c'), str(BASE / 'test_scale_state.c'), str(table),
                                    '-o', str(exe)], capture_output=True, text=True)
            self.assertEqual(built.returncode, 0, built.stderr)
            run = subprocess.run([str(exe)], capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stderr)
            self.assertIn('PASS scale state:', run.stdout)


if __name__ == '__main__':
    unittest.main()
