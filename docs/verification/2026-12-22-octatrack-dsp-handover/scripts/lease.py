# Lease tickets a second, frame time and registry slots with a machine on T5 (combined3 addresses). No save. Run from q-fmcx.
import os,re,sys
src=open('$SCRATCH/nosave.py').read()
out=os.path.expanduser('~/.cache/modwerk-local/ot/q-trials/lease.jsonl'); pkg,tag=sys.argv[1],sys.argv[2]
sys.argv=['x',out,'alone',pkg]; head,tail=src.split("    if mode=='alone':",1); fin=tail[tail.index('finally:'):]
body='''    M.place(4,M.rows[0]); used.add(5); send('PLAY w2500')
    L=lambda a:int.from_bytes(Q.mem(a,4),'big')
    for i in range(4):
        q=send('mem:0x40c7f1c2:4 mem:0x40f95bba:8 w1500 mem:0x40c7f1c2:4 mem:0x40f95bba:8 cpu'); h=[x for x in re.findall(r'^([0-9a-f]{8,16})$',q,re.M)]
        a,b,c,d=h[:4]; dn=int(d[:8],16)-int(b[:8],16); note(tag=TAG,tickets=int(c,16)-int(a,16),frames=dn,frame_us=round((int(d[8:],16)-int(b[8:],16))*256/dn/132,1),render=re.search(r'T5 ([0-9.]+)',q).group(1))
    print('seen',Q.mem(0x40c7edcc,1).hex())
    for i in range(6):
        s=Q.mem(0x40c7e980+180*i,180)
        if any(s): print('slot',i,'feature',s[0x4a:0x4e].hex(),'state',s[0xac:0xb4].hex())
    for i in range(8):
        s=Q.mem(0x40c7edd2+126*i,126); print('decided',i,'feature',s[16:20].hex(),'kind',s[122],'owned',s[124]) if any(s) else None
    send('STOP w800')
'''.replace('TAG',repr(tag))
exec(compile(head+body+fin,'lease','exec'))
