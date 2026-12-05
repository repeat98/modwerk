"""Use the qualified emulator's passive PC and ring watch with the retained panel fixture."""
from pathlib import Path
import subprocess
import sys
import tempfile
fixture=Path(sys.argv[1])
s=fixture.read_text()
needle='if "--cs1" in sys.argv:'
assert s.count(needle)==1
s=s.replace(needle,'args.extend(["--dsp-pcwatch","0:30012:97000000","--dsp-watch","0:X:8000"])\n'+needle)
needle='            (out/"events.json").write_text'
assert s.count(needle)>=1
s=s.replace(needle,'''            evidence[label]["exit_pc_watch"]=send("dsp pcwatch","dsp ")
            evidence[label]["ring_watch"]=send("dsp watch","dsp ")
'''+needle,1)
with tempfile.TemporaryDirectory() as work:
    script=Path(work)/'observe.py';script.write_text(s)
    subprocess.run([sys.executable,script,*sys.argv[2:],"--play","--main-only"],check=True)
