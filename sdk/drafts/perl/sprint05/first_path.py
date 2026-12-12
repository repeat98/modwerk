"""Find the first counter, PC or ESAI-frame mismatch in two passive DSP A instruction streams."""
import collections
import itertools
import json
import os
from pathlib import Path
import signal
import struct
import subprocess
import sys
import tempfile

emu,base,guard,card,tool,mapfile,out=map(lambda p:Path(p).resolve(),sys.argv[1:])
out.mkdir(exist_ok=False,parents=True)
rec=struct.Struct("<QII")
tasks=[]
with tempfile.TemporaryDirectory() as tmp:
    pipes=[]
    for name,image in (("base",base),("guard",guard)):
        pipe=Path(tmp)/name
        os.mkfifo(pipe)
        env=dict(os.environ,PERL_STREAM="1",PERL_STEPS=str(pipe))
        tasks.append(subprocess.Popen([sys.executable,tool,emu,image,card,mapfile,out/name,"--play","--main-only"],env=env,start_new_session=True))
        pipes.append(pipe)
    try:
        first=None
        prefix=collections.deque(maxlen=32)
        with pipes[0].open("rb") as a,pipes[1].open("rb") as b:
            n=0
            while True:
                x,y=a.read(65536),b.read(65536)
                if not x or not y: break
                if x==y:
                    n+=len(x)//rec.size
                    prefix.extend(rec.iter_unpack(x[-32*rec.size:]))
                    continue
                for i,(u,v) in enumerate(zip(rec.iter_unpack(x),rec.iter_unpack(y))):
                    if u!=v:
                        first=dict(ordinal=n+i,fields=["tick","pc","ESAI_frames_completed"],prefix=list(prefix),
                            base=list(itertools.islice(rec.iter_unpack(x[i*rec.size:]),64)),
                            guard=list(itertools.islice(rec.iter_unpack(y[i*rec.size:]),64)))
                        break
                    prefix.append(u)
                if first:break
                n+=len(x)//rec.size
        assert first,"no divergence in observed stream"
        (out/"first.json").write_text(json.dumps(first,indent=2))
    finally:
        for task in tasks:
            if task.poll() is None:
                os.killpg(task.pid, signal.SIGTERM)
        for task in tasks:
            task.wait(timeout=10)
