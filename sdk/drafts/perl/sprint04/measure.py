"""Measure gesture-driven output against the same inactive image at capture indices."""
import json
from pathlib import Path
import sys
import wave
import numpy as np

active,control,out=map(Path,sys.argv[1:])
out.mkdir(exist_ok=True,parents=True)
events=json.loads((active/"events.json").read_text())
ref=json.loads((control/"events.json").read_text())
summary={}
demo=[]
ctrl_demo=[]
for n in ("T3 close","T5 close","T5 open"):
    track=int(n[1])-1
    v=events[n]
    seq,released,length,target,opening,mode,curve=v["boxes"][track]
    assert length==44100 and target==track and seq==(2 if opening else 1)
    assert v["fx"]==[0]*16 and all(not b[0] for b in ref[n]["boxes"])
    def read(p):return np.fromfile(p/(n+".s16le"),"<i2").reshape(-1,24)
    a,b=read(active),read(control)
    frames=min(len(a),len(b))
    aa,bb=a[:frames],b[:frames]
    pair=slice(8+2*track,10+2*track)
    x,y=aa[:,pair],bb[:,pair]
    assert np.abs(y.astype(np.int32)).max(axis=0).min()>0
    latency=sorted({c-(length-s[5])-released for c,s in v["samples"] if 0<s[5]<length})
    end=v["samples"][-1][1]
    difference=x!=y if not opening else x!=0
    first=int(np.flatnonzero(np.any(difference,axis=1))[0])
    changed=np.count_nonzero(aa[:,8:]!=bb[:,8:],axis=0).reshape(8,2).sum(axis=1).tolist()
    adc=int(v["origin"])+first-released
    row=dict(frames=[len(a),len(b)],origin=v["origin"],release=released,sequence=seq,
        length_samples=length,command_to_ramp_samples=latency,first_stem_frame=first,
        command_to_stem_samples=adc,word_differences_by_track=changed,
        receipt=v["receipt"],errors=v["errors"],endpoint_gain_q23=end[7],
        final_target_peak=int(np.abs(x[-512:].astype(np.int32)).max()),
        final_control_peak=int(np.abs(y[-512:].astype(np.int32)).max()),
        final_target_control_differences=int(np.count_nonzero(x[-512:]!=y[-512:])),
        main_different_words=int(np.count_nonzero(aa[:,2:4]!=bb[:,2:4])),
        cue_different_words=int(np.count_nonzero(aa[:,4:6]!=bb[:,4:6])))
    if n=="T3 close":
        for name,sl in (("MAIN",slice(2,4)),("CUE",slice(4,6))):
            i=np.flatnonzero(np.any(aa[:,sl]!=bb[:,sl],axis=1))
            row["command_to_"+name+"_samples"]=None if not len(i) else int(i[0])+v["origin"]-released
    summary[n]=row
    demo.append(x.copy());ctrl_demo.append(y.copy())
for name,data in (("VOL-gesture",demo),("VOL-control",ctrl_demo)):
    with wave.open(str(out/(name+".wav")),"wb") as w:
        w.setparams((2,2,44100,0,"NONE","not compressed"))
        w.writeframes(np.concatenate(data).astype("<i2").tobytes())
(out/"measured.json").write_text(json.dumps(summary,indent=2)+"\n")
print(json.dumps(summary))
