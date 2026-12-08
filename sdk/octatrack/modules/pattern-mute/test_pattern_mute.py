#!/usr/bin/env python3
"""Host tests for Pattern Mute: runs verify.py (pattern_mute.c on the host; no firmware, unit or emulator)."""
import pathlib
import subprocess
import sys

sys.exit(subprocess.run([sys.executable, '-B', str(pathlib.Path(__file__).resolve().parent / 'verify.py')]).returncode)
