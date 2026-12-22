"""Render the actual DSP and exercise the ColdFire sequencer with synthetic inputs."""
from pathlib import Path
import math
import random
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(next(d/'sdk/octatrack/tools' for d in HERE.parents
                                    if (d/'sdk/octatrack/tools/dsp_gate.py').exists()))]
import dsp_gate as G
import voice as v

TABLE = [(G.P, 0x3000, v.TABLE)]


def knobs(**kw):
    d = dict(zip(v.KNOBS, v.DEFAULTS))
    assert kw.keys() <= d.keys()
    return tuple((d | kw).values())


def stream(i=2, phase=16384, length=16, base=0x1000):
    return {0x207: 0, **{0x7fb1+4*k: base for k in range(16)},
            base: 0xa50000|i, base+1: 0xa50000|phase,
            base+2: 0xa50000|(((i+1)*32768+length-1)//length)}


def assemble(tmp, **edits):
    return G.assemble(HERE/'engine.asm', tmp, replace={'$fab1e0':'$3000', **edits})


def check_map(tmp, gate):
    # Instrument the gain decision only. dsp_host loads the three stream
    # halfwords into the first three input words once per 16-sample block.
    tap = 'jjof:\n        move    x:(r7+$0a),a\n        move    a,x:(r0)\n        rts'
    asm = assemble(tmp, **{'jjof:':tap})
    image = asm.image(extra=TABLE, x={0x207:0, **{0x7fb1+4*k:0x80 for k in range(16)}})
    rows, buf, queries = {}, [], []
    for mode in range(3):
        for length in range(1,65):
            for d,s in [(44,11),(0,0),(127,127),(97,71),(23,33),(3,123),(58,112),(63,4)]:
                rows[len(queries)] = knobs(SEED=s, DENS=d, MODE=mode, STPS=length-1)
                for i in range(length):
                    queries.append(f"{mode} {length} {i} {s} {d}\n")
                    fill = ((i+1)*32768+length-1)//length
                    buf.extend([i,128,fill]+[0]*29)
    hits = subprocess.check_output([tmp/'grid','--hits'],input=''.join(queries).encode())
    inst = G.Instance(buf[::2],buf[1::2],knobs=rows[0],rows=rows)
    gains = G.run(asm,[inst],image=image).outputs[0][0][::16]
    gate("LCD matches DSP at all 49,920 positions",len(hits)==49920 and hits==bytes(map(bool,gains)))


def moving(n,seed):
    r = random.Random(seed)
    rows = {}
    for i in range(n):
        k = [127-abs(((i+19*j)%255)-127) for j in range(12)]
        if i%37==0:
            k = [r.randrange(128) for _ in range(12)]
        k[2] %= 7
        k[6] %= 3
        k[8] = (i//11)%5 if i%37 else r.randrange(5)
        k[11] %= 64
        rows[i] = tuple(k)
    return rows


def check():
    G.require_tools(HERE)
    gate = G.Gates('johnson-johnson')
    with G.workdir('jj-test-') as tmp:
        tmp = Path(tmp)
        subprocess.run(['cc','-O2','-Wall','-Wextra','-std=c11',str(HERE/'host_test.c'),'-o',str(tmp/'grid')],check=True)
        subprocess.run([str(tmp/'grid')],check=True)
        asm = assemble(tmp)
        bad = G.trap_problems(asm)
        gate('Instruction forms and signed products',not bad,str(bad[:4]))
        gate('State inside the declared 32 words',max(G.state_offsets(asm.source.read_text()))==31)

        def render(inst, x=None, **kw):
            image = asm.image(extra=TABLE,x=stream() if x is None else x)
            return G.run(asm,[inst],image=image,**kw).outputs[0]

        sig = G.noise(8192,.37,11)
        right = G.noise(len(sig),.32,12)
        def trial(k=v.DEFAULTS, x=None, **kw):
            return render(G.Instance(sig,right,knobs=k),x,**kw)

        inp = (sig,right)
        inst = G.Instance(sig,right,knobs=v.DEFAULTS)
        seed = gate.two_seeds('Garbage in state cannot affect sound',asm,[inst],extra=TABLE,x=stream())
        wet = seed.outputs[0]
        gate('Selected step speaks',wet!=inp)
        for k,x,name in [(knobs(MIX=0),stream(),'MIX 0'),(knobs(DENS=0),stream(),'DENS 0'),
                         (knobs(),{},'No lane'),(knobs(),stream(64),'STOP'),
                         (knobs(GATE=63),stream(2,16384),'Gate at half a step')]:
            gate.same(name+' is stereo dry',trial(k,x),inp)
        gate('GATE opens until the requested edge',trial(knobs(GATE=63),stream(2,16383))!=inp)
        found = [i+1 for i in range(16) if trial(x=stream(i))!=inp]
        gate('The original demo rhythm',found==[3,4,5,9,11,14,16],str(found))
        voices = [trial(knobs(VOIC=i)) for i in range(7)]
        gate('Seven distinct voices',len({tuple(l) for l,_ in voices})==7)
        gibberish = knobs(VOIC=6,DENS=127,MODE=0)
        words = [trial(gibberish,stream(i,length=64))[0] for i in range(64)]
        gate('GIBR draws from twenty gestures',len({tuple(w) for w in words})>=12,str(len({tuple(w) for w in words})))
        for control,value in dict(SEED=0,DENS=0,VOIC=2,MOVE=0,MTH=15,MIX=0,MODE=2,TYPE=1,ENV=32,GATE=10).items():
            gate(control+' reaches the engine',trial(knobs(**{control:value}))!=wet)
        gate('VARY changes GIBR',trial(knobs(VOIC=6,VARY=127))!=voices[6])
        # Check every engine
        # on the same step, including the program and sweep parameters.
        banks = [trial(knobs(TYPE=k),stream(2,8192)) for k in range(4)]
        gate('Four distinct engines',len({tuple(l) for l,_ in banks})==4)
        # Loud, centred input must not acquire a DC bias at the signed rails.
        square = [round((.9 if i%256<128 else -.9)*8388607) for i in range(16384)]
        for program, bits in enumerate(v.BITS):
            row = knobs(TYPE=1,VOIC=program,MOVE=0,MIX=127)
            samples = render(G.Instance(square,knobs=row))[0][-8192:]
            mean = sum(samples)/len(samples)
            gate(f'{bits}-bit DECI balanced at high input',
                 abs(mean)<2 and min(samples)<-3000000 and max(samples)>3000000,
                 f'mean {mean:.3f} counts')
        for k in range(5):
            fixed=knobs(TYPE=k)
            gate.same('Dry rest '+str(k),trial(fixed,stream(0)),inp)
            gate.same('Dry mix '+str(k),trial(knobs(TYPE=k,MIX=0)),inp)
            gate.same('No lane '+str(k),trial(fixed,{}),inp)
            gate.same('No input '+str(k),render(G.Instance([0]*8192,knobs=fixed)),([0]*8192,[0]*8192))
            if k<4:
                for pos in (1,7,15):
                    gate.same('Engine split '+str((k,pos)),trial(fixed,stream(2,8192),split=pos),banks[k])
        for k in (1,2,3):
            programs=[]
            for j in range(7):
                # Multiple phases distinguish hold curves and modulation settings.
                programs.append(tuple(tuple(trial(knobs(TYPE=k,VOIC=j),stream(2,phase))[0][:512])
                                      for phase in (3328,6528,9472,14144,18176,20864,25536,29696)))
            gate('Seven programs '+str(k),len(set(programs))==7,str(len(set(programs))))
        # Through 96, gaps pass unchanged. The last quarter lowers
        # only dry audio, down to exact silence at the endpoint.
        for m,gain in ((96,1),(97,31/32),(104,.75),(112,.5),(120,.25),(126,1/16),(127,0)):
            out = trial(knobs(MIX=m),stream(0))
            err = max(abs(a*gain-b) for src,dst in zip(inp,out) for a,b in zip(src,dst))
            gate('Dry gap at MIX '+str(m),err<1,str(err))
        for k in range(5):
            full = knobs(TYPE=k,MIX=127)
            gate.same('Hits only, rest '+str(k),trial(full,stream(0)),([0]*8192,[0]*8192))
            gate.same('Hits only, no lane '+str(k),trial(full,{}),inp)
            gate.same('Hits only, STOP '+str(k),trial(full,stream(64)),inp)
            gate.same('Hits only, closed gate '+str(k),trial(knobs(TYPE=k,MIX=127,GATE=63)),([0]*8192,[0]*8192))
            on = trial(full,stream(2,8192))
            gate('Hits only, no stereo dry '+str(k),on[0]==on[1])
            sweep = render(G.Instance(sig,right,knobs=full,rows={0:full,192:knobs(TYPE=k,MIX=96)}),stream(0))
            gate.same('Gaps return to stereo '+str(k),tuple(ch[-1024:] for ch in sweep),tuple(ch[-1024:] for ch in inp))
        # The envelope is relative to the gate, including short gates.
        # Test the gain before the common audio-rate smoothing.
        with G.workdir('jj-shape-') as envtmp:
            tap = 'jjof:\n        move    x:(r7+$0a),a\n        move    a,x:(r0)\n        rts'
            probe = assemble(Path(envtmp), **{'jjof:':tap})
            for g in (0,15,63,127):
                error = 0
                for env in (0,24,32,48,64,96,112,127):
                    row = knobs(MIX=127,ENV=env,GATE=g)
                    for i in range(8):
                        x = stream(2,i*(g+1)*32)
                        img = probe.image(extra=TABLE,x=x)
                        gain = G.run(probe,[G.Instance([0]*16,knobs=row)],image=img).outputs[0][0][0]
                        f = (i if env<64 else 8-i)/8
                        expected = max(0,1-4*((env-64)/64)**2*f)**2
                        error = max(error,abs(gain/(2**23-1)-expected))
                gate('Envelope at GATE '+str(g),error<.0002,str(error))
        # A shifter must suppress the opposite sideband. Measure the
        # requested Fourier bins after the quadrature filters have settled.
        tone = [round(0.5*(2**23)*math.sin(2*math.pi*880*i/44100)) for i in range(49008)]
        def strength(y,hz):
            step = 2*math.pi*hz/44100
            z = complex(math.cos(step),math.sin(step))
            acc = 0j
            for sample in y[-44100:]:
                acc = acc*z + sample
            return abs(acc)
        for i,hz in enumerate(v.SHIFTS):
            data = render(G.Instance(tone,knobs=knobs(TYPE=2,VOIC=i,MIX=127)))[0]
            wanted,other = strength(data,880+hz),strength(data,880-hz)
            gate('Signed frequency shift '+str(hz),wanted>1e9 and wanted>100*other)
        for i,hz in enumerate(v.CARRIERS):
            data = render(G.Instance(tone,knobs=knobs(TYPE=3,VOIC=i,MOVE=0,MIX=127)))[0]
            gate('FM carrier '+str(hz),strength(data,hz)>100*strength(data,hz+10))
        for k in (1,2,3):
            data = render(G.Instance(sig+[0]*8192,knobs=knobs(TYPE=k,MIX=127)))[0]
            gate('Silent tail '+str(k),max(map(abs,data[-1024:]))<8,str(max(map(abs,data[-1024:]))))

        # At full mix the old path slews below 1/256 after 11 blocks.
        # Each next path must start as if its state were freshly initialized.
        edge = 128
        restart = (edge+11)*16
        for old in range(4):
            start = knobs(TYPE=old,MIX=127)
            def switch(to):
                return render(G.Instance(sig,right,knobs=start,rows={0:start,edge:to}))
            closing = switch(knobs(TYPE=old,MIX=127,GATE=0))
            for new in range(4):
                if old==new:
                    continue
                target = knobs(TYPE=new,MIX=127)
                fresh = render(G.Instance(sig[restart:],right[restart:],knobs=target))
                expected = tuple(a[:restart]+b for a,b in zip(closing,fresh))
                gate.same('Fade and restart '+str((old,new)),switch(target),expected)
        # A fresh DICE hit must equal one real engine, repeatedly, and
        # the same rhythm must be available to all four.
        picks=[]
        for i in range(32):
            def hit_at(k):
                return trial(knobs(TYPE=k,MODE=0,DENS=127),stream(i,8192,32))
            expected=[hit_at(k) for k in range(4)]
            dice=hit_at(4)
            assert dice==hit_at(4) and dice in expected
            picks.append(expected.index(dice))
        gate('DICE visits every type',set(picks)==set(range(4)),str(picks))
        for pos in (1,5,8,15):
            gate.same('Trig split '+str(pos),trial(split=pos),wet)
        zeros = [0]*8192
        gate.same('Silent source',render(G.Instance(zeros,knobs=v.DEAR)),(zeros,zeros))
        fade = render(G.Instance(sig,right,knobs=v.DEFAULTS,rows={48:knobs(MIX=0)}))
        gate.same('Mix closes all the way',tuple(ch[-1024:] for ch in fade),tuple(ch[-1024:] for ch in inp))
        high = knobs(VOIC=5,ENV=64,MIX=127,MTH=0)
        tail = render(G.Instance(sig+zeros,knobs=high))[0]
        gate('Vowel dies away',max(map(abs,tail[-1024:]))<256,str(max(map(abs,tail[-1024:]))))
        gate.same('LFO fractions stay out of voice indexing',trial(pwords=[(0,2,0xffff)]),wet)
        n = len(sig)//16
        pairs = [G.Instance(sig,right,rows=moving(n,4),core=j) for j in (0,1)]
        peak = 0
        for split in (None,1,7,8,15):
            stress = G.run(asm,pairs,image=asm.image(extra=TABLE,x=stream()),guard=True,split=split)
            gate.same('Two cores with automation, split '+str(split),*stress.outputs)
            peak = max(peak,stress.meter)
        print('Automation peak',peak)
        gate('Below Spring comparison',0<peak<314,str(peak))
        check_map(tmp,gate)
        gate.finish()


if __name__ == '__main__':
    check()
