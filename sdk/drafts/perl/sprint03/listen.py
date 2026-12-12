"""Render and check two signed stereo tones through the composed DSP bench."""
from pathlib import Path
import math
import subprocess
import sys
import wave
import numpy as np
from post_tap import both, case, state_base, work, t

rate=44100
blocks=7200
tracks=(2,4)
# Start the second stem later. Reverse the first half way through its fade.
events={2:{600:-1,2000:1,4300:-1},4:{1200:-1,4100:1}}
rows=[]
expected=[]
peak_cost=0
for core,tag in enumerate("AB"):
    detector,_,(origin,tap)=both[tag]
    rows.append(f"CORE {core}")
    rows.extend(f"P {base+i} {v}" for base,unit in ((t.SC_ORIGIN,detector),(origin,tap)) for i,v in enumerate(unit))
rows += [f"SHARE y {a} {b}" for a,b in t.SC_WINDOWS]
gain={track:8388608 for track in tracks}
start=gain.copy()
elapsed={track:rate for track in tracks}
goal=gain.copy()
for block in range(blocks):
    for track in tracks:
        core=int(track<4)
        tag="AB"[core]
        addr=state_base+8*(track%4)
        rows.extend([f"CORE {core}", f"X 1056 {track}", f"X 520 {t.SC_PARAMS}"])
        direction=events[track].get(block)
        if direction is not None or not block:
            start[track]=gain[track]
            goal[track]=8388608 if direction in (None,1) else 0
            elapsed[track]=0
            delta=start[track]-goal[track]
            sign=1 if delta>=0 else -1
            q,r=divmod(abs(delta),rate)
            cmd=[-gain[track],sign*q,r,rate,0,rate,sign,int(direction is not None)]
            rows.extend(f"X {addr+i} {v&0xffffff}" for i,v in enumerate(cmd))
        stereo=[]
        for j in range(16):
            n=block*16+j
            elapsed[track]=min(elapsed[track]+1,rate)
            move=goal[track]-start[track]
            gain[track]=start[track]+(1 if move>=0 else -1)*(abs(move)*elapsed[track]//rate)
            for ch in range(2):
                fundamental=(164.81 if track==2 else 246.94)*(1+0.002*ch)
                ph=2*math.pi*fundamental*n/rate
                dry=round(1100000*(math.sin(ph)+0.23*math.sin(3*ph)))
                rows.append(f"X {2*j+ch} {dry&0xffffff}")
                stereo.append((dry*gain[track])>>23)
        expected.append(stereo)
        rows.extend([f"GO {both[tag][1]['sctap']} 2048 0","DUMP x 0 32"])
path=work/"audio.script"
path.write_text("\n".join(rows)+"\n")
del rows
result=subprocess.check_output([case.harness(),path],text=True).splitlines()
stats=[s.split() for s in result if s.startswith("S ")]
assert len(stats)==2*blocks and all(s[2]=="1" for s in stats)
word=np.array([list(map(int,s.split()[3:])) for s in result if s.startswith("D ")],dtype=np.int32)
signed=(word^0x800000)-0x800000
assert np.array_equal(signed,expected) and np.any(signed)
stereo=signed.reshape(blocks,2,16,2).sum(axis=1).reshape(-1,2)
assert np.max(np.abs(stereo))<8388608
with wave.open(str(Path(sys.argv[2])),"wb") as w:
    w.setparams((2,2,rate,0,"NONE",""))
    w.writeframes((stereo>>8).astype("<i2").tobytes())
print("PASS_DSP stereo words verified",word.size,"mixed frames",len(stereo),"WAV",sys.argv[2])
