"""Exercise the LCD composition without an OS image."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest


class ViewTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
    def test_roll(self):
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'view'
            subprocess.run(['cc', '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror',
                            Path(__file__).with_suffix('.c'), '-o', exe], check=True)
            subprocess.run([exe], check=True)


if __name__ == '__main__':
    unittest.main()
