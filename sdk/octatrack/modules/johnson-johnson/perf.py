"""Profile every trig split on both cores with a synthetic step stream."""
import math
import random
from pathlib import Path
from verify import G, TABLE, assemble, knobs, moving, stream, v


def stress(n):
    rand = random.Random(44)
    waves = [lambda i: rand.uniform(-1,1)*math.exp(-(i%11025)/1500),
             lambda i: (-1)**(i//110),
             lambda i: math.sin(2*math.pi*20*1000**(i/n)*i/44100),
             lambda i: rand.uniform(-1,1), lambda i: int(i%4410==0),
             lambda i: (-1)**(i//8820), lambda i: 0,
             lambda i: .3*sum(math.sin(2*math.pi*f*i/44100) for f in (220,277,330))]
    instances = []
    for k,fn in enumerate(waves):
        sig = [round((2**23-1)*fn(i)) for i in range(n)]+[0]*n
        instances.append(G.Instance(sig, rows=moving(len(sig)//16,11+k),
                                    split=(1,3,7,8,12,15,0,0)[k],core=k//4))
    return instances


def main():
    with G.workdir('jj-perf-') as tmp:
        asm = assemble(Path(tmp))
        ins = G.listing(asm)
        # Every word of the sample loop, mutually exclusive arms included, its inner loops
        # taken their full count, and the sine that SHFT and FM call.
        loops = [(a,l.operands.split(',')) for a,l in ins.items() if l.mnemonic.lower()=='do' and a>=asm.syms['jjfx']]
        start = next(a for a,(n,_) in loops if n=='n7')+2
        words = asm.syms['jjfl']-start+max(ins)+1-asm.syms['jjsc']
        words += sum((int(n[1:])-1)*(int(end.lstrip('>$'),16)-a-2) for a,(n,end) in loops if n!='n7')
        print('Loop words',words,flush=True)
        s = G.noise(16384,.7,19)
        cases = {'defaults':dict(knobs=v.DEFAULTS),'moving':dict(rows=moving(1024,11))}
        for mode in range(3):
            cases['high '+str(mode)] = dict(knobs=knobs(DENS=127,MODE=mode,VOIC=6,VARY=127,MIX=127,ENV=41))
        for bank in range(1,5):
            cases['TYPE '+str(bank)]=dict(knobs=knobs(TYPE=bank,VOIC=6,DENS=127,MODE=0,MIX=127,VARY=127,ENV=51))
        # Step 4 at seed 11 chooses SHFT in DICE. Exercise the longer
        # quiet path, including the 4,096-sample history reset.
        for bank in (2,4):
            cases['silent '+str(bank)]=dict(knobs=knobs(TYPE=bank,VOIC=6,DENS=127,MODE=0,MIX=127,VARY=127,ENV=51))
        for name,kw in cases.items():
            silent = name.startswith('silent')
            img = asm.image(extra=TABLE,x=stream(3 if silent else 2))
            pair = [G.Instance([0]*len(s) if silent else s,core=j,**kw) for j in (0,1)]
            meters = [G.run(asm,pair,image=img,split=i or None).meter for i in range(16)]
            print(name,'unsplit',meters[0],'peak',max(meters),'split',meters.index(max(meters)),flush=True)
        demo = G.run(asm,stress(88200),dirty=0x5a,guard='0x4000',extra=('-guard-shared',),image=img)
        print('Stress',demo.meters,'clobbers',demo.clobbers,'stray',demo.stray)
        assert not any(demo.clobbers) and not any(demo.stray)


if __name__ == '__main__':
    main()
