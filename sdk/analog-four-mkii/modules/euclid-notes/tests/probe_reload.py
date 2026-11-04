#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Stock pattern quick-save/reload after the integrated minimal probe.
Uses generated.snap at clock 4400M; no hardware access. Private output only.
"""
import argparse,hashlib,json,os,re,subprocess
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__)
for name in ('stock','emulator','input','out'):p.add_argument('--'+name,type=Path,required=True)
a=p.parse_args()
for name in ('stock','emulator','input','out'):setattr(a,name,getattr(a,name).resolve())
repo=Path(__file__).resolve().parents[5]
if a.out==repo or repo in a.out.parents:p.error('Keep snapshots outside checkout')
if hashlib.sha256(a.stock.read_bytes()).hexdigest()!='5aea489db3e747547f71d5e08a2d20253149fe6258defad60306402d2fc23cb5':p.error('Wrong stock image')
a.out.mkdir(parents=True,exist_ok=True)
env=dict(os.environ,DTEMU_FW=str(a.stock))
boot=a.emulator/'target/release/dtboot';peek=a.emulator/'target/release/dtpeek'
def drive(name,source,*events):
 target=a.out/(name+'.snap')
 with (a.out/(name+'.log')).open('w') as log:
  subprocess.run([str(boot),str(a.stock),'--load',str(source),'--instr','500M','--every','500M','--save',str(target),*events],env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=120)
 return target
def memory(source):
 s=subprocess.check_output([str(peek),str(source),'mem','0x4066ac36',str(6*0x3b1)],env=env,text=True)
 return bytes.fromhex(' '.join(x.split(': ',1)[1] for x in s.splitlines() if re.match(r'^[0-9a-f]{8}: ',x)))
before=memory(a.input/'generated.snap')
saved=drive('saved',a.input/'generated.snap','--press','YES@4450M:250M','--press','PTN@4500M')
mutated=drive('mutated',saved,'--poke','4066acb6=00ffffff')
assert memory(mutated)!=before,'Mutation did not take effect'
restored=drive('restored',mutated,'--press','NO@5450M:250M','--press','PTN@5500M')
assert memory(restored)==before,'Stock reload did not restore all six tracks'
report={'scope':'stock pattern quick-save/reload; not project restart persistence','hardwareTested':False,'allSixRawTracksRestored':True,'sourceSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
(a.out/'reload-evidence.json').write_text(json.dumps(report,indent=2)+'\n')
print('PASS stock pattern quick-save/reload restores all six raw tracks after mutation')
