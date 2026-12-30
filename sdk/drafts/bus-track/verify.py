# Licence: not chosen yet for this module (NOTES.md).
"""Bus Track: the mixer engine in the DSP interpreter, and what BUS keeps in a Part on the host. No hardware evidence."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
subprocess.run([sys.executable, '-B', str(HERE / 'engine_gate.py')], check=True)
cc = shutil.which('cc')
if not cc:
    sys.exit('[SKIP] no host C compiler: the Part checks did not run.')
with tempfile.TemporaryDirectory() as folder:
    exe = Path(folder) / 'part'
    subprocess.run([cc, '-std=c99', '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-o', str(exe), str(HERE / 'test_part.c')], check=True)
    subprocess.run([str(exe)], check=True)
