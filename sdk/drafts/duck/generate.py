"""Generate the relocatable ColdFire timing callback and its stream declaration."""
import subprocess
import sys
from pathlib import Path

here = Path(__file__).resolve().parent
code = subprocess.check_output([
    "m68k-elf-gcc", "-mcpu=54455", "-msoft-float", "-Os", "-ffreestanding",
    "-fno-late-combine-instructions", "-fno-jump-tables", "-fno-ident",
    "-fomit-frame-pointer", "-S", "clock.c", "-o", "-"
], cwd=here, text=True)
source = "| Generated from clock.c by generate.py\n" + code + """
        .section .rodata
        .balign 4
        .globl duck_record
duck_record:
        .long 1,0,0,0
        .word 1,0
        .long duck_fill,0,0
"""
dest = here / "clock.s"
if "--check" in sys.argv:
    if dest.read_text() != source:
        sys.exit("Regenerate clock.s with python3 -B generate.py")
else:
    dest.write_text(source)
