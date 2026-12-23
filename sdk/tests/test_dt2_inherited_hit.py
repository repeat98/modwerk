# SPDX-License-Identifier: GPL-2.0-or-later
"""Exercise the OS 1.17 note bridge with synthetic pattern and event data."""

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

DEVICE = Path(__file__).resolve().parents[1] / "machines" / "digitakt-ii"
BASE = DEVICE / "elekloader" / "modwerk"


class NoteBridgeTest(unittest.TestCase):
    @unittest.skipUnless(sys.platform == "linux" and shutil.which("gcc"), "Linux mmap and GCC")
    def test_inherited_hit(self):
        with tempfile.TemporaryDirectory() as directory:
            exe = Path(directory) / "note"
            subprocess.run([
                "gcc", "-DMODWERK_HOST", "-ffunction-sections", "-Wl,--gc-sections",
                "-I", DEVICE / "include", "-I", BASE, "-I", BASE.parent / "core-dt2",
                BASE / "seq-note.c", BASE / "seq-note-bridge.c",
                Path(__file__).with_suffix(".c"), "-o", exe,
            ], check=True)
            subprocess.run([exe], cwd=directory, check=True)
