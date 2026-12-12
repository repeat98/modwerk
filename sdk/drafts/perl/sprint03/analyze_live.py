"""Validate each processed stereo word against its own pre-FX input and stock."""
import json
from pathlib import Path
import sys
import numpy as np
from scipy.io import wavfile

root,dest=map(Path,sys.argv[1:])
def tracks(name):
    rows=np.fromfile(root/(name+".pairs"),dtype="<u4").reshape(-1,36)
    assert set(rows[:,1])==set(range(8))
    result={}
    for track in range(8):
        r=rows[rows[:,1]==track]
        assert np.all(r[:,0]==int(track<4))
        if r[0,2]==1:
            r=r[1:]
        if r[-1,2]==0:
            r=r[:-1]
        assert len(r)>0 and np.all(r[::2,2]==0) and np.all(r[1::2,2]==1)
        def pcm(part):
            signed=part[:,4:].astype(np.int32)
            return ((signed^0x800000)-0x800000).reshape(-1,2)
        result[track]=(pcm(r[::2]),pcm(r[1::2]),int(r[0,3]))
    return result

stock=tracks("stock")
active=tracks("active")
report={}
for track,(pre,post,marker) in active.items():
    ref,flat,ref_marker=stock[track]
    assert np.array_equal(ref,flat) and np.all(np.any(ref!=0,axis=0))
    n=min(len(ref),len(pre))
    ix=np.arange(1,len(pre)+1,dtype=np.int64)
    phase=np.minimum(ix,44100)*8388608//44100
    gain=8388608-phase if track==2 else phase if track==4 else np.full(len(ix),8388608)
    expected=pre.astype(np.int64)*gain[:,None]>>23
    report[track+1]=dict(frames=len(pre),stock_frames=len(ref),first_tx=marker,stock_first_tx=ref_marker,
        mismatched_source_words=int(np.count_nonzero(ref[:n]!=pre[:n])),
        mismatched_gain_words=int(np.count_nonzero(post!=expected)),post_endpoint_peak=int(np.abs(post[44100:]).max()),
        unpaired_frames=abs(len(ref)-len(pre)))
    assert len(pre)==len(ref) and np.array_equal(pre,ref)
    if track in (2,4):
        assert len(pre)>44100 and np.any(pre[44100:])
        assert np.any(post[:44100] != pre[:44100])
        assert np.all(post[44099:]==0) if track==2 else np.array_equal(post[44099:],pre[44099:])
for name in ("active","stock"):
    log=(root/(name+".log")).read_text()
    assert "main level : sys command 4 posted with 64" in log and "run ended REACHED" in log
    if name=="active": assert log.count("PERL native ramp core ")==2
for block in (0,100,1200,4400,4599):
    for key in ("head","clock"):
        assert (root/f"active-{block}.{key}").read_bytes()==(root/f"stock-{block}.{key}").read_bytes()
rate,wet=wavfile.read(root/"active_core0.wav")
sr,dry=wavfile.read(root/"stock_core0.wav")
assert rate==sr==44100 and np.any(dry[:,2:4]) and np.any(wet[:,2:4])
# Both excerpts use the absolute stock timeline and the same gain.
start=int(np.flatnonzero(dry[:,2:4].any(axis=1))[0])
length=min(len(wet),len(dry))-start
for name,data in (("VOL-native",wet),("stock",dry)):
    wavfile.write(dest/(name+".wav"),44100,(data[start:start+length,2:4]>>16).astype(np.int16))
print(json.dumps(report,indent=2))
assert all(not row["mismatched_gain_words"] for row in report.values())
