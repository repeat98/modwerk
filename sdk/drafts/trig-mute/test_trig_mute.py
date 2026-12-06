"""Runs verify.py, the host gate, under pytest (npm run sdk:check)."""
import pathlib
import subprocess
import sys


def test_verify():
    here = pathlib.Path(__file__).resolve().parent
    subprocess.run([sys.executable, '-B', str(here / 'verify.py')], check=True)
