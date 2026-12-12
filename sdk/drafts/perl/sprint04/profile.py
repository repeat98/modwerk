"""Measure instructions and interpreter cycles for the exact generated VOL owner."""
import sys
import subprocess
import tempfile
from pathlib import Path
from vol_owner import source

repo=Path(sys.argv[1]).resolve()
sys.path[:0]=[str(repo/"sdk/tests"),str(repo/"sdk/machines/octatrack/elekloader")]
import test_resident_engines as t
import dsp_packages
with tempfile.TemporaryDirectory() as work:
    root=Path(work)
    cpp=(repo/"sdk/tests/resident_engines_native.cpp").read_text()
    needle="while(n<limit && (pc=dsp.getPC().toWord())!=stop && pc>=low)"
    assert cpp.count(needle)==1
    cpp=cpp.replace(needle,"dsp.setHostStepped(true); auto instructions=dsp.getInstructionCounter(); uint64_t cycles=0; "+needle)
    body="{ dsp.execInterpreter(); ++n; }"
    assert cpp.count(body)==1
    cpp=cpp.replace(body,"{ cycles+=dsp.calcOpcodeCycles(pc); dsp.execInterpreter(); if(dsp.regs().sr.var & 0x8000) dsp.doLoopEnd(); ++n; }")
    cpp=cpp.replace('std::cout<<"S "<<n<<','std::cout<<"S "<<(dsp.getInstructionCounter()-instructions)<<" "<<cycles<<')
    (root/"counter.cpp").write_text(cpp)
    subprocess.run(["c++","-std=c++17","-O2","-DDSP56300_DEBUGGER=0","-DASMJIT_STATIC",
        "-I"+str(t.EMU/"source"),"-I"+str(t.EMU/"source/asmjit/src"),root/"counter.cpp",
        *t.LIBS,*([t.VTUNE] if t.VTUNE.is_file() else []),"-lpthread","-ldl","-o",root/"runner"],check=True)
    entry,tap,box,end=0x1800,0x1700,0x1600,0x1800+358
    program,_=source(repo,entry,tap,box,end)
    words,_=dsp_packages.assemble(program,entry,work)
    assert len(words)==end-entry
    dry,_=dsp_packages.assemble("        move x:>$208,r6\n        rts",tap,work)
    lines=[]
    for base,data in [(entry,words),(tap,dry)]:
        lines.extend(f"P {base+i} {v}" for i,v in enumerate(data))
    def call(pc):
        lines.extend(["RAMP x 0 32 2097152",f"GO {pc} 10000 0","DUMP x 0 32"])
    def command(seq,opening):
        for i,v in enumerate([0,opening,64,0x800000//64,0,seq]):lines.append(f"P {box+i} {v}")
    call(tap);call(entry);command(1,0);call(entry);call(entry)
    command(2,1)
    for i in range(5):call(entry)
    script=root/"inputs";script.write_text("\n".join(lines))
    rows=subprocess.check_output([root/"runner",script],text=True).splitlines()
    runs=[list(map(int,l.split()[1:])) for l in rows if l.startswith("S ")]
    dumps=[list(map(int,l.split()[3:])) for l in rows if l.startswith("D ")]
    assert all(r[2]==1 for r in runs)
    gain=[0x800000]*32
    gain += [0x800000-(i+1)*131072 for i in range(32)]
    gain += [0x400000+(i+1)*65536 for i in range(64)]
    gain += [0x800000]*16
    expected=[(2097152+i)*gain[16*b+i//2]>>23 for b in range(len(dumps)) for i in range(32)]
    flat=sum(dumps,[])
    bad=next((i for i,(a,b) in enumerate(zip(flat,expected)) if a!=b),None)
    print("instructions, modeled cycles",[(r[0],r[1]) for r in runs])
    assert bad is None,(bad,flat[bad],expected[bad])
    print("PASS_DSP: same-value dry, close, halfway reversal, exact full reopening.")
