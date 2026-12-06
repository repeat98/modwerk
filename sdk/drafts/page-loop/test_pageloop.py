"""Runs verify.py, PAGE LOOP's host gate, as a host test (module:doctor, npm run sdk:check)."""
import pathlib
import shutil
import subprocess
import sys
import unittest


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class PageLoop(unittest.TestCase):
    def test_gate(self):
        res = subprocess.run([sys.executable, '-B', str(pathlib.Path(__file__).with_name('verify.py'))],
                             capture_output=True, text=True)
        self.assertEqual(res.returncode, 0, res.stdout + res.stderr)


if __name__ == '__main__':
    unittest.main()
