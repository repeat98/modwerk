"""Measure four (optionally six) fresh boots against native pre-FX markers."""
import hashlib
import json
from pathlib import Path
import re
import sys
import numpy as np
from scipy.io import wavfile

root = Path(sys.argv[1])
audio = {}
slots = {}
rows = {}
def single(pattern,text):
    match = re.findall(pattern,text)
    assert len(match)==1, pattern
    return int(match[0])

for name in sys.argv[2:]:
    log = (root/f"{name}.log").read_text()
    assert "main level : sys command 4 posted with 64" in log
    assert "4600 since transport start (target 4600), run ended REACHED" in log
    wav = root/f"{name}_core0.wav"
    rate, pcm = wavfile.read(wav)
    assert rate==44100 and pcm.shape[1]==8
    v = pcm[:,2:4] >> 8
    assert np.all(np.any(v!=0,axis=0)), "silent control or variant"
    track = {int(k):int(t) for k,t in re.findall(r"^PERL track (\d+) tx (\d+) word \d+$",log,re.M)}
    assert set(track)==set(range(1,9))
    markers = {}
    for block in (0,100,1200,4400,4599):
        prefix=root/f"{name}-{block}"
        markers[block]=[int.from_bytes(prefix.with_suffix(".clock").read_bytes(),"big"),
                        list(prefix.with_suffix(".head").read_bytes())]
    assert all(len(head)==8 for _,head in markers.values())
    audio[name]=v
    slots[name]=pcm >> 8
    rows[name]=dict(frames=len(v), first_nonzero=int(np.flatnonzero(v.any(axis=1))[0]),
                    sha256=hashlib.sha256(wav.read_bytes()).hexdigest(),
                    before=single(r"PERL before tx (\d+)",log), after=single(r"PERL after tx (\d+)",log),
                    track=track, samples_playheads=markers)
for family in ("stock","bypass","late"):
    if family+"1" in rows:
        assert rows[family+"1"]==rows[family+"2"],family
def compare(name):
    x,y=audio["stock1"],audio[name]
    a,b=rows["stock1"]["track"][1],rows[name]["track"][1]
    n=min(len(x)-a,len(y)-b)
    residual=x[a:a+n]-y[b:b+n]
    k=min(len(x),len(y))
    slot_diff = slots["stock1"][:k] != slots[name][:k]
    return dict(raw_slot_mismatches=slot_diff.sum(axis=0).tolist(),
                first_raw_slot_difference=[int(np.flatnonzero(z)[0]) if z.any() else None for z in slot_diff.T],
                marker="T1 first nonzero pre-FX block observed on core A ESAI timeline",
                unequal_same_index=int(np.count_nonzero(x[:k]!=y[:k])),frames_from_marker=n,
                unequal_by_channel=np.count_nonzero(residual,axis=0).tolist(),
                peak_by_channel=np.abs(residual).max(axis=0).tolist(),
                unpaired_tail=[len(x)-a-n,len(y)-b-n])
print(json.dumps(dict(runs=rows, comparisons={n:compare(n) for n in rows if n in ("bypass1","late1")}),indent=2))
