"""Generate the relocatable ColdFire timing callback and its stream declaration."""
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
flags = [
    "m68k-elf-gcc", "-mcpu=54455", "-msoft-float", "-Os", "-ffreestanding",
    "-fno-late-combine-instructions", "-fno-jump-tables", "-fno-ident",
    "-fno-zero-initialized-in-bss", "-fomit-frame-pointer", "-S", "-o", "-"
]
record = """
        .section .rodata
        .balign 4
        .globl duck_record
duck_record:
        .long 1,0,0,0
        .word 1,0
        .long duck_fill,0,0
"""
for name in ("clock", "panel"):
    code = subprocess.check_output([*flags, name+".c"], cwd=here, text=True)
    source = f"| Generated from {name}.c by generate.py\n" + code
    if name == "clock":
        source += record
    dest = here / (name+".s")
    if "--check" in sys.argv:
        if dest.read_text() != source:
            sys.exit(f"Regenerate {dest.name} with python3 -B generate.py")
    else:
        dest.write_text(source)
