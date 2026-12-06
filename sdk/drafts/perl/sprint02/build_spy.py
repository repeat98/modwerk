"""Recompile only Octabam's DSP observer translation unit in a private directory."""
from pathlib import Path
import argparse
import shlex
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("octabam", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)
repo = args.octabam.resolve()
build = repo / "out/emu"
src = repo / "tools/emu/ot_emu/dsp.cpp"
flags = dict(line.split(" = ", 1) for line in
             (build/"CMakeFiles/ot_machine.dir/flags.make").read_text().splitlines() if " = " in line)
anchor = "const bool bankWrite = i == 0"
original = src.read_text()
assert original.count(anchor) == 1
header = Path(__file__).with_name("pcm_spy.h").resolve()
(out/"dsp.cpp").write_text(original.replace(anchor, f'\n#include "{header}"\n\t\t'+anchor))
link = shlex.split((build/"CMakeFiles/ot_emu.dir/link.txt").read_text())
subprocess.run([link[0], *shlex.split(" ".join(flags[k] for k in
                ("CXX_DEFINES","CXX_INCLUDES","CXX_FLAGS"))), "-c", out/"dsp.cpp", "-o", out/"dsp.o"],check=True)
link[link.index("-o")+1] = str(out/"ot_emu")
link.insert(link.index("libot_machine.a"),str(out/"dsp.o"))
subprocess.run(link,cwd=build,check=True)
