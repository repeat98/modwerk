#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Stock project save/load after the integrated minimal probe.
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
def drive(name,source,*events,duration="400M"):
 target=a.out/(name+'.snap')
 with (a.out/(name+'.log')).open('w') as log:
  subprocess.run([str(boot),str(a.stock),'--load',str(source),'--instr',duration,'--every',duration,'--save',str(target),*events],env=env,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=120)
 return target
def memory(source):
 s=subprocess.check_output([str(peek),str(source),'mem','0x4066ac36',str(6*0x3b1)],env=env,text=True)
 return bytes.fromhex(' '.join(x.split(': ',1)[1] for x in s.splitlines() if re.match(r'^[0-9a-f]{8}: ',x)))
before=memory(a.input/'generated.snap')
menu=drive('menu',a.input/'generated.snap','--press','GLOBAL@4450M','--press','YES@4550M')
slots=drive('slots',menu,'--press','DOWN@4850M','--press','YES@4950M')
name=drive('name',slots,'--press','DOWN@5250M','--press','YES@5350M')
saved=drive('saved',name,'--press','YES@5650M',duration='1200M')
changed=drive('load-list',saved,'--poke','4066acb6=00ffffff','--press','UP@6850M','--press','YES@6950M')
assert memory(changed)!=before,'Mutation missing'
loaded=drive('loaded',changed,'--press','YES@7250M')
assert memory(loaded)==before,'Project reload differs'
report={'scope':'stock Save Project As and Load Project in private emulator slot 003',
        'hardwareTested':False,'allSixRawTracksRestored':True,
        'sourceSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
(a.out/'project-evidence.json').write_text(json.dumps(report,indent=2)+'\n')
print('PASS stock project save/load restores all six raw tracks after mutation')
