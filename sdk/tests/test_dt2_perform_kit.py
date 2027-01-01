# SPDX-License-Identifier: GPL-3.0-or-later
"""Digitakt II: PERFORM KIT keeps the module effects and leaving it restores the pattern's (#3098)."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

APP = Path(__file__).resolve().parents[2]


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class PerformKit(unittest.TestCase):
    def test_effects_follow_the_performance_kit(self):
        with tempfile.TemporaryDirectory() as tmp:
            program = Path(tmp) / 'perform'
            build = subprocess.run(['cc', '-std=c11', '-O1', '-DMODWERK_HOST', '-Isdk/machines/digitakt-ii/include',
                                    'sdk/tests/dt2_perform_kit_host.c',
                                    'sdk/machines/digitakt-ii/elekloader/core-dt2/store.c',
                                    'sdk/machines/digitakt-ii/elekloader/modwerk/project-kitdata.c', '-o', program],
                                   cwd=APP, capture_output=True, text=True)
            self.assertEqual(build.returncode, 0, build.stderr)
            run = subprocess.run([program], capture_output=True, text=True)
            self.assertEqual((run.returncode, run.stdout.strip()), (0, 'ok'), run.stdout + run.stderr)


if __name__ == '__main__':
    unittest.main()
