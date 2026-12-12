"""Acquire four independent timing runs with the private observer binary."""
from pathlib import Path
import os
import shutil
import subprocess
import sys
build, main, card, dormant, out = map(Path, sys.argv[1:6])
for name in sys.argv[6:] or ("stock1", "bypass1", "stock2", "bypass2", "late1", "late2"):
    prefix = out / name
    env = {k:v for k,v in os.environ.items() if not k.startswith("PERL_")}
    if name.startswith("late"):
        env["PERL_LATE"] = "1"
    if not name.startswith("stock"):
        env["PERL_NATIVE"] = str(dormant)
    disk = out/"card.img"
    shutil.copyfile(card, disk)
    cmd = [build/"ot_emu", "--image", main, "--mkii", "--card", disk, "--mount", "--set", "PERL",
           "--project", "SIGNAL", "--dsp", "--frame", "--sequencer", "--frames", "4600",
           "--internal-clock", "--main-level", "64", "--audio-out", prefix]
    for block in (0, 100, 1200, 4400, 4599):
        for addr, size, key in (("46104cf8",4,"clock"),("800064e0",8,"head")):
            cmd.extend(["--step", f"{block}:dump:0x{addr},{size}={prefix}-{block}.{key}"])
    with prefix.with_suffix(".log").open("w") as log:
        subprocess.run(cmd, env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
