"""Summarize absolute-index timing measurements. No sample offsets are fitted."""
from pathlib import Path
import csv
import hashlib
import json
import sys
import wave
import numpy as np
from scipy.io import wavfile

root,out=map(Path,sys.argv[1:])
out.mkdir(exist_ok=True,parents=True)
def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()
def get_rows(file,prefix):
    return [l.split()[1:] for l in file.read_text(errors="replace").splitlines() if l.startswith(prefix+" ")]
positions=("frame","address","fetch","ram_end","tx","serial","fetch_tick","tx_tick")
cases={}
for label,folder,name in [('stock','write-stock1','stock1'),('bypass100','write-late1','late1'),('negative','negative','stock1')]:
    p=root/folder
    rows=[dict(zip(positions,map(int,r))) for r in get_rows(p/(name+'.log'),'FETCH')]
    assert len(rows)==56
    cases[label]=rows
with (out/'fetch.csv').open('w',newline='') as f:
    w=csv.DictWriter(f,fieldnames=('run',*positions));w.writeheader()
    for label,rows in cases.items():
        w.writerows(dict(run=label,**r) for r in rows)
for x,y,z in zip(*cases.values()):
    for key in ('frame','address','serial','fetch_tick','tx_tick'):
        assert x[key]==y[key]==z[key]
    assert x['fetch']==x['tx'] and y['fetch']==y['tx'] and x['tx']!=y['tx']
    assert z['fetch']==x['fetch'] and z['tx']==(x['fetch'] ^ int(x['address']==0x8000))
audio={}
for name,folder,file in [('stock','write-stock1','stock1'),('bypass100','write-late1','late1'),('negative','negative','stock1')]:
    p=root/folder/(file+'_core0.wav');rate,data=wavfile.read(p)
    assert rate==44100 and data.shape==(822415,8)
    if name=='stock': ref=data
    d=(ref!=data)
    audio[name]=dict(sha256=digest(p),words_changed=d.sum(axis=0).tolist())
    if name=='bypass100': assert np.array_equal(np.flatnonzero(d[:,0]),[r['frame'] for r in cases[name]])
    if name=='negative': assert set(np.unique(ref^data))=={0,256}
    assert not d[:,1:].any()
live={};buffers={}
for name in ('stock','base','guard'):
    p=root/('main-'+name);b=p/'control.wav';meta=json.loads((p/'events.json').read_text())
    with wave.open(str(b)) as f: samples=np.frombuffer(f.readframes(f.getnframes()),'<i2').reshape(-1,2)
    buffers[name]=samples
    assert np.abs(samples.astype('i4')).max(axis=0).min()>0
    assert all(meta['ready']['fx'][i]==0 for i in range(16))
    live[name]=dict(frames=len(samples),peak=np.abs(samples.astype('i4')).max(axis=0).tolist(),
        onset=int(np.flatnonzero(samples.any(axis=1))[0]),sha256=digest(b),markers=meta)
pairs={}
for left,right in [('stock','base'),('base','guard'),('stock','guard')]:
    a,b=buffers[left],buffers[right];n=min(len(a),len(b));different=a[:n]!=b[:n]
    pairs[left+'-'+right]=dict(common_frames=n,first_changed_frame=int(np.flatnonzero(different.any(axis=1))[0]),
        words_changed=different.sum(axis=0).tolist(),extra_frames=[len(a)-n,len(b)-n])
report=dict(legacy=audio,negative_flagged=sum(r['tx']!=r['fetch'] for r in cases['negative']),
            live=live,same_index=pairs)
(out/'timing.json').write_text(json.dumps(report,indent=2)+'\n')
