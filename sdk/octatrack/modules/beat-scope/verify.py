"""Portable Beat Scope regression tests."""
import subprocess
import tempfile
from pathlib import Path

with tempfile.TemporaryDirectory() as work:
    exe = Path(work) / "beat"
    subprocess.run(["cc", "-std=c11", "-Wall", "-Wextra", "-Werror", "-O2",
                    Path(__file__).with_name("host.c"), "-lm", "-o", exe], check=True)
    subprocess.run([exe], check=True)
