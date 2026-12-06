"""Rebuild the historical observer from the private Octabam checkout, then watch the first disputed ring write."""
from pathlib import Path
import shlex
import subprocess
import sys
import shutil
octa, perl, work = (Path(s).resolve() for s in sys.argv[1:])
src=octa/'tools/emu/ot_emu'
local=work/'recipe/tools/emu/ot_emu'
local.mkdir(exist_ok=False,parents=True)
shutil.copytree(src,local,dirs_exist_ok=True)
build=octa/'out/emu'
(work/'recipe/build').symlink_to(build)
(work/'recipe/vendor').symlink_to(octa/'vendor')
header=(perl/'sprint02/pcm_spy.h').read_text()
(local/'probe.h').write_text(header.replace('if (native && pc == site)','if (native && (!std::getenv("PERL_LATE") || perlLateReady) && pc == site)'))
dsp=(local/'dsp.cpp').read_text().replace('const bool bankWrite = i == 0','#include "probe.h"\nconst bool bankWrite = i == 0')
dsp='bool perlLateReady = false;\n'+dsp
indices=[int(l.split()[0]) for l in (Path(__file__).resolve().parents[1]/'sprint03/stock1.ring').read_text().splitlines()]
cases=' '.join(f'case {n}:' for n in indices)
at='int32_t words[g_audioSlots];'
assert dsp.count(at)==1
dsp=dsp.replace(at,'''if(i==0 && dsr2>=0x8000 && dsr2<=0x80ff) {
    auto frame=c.txFrames.load()-1;
    switch(frame) { '''+cases+''' {
        unsigned off=(dsr2-9+(8-rot)%8)&255;
        unsigned ring=c.mem->getMemAreaPtr(dsp56k::MemArea_X)[0x8000+off];
        std::printf("PERL ring %llu %u %u %u %u\\n",(unsigned long long)frame,dsr2,off,ring&0xffffff,_f[(8-rot)%8][0]&0xffffff);
        break;
    }}
}
'''+at)
at='c.dsp->execInterpreter();'
assert dsp.count(at)==1
dsp=dsp.replace(at,'''const auto tf=c.txFrames.load(std::memory_order_relaxed);
        const bool watch=i==0 && tf>=750894 && tf<=750922;
        auto* xmem=c.mem->getMemAreaPtr(dsp56k::MemArea_X);
        unsigned old=watch?xmem[0x8000]:0;
        auto it=c.dsp->getInstructionCounter();
        if(watch && (pc==g_bankIdPc || pc==0x4a9 || pc==0x4aa || pc==0x10000 || pc==0x1c || pc==0x18)) {
            std::printf("SITE %llu %llu %x %x\\n",(unsigned long long)tf,(unsigned long long)it,pc,c.dsp->regs().sr.var);
        }
        c.dsp->execInterpreter();
        if(watch && old!=xmem[0x8000]) {
            std::printf("WRITE %llu %llu %llu %x %x %x %x %x\\n",(unsigned long long)tf,
                (unsigned long long)it,(unsigned long long)c.dsp->getInstructionCounter(),
                pc,c.mem->getMemAreaPtr(dsp56k::MemArea_P)[pc],old,xmem[0x8000],c.dsp->getPC().toWord());
        }''')
# Bound the per-instruction log to the bank handoff containing the first mismatch.
needle="c.dsp->execInterpreter();"
dsp=dsp.replace(needle,needle+'''
        if(watch && tf>=750909 && tf<=750913)
            std::printf("STEP %llu %llu %llu %x %x %u %u\\n",(unsigned long long)tf,
                (unsigned long long)it,(unsigned long long)skipped,pc,c.dsp->getPC().toWord(),
                unsigned(c.dsp->hasPendingInterrupts()),unsigned(c.hdi().hasRXData()));
''')
for site,label in (("c.dsp->injectInterrupt(c.hcVector);","IRQ"),("++c.wordsIn;","HOST")):
    assert dsp.count(site)==1
    dsp=dsp.replace(site,'''if((m_sel&1)==0 && c.txFrames.load()>=750909 && c.txFrames.load()<=750913)
        std::printf("TAG %llu %llu %x %s\\n",(unsigned long long)c.txFrames.load(),
            (unsigned long long)c.dsp->getInstructionCounter(),VALUE,"LABEL");
    '''.replace("VALUE","c.hcVector" if label=="IRQ" else "_word").replace("LABEL",label)+site)
(local/'dsp.cpp').write_text(dsp)
main=(local/'main.cpp').read_text()
main='extern bool perlLateReady;\n'+main.replace('runStep(s, when);','{runStep(s, when); if(s.frame==100) perlLateReady=true;}')
for needle,marker in [('if(!rtos.startTransportLive())','before'),('if(pokeTrig)','after')]:
    assert main.count(needle)==1
    main=main.replace(needle,'std::printf("PERL '+marker+' tx %llu\\n",(unsigned long long)(dspPair->audioOut(0).size()/8));\n'+needle)
(local/'main.cpp').write_text(main)
out=work/'bin'
subprocess.run([sys.executable,Path(__file__).with_name('probe.py'),work/'recipe',out],check=True)
flags={}
for line in (build/'CMakeFiles/ot_emu.dir/flags.make').read_text().splitlines():
    if ' = ' in line:
        k,v=line.split(' = ',1);flags[k]=shlex.split(v)
subprocess.run(['c++',*flags['CXX_DEFINES'],*flags['CXX_INCLUDES'],*flags['CXX_FLAGS'],'-c',local/'main.cpp','-o',out/'main.o'],check=True)
link=shlex.split((build/'CMakeFiles/ot_emu.dir/link.txt').read_text())
link[link.index('CMakeFiles/ot_emu.dir/main.cpp.o')]=str(out/'main.o')
link[link.index('-o')+1]=str(out/'ot_emu')
idx=link.index('libot_machine.a')
link[idx:idx]=[str(out/(n+'.cpp.o')) for n in ('dsp','dma','machine')]
subprocess.run(link,cwd=build,check=True)
