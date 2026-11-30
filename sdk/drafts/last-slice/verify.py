#!/usr/bin/env python3
"""Exercise LAST SLICE's key routing against a host-side Octatrack fixture."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = next(parent for parent in HERE.parents if (parent / "sdk/runtime/loader/modwerk_module.h").is_file())

with tempfile.TemporaryDirectory() as tmp:
    host = Path(tmp) / "last_slice_host"
    subprocess.run(
        ["cc", "-std=c99", "-Wall", "-Wextra", "-Werror", "-I", str(ROOT / "sdk/runtime/loader"),
         "-o", str(host), str(HERE / "last_slice_host.c")],
        check=True,
    )
    result = subprocess.run([str(host)], capture_output=True, text=True)
    print(result.stdout, end="")
    if result.returncode:
        print(result.stderr, end="", file=sys.stderr)
        raise SystemExit("[FAIL] LAST SLICE host behavior")

if shutil.which("m68k-elf-gcc"):
    subprocess.run([sys.executable, "-B", str(HERE / "generate.py"), "--check"], check=True)
    print("[PASS] LAST SLICE generated ColdFire unit")
else:
    print("[SKIP] generated ColdFire unit check: m68k-elf-gcc unavailable")
