"""Add read-only ColdFire interrupt acknowledgements to a completed producer build."""
import shlex
import subprocess
import sys
from pathlib import Path
w,out=map(lambda p:Path(p).resolve(),sys.argv[1:])
src=w/'recipe/tools/emu/ot_emu'
build=w/'recipe/build'
out.mkdir(parents=True,exist_ok=False)
p=(w/'bin/dsp.cpp').read_text()
p='unsigned long long perl_frame_tick=0;\n'+p
p=p.replace('const bool watch=i==0 && tf>=750894 && tf<=750922;', '''const bool watch=i==0 && tf>=750894 && tf<=750922;
        if(i==0) perl_frame_tick=(tf>=750909 && tf<=750913)?c.dsp->getInstructionCounter():0;''')
p=p.replace('if(m_hostWordHook(0))', '''if(perl_frame_tick)
                std::printf("EDGE %llu inSamples=%d due=%.0f executed=%llu\\n",perl_frame_tick,m_inSamples,m_due,(unsigned long long)c.executed);
            if(m_hostWordHook(0))''')
(out/'dsp.cpp').write_text(p)
r=(src/'rtos.cpp').read_text()
r='extern unsigned long long perl_frame_tick;\n'+r
def at(needle,event,arg='0'):
    global r
    assert r.count(needle)==1,needle
    r=r.replace(needle,'''if(perl_frame_tick) std::printf("CF %llu %.9f %s %x %x %d %d\\n",
        perl_frame_tick,m_sample,"EVENT",unsigned(ARG),m_machine.pc(),m_framePending,m_intc0.masked(1));
        '''.replace('EVENT',event).replace('ARG',arg)+needle)
at('if(_vec == m_intc0.vectorBase() + 1)','ack','_vec')
at('m_framePending = true;\n\t\t\tm_nextFrame = m_sample','edge')
at('if(m_fenceTrace)\n\t\t\t\t\tstd::fprintf(stderr, "ftrace %.3f cf src1','mask','now')
needle='ex = m_sample + c->tickSamples(ex - m_sample);'
assert r.count(needle)==1
r=r.replace(needle,'{ auto target=ex; '+needle+' if(perl_frame_tick) std::printf("SKIP %llu %.9f %.9f %.9f\\n",perl_frame_tick,m_sample,target,ex); }')
(out/'rtos.cpp').write_text(r)
flags={}
for line in (build/'CMakeFiles/ot_machine.dir/flags.make').read_text().splitlines():
    if ' = ' in line:
        k,v=line.split(' = ',1);flags[k]=shlex.split(v)
for stem in ('dsp','rtos'):
    subprocess.run(['c++',*flags['CXX_DEFINES'],*flags['CXX_INCLUDES'],*flags['CXX_FLAGS'],'-I'+str(src),'-c',out/(stem+'.cpp'),'-o',out/(stem+'.o')],check=True)
link=shlex.split((build/'CMakeFiles/ot_emu.dir/link.txt').read_text())
link[link.index('CMakeFiles/ot_emu.dir/main.cpp.o')]=str(w/'bin/main.o')
link[link.index('-o')+1]=str(out/'ot_emu')
idx=link.index('libot_machine.a')
link[idx:idx]=[str(out/'dsp.o'),str(out/'rtos.o'),str(w/'bin/dma.cpp.o'),str(w/'bin/machine.cpp.o')]
subprocess.run(link,cwd=build,check=True)
