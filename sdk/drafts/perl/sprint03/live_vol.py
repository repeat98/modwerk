"""Run native SEC LINEAR in the full emulator. The fixture supplies the command."""
from pathlib import Path
import subprocess
import shutil
import sys
import os

repo, boot, main, card, out = map(lambda s:Path(s).resolve(),sys.argv[1:])
out.mkdir(exist_ok=False,parents=True)
s02=repo/"sdk/drafts/perl/sprint02"
sys.path.insert(0,str(repo/"sdk/machines/octatrack/elekloader"))
import dsp_packages
kernel=(s02.parent/"linear.asm").read_text()
regs="sr r0 r3 m0 m3 x1 y0 a1 a0 a2 b1 b0 b2".split()
state=0x10000
scratch=state+32
counts=set()
for tag,target,entry in (("A",4,0x4aa),("B",2,0x29f)):
    origin=0x10000
    ramp,_=dsp_packages.assemble(kernel,origin,out)
    stub_pc=origin+len(ramp)
    # The displaced instruction reloads the full A accumulator on exit.
    saved=[i for i in range(len(regs)) if regs[i] not in ("a1","a0","a2")]
    save=lambda i:f"move {regs[i]},x:>${scratch+i:x}"
    restore=lambda i:f"move x:>${scratch+i:x},{regs[i]}"
    ops=[save(0),"move x:>$420,a",f"cmp #>${target:x},a","bne vdone",
         *[save(i) for i in saved[1:]],"move #>$ffffff,x1","move x1,m0","move x1,m3",
         "move #0,r0",f"move #>${state:x},r3","vcall:","bsr >$123456",
         *[restore(i) for i in saved[1:]],"vdone:",restore(0),"move x:>$20a,a",f"jmp ${entry+2:x}"]
    text="\n".join(s if s.endswith(":") else "        "+s for s in ops)
    _,labels=dsp_packages.assemble(text,stub_pc,out)
    stub,_=dsp_packages.assemble(text.replace("$123456",f"${(origin-labels['vcall'])&0xffffff:x}"),stub_pc,out)
    jump,_=dsp_packages.assemble(f"        bra >${(stub_pc-entry)&0xffffff:x}",entry,out)
    for name,words in ((tag,ramp+stub),(tag+"-entry",jump)):
        (out/(name+".bin")).write_bytes(b"".join(w.to_bytes(3,"little") for w in words))
    counts.add(len(ramp+stub))
assert len(counts)==1
src=out/"tools/emu/ot_emu"
shutil.copytree(boot/"tools/emu/ot_emu",src)
for path in ("tools/harness","modules","vendor"):
    (out/path).symlink_to((boot/path).resolve())
p=src/"probe.h"
s=p.read_text()
needle='load("",body,105);'
assert s.count(needle)==1
# Initial words in emulator-private memory only. T3 fades out, T5 fades in.
s=s.replace(needle,f'load("",body,{counts.pop()});'+"""
                    bool opening = !i;
                    int sign = opening ? -1 : 1;
                    int words[] = { opening ? 0 : -8388608, sign*(8388608/44100),
                                    8388608%44100,44100,0,44100,sign };
                    for (unsigned j=0;j<45;j++)
                        if (c.mem->get(dsp56k::MemArea_X,0x10000+j)) std::abort();
                    for (unsigned j=0;j<7;j++)
                        c.mem->set(dsp56k::MemArea_X,0x10000+j,words[j]&0xffffff);
                    std::printf("PERL native ramp core %d tx %llu\\n",i,
                                (unsigned long long)m_cores[0]->txFrames.load());""")
p.write_text(s)
p=src/"dsp.cpp"
needle='#include "probe.h"'
s=p.read_text()
assert s.count(needle)==1
p.write_text(s.replace(needle,needle+"""
        if (perlLateReady && (pc == (i?0x29f:0x4aa) || pc == (i?0x2a1:0x4ac))) {
            static FILE *f = std::fopen(std::getenv("PERL_PAIRS"),"wb");
            if (!f) std::abort();
            const auto *x = c.mem->getMemAreaPtr(dsp56k::MemArea_X);
            uint32_t row[36] = {unsigned(i), x[0x420], unsigned(pc == (i?0x2a1:0x4ac)),
                                unsigned(m_cores[0]->txFrames.load())};
            for (unsigned j=0;j<32;j++) row[j+4]=x[j]&0xffffff;
            if (std::fwrite(row,sizeof(row),1,f)!=1) std::abort();
        }
"""))
build=out/"build"
subprocess.run(["cmake","-S",src,"-B",build,"-DOT_LTO=OFF",f"-DOT_VENDOR={(out/'vendor').resolve()}"],check=True)
subprocess.run(["cmake","--build",build,"--target","ot_emu","-j6"],check=True)
for name in ("stock","active"):
    disk=out/"card.img"
    shutil.copyfile(card,disk)
    env={k:v for k,v in os.environ.items() if not k.startswith("PERL_")}
    env["PERL_PAIRS"]=str(out/(name+".pairs"))
    if name=="active":
        env.update(PERL_NATIVE=str(out),PERL_LATE="1")
    prefix=out/name
    cmd=[build/"ot_emu","--image",main,"--mkii","--card",disk,"--mount","--set","PERL","--project","SIGNAL",
         "--dsp","--frame","--sequencer","--frames","4600","--internal-clock","--main-level","64","--audio-out",prefix]
    for block in (0,100,1200,4400,4599):
        for addr,size,key in (("46104cf8",4,"clock"),("800064e0",8,"head")):
            cmd+=["--step",f"{block}:dump:0x{addr},{size}={prefix}-{block}.{key}"]
    with prefix.with_suffix(".log").open("w") as log:
        subprocess.run(cmd,env=env,stdout=log,stderr=subprocess.STDOUT,check=True)
