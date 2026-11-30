#!/usr/bin/env python3
"""Host behavior and generated-unit gate for LAST SLICE."""
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
subprocess.run([sys.executable, "-B", str(HERE / "verify.py")], check=True)
