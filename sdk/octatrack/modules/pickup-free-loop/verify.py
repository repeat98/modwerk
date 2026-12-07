#!/usr/bin/env python3
"""PICKUP FREE LOOP verification gate."""

import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent

if __name__ == "__main__":
    res = subprocess.run([sys.executable, "-B", str(HERE / "test_pickup_free_loop.py")])
    raise SystemExit(res.returncode)
