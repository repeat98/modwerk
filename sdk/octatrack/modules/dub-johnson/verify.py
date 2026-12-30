"""Render the assembled effect against a synthetic base stream, without firmware."""
from pathlib import Path
import subprocess
import sys
import random
import math

HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE),str(next(d/'sdk/octatrack/tools' for d in HERE.parents if (d/'sdk/octatrack/tools/dsp_gate.py').exists()))]
import dsp_gate as G
import voice as v

TABLE=[(G.P,0x3000,v.TABLE)]
def check_map(tmp,gate):
    # Tap the existing gain before the filter and delay. One block per position,
    # using the input buffer to carry the stream's eight low halfwords.
    tap="djof:\n        move    x:(r7+$0a),a\n        move    a,x:(r0)\n        rts"
    asm=G.assemble(HERE/"engine.asm",tmp,replace={"$fab1e0":"$3000","djof:":tap})
    img=asm.image(extra=TABLE,x={0x207:0,**{0x7fb1+4*k:0x80 for k in range(16)}})
    rows,buf,queries={},[],[]
    for mode in range(3):
        for length in range(1,65):
            for d,s in [(32,80),(0,0),(127,127),(97,71),(23,33),(3,123),(58,112),(63,4)]:
                rows[len(queries)]=[s,d,0,0,64,127,mode,0,127,0,0,length-1]
                for i in range(length):
                    queries.append(f"{mode} {length} {i} {s} {d}\n")
                    fill=((i+1)*32768+length-1)//length
                    buf.extend([i,128,11025,14700,22050,33075,44100,fill]+[0]*24)
    hits=subprocess.check_output([tmp/"grid","--hits"],input="".join(queries).encode())
    inst=G.Instance(buf[::2],buf[1::2],knobs=rows[0],rows=rows)
    gains=G.run(asm,[inst],image=img).outputs[0][0][::16]
    gate("LCD matches DSP at all 49,920 positions",len(hits)==49920 and hits==bytes(map(bool,gains)))

def stream(i=0,phase=128,length=16):
    return {0x207:0,**{0x7fb1+4*k:0x1000 for k in range(16)},
            **{0x1000+j:0xa50000|u for j,u in enumerate([i,phase,11025,14700,22050,33075,44100,((i+1)*32768+length-1)//length])}}

def check():
    G.require_tools(HERE)
    gate=G.Gates("dub-johnson")
    with G.workdir("dub-test-") as tmp:
        tmp=Path(tmp)
        subprocess.run(["cc","-O2","-std=c11","-Wall","-Wextra",str(HERE/"host_test.c"),"-o",str(tmp/"grid")],check=True)
        subprocess.run([str(tmp/"grid")],check=True)
        asm=G.assemble(HERE/"engine.asm",tmp,replace={"$fab1e0":"$3000"})
        bad=G.trap_problems(asm)
        gate("Instructions and multiplier forms",not bad,str(bad[:4]))
        def test(inst,x=None,**kw):
            return G.run(asm,[inst],image=asm.image(extra=TABLE,x=x if x is not None else stream()),**kw)
        raw=[80,127,0,0,64,127,0,0,127,0,0,0]
        n=48000
        sig=[0]*n
        sig[32:68]=[1234567]*36
        inst=G.Instance(sig,sig,knobs=raw)
        seed=gate.two_seeds("No stale samples after allocation",asm,[inst],extra=TABLE,x=stream())
        wet=seed.outputs[0]
        gate("Dry excluded, mono tap on time",wet[0]==wet[1] and not any(wet[0][:5544]) and max(wet[0][5544:5568])>200000)
        gate("Zero feedback dies away",max(map(abs,wet[0][-2048:]))<=32,str(max(map(abs,wet[0][-2048:]))))
        first=[1800000]+[0]*5759
        edge=G.Instance(first,first,knobs=raw)
        gate("The first recorded impulse reaches the delay even mid-block",
             all(any(test(edge,split=s).outputs[0][0][5512:5536]) for s in (None,1,7,15)))
        burst=[round(2200000*math.sin(2*math.pi*i*440/44100)) for i in range(12000)]
        longer=raw.copy();longer[2]=4
        def transition(start,rows):
            return test(G.Instance(burst,burst,knobs=start,rows=rows)).outputs[0][0]
        ref=transition(raw,{})
        jumped=transition(raw,{550:longer})
        gate("TIME preserves the outgoing repeat into an unfilled region",
             sum(map(abs,jumped[8800:8928]))>.75*sum(map(abs,ref[8800:8928])))
        dry=raw.copy();dry[5]=0
        held=[2600000]*3600
        ramp=test(G.Instance(held,held,knobs=dry,rows={48:raw,128:dry})).outputs[0][0]
        gate("MIX ramps and returns to exact bypass",ramp[-1]==held[-1] and
             max(abs(a-b) for a,b in zip(ramp,ramp[1:]))<45000)
        gate.same("Tail kill returns the dry input",test(inst,stream(65)).outputs[0],(sig,sig))
        for pos in (1,5,8,15):
            split=test(inst,split=pos)
            gate.same("Split "+str(pos),split.outputs[0],wet)
        for t,target in enumerate([5512,7350,11025,16537,22050]):
            k=raw.copy();k[2]=t
            l=test(G.Instance(sig,sig,knobs=k)).outputs[0][0]
            p=next((i for i,x in enumerate(l) if x),-1)
            gate("TIME "+v.LABELS[2][t],target+30<=p<=target+48,str(p))
        for name,x in [('No stream',{}),('FX1',{**stream(),G.ALLOC_AT:0x2000})]:
            gate.same(name,test(inst,x=x).outputs[0],(sig,sig))
        noises=[G.noise(n,0.65,i+4) for i in range(2)]
        k=list(v.DEAR);k[5]=0
        gate.same("MIX zero is stereo dry",test(G.Instance(*noises,knobs=k)).outputs[0],noises)
        k=raw.copy();k[1]=0
        gate("No new throws at zero density",not any(test(G.Instance(sig,sig,knobs=k)).outputs[0][0]))
        gate("No input on stopped transport",not any(test(inst,stream(64)).outputs[0][0]))
        gate("No sound from silence",not any(test(G.Instance([0]*n,knobs=v.DEAR)).outputs[0][0]))
        k=raw.copy();k[1]=32;k[6]=1
        tiny=G.Instance(sig[:6400],sig[:6400],knobs=k)
        found=[i+1 for i in range(16) if any(test(tiny,stream(i)).outputs[0][0])]
        gate("Seed 80 matches FX2 map",found==[1,2,11],str(found))
        k[6]=2
        found=[i+1 for i in range(23) if any(test(tiny,stream(i,length=23)).outputs[0][0])]
        gate("FILL follows 23 steps",found==[i+1 for i in range(23) if (seed_hash(80,i)&127)<(64*(i+1)//23)],str(found))
        rand=random.Random(44)
        rows={}
        for i in range(0,n//16,9):
            k=[rand.randrange(128) for _ in range(12)]
            k[1]=127;k[2]=rand.randrange(5);k[6]=rand.randrange(3)
            rows[i]=tuple(k)
        both=[G.Instance(*noises,knobs=v.DEAR,rows=rows,core=j) for j in (0,1)]
        m=0
        for split in [None,1,5,8,15]:
            r=G.run(asm,both,image=asm.image(extra=TABLE,x=stream(15)),split=split,guard=True)
            m=max(m,r.meter)
            gate.same("Both cores with moving controls, split "+str(split),*r.outputs)
            print("Executed instructions per sample",r.meters)
        gate("Peak below Spring target",0<m<314,str(m))
        check_map(tmp,gate)
        gate.finish()

def seed_hash(s,i):
    v=s<<16|i<<8
    h=(v*0x6b2a4d>>23)^v
    return (((h-(1<<24) if h>>23 else h)*0x3f1c7b>>23)^(h>>9))&0xffffff

if __name__=="__main__":
    check()
