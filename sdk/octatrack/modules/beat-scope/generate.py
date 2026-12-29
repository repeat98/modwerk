"""Generate the relocatable ColdFire unit with the Modwerk toolchain."""
from pathlib import Path
import subprocess
import sys

here = Path(__file__).resolve().parent
flags = ["-mcpu=54455", "-msoft-float", "-Os", "-ffreestanding", "-fno-late-combine-instructions",
         "-fno-jump-tables", "-fno-ident", "-fno-zero-initialized-in-bss", "-fomit-frame-pointer"]
assembly = subprocess.check_output(["m68k-elf-gcc", *flags, "-S", "beat.c", "-o", "-"], cwd=here)
dest = here / "unit.s"
if "--check" in sys.argv:
    if dest.read_bytes() != assembly:
        sys.exit("Regenerate unit.s with generate.py")
else:
    dest.write_bytes(assembly)
