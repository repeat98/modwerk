# SPDX-License-Identifier: GPL-2.0-or-later
"""Digitakt II: a linked track gets its own sound back when VOICES changes during PERFORM KIT (#3135)."""

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

DEVICE = Path(__file__).resolve().parents[1] / "machines" / "digitakt-ii"


class VoicesKit(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "linux" and shutil.which("gcc"), "Linux mmap and GCC")
    def test_own_sound_comes_back(self):
        with tempfile.TemporaryDirectory() as directory:
            exe = Path(directory) / "voices"
            subprocess.run([
                "gcc", "-w", "-O1", "-I", DEVICE / "include", "-I", DEVICE / "elekloader" / "modwerk",
                Path(__file__).with_suffix(".c"), "-o", exe,
            ], check=True)
            run = subprocess.run([exe], capture_output=True, text=True)
            self.assertEqual((run.returncode, run.stdout), (0, "ok\n"), run.stderr)
