"""DSP harness only: feed the VOL kernel output into stock SPRING REV on A and B."""
import array
import hashlib
from pathlib import Path
import math
import os
import subprocess
import sys
import tempfile
import wave
root=Path(__file__).resolve().parents[2]/"octabam/tools"
if not root.is_dir(): root=Path.home()/"Developer/modwerk/sdk/octabam/tools"
sys.path.insert(0,str(root))
import toolpath
prior=Path.cwd();os.chdir(root.parent)
import send_probe
os.chdir(prior)
host=Path(os.environ.get("DSP_HOST",str(Path.home()/"octabam-endrew/vendor/dsp56300/build/source/dsp_host/dsp_host")))
stock=Path(sys.argv[1])
assert hashlib.sha256(stock.read_bytes()).hexdigest()=="164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e"
with tempfile.TemporaryDirectory() as work:
    work=Path(work); length=44100*2
    raw=array.array("h")
    for n in range(length):
        value=round(8000*math.sin(2*math.pi*367*n/44100))
        raw.extend((value,value))
    src=work/"input.wav"; wet=work/"pre-fx.wav"
    with wave.open(str(src),"wb") as w:
        w.setparams((2,2,44100,0,"NONE","")); w.writeframes(raw.tobytes())
    subprocess.run([sys.executable,str(Path(__file__).with_name("audition.py")),str(wet),"--input",str(src),
                    "--duration","1","--reverse-at","3","--mode","VOL"],check=True,stdout=subprocess.DEVNULL)
    with wave.open(str(wet)) as w:
        left=array.array("h");left.frombytes(w.readframes(length));left=left[::2]
    assert max(map(abs,left[44100:]))==0
    mono=work/"input.raw";mono.write_bytes(array.array("i",(x*256 for x in left)).tobytes())
    for core in "AB":
        mem=send_probe.dump_mem(stock,work/(core+".mem"),core)
        init,proc=send_probe.entry_points(mem,0x15)
        out=work/"output.raw"
        cmd=[str(host),"-mem",str(mem),"-init",f"{init:x}","-proc",f"{proc:x}","-frames","16","-blocks",str(length//16),
             "-audio","0","-params","64,64,64,64,64,110","-in",str(mono),"-out",str(out)]
        run=subprocess.run(cmd,capture_output=True,text=True)
        if run.returncode:raise SystemExit(run.stdout[-300:]+run.stderr[-300:])
        rendered=array.array("i");rendered.frombytes(out.read_bytes())
        assert len(rendered)==(length//16)*32
        tail=max(map(abs,rendered[2*(44100+64):2*(44100+22050)]))
        assert tail>16 and max(map(abs,rendered))<8388607
        print(f"PASS_DSP stock {core} SPRING REV: input zero after frame 44100, tail peak {tail} Q23 units")
