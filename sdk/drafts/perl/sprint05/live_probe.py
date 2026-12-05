"""Instrument a private copy of Octabam. All traces use native frame and instruction counters."""
from pathlib import Path
import shutil
import sys
import subprocess
src, vendor, dma, root=map(lambda s:Path(s).resolve(),sys.argv[1:])
local=root/"tools/emu/ot_emu"
local.parent.mkdir(exist_ok=True,parents=True)
shutil.copytree(src/"tools/emu/ot_emu",local)
(root/"tools/harness").symlink_to(src/"tools/harness")
(root/"modules").symlink_to(src/"modules")
(root/"vendor").symlink_to(vendor)
(local/"dma_probe.cpp").write_text(dma.read_text().replace('#include "dsp.h"', '#include "dsp56kEmu/dsp.h"'))
c=local/"CMakeLists.txt"
c.write_text(c.read_text()+'\ntarget_sources(ot_emu PRIVATE dma_probe.cpp)\ntarget_include_directories(ot_emu PRIVATE "${OT_VENDOR}/dsp56300/source/dsp56kEmu")\n')
p=local/"dsp.cpp"; s=p.read_text()
# Upstream renamed the same mailbox callbacks (Octabam TOOLING.md).
if "setIoExtension" not in (vendor/"dsp56300/source/dsp56kEmu/peripherals.h").read_text():
    s=s.replace("->setIoExtension(", "->setUnmappedHooks(")
decl='''#include <csignal>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
extern "C" uint64_t perl_fetch(const void*,unsigned,unsigned*,uint64_t*);
static FILE* logFile(const char* name) {
    auto path=std::getenv(name);
    return path ? std::fopen(path,"wb"):nullptr;
}
struct StepRecord { uint64_t tick; uint32_t pc, frame; };
'''
anchor='c.dsp->execInterpreter();'
before='''const auto frame=c.txFrames.load(std::memory_order_relaxed);
        auto* const ram=c.mem->getMemAreaPtr(dsp56k::MemArea_X);
        const auto old=i==0 ? ram[0x8000]:0;
        static uint32_t traced=0;
        static FILE* steps=logFile("PERL_STEPS");
        static const bool streaming=std::getenv("PERL_STREAM")!=nullptr;
        if(!traced && streaming) std::signal(SIGPIPE,SIG_IGN);
        if(i==0 && steps && (streaming || traced<2000000)) {
            StepRecord item{before,pc,static_cast<uint32_t>(frame)};
            if(std::fwrite(&item,sizeof(item),1,steps)!=1) steps=nullptr; ++traced;
        }
        '''
after='''
        if(i==0 && old!=ram[0x8000]) {
            static FILE* wr=logFile("PERL_WRITES");
            if(wr) std::fprintf(wr,"%llu %llu %llu %x %x %x %x\\n",
                (unsigned long long)frame,(unsigned long long)before,
                (unsigned long long)c.dsp->getInstructionCounter(),pc,
                old,ram[0x8000],c.dsp->getPC().toWord());
        }'''
assert s.count(anchor)==1
s=s.replace(anchor,before+anchor+after)
anchor='int32_t words[g_audioSlots];'
assert s.count(anchor)==1
s=s.replace(anchor,'''if(i==0 && dsr2>=0x8000 && dsr2<=0x80ff) {
                    const unsigned slot=(8-rot)%8;
                    const unsigned addr=(dsr2-9+slot)&255;
                    if(addr==0 || addr==128) {
                        static FILE* out=logFile("PERL_FETCHES");
                        unsigned value=0;uint64_t tick=0;
                        auto serial=perl_fetch(c.dsp.get(),addr,&value,&tick);
                        if(out && serial) std::fprintf(out,"%llu %x %x %x %llu %llu %llu\\n",
                            (unsigned long long)c.txFrames.load()-1,0x8000+addr,value,
                            _f[slot][0]&0xffffff,(unsigned long long)serial,(unsigned long long)tick,
                            (unsigned long long)c.dsp->getInstructionCounter());
                    }
                }
                '''+anchor);p.write_text(decl+s)
subprocess.run(["cmake","-S",local,"-B",root/"build","-DOT_LTO=OFF","-DOT_VENDOR="+str(vendor)],check=True)
subprocess.run(["cmake","--build",root/"build","--target","ot_emu","-j8"],check=True)
