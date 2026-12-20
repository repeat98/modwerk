"""Reproduce the installed unit and exercise its callbacks on the host."""
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from prepare import compile_unit

if (HERE / 'unit.s').read_bytes() != compile_unit():
    raise SystemExit('unit.s differs from the guarded ColdFire build. Run prepare.py.')
subprocess.run([sys.executable, '-B', HERE / 'test_motif.py'], check=True)
subprocess.run([sys.executable, '-B', HERE / 'test_view.py'], check=True)
