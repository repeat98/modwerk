#!/usr/bin/env python3
"""LEVEL SCROLL's gate: its host test. python3 -B verify.py"""
import pathlib
import subprocess
import sys

test = pathlib.Path(__file__).resolve().parent / 'test_level_scroll.py'
result = subprocess.run([sys.executable, '-B', str(test)], capture_output=True, text=True)
skipped = 'skipped' in result.stderr
print(result.stderr.strip())
print('[FAIL] level-scroll host test' if result.returncode or skipped else '[PASS] level-scroll host test')
sys.exit(1 if result.returncode or skipped else 0)
