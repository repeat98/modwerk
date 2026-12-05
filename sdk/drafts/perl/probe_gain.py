"""Private emulator-only experiment: attenuate a transient AMP frame word.

Test the actual audio relationship before adopting any stock parameter as a
gain. Only a verified private stock MAIN can be used, never a unit image.
"""
import argparse
import hashlib
from pathlib import Path
import struct
import subprocess
import tempfile

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("stock", type=Path)
parser.add_argument("out", type=Path)
parser.add_argument("--offset", type=int, choices=[6, 10], default=10)
parser.add_argument("--shift", type=int, choices=[0, 1, 2], default=1)
parser.add_argument("--track", type=int, choices=range(1,9), default=1)
args = parser.parse_args()
raw = args.stock.read_bytes()
assert hashlib.sha256(raw).hexdigest() == "164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e"
site, image_base, selector = 0x4000cf4a, 0x40000400, 0x800000e0
word = 0x80000110 + (args.track-1)*64 + args.offset
code = f"""
    addq.l #1,0x427f0100
    move.l %d0,-(%sp)
    move.l %a0,-(%sp)
    move.l {selector:#x},%d0
    lsl.l #8,%d0
    add.l %d0,%d0
    lea {word:#x},%a0
    adda.l %d0,%a0
    moveq #0,%d0
    move.w (%a0),%d0
    {("lsr.l #" + str(args.shift) + ",%d0") if args.shift else ""}
    move.w %d0,(%a0)
    move.l (%sp)+,%a0
    move.l (%sp)+,%d0
"""
with tempfile.TemporaryDirectory() as work:
    asm, obj, blob = [Path(work)/name for name in ("probe.s","probe.o","probe.bin")]
    asm.write_text(code)
    subprocess.run(["m68k-elf-as","-mcpu=54455",str(asm),"-o",str(obj)],check=True)
    subprocess.run(["m68k-elf-objcopy","-O","binary",str(obj),str(blob)],check=True)
    # Load into private emulator scratch after project load, while emulation is
    # paused. A stock boot has not reserved executable RAM at the end of MAIN.
    entry = 0x427f0000
    offset = site-image_base
    body = blob.read_bytes()+raw[offset:offset+6]+bytes.fromhex("4ef9")+struct.pack(">I",site+6)
    jump = bytes.fromhex("4ef9")+struct.pack(">I",entry)
    writes = [(entry+i, b) for i,b in enumerate(body)] + [(site+i, b) for i,b in enumerate(jump)]
    with args.out.open("x") as target:
        target.write("-:poke:"+";".join(f"{address:#x}={b:#x}" for address,b in writes))
