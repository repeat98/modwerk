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
env['DTBOOT_END_PNG']=str(a.out/'unused.png')
original=memory(a.input/'euclid.snap')
records=[]
for key in ('FX','CV'):
 env['DTBOOT_END_PNG']=str(a.out/(key+'.png'))
 trial=drive(key,a.input/'euclid.snap','--press',key+'@3550M',
             '--press','NOTE@3650M','--press','NOTE@3750M','--press','NOTE@3850M',
             '--turn','9:4@3950Mx1',duration='600M')
 assert memory(trial)[:4*0x3b1]==original[:4*0x3b1],key+' changed synth tracks'
 records.append(key+' preserves four synth tracks')
env['DTBOOT_END_PNG']=str(a.out/'GLOBAL.png')
menu=drive('GLOBAL',a.input/'euclid.snap','--press','GLOBAL@3550M','--turn','9:4@3650Mx1')
assert memory(menu)==original,'GLOBAL encoder changed pattern'
records.append('GLOBAL encoder does not generate')
env['DTBOOT_END_PNG']=str(a.out/'held-trig.png')
source=a.input/'generated.snap'
held=drive('held-trig',source,'--press','RECORD@4450M','--press','T1@4550M:400M',
           '--nudge','0:1@4650Mx1',duration='600M')
before=memory(source);after=memory(held)
changes=[i for i,(x,y) in enumerate(zip(before,after)) if x!=y]
assert not changes,('Custom page held-trig event modified pattern',changes)
records.append('Custom page held-trig event preserves pattern')
env['DTBOOT_END_PNG']=str(a.out/'stock-held-trig.png')
stock=drive('stock-held-trig',source,'--press','NOTE@4450M','--press','RECORD@4500M',
            '--press','T1@4550M:400M','--nudge','0:1@4650Mx1',duration='600M')
changes=[i for i,(x,y) in enumerate(zip(before,memory(stock))) if x!=y]
assert changes==[0x80],('Native NOTE held-trig edit differs',changes)
records.append('Native NOTE held-trig edit changes only first pitch')
report={'hardwareTested':False,'scope':'integrated minimal UI compatibility',
        'assertions':records,'visualReviewRequired':['FX','CV','GLOBAL','held-trig'],
        'sourceSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest()}
(a.out/'compatibility-evidence.json').write_text(json.dumps(report,indent=2)+'\n')
print('PASS FX CV GLOBAL and native held-trig editing')
