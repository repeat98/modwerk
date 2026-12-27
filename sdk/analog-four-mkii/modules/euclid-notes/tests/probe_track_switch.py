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
env['DTBOOT_END_PNG']=str(a.out/'T3.png')
source=a.input/'variation-track-4.snap'
before=memory(source)
raw=0x4066ac36
pokes=[]
for offset in range(0,128,4):pokes+=['--poke',f'{raw+2*0x3b1+offset:x}=00000000']
third=drive('T3',source,'--press','TRACK3@4650M',
            '--press','NOTE@4750M','--press','NOTE@4850M','--press','NOTE@4950M',
            '--press','NOTE@5050M','--turn','9:4@5250Mx1',*pokes,duration='1000M')
after=memory(third)
print('T4 changed bytes after T3 generation:',sum(x!=y for x,y in zip(before[3*0x3b1:4*0x3b1],after[3*0x3b1:4*0x3b1])))
env['DTBOOT_END_PNG']=str(a.out/'return-T4.png')
returned=drive('return-T4',third,'--press','TRACK4@5650M',duration='500M')
last=memory(returned)
print('T4 changed bytes after returning:',sum(x!=y for x,y in zip(before[3*0x3b1:4*0x3b1],last[3*0x3b1:4*0x3b1])))
print('T4 note trigs:',[i+1 for i in range(64) if last[3*0x3b1+i*2+1]&1])
