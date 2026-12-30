# SPDX-License-Identifier: MIT
"""Bus Track: both mixer engines in the DSP interpreter, and what BUS keeps in a Part on the host. No hardware evidence."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
for gate in ('post_gate.py', 'engine_gate.py'):  # after the effects (the goal), and before them
    subprocess.run([sys.executable, '-B', str(HERE / gate)], check=True)
cc = shutil.which('cc')
if not cc:
    sys.exit('[SKIP] no host C compiler: the Part checks did not run.')
with tempfile.TemporaryDirectory() as folder:
    exe = Path(folder) / 'part'
    subprocess.run([cc, '-std=c99', '-Wall', '-Wextra', '-Werror', '-fsanitize=undefined,address', '-o', str(exe), str(HERE / 'test_part.c')], check=True)
    subprocess.run([str(exe)], check=True)
