"""Run stock Sidechain's published key detector with the sprint02 pre-FX probe."""
from pathlib import Path
import tempfile, subprocess, sys, os
repo = Path(sys.argv[1]).resolve()
sys.path.insert(0,str(repo/'sdk/tests'))
import test_resident_engines as t
case=t.ResidentEngines()
t.ResidentEngines.work=tempfile.TemporaryDirectory()
case.packages=t.read('perl_packages',t.ELEK/'dsp_packages.py')
case.ob=case.packages.Octabam(str(repo/'sdk/octabam'))
case.sc_cache={}
eng=case.sc_engines('split')
def render(probe):
    steps, events, calls=t.sc_script(eng,(3,4),lambda n:t.SC_WALK[n%6],20)
    lines=[]; seen=[]
    for line in steps:
        lines.append(line)
        if line.startswith('CORE '):
            core=int(line.split()[1]); tag='AB'[core]
            if probe and core not in seen:
                seen.append(core)
                for name,addr in [(tag,0x10000),(tag+'-entry',[0x4aa,0x29f][core])]:
                    data=(probe/(name+'.bin')).read_bytes()
                    lines.extend(f'P {addr+i//3} {int.from_bytes(data[i:i+3],"little")}' for i in range(0,len(data),3))
                # Harness invokes the diagnostic as a subroutine. Return at its real continuation.
                lines.append(f'P {[0x4ac,0x2a1][core]} 12')
        if line.startswith(f'GO {eng[tag][1]["sctap"]} '):
            if probe: lines.append(f'GO {[0x4aa,0x29f][core]} 4000 0')
            lines.append('DUMP x 0 32')
    path=Path(case.work.name)/'run.txt';path.write_text('\n'.join(lines)+'\n')
    p=subprocess.run([case.harness(),path],capture_output=True,check=True,text=True)
    stats=[l.split() for l in p.stdout.splitlines() if l.startswith('S ')]
    assert all(l[2]=='1' for l in stats)
    return [[int(v) for v in l.split()[3:]] for l in p.stdout.splitlines() if l.startswith('D ')]
base=render(None)
probe=Path(case.work.name)/'native'
subprocess.run([sys.executable,repo/'sdk/drafts/perl/sprint02/native_half.py',os.environ['ELEKLOADER_DSP_ASM'],probe],check=True)
changed=render(probe)
assert len(base)==len(changed)
targets=set(); altered=0; readers=0
for x,y in zip(base,changed):
    is_ramp=x==list(range(x[0],x[0]+32))
    track=(x[0]>>5)&7
    if is_ramp and track in (2,4):
        assert y==[v>>1 for v in x]
        targets.add(track); altered+=1
    else:
        assert x==y
        if not is_ramp and any(x): readers+=1
assert targets=={2,4} and readers>0
print(f'{len(base)} compared blocks; {altered} half-gain T3/T5; {readers} nonzero identical detector/monitor dumps')
