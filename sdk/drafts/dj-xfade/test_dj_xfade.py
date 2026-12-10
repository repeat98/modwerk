"""Runs verify.py's firmware-free gates under the SDK's host tests."""
import pathlib
import subprocess
import sys


def test_dj_xfade():
    subprocess.run([sys.executable, '-B', str(pathlib.Path(__file__).with_name('verify.py'))], check=True)
