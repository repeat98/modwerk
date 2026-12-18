# SPDX-License-Identifier: GPL-3.0-or-later
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

SDK = Path(__file__).resolve().parents[1]


class DigitaktBatch(unittest.TestCase):
    @unittest.skipUnless(shutil.which('cc'), 'no host C compiler')
    def test_continuous_progress_success_abort_prompt_and_disconnect(self):
        with tempfile.TemporaryDirectory() as work:
            binary = Path(work) / 'batch'
            subprocess.run(['cc', '-std=c11', '-O1', '-Wall', '-Wextra', '-Werror',
                            '-I', SDK / 'runtime/upload', '-I', SDK / 'machines/digitakt-ii/include',
                            SDK / 'tests/dt2_batch_host.c', '-o', binary], check=True)
            subprocess.run([binary], check=True)


if __name__ == '__main__':
    unittest.main()
