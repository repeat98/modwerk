"""Bounce's gate: RESET TRACK's table is a fresh project's track, byte for byte.

bounce.c's FRESH holds one track's Part bytes in TRACK_BYTES' order. A byte out
of place shifts every field after it: 0.2.0's table had one extra zero in the
second page group, and a reset track stayed silent, preview included, until a
Part reload (emulator, 2 December 2026). This compares FRESH, and the ranges'
sizes, with every track of a fresh project's bank 1 Part 1, read from
octabam's own fresh image (out/fresh/image/NOPROJ, made by octabam's build from
the developer's OS; nothing of it is in this repository). The slot bytes differ
per track and are set by reset_track, so they are left out.

Run: python3 verify.py [OCTABAM_DIR]   (default: $OCTABAM, then
~/.cache/modwerk-upstream/octabam, then sdk/octabam)
"""
import os, pathlib, re, sys

HERE = pathlib.Path(__file__).resolve().parent
SRC = (HERE / "bounce.c").read_text()
RANGES = [(int(a, 0) if a.startswith("0x") else None, a, int(s), int(n))
          for a, s, n in re.findall(r"\{(P_\w+|0x[0-9a-f]+), (\d+), (\d+)\}", SRC.split("TRACK_BYTES[] = {", 1)[1].split("};", 1)[0])]
DEFINES = {m[0]: int(m[1], 16) for m in re.findall(r"#define (P_\w+)\s+(0x[0-9a-f]+)u", SRC)}
body = SRC.split("static const uint8_t FRESH[", 1)[1]
size = int(body.split("]", 1)[0])
FRESH = [int(v, 16) for v in re.findall(r"0x([0-9a-f]{2})", body.split("{", 1)[1].split("};", 1)[0])]

fails = []
total = sum(n for *_, n in RANGES)
if len(FRESH) != size or size != total:
    fails.append(f"FRESH has {len(FRESH)} bytes, is declared {size}, TRACK_BYTES covers {total}")

candidates = [sys.argv[1]] if len(sys.argv) > 1 else [os.environ.get("OCTABAM", ""),
              str(pathlib.Path.home() / ".cache/modwerk-upstream/octabam"), str(HERE.parents[1] / "octabam")]
bank = next((pathlib.Path(c) / "out/fresh/image/NOPROJ/bank01.work" for c in candidates
             if c and (pathlib.Path(c) / "out/fresh/image/NOPROJ/bank01.work").is_file()), None)
if bank is None:
    sys.exit("[FAIL] no fresh project: build octabam's fresh image (out/fresh/image/NOPROJ) or pass OCTABAM_DIR")
data = bank.read_bytes()
PART = 0x8eed6 + 9            # ot_project.PART_BASE, then the 9-byte record header: RAM offsets from here

for t in range(8):
    k = 0
    for _, name, stride, n in RANGES:
        at = DEFINES[name] + stride * t
        want = data[PART + at:PART + at + n]
        have = bytes(FRESH[k:k + n])
        if name != "P_SLOTS" and have != want:
            first = next(i for i in range(n) if have[i] != want[i])
            fails.append(f"T{t + 1} {name}: byte {first} is {have[first]:#04x}, a fresh project has {want[first]:#04x}"
                         f"\n    fresh  {want.hex(' ')}\n    FRESH  {have.hex(' ')}")
        k += n

if fails:
    sys.exit("[FAIL] " + "\n[FAIL] ".join(dict.fromkeys(fails)))
print(f"[PASS] FRESH ({size} bytes) matches all 8 tracks of {bank.parent.name}'s Part 1 outside the slot bytes")
