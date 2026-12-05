"""Profile direct absolute MOVEM saves against the same VOL program and input."""
from pathlib import Path
import subprocess
import sys
import tempfile
repo=Path(sys.argv[1]).resolve()
prior=repo/"sdk/drafts/perl/sprint04"
text=(prior/"vol_owner.py").read_text()
start=text.index('        add(f"move #>',text.index('    def saved('))
end=text.index('    add(f"bsr',start)
opt=text[:start]+'''        addr=end-len(regs)+regs.index(reg)
        add(f"move p:>${addr:x},{reg}" if load else f"move {reg},p:>${addr:x}")
'''+text[end:]
profile=(prior/"profile.py").read_text()
needle="    assert len(words)==end-entry"
profile=profile.replace(needle,'''    size=len(words)
    end=entry+size
    program,_=source(repo,entry,tap,box,end)
    words,_=dsp_packages.assemble(program,entry,work)
    assert len(words)==size
    print("P words:",size,flush=True)''')
for name,variant in (("current",text),("direct",opt)):
    with tempfile.TemporaryDirectory() as work:
        root=Path(work)
        (root/"vol_owner.py").write_text(variant)
        (root/"profile.py").write_text(profile)
        print(name,flush=True)
        subprocess.run([sys.executable,"-B",root/"profile.py",repo],check=True)
