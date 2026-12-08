#!/usr/bin/env python3
"""RLEN PLEN's gate: the cave's bytes and its length arithmetic.

1. Assembles plen_cave.s for the chip and links it alone at 0x400d7980, where
   the author's build linked it; the bytes must hash to the manifest's pin.
   SKIPs without m68k-elf-as/ld/objcopy.
2. Runs the cave's integer recipe (q, r = divmod(2,646,000, D);
   L = T q + floor((T r + D/2) / D)) for every tempo24 D from 30 to 300 BPM
   (720..7200) and every T = length 2..64 x ticks (3 4 6 8 12 24 48): L must
   equal T x 2,646,000 / D rounded to nearest, and no product may pass 32 bits.

What it cannot see: the stock arm path, the RECORDING SETUP screen, or a take
on a unit (TESTING.md).
"""
import hashlib
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
from fractions import Fraction

HERE = pathlib.Path(__file__).resolve().parent
PIN = re.search(r'PLEN_CAVE_SHA256 = "([0-9a-f]{64})"', (HERE / "manifest.py").read_text()).group(1)
TICKS = (3, 4, 6, 8, 12, 24, 48)


def cave_bytes():
    if not all(shutil.which(t) for t in ("m68k-elf-as", "m68k-elf-ld", "m68k-elf-objcopy")):
        return None
    with tempfile.TemporaryDirectory() as tmp:
        o, elf, out = (pathlib.Path(tmp) / n for n in ("plen.o", "plen.elf", "plen.bin"))
        subprocess.run(["m68k-elf-as", "-mcpu=5475", "-o", o, HERE / "plen_cave.s"], check=True)
        subprocess.run(["m68k-elf-ld", "-e", "0", "-Ttext=0x400d7980", "-o", elf, o], check=True)
        subprocess.run(["m68k-elf-objcopy", "-O", "binary", "-j", ".text", elf, out], check=True)
        return out.read_bytes()


def arithmetic():
    for d in range(720, 7201):
        q, r = divmod(2646000, d)
        for length in range(2, 65):
            for ticks in TICKS:
                t = length * ticks
                assert t * r + d // 2 < 1 << 32 and t * q < 1 << 32
                got = t * q + (t * r + d // 2) // d
                exact = Fraction(t * 2646000, d)
                assert abs(got - exact) <= Fraction(1, 2), (d, t, got)


data = cave_bytes()
if data is None:
    print("[SKIP] rlen-plen: no m68k-elf toolchain for the byte pin")
else:
    digest = hashlib.sha256(data).hexdigest()
    if digest != PIN:
        sys.exit(f"[FAIL] rlen-plen: plen_cave.s links to {digest}, the author's pin is {PIN}")
    print(f"[PASS] rlen-plen: plen_cave.s = the author's {len(data)} bytes at 0x400d7980")
arithmetic()
print("[PASS] rlen-plen: L rounds T x 2,646,000 / tempo24 to nearest for 30-300 BPM, every length and scale")
