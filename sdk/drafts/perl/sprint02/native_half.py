"""Assemble an emulator-only constant-gain experiment. No firmware is written."""
import argparse
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("assembler", type=Path)
parser.add_argument("output", type=Path)
modes = parser.add_mutually_exclusive_group()
modes.add_argument("--dormant", action="store_true", help="Return immediately on every track")
modes.add_argument("--unity", action="store_true", help="Run the same route at unity")
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)
for core, track, resume in (("A",4,0x4ac), ("B",2,0x2a1)):
    # Only A and CCR are modified. Stock reloads A here, and shifts B before
    # consuming flags. Absolute addressing preserves all addressing registers.
    code = [f"move x:>$420,a", f"cmp #>{track},a","bne resume"]
    for word in range(32):
        code.extend([f"move x:<${word:x},a", "nop" if args.unity else "asr a", f"move a,x:<${word:x}"])
    code.extend(["resume:", "move x:>$20a,a", f"jmp ${resume:x}"])
    if args.dormant:
        # Keep identical scratch allocation. The diagnostic only reloads A
        # and returns; all padding follows the unconditional return branch.
        code = code[-2:] + ["nop"] * 102
    for name, instructions, origin in [(core,code,"10000"),(core+"-entry",[f"bra >${0x10000-(resume-2):x}"], f"{resume-2:x}")]:
        asm = args.output/(name+".asm")
        asm.write_text("\n".join(s if s.endswith(":") else "        "+s for s in instructions)+"\n")
        subprocess.run([args.assembler,"-in",asm,"-org",origin,"-out",args.output/(name+".bin")],check=True)
