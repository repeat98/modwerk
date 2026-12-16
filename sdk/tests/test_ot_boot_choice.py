# SPDX-License-Identifier: GPL-3.0-or-later
"""The base startup choice shares the SETTINGS page, never a module slot."""
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

from host_flags import SANITIZE

OT = Path(__file__).resolve().parents[1] / 'machines/octatrack'


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class BootChoice(unittest.TestCase):
    def test_choice_and_module_rows(self):
        with tempfile.TemporaryDirectory() as tmp:
            executable = Path(tmp) / 'boot'
            subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror', *SANITIZE,
                            '-I', OT / 'include', '-I', OT / 'elekloader',
                            Path(__file__).with_suffix('.c'), '-o', executable], check=True)
            subprocess.run([executable], check=True)
