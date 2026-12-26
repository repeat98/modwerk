#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Adapted from sambanks/octabam 513012d tools/verify/verify_frame_recovery.py (stock-fixes/LICENSE.octabam).
"""Check the FRAME RECOVERY join setup in isolation under dsp_host."""

import pathlib
import struct
import subprocess
import tempfile


import sys
BIN = pathlib.Path(sys.argv[1])
SOURCE = pathlib.Path(__file__).with_name("frame_recovery.asm")
INIT, PROC = 0x30100, 0x30101
BASE_PTR, SCRATCH = 0x204, 0x37FFA
CELL = {0x2400: 0x37FF2, 0x4400: 0x37FF4}
WORDS = 512
PARK = 0x6F00
BANKS = (0x2400, 0x4400)
WRAPPER = f"""        rts
        move    #>$ffffff,m0
        move    #>$ffffff,m1
        move    x:>${BASE_PTR:x},r0
        move    r0,r1
        move    #>$55,n0
        bsr     >fr_check
        move    r0,y:>${PARK:x}
        move    r1,y:>${PARK + 1:x}
        move    n0,y:>${PARK + 2:x}
        bsr     >fr_keep
        move    x:>$37ff2,x0
        move    x0,y:>${PARK + 3:x}
        move    x:>$37ff4,x0
        move    x0,y:>${PARK + 4:x}
        move    r0,y:>${PARK + 5:x}
        rts
"""


def assemble(tmp):
    source, binary = tmp / "wrap.asm", tmp / "wrap.bin"
    source.write_text(WRAPPER + SOURCE.read_text())
    subprocess.run([BIN / "dsp_asm", "-in", source, "-org", f"{INIT:x}", "-out", binary], check=True)
    raw = binary.read_bytes()
    return [int.from_bytes(raw[i:i + 3], "little") for i in range(0, len(raw), 3)]


def record(space, address, words):
    return struct.pack(f"<BII{len(words)}I", space, address, len(words), *words)


def run(tmp, code, base, cell, current):
    mem, out = tmp / "check.mem", tmp / "check.bin"
    out.unlink(missing_ok=True)
    # Seed the one-block count and give dsp_host an empty setup range.
    mem.write_bytes(b"".join((
        record(0, INIT, code),
        record(1, BASE_PTR, [base]),
        record(1, 0x20D, [16]),
        record(1, 0x207, [0x234]),
        record(1, CELL[base ^ 0x6000], [0xc0ffee]),
        record(1, base, current),
        record(1, CELL[base], [cell]),
        record(0xFF, 0, []),
    )))
    result = subprocess.run(
        [BIN / "dsp_host", "-mem", mem, "-init", f"{INIT:x}", "-proc", f"{PROC:x}",
         "-ctx", "100,100,100", "-frames", "16", "-blocks", "1", "-inst", "1", "-noctl",
         "-dumpy", f"{PARK:x},{PARK + 6:x},{out}"],
        capture_output=True, text=True, timeout=15,
    )
    if result.returncode or not out.exists():
        raise RuntimeError(f"dsp_host failed ({result.returncode})\n{result.stdout}\n{result.stderr}")
    return struct.unpack("<6I", out.read_bytes())


def main():
    current = [(0x56A92D + i * 0x19B3D5) & 0xFFFFFF for i in range(WORDS)]
    total = sum(current) & 0xFFFFFF
    failures = 0
    with tempfile.TemporaryDirectory(prefix="frame-recovery-") as directory:
        tmp = pathlib.Path(directory)
        code = assemble(tmp)
        for base in BANKS:
            silence = [0] * WORDS
            cases = [("unrefilled (sum kept)", total, current, True),
                     ("refilled (sum differs)", total ^ 1, current, False),
                     ("first use (cell 0)", 0, current, False),
                     ("refilled with silence (sums 0 and 0)", 0, silence, False)]
            for label, cell, words, skip in cases:
                expected = (base, SCRATCH, 1) if skip else (base, base, 256)
                kept = sum(words) & 0xFFFFFF
                expected += (kept, 0xc0ffee, 0x234) if base == 0x2400 else (0xc0ffee, kept, 0x234)
                actual = run(tmp, code, base, cell, words)
                passed = actual == expected
                failures += not passed
                print(f"  [{'PASS' if passed else 'FAIL'}] X:{base:04x} {label}: join registers, saved sums and return r0 = "
                      + ", ".join(f"{v:#x}" for v in actual) + ("" if passed else f" (expected {expected})"))
    print("PASS" if not failures else f"{failures} FAIL")
    return bool(failures)


if __name__ == "__main__":
    raise SystemExit(main())
