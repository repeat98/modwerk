#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Observe stock step dispatch across PLAY/STOP/restart, entirely in emulator RAM.
Requires an existing stock 3G snapshot from probe_stock.py. No hardware access.
Firmware-derived trampoline bytes and snapshots stay outside the checkout.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

p=argparse.ArgumentParser(description=__doc__)
for name in ('stock','snapshot','emulator','elekloader','out'):
    p.add_argument('--'+name,type=Path,required=True)
p.add_argument('--cross',default='m68k-elf-')
a=p.parse_args()
for name in ('stock','snapshot','emulator','elekloader','out'):
    setattr(a,name,getattr(a,name).resolve())
module=Path(__file__).resolve().parents[1]
repo=module.parents[3]
if a.out==repo or repo in a.out.parents:p.error('Keep private output outside the checkout')
sys.path.insert(0,str(repo/'sdk'))
import firmware_codec
firmware_codec.use_elekloader(a.elekloader)
if hashlib.sha256(a.stock.read_bytes()).hexdigest()!='5aea489db3e747547f71d5e08a2d20253149fe6258defad60306402d2fc23cb5':
    p.error('Requires inspected A4 MKII OS 1.56')
a.out.mkdir(parents=True,exist_ok=True)
from elekloader import formats
parsed,dev,_=formats.load(a.stock)
main=formats.main_image(parsed,dev)
link=a.out/'probe.ld'
link.write_text('SECTIONS { . = 0x47be0000; .text : { *(.probe_entry) *(.text*) *(.rodata*) } }\n')
subprocess.run([a.cross+'gcc','-mcpu=54418','-Os','-ffreestanding','-nostdlib',
                '-Wall','-Wextra','-Werror','-Wl,-T,'+str(link),
                str(module/'tests/native_step_probe.c'),'-o',str(a.out/'probe.elf')],check=True)
subprocess.run([a.cross+'objcopy','-O','binary',str(a.out/'probe.elf'),str(a.out/'probe.bin')],check=True)
code=(a.out/'probe.bin').read_bytes()
# Preserve whole original instructions locally; no stock bytes enter source.
entry=0x4007a1d2
offset=entry-dev.main_load
trampoline=main[offset:offset+6]+bytes.fromhex('4ef9')+(entry+6).to_bytes(4,'big')
pokes=[]
for address,data in ((0x47be0000,code),(0x47be8000,trampoline),(entry,bytes.fromhex('4ef947be0000')+main[offset+6:offset+8])):
    data+=bytes(-len(data)%4)
    for i in range(0,len(data),4):pokes+=['--poke',f'{address+i:x}={int.from_bytes(data[i:i+4],"big"):08x}']
env=dict(os.environ,DTEMU_FW=str(a.stock))
boot=a.emulator/'target/release/dtboot'
peek=a.emulator/'target/release/dtpeek'
snapshot=a.out/'transport.snap'
with (a.out/'transport.log').open('w') as log:
    subprocess.run([str(boot),str(a.stock),'--load',str(a.snapshot),'--instr','12G','--every','12G',
                    '--press','PLAY@3100M','--press','STOP@7000M','--press','PLAY@8000M',
                    '--save',str(snapshot),*pokes],check=True,stdout=log,stderr=subprocess.STDOUT,env=env)
s=subprocess.check_output([str(peek),str(snapshot),'mem','0x47bf0000',str(4+2048*16)],env=env,text=True)
data=bytes.fromhex(' '.join(line.split(': ',1)[1] for line in s.splitlines() if re.match(r'^[0-9a-f]{8}: ',line)))
words=[int.from_bytes(data[i:i+4],'big') for i in range(0,len(data),4)]
count=words[0]
assert 0<count<2048,'Probe missing or saturated'
records=[words[1+i*4:5+i*4] for i in range(count)]
tracks=[]
for track in range(6):
    steps=[r[2] for r in records if r[0]==track]
    assert steps and all(0<=v<64 for v in steps),'Invalid stock dispatch'
    tracks.append({'track':track+1,'calls':len(steps),'steps':steps,
                   'wraps':sum(a==63 and b==0 for a,b in zip(steps,steps[1:]))})
report={'scope':'candidate stock dispatch under PLAY STOP PLAY; observation only',
        'hardwareTested':False,'loopHookQualified':False,'tracks':tracks,
        'records':records}
(a.out/'transport.json').write_text(json.dumps(report,indent=2)+'\n')
print('PASS bounded stock dispatch observations; inspect restart transitions before integration')
