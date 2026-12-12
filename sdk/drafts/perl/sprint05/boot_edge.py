"""Stop a disposable diagnostic emulator at its first DSP A bootstrap exit."""
from pathlib import Path
import shlex
import subprocess
import sys

root, out = map(lambda p: Path(p).resolve(), sys.argv[1:])
out.mkdir(exist_ok=False)
build = root/'build'
src = root/'tools/emu/ot_emu'
s = (src/'dsp.cpp').read_text()
s='void dump_boot_profile(); extern unsigned int boot_host_pc,boot_host_addr; extern unsigned long long boot_host_count;\n'+s
anchor = 'if(!m_logOn)'
i = s.index(anchor,s.index('void DspPair::noteFrom'))
s=s[:i]+'''if(m_cores[0] && m_cores[0]->dsp && m_cores[0]->dsp->getInstructionCounter()>96000000)
        std::fprintf(stderr,"HOST %llu %d %s %x sender=%x port=%x cfcount=%llu\\n",(unsigned long long)m_cores[0]->dsp->getInstructionCounter(),_core,_kind,_val,boot_host_pc,boot_host_addr,boot_host_count);
        '''+s[i:]
anchor='uint64_t skipped = 0;';i=s.index(anchor,s.index('bool DspPair::stepBody'))
s=s[:i]+'''if(i==0 && before>96000000 && pc==0x30012){
        std::fprintf(stderr,"EXIT %llu %llu\\n",(unsigned long long)before,(unsigned long long)c.executed);
        for(unsigned a=0x3000e;a<=0x30013;++a) std::fprintf(stderr,"WORD %06x\\n",peekP(0,a));
        dump_boot_profile(); std::fflush(stderr); std::_Exit(0);
        }
        '''+s[i:]
(out/'dsp.cpp').write_text(s)
flags = {}
for line in (build/'CMakeFiles/ot_machine.dir/flags.make').read_text().splitlines():
    if ' = ' in line:
        k,v=line.split(' = ',1);flags[k]=shlex.split(v)
machine=(src/'machine.cpp').read_text()
anchor='if(m_coproc && m_coproc->write(_addr, _size, _val))'
assert machine.count(anchor)==1
machine=machine.replace(anchor,'boot_host_pc=currentPc(); boot_host_addr=_addr; boot_host_count=m_instructions; '+anchor)
machine=machine.replace('++m_instructions;', '++boot_pc_counts[p]; ++m_instructions;')
anchor='for(m_instructions = 0; m_instructions < _maxInstructions; ++m_instructions)'
i=machine.index('const auto op = read16(p);',machine.index(anchor))
machine=machine[:i]+'++boot_pc_counts[p]; '+machine[i:]
machine=machine.replace('++boot_pc_counts[p];', '''++boot_pc_counts[p];
        if(p==boot_hash_pc) {
            const auto sp=getA(7);
            std::fprintf(stderr,"HASH caller=%x input=%x length=%u count=%llu\\n",read32(sp),read32(sp+4),read32(sp+8),(unsigned long long)m_instructions);
        }''')
header='''#include <unordered_map>
#include <cstdlib>
static const unsigned boot_hash_pc=std::getenv("PERL_HASH_PC") ? std::strtoul(std::getenv("PERL_HASH_PC"),nullptr,16):0xffffffff;
#include <cstdio>
unsigned int boot_host_pc,boot_host_addr; unsigned long long boot_host_count;
static std::unordered_map<unsigned int,unsigned int> boot_pc_counts;
void dump_boot_profile(){
    for(const auto& item:boot_pc_counts) std::fprintf(stderr,"PC %x %u\\n",item.first,item.second);
}
'''
(out/'machine.cpp').write_text(header+machine)
for stem in ('machine','dsp'):
    subprocess.run(['c++',*flags['CXX_DEFINES'],*flags['CXX_INCLUDES'],*flags['CXX_FLAGS'],'-I'+str(src),'-c',out/(stem+'.cpp'),'-o',out/(stem+'.o')],check=True)
link=shlex.split((build/'CMakeFiles/ot_emu.dir/link.txt').read_text())
link[link.index('libot_machine.a'):link.index('libot_machine.a')]=[str(out/'dsp.o'),str(out/'machine.o')]
link[link.index('-o')+1]=str(out/'ot_emu')
subprocess.run(link,cwd=build,check=True)
