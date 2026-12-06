"""Private Octabam timing experiment. Usage: timing.py OCTABAM SPRINT02 MAIN CARD DORMANT OUT."""
import hashlib
from pathlib import Path
import shutil
import subprocess
import sys

repo, s02, main, card, dormant, out = map(lambda s: Path(s).resolve(), sys.argv[1:])
assert hashlib.sha256(main.read_bytes()).hexdigest() == "164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e"
assert hashlib.sha256(card.read_bytes()).hexdigest() == "25bc106b188b31b343d1497398477f8ef76bd411548cd0e1647dd3ac67c56233"
out.mkdir(exist_ok=False, parents=True)
src = repo / "tools/emu/ot_emu"
build = out / "build"
private_src = out / "tools/emu/ot_emu"
shutil.copytree(src, private_src)
(out/"tools/harness").symlink_to(repo/"tools/harness")
(out/"modules").symlink_to(repo/"modules")
(out/"vendor").symlink_to(repo/"vendor")

def insert(source, needle, replacement):
    assert source.count(needle) == 1, needle
    return source.replace(needle, replacement)

dsp = (src / "dsp.cpp").read_text()
site = "const bool bankWrite = i == 0"
observer = """
if (pc == (i ? 0x29e : 0x4a9)) {
    static bool seen[8]{};
    const auto *pcm = c.mem->getMemAreaPtr(dsp56k::MemArea_X);
    const unsigned track = pcm[0x420];
    if (track < 8 && !seen[track]) {
        for (unsigned j = 0; j < 32; ++j) {
            if (!(pcm[j] & 0xffffff)) continue;
            seen[track] = true;
            std::printf("PERL track %u tx %llu word %u\\n", track+1,
                (unsigned long long)m_cores[0]->txFrames.load(), j);
            break;
        }
    }
}
"""
header = (s02/"pcm_spy.h").read_text()
header = insert(header, "if (native && pc == site)", "if (native && (!std::getenv(\"PERL_LATE\") || perlLateReady) && pc == site)")
(private_src/"probe.h").write_text(header)
(private_src/"dsp.cpp").write_text('bool perlLateReady = false;\n'+insert(dsp,site,'#include "probe.h"\n'+observer+site))
source = (src / "main.cpp").read_text()
start = "if(!rtos.startTransportLive())"
marker = 'std::printf("PERL %s tx %llu\\n", "%s", (unsigned long long)(dspPair->audioOut(0).size()/8));'
def mark(label):
    return marker.replace('"%s",', '"' + label + '",')
source = 'extern bool perlLateReady;\n' + source
source = insert(source, "runStep(s, when);", "{ runStep(s, when); if(s.frame == 100) perlLateReady = true; }")
source = insert(source, start, mark("before") + "\n" + start)
source = insert(source, "if(pokeTrig)", mark("after") + "\nif(pokeTrig)")
(private_src/"main.cpp").write_text(source)
subprocess.run(["cmake", "-S", private_src, "-B", build, "-DOT_LTO=OFF",
                f"-DOT_VENDOR={repo}/vendor"], check=True)
subprocess.run(["cmake", "--build", build, "--target", "ot_emu", "-j6"], check=True)
subprocess.run([sys.executable, Path(__file__).with_name("capture.py"), build, main, card, dormant, out], check=True)
