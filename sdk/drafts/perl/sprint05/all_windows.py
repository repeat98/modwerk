"""Restrict frame/IRQ tracing to the event window before each disputed read."""
from pathlib import Path
import sys
import subprocess
import shlex
w,cf,ring,out=map(lambda p:Path(p).resolve(),sys.argv[1:])
out.mkdir(exist_ok=False,parents=True)
targets=[(int(l.split()[0]),int(l.split()[2])) for l in ring.read_text().splitlines()]
source=(cf/'dsp.cpp').read_text()
a=source.index('const bool watch=i==0')
b=source.index('auto* xmem=',a)
source=source[:a]+'''static unsigned win=0;
        static const unsigned frames[]={FRAMES};
        static const unsigned offsets[]={OFFSETS};
        if(i==0 && win<56 && tf>frames[win]+1) ++win;
        const bool watch=i==0 && win<56 && tf+7>=frames[win] && tf<=frames[win]+1;
        if(i==0) perl_frame_tick=watch ? c.dsp->getInstructionCounter():0;
        const auto dest=watch ? 0x8000+offsets[win]:0x8000;
        '''.replace('FRAMES',','.join(str(r[0]) for r in targets)).replace('OFFSETS',','.join(str(r[1]) for r in targets))+source[b:]
source=source.replace('xmem[0x8000]','xmem[dest]')
a=source.index('if(watch && tf>=750909');b=source.index('if(watch && old!=',a)
source=source[:a]+source[b:]
source=source.replace('(m_sel&1)==0 && c.txFrames.load()>=750909 && c.txFrames.load()<=750913','(m_sel&1)==0 && perl_frame_tick')
(out/'dsp.cpp').write_text(source)
build=w/'recipe/build'
flags={}
for line in (build/'CMakeFiles/ot_machine.dir/flags.make').read_text().splitlines():
    if ' = ' in line:
        k,v=line.split(' = ',1);flags[k]=shlex.split(v)
subprocess.run(['c++',*flags['CXX_DEFINES'],*flags['CXX_INCLUDES'],*flags['CXX_FLAGS'],'-I'+str(w/'recipe/tools/emu/ot_emu'),'-c',out/'dsp.cpp','-o',out/'dsp.o'],check=True)
link=shlex.split((build/'CMakeFiles/ot_emu.dir/link.txt').read_text())
link[link.index('CMakeFiles/ot_emu.dir/main.cpp.o')]=str(w/'bin/main.o')
link[link.index('-o')+1]=str(out/'ot_emu')
idx=link.index('libot_machine.a');link[idx:idx]=[str(out/'dsp.o'),str(cf/'rtos.o'),str(w/'bin/dma.cpp.o'),str(w/'bin/machine.cpp.o')]
subprocess.run(link,cwd=build,check=True)
