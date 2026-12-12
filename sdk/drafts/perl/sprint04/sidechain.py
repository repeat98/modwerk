"""Re-run the retained detector/monitor oracle against the Sprint 04 owner."""
from pathlib import Path
import sys
from vol_owner import source

repo=Path(sys.argv[1]).resolve()
prior=(repo/"sdk/drafts/perl/sprint03/post_tap.py").read_text()
a=prior.index("def compose(tag):");b=prior.index("def render(",a)
prior=prior[:a]+'''def compose(tag):
    original, entries, (origin, tap) = stock[tag]
    entry=origin+len(tap)
    text,_=source(repo,entry,entries["sctap"],0x6600,entry+358)
    stub,_=case.packages.assemble(text,entry,case.work.name)
    assert len(stub)==358
    return (original,dict(entries,sctap=entry),(origin,tap+stub))

'''+prior[b:]
a=prior.index("            start = state_base");b=prior.index("            calls.append",a)
prior=prior[:a]+'''            if track in active and not any(tk==track for tk,_ in calls):
                words=[track,0,256,32768,0,1]
                lines.extend(f"P {0x6600+6*local+i} {v}" for i,v in enumerate(words))
'''+prior[b:]
prior=prior.replace("gain = phase if track==4 else 256-phase","gain = 256-phase")
prior=prior[:prior.index('print("added P words/core"')]
exec(compile(prior,"sprint03/post_tap.py","exec"))
