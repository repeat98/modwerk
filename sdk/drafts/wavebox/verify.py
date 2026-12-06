"""Wavebox's draft gate: the reference model's tests. The DSP voice's bit-for-bit gate comes with the voice."""
import pathlib
import subprocess
import sys

here = pathlib.Path(__file__).resolve().parent
sys.exit(subprocess.call([sys.executable, "-B", str(here / "test_reference.py")], cwd=here))
