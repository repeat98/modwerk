"""Re-link two private observer objects against the retained Sprint 03 build."""
from pathlib import Path
import shlex
import subprocess
import sys

root, out = (Path(s).resolve() for s in sys.argv[1:3])
build = root / "build"
out.mkdir(exist_ok=True, parents=True)
dma_dir = root / "vendor/dsp56300/source/dsp56kEmu"
emu_dir = root / "tools/emu/ot_emu"
def compile_file(name, source_dir, target, original, replacement, declarations):
    source = (source_dir / name).read_text()
    assert source.count(original) == 1
    patched = out / name
    patched.write_text(declarations + source.replace(original, replacement))
    flags = {}
    for line in (build / target / "flags.make").read_text().splitlines():
        if " = " in line:
            key, value = line.split(" = ", 1)
            flags[key] = shlex.split(value)
    subprocess.run(["c++", *flags["CXX_DEFINES"], *flags["CXX_INCLUDES"],
                    *flags["CXX_FLAGS"], "-I"+str(source_dir), "-c", patched,
                    "-o", out/(name+".o")], check=True)

# The mapper uses the exact DSP instance and source address. Counters distinguish
# a current fetch from a stale ring visit. The original memory read runs once.
decl = """
#include <cstdint>
#include <cstdlib>
struct Fetch { unsigned value; uint64_t tick; uint64_t serial; };
struct Channel { const void* core; Fetch words[256]; uint64_t reads; };
static Channel lanes[2]{};
static Channel* channel(const void* core) {
    for (auto &lane: lanes) {
        if (!lane.core) lane.core=core;
        if (lane.core==core) return &lane;
    }
    return nullptr;
}
extern "C" uint64_t perl_fetch(const void* core,unsigned addr,unsigned* value,uint64_t* tick) {
    Channel* lane=channel(core);
    if(!lane) return 0;
    const auto& f=lane->words[addr&255];
    *value=f.value; *tick=f.tick;
    return f.serial;
}
"""
compile_file("dma.cpp", dma_dir, "dsp56300/dsp56kEmu/CMakeFiles/dsp56kEmu.dir",
    "return dsp.memory().get(_area, _addr);", """
    const auto value=dsp.memory().get(_area, _addr);
    if(_area==MemArea_X && _addr>=0x8000 && _addr<=0x80ff && m_ddr==0xffffa0) {
        if(auto* lane=channel(&dsp))
            lane->words[_addr&255]={value,dsp.getInstructionCounter(),++lane->reads};
        static const bool fault=std::getenv("FETCH_NEGATIVE_CONTROL")!=nullptr;
        if(fault && _addr==0x8000) return value^1;
    }
    return value;""", decl)
src=(emu_dir/"dsp.cpp").read_text()
first=src.index('std::printf("PERL ring')
last=src.index(';',first)+1
compile_file("dsp.cpp",emu_dir,"CMakeFiles/ot_machine.dir",src[first:last],"""
    unsigned fetched=0; uint64_t tick=0;
    auto serial=perl_fetch(c.dsp.get(),off,&fetched,&tick);
    std::printf("FETCH %llu %u %u %u %u %llu %llu %llu\\n",
        (unsigned long long)frame,0x8000+off,fetched,ring&0xffffff,
        _f[(8-rot)%8][0]&0xffffff,(unsigned long long)serial,
        (unsigned long long)tick,(unsigned long long)c.dsp->getInstructionCounter());
""", '#include <cstdint>\nextern "C" uint64_t perl_fetch(const void*,unsigned,unsigned*,uint64_t*);\n')
# Use the newer upstream progress check for packed-image boot. It only
# changes the emulator's stall detector. The historic WAV hashes test neutrality.
machine=(emu_dir/"machine.cpp").read_text()
a=machine.index("for(m_instructions = 0;")
b=machine.index("m_why = \"instruction budget exhausted",a)
body=machine[a:b]
body=body.replace("m_window.push_back(pc());","""if(m_window.empty()) aregs.clear();
                std::array<uint32_t,7> sample{};
                for(int r=0;r<7;++r) sample[r]=getA(r);
                aregs.push_back(sample);
                m_window.push_back(pc());""").replace("m_window.erase(m_window.begin());","aregs.erase(aregs.begin()); m_window.erase(m_window.begin());")
check="if(m_windowWrites.back() - m_windowWrites.front() > 2000)"
assert body.count(check)==1
body=body.replace(check,"""bool walked=false;
                        for(int r=0;r<7;++r) {
                            auto x=aregs.front()[r], y=aregs.back()[r];
                            walked |= (x>y ? x-y : y-x)>=4096;
                        }
                        if(walked || m_windowWrites.back()-m_windowWrites.front()>2000)""")
compile_file("machine.cpp",emu_dir,"CMakeFiles/ot_machine.dir",machine[a:b],
    "std::vector<std::array<uint32_t,7>> aregs;\n"+body,"#include <array>\n")
link=shlex.split((build/"CMakeFiles/ot_emu.dir/link.txt").read_text())
link[link.index("-o")+1]=str(out/"ot_emu")
link[link.index("libot_machine.a"):link.index("libot_machine.a")]=[str(out/"dsp.cpp.o"),str(out/"dma.cpp.o"),str(out/"machine.cpp.o")]
subprocess.run(link,cwd=build,check=True)
