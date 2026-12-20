"""Run without a device, proprietary code or cross compiler."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
SDK = next(p for p in HERE.parents if (p / 'machines/octatrack/include').is_dir())


class MotifTest(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
    def test_phrase_and_edits(self):
        with tempfile.TemporaryDirectory() as work:
            exe = Path(work) / 'motif'
            subprocess.run(['cc', '-std=c99', '-O2', '-Wall', '-Wextra', '-Werror',
                            '-I', SDK / 'machines/octatrack/include', HERE / 'test_motif.c',
                            '-o', exe], check=True)
            subprocess.run([exe], check=True)


if __name__ == '__main__':
    unittest.main()
