#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Host regressions for shorter editor names and saved-project copies."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent

class NameStorage(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory(prefix='midi-name-storage-')
        cls.addClassCleanup(cls.work.cleanup)
        cls.binary = Path(cls.work.name) / 'names'
        result = subprocess.run([os.environ.get('CC', 'cc'), '-std=c99', '-DMM_SHARED_BANK_EVENTS', '-DMM_CANONICAL_NAMES',
                                 '-Werror=implicit-function-declaration',
                                 str(HERE / 'template/test_name_storage.c'), '-o', str(cls.binary)],
                                capture_output=True, text=True)
        if result.returncode:
            raise RuntimeError(result.stderr)

    def run_case(self, mode):
        with tempfile.TemporaryDirectory(prefix='midi-name-projects-') as tmp:
            root = Path(tmp)
            for name in ['A', 'COPY']:
                project = root / name
                project.mkdir()
                (project / 'channels.bin').write_bytes(bytes([1]) * 1024)
            result = subprocess.run([str(self.binary), str(root), mode], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_shorter_and_empty_names_reload_in_bank_a_and_an_override(self): self.run_case('shorten')
    def test_protected_template_copy_keeps_dirty_shortened_name(self): self.run_case('clone')
    def test_invalid_visible_characters_and_missing_terminators_never_write(self): self.run_case('invalid')

if __name__ == '__main__': unittest.main(verbosity=2)
