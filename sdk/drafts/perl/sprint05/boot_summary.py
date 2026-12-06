"""Cross-check early hybrid diagnostics against the qualified interpreter."""
from pathlib import Path
import json
import sys
import hashlib

root, out = map(Path, sys.argv[1:])
report={}
for case, block in (('base',0x40ad5764),('guard',0x40ad5808)):
    lines=(root/'hash'/(case+'.log')).read_text().splitlines()
    def event(tag):
        hits=[r.split() for r in lines if r.startswith(tag+' ')]
        assert len(hits)==1
        return hits[0]
    def fields(parts):
        return dict(x.split('=') for x in parts)
    h=fields(event('HASH')[1:])
    tx=event('HOST'); m=fields(tx[5:])
    ex=event('EXIT')
    pc={int(a,16):int(n) for l in lines if l.startswith('PC ') for _,a,n in [l.split()]}
    observed=root/('qualified-'+case)
    meta=json.loads((observed/'events.json').read_text())
    qualified=int(meta['ready']['exit_pc_watch'].split()[2].split(':')[0])
    assert qualified==int(ex[2])
    assert (observed/'control.wav').read_bytes()==(root/('main-'+case)/'control.wav').read_bytes()
    blocks=pc[block]
    assert blocks==(int(h['length'])+9+63)//64
    report[case]=dict(sha_length=int(h['length']),hash_input=h['input'],hash_caller=h['caller'],
        sha_blocks=blocks,sha_block_instructions=sum(v for k,v in pc.items() if block<=k<block+0x2e4),
        unpack_instructions=sum(v for k,v in pc.items() if 0x4010ff7a<=k<0x40110048),
        cf_at_hash=int(h['count']),cf_at_send=int(m['cfcount']),sender=m['sender'],port=m['port'],
        word=tx[4],send_tick=int(tx[1]),dsp_exit_tick=int(ex[1]),qualified_exit_executed=qualified)
(out/'boot.json').write_text(json.dumps(report,indent=2)+'\n')
