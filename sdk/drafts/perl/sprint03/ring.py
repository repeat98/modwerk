"""Locate delayed-bypass slot discrepancies relative to DSP output RAM and ESAI."""
from pathlib import Path
import os
import subprocess
import sys
import shutil
import numpy as np
from scipy.io import wavfile

build_root,main,card,dormant,out = map(lambda x:Path(x).resolve(),sys.argv[1:])
out.mkdir(parents=True,exist_ok=False)
x,y=[wavfile.read(build_root/f"{name}1_core0.wav")[1] for name in ("stock","late")]
indices=np.flatnonzero(x[:,0]!=y[:,0])
assert len(indices) and np.all(x[:,1:]==y[:,1:])
cases=" ".join(f"case {n}:" for n in indices)
# Keep the six-run binary intact. Rebuild only this observer in a private copy.
src=out/"tools/emu/ot_emu"
shutil.copytree(build_root/"tools/emu/ot_emu",src)
for path in ("tools/harness","modules","vendor"):
    (out/path).symlink_to((build_root/path).resolve())
p=src/"dsp.cpp"
needle="int32_t words[g_audioSlots];"
s=p.read_text()
assert s.count(needle)==1
p.write_text(s.replace(needle,"""
if (i==0 && dsr2>=0x8000 && dsr2<=0x80ff) {
    auto frame = c.txFrames.load()-1;
    switch(frame) {
        """+cases+"""
        {
            unsigned off = (dsr2-9+(8-rot)%8)&255;
            unsigned ring = c.mem->getMemAreaPtr(dsp56k::MemArea_X)[0x8000+off];
            std::printf("PERL ring %llu %u %u %u %u\\n", (unsigned long long)frame,
                        dsr2, off, ring&0xffffff, _f[(8-rot)%8][0]&0xffffff);
            break;
        }
    }
}
"""+needle))
build=out/"build"
subprocess.run(["cmake","-S",src,"-B",build,"-DOT_LTO=OFF",f"-DOT_VENDOR={(out/'vendor').resolve()}"],check=True)
subprocess.run(["cmake","--build",build,"--target","ot_emu","-j6"],check=True)
capture=Path(__file__).with_name("capture.py")
subprocess.run([sys.executable,capture,build,main,card,dormant,out,"stock1","late1"],check=True)
for name in ("stock1","late1"):
    assert (out/f"{name}_core0.wav").read_bytes()==(build_root/f"{name}_core0.wav").read_bytes()
    lines=[s.split()[2:] for s in (out/f"{name}.log").read_text().splitlines() if s.startswith("PERL ring ")]
    assert len(lines)==len(indices) and [int(l[0]) for l in lines]==indices.tolist()
    (out/f"{name}.ring").write_text("\n".join(" ".join(l) for l in lines)+"\n")
