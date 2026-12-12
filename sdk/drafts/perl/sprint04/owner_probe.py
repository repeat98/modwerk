"""Private base build with a two-word post-tap trace on each core."""
import json
from pathlib import Path
import runpy
import sys

repo=Path(sys.argv.pop(1)).resolve()
output=Path(sys.argv[sys.argv.index("--output")+1])
machine=repo/"sdk/machines/octatrack"
sys.path[:0]=[str(machine/"module-adapters"),str(machine/"elekloader"),str(repo/"sdk")]
import resident_dsp

place_original=resident_dsp.place_resident
trace={}
def place(ob,tag,end,work,assemble,on_demand=0):
    def listener(origin,tap):
        return assemble(f"""
        bsr >${(tap-origin)&0xffffff:x}
        move #>${end-1:x},r6
        move r0,p:(r6)
        move x:>$420,r0
        move #>${end-2:x},r6
        move r0,p:(r6)
        move #>${end-1:x},r6
        move p:(r6),r0
        move x:>$208,r6
        rts
        nop
        nop
""",origin,work)[0]
    size=len(listener(end-20,end-30))
    start=end-size
    b=place_original(ob,tag,start,work,assemble,on_demand)
    tap=b["labels"]["hsc_tap"]
    guards=[guard for guard in b["guards"] if guard["entry"]==tap]
    if len(guards)!=1: raise ValueError("pre-FX1 ownership changed")
    words=listener(start,tap)
    if len(words)!=size or b["origin"]+len(b["words"])!=start:
        raise ValueError("post-tap listener moved outside the permanent allocation")
    guards[0]["entry"]=start
    b["words"]+=words
    trace[tag]=dict(site=guards[0]["site"],entry=start,tap=tap,last_track=end-2,saved_r0=end-1,extra_p=size)
    (output/"perl-owner.json").write_text(json.dumps(trace,indent=2))
    return b
resident_dsp.place_resident=place
runpy.run_path(str(machine/"elekloader/build_core.py"),run_name="__main__")
