"""Profile Dub Johnson's assembly with synthetic stream input and both DSPs."""
import math,sys,random
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from verify import *

def moving(n,seed):
    r=random.Random(seed)
    rows={}
    for i in range(n):
        k=[127-abs(((i+19*j)%255)-127) for j in range(12)]
        if i%37==0:k=[r.randrange(128) for _ in range(12)]
        k[2]%=5; k[6]%=3; k[11]%=64
        rows[i]=tuple(k)
    return rows
def stems(n):
    r=random.Random(44)
    q=2**23-1
    waves=[lambda i:r.uniform(-1,1)*math.exp(-(i%11025)/1500),lambda i: (-1)**(i//110),
        lambda i:math.sin(2*math.pi*20*1000**(i/n)*i/44100),lambda i:r.uniform(-1,1),
        lambda i:1 if i%4410==0 else 0,lambda i:(-1)**(i//8820),lambda i:0,
        lambda i:0.3*sum(math.sin(2*math.pi*f*i/44100) for f in (220,277,330))]
    return [[round(q*fn(i)) for i in range(n)]+[0]*n for fn in waves]
with G.workdir("dj-perf-") as w:
    asm=G.assemble(HERE/'engine.asm',Path(w),replace={'$fab1e0':'$3000'})
    ins=G.listing(asm)
    begin=max(a for a,l in ins.items() if l.mnemonic.lower()=="do" and a<asm.syms['djlp'])+2
    print('static, loop words:',asm.syms['djlp']-begin,'skipped odd:',asm.syms['djmx']-asm.syms['djhw'],'odd branch body:',asm.syms['djhw']-begin-7,flush=True)
    s=G.noise(4096*16,.7,5)
    cases={'defaults':dict(knobs=v.DEFAULTS),'moving':dict(rows=moving(4096,4))}
    for mode in range(3):
        k=list(v.DEAR);k[6]=mode
        cases['dearest '+str(mode)]=dict(knobs=k)
    for tempo in (120,300):
        vals=stream(0,128,64)
        for j in range(5):vals[0x1002+j]=0xa50000|round((vals[0x1002+j]&65535)*120/tempo)
        img=asm.image(extra=TABLE,x=vals)
        for name,kw in cases.items():
            m=[G.run(asm,[G.Instance(s,s,**kw)],split=i or None,image=img).meter for i in range(16)]
            print(tempo,name,'unsplit',m[0],'worst',max(m),'split',m.index(max(m)),flush=True)
    n=2*44100
    xs=[G.Instance(s,s,rows=moving(2*n//16,11+k),split=split,core=k//4) for k,(s,split) in enumerate(zip(stems(n),(1,3,7,8,12,15,0,0)))]
    r=G.run(asm,xs,dirty=0x5a,guard='0x4000',extra=('-guard-shared',),image=asm.image(extra=TABLE,x=stream(15)),check=False)
    print('stress:',r.returncode,r.meters,r.clobbers,r.stray,r.per_instance,flush=True)
