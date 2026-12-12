"""Join per-bank retirement, IRQ and DMA timestamps on the DSP A clock."""
import csv
import hashlib
import json
from pathlib import Path
import sys

root, out = map(Path, sys.argv[1:])
manifest = json.loads((out / 'timing.json').read_text())
rows = []
for run, name in [('stock','stock1'), ('bypass100','late1')]:
    folder = root / ('all-' + name)
    wav = folder / (name + '_core0.wav')
    assert hashlib.sha256(wav.read_bytes()).hexdigest() == manifest['legacy'][run]['sha256']
    events = {}
    for line in (folder / (name + '.log')).read_text().splitlines():
        p = line.split()
        if not p:
            continue
        if p[0] == 'EDGE':
            events = dict(edge=int(p[1]), idle=int(p[2].split('=')[1]))
        elif p[0] == 'CF' and p[3:5] == ['ack','41']:
            events['ack'] = int(p[1])
        elif p[0] == 'TAG' and p[3:5] == ['18','IRQ']:
            events['command'] = int(p[2])
        elif p[0] == 'WRITE' and p[4] in ('274','303'):
            key = 'clear' if p[4]=='274' else 'publish'
            events[key] = int(p[3])
            events[key+'_value'] = int(p[7],16)
        elif p[0] == 'FETCH':
            frame, addr, value, end, tx, serial, tick, tx_tick = map(int,p[1:])
            assert events['edge'] <= events['ack'] <= events['command'] <= events['clear'] < events['publish']
            assert events['clear'] < tick and events['clear_value']==0
            assert value==tx==(events['publish_value'] if events['publish']<=tick else 0)
            assert end == events['publish_value']
            rows.append(dict(run=run, frame=frame, address=addr, **events, fetch=tick, tx_tick=tx_tick, value=value))
assert len(rows)==112
with (out/'causality.csv').open('w',newline='') as f:
    writer=csv.DictWriter(f, fieldnames=rows[0]); writer.writeheader(); writer.writerows(rows)
for x,y in zip(rows[:56],rows[56:]):
    assert all(x[k]==y[k] for k in ('frame','address','fetch','tx_tick','publish_value'))
    assert (x['publish']<x['fetch']) != (y['publish']<y['fetch'])
def extent(a):
    return [min(a),max(a)]
print('stock before fetch',sum(r['publish']<r['fetch'] for r in rows[:56]))
print('edges in idle',sum(r['idle'] for r in rows))
for key in ('edge','ack','command','publish'):
    print(key,'bypass minus stock',extent([y[key]-x[key] for x,y in zip(rows[:56],rows[56:])]))
print('clear to publish',extent([r['publish']-r['clear'] for r in rows]))
