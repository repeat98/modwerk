"""Render the assembled effect against a synthetic base stream, without firmware."""
from pathlib import Path
import subprocess
import sys
import random

HERE=Path(__file__).resolve().parent
sys.path[:0]=[str(HERE),str(next(d/'sdk/octatrack/tools' for d in HERE.parents if (d/'sdk/octatrack/tools/dsp_gate.py').exists()))]
import dsp_gate as G
import voice as v

TABLE=[(G.P,0x3000,v.TABLE)]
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
        gate.finish()

def seed_hash(s,i):
    v=s<<16|i<<8
    h=(v*0x6b2a4d>>23)^v
    return (((h-(1<<24) if h>>23 else h)*0x3f1c7b>>23)^(h>>9))&0xffffff

if __name__=="__main__":
    check()
