"""Run four independent MKII boots against a private stock MAIN and dry card."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys

parser = argparse.ArgumentParser(description=__doc__)
for name in ("octabam", "assembler", "main", "card", "out"):
    parser.add_argument(name, type=Path)
args = parser.parse_args()
here = Path(__file__).resolve().parent
out = args.out.resolve()
out.mkdir(parents=True, exist_ok=True)
if hashlib.sha256(args.main.read_bytes()).hexdigest() != "164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e":
    parser.error("Expected the verified stock 1.40C MAIN")
subprocess.run([sys.executable, here/"build_spy.py", args.octabam, out/"target"], check=True)
for name in ("drybase", "native", "unity", "dormant"):
    env = os.environ.copy()
    env.pop("PERL_HALF_MASK", None)
    env.pop("PERL_NATIVE", None)
    prefix = out/("live-" + name)
    env["PERL_TRACE"] = str(prefix) + ".trace"
    if name != "drybase":
        extra = [] if name == "native" else ["--" + name]
        subprocess.run([sys.executable, here/"native_half.py", args.assembler, out/name, *extra], check=True)
        env["PERL_NATIVE"] = str(out/name)
    cmd = [out/"target/ot_emu", "--image", args.main, "--mkii", "--card", args.card,
           "--mount", "--set", "PERL", "--project", "SIGNAL", "--dsp", "--frame",
           "--sequencer", "--frames", "4500", "--internal-clock", "--main-level", "64"]
    for frame in (100, 4400):
        cmd.extend(["--step", f"{frame}:dump:0x46104cf8,4={prefix}-{frame}.clock"])
    if name == "native":
        for frame in (100, 1200, 4400):
            cmd.extend(["--step", f"{frame}:dump:0x800064e0,8={out}/step{frame}"])
    with prefix.with_suffix(".log").open("w") as log:
        subprocess.run([*cmd, "--audio-out", prefix], stdout=log, stderr=subprocess.STDOUT, env=env, check=True)
