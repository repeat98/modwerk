"""Use identical cold boots and transport events for all three private MAIN images."""
from pathlib import Path
import shutil
import subprocess
import sys
emu, image, card, out = map(Path, sys.argv[1:])
out.mkdir(parents=True, exist_ok=False)
disk = out/"card.img"
shutil.copyfile(card,disk)
prefix=out/"trace"
args=[emu,"--image",image,"--max","4000000000","--ms","3000","--load-ms","20000","--mkii","--card",disk,"--mount",
      "--set","PERL","--project","SIGNAL","--dsp","--frame","--sequencer","--frames","4600",
      "--internal-clock","--main-level","64","--audio-out",prefix]
for block in (0,100,1200,4400,4599):
    for addr,n,tag in (("46104cf8",4,"clock"),("800064e0",8,"head")):
        args+=["--step",f"{block}:dump:0x{addr},{n}={prefix}-{block}.{tag}"]
with (out/"run.log").open("w") as log:
    subprocess.run(args,stdout=log,stderr=subprocess.STDOUT,check=True)
