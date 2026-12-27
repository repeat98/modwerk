# SPDX-License-Identifier: GPL-2.0-or-later
"""Run the actual intro hooks and stored preference on the fake +Drive."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from host_flags import SANITIZE

SDK = Path(__file__).resolve().parents[1]


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class BootChoice(unittest.TestCase):
    def test_startup_and_storage(self):
        with tempfile.TemporaryDirectory() as tmp:
            executable = Path(tmp) / 'boot'
            subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', *SANITIZE,
                            '-DMODWERK_HOST', '-DMODWERK_RUNTIME_EVENTS', '-DMODWERK_DEV',
                            '-I', SDK / 'runtime/loader', '-I', SDK / 'runtime/upload',
                            '-I', SDK / 'machines/digitakt-ii/elekloader/base',
                            Path(__file__).with_suffix('.c'), '-o', executable], check=True)
            subprocess.run([executable], check=True)
