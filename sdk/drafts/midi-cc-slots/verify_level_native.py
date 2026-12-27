#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
from pathlib import Path
import sys,subprocess,selectors,json
sys.path.insert(0,str(Path(__file__).resolve().parent/'template'))
from bench import Bench
from usb_card_bench import UsbCardBench
import argparse
p=argparse.ArgumentParser(description='Native LEVEL UI/UART checks on a disposable emulator card only. No hardware transport.')
p.add_argument('--emulator',type=Path,required=True)
p.add_argument('--main',type=Path,required=True)
p.add_argument('--binding',type=Path,required=True,help="Exact base binding for the MAIN fixture, not the checkout latest base")
p.add_argument('--work',type=Path,required=True,help='Private folder containing package.mwrm, receipt.json and candidate-card.private.img seeded for TEST/TRIAL')
p.add_argument('--expect-saved-value',type=int,help='Require CC74 and this saved track-1 value after a fresh boot')
p.add_argument('--output',type=Path,required=True)
args=p.parse_args();root=args.work;out=args.output;out.mkdir(parents=True,exist_ok=False)
class Probe(Bench):
 response=UsbCardBench.response
 def __init__(self):
  self.out=out;self.log=[];self.rows=[0]*8;self.pending=b'';self.stdout_log=(out/'stdout.private.log').open('wb')
  self.port=subprocess.Popen([str(args.emulator),'--image',str(args.main),'--max','4000000000','--mkii','--boot-logo','--ms','7000','--load-ms','20000','--interactive','--internal-clock','--rtc','off','--main-level','off','--card',str(root/'candidate-card.private.img'),'--card-rw','--mount','--set','TEST','--project','TRIAL','--lcd',str(out/'lcd.bin')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=(out/'stderr.log').open('wb'))
  self.selector=selectors.DefaultSelector();self.selector.register(self.port.stdout,selectors.EVENT_READ);self.response(b'ready ')
 def context(self,label):
  print(label,{'layer':self.read(0x400bcd14,4).hex(),'src_setup':self.read(0x400bc6c0,4).hex(),'modal':self.read(0x460e7612,4).hex(),'midi':self.read(0x80000012,4).hex(),'track':self.read(0x100b14cc,1).hex()},flush=True)


b=Probe()
def tx():return bytes.fromhex(b.cmd('midi-tx').split(' ',1)[1])
def turn(delta):b.cmd(f'knob 54 {delta}');b.run(100)
def frame(name):
 b.run(300);at=int.from_bytes(b.read(0x400b9710,4),'big');(out/(name+'.lcd.bin')).write_bytes(b.read(at,1024))
try:
 receipt=json.loads((root/'receipt.json').read_text());b.symbols=receipt['symbols'];package=(root/'package.mwrm').read_bytes();image_at=76+4*len(receipt['hooks']);prefix=package[image_at:image_at+24]
 b.origin=0
 binding=json.loads(args.binding.read_text());pin=json.loads((Path(__file__).resolve().parent/'local-build.json').read_text())
 assert binding['identity']==pin['requiredBase'],'Fixture base does not match the module target'
 b.run(3000)
 for offset in range(0,131072,2048):
  data=b.read(binding['pool']+offset,2048);at=data.find(prefix)
  if at>=0:b.origin=binding['pool']+offset+at;break
 assert b.origin and b.number('loaded') and not b.number('recovery')
 b.press(0x32);b.press(0x31);b.run(1500)
 if not any(b.read(0x80000012,4)):b.press(0x35)
 b.press(0x27);b.press(0x10);b.channel(6);b.setup()
 frame('level-assignment-location-off');old=tx();b.press(0x3e);assert b.number('shown')==1
 print('initial choice',b.number('chosen_cc'),flush=True)
 if args.expect_saved_value is not None:
  assert b.number('chosen_cc')==75
  assert b.read(b.origin+b.symbols['state']+2468,1)==bytes([args.expect_saved_value])
  print('fresh process reload verified',flush=True)
 # Always select CC74 regardless of a previous scratch-card run.
 turn(-128);turn(-128);turn(-128);turn(-128);turn(-128)
 for d in [124,124,52]:turn(d)
 assert b.number('chosen_cc')==75
 frame('level-cc74-selector');b.press(0x31);assert b.number('shown')==0;b.run(3000);frame('level-assignment-location-cc')
 assert tx()==old,'Assignment sent MIDI'
 b.press(0x32);b.run(300);b.context('main before send');frame('main-context');b.press(0x22);b.run(300);b.context('after SRC');frame('after-src-context')
 # TRIG1 is code zero: verify both native pattern choice and grid entry.
 for pattern in [1,0]:
  b.key(0x2e,True);b.press(pattern);b.key(0x2e,False);b.run(1500)
  print('pattern selection',pattern+1,b.read(0x80000004,1).hex(),b.read(0x800065bd,4).hex(),flush=True)
  assert b.read(0x80000004,1)[0]==pattern,'Native pattern selection failed'
 b.press(0x10);b.press(0x29);b.run(500)
 base=int.from_bytes(b.read(0x46c82456,4),'big')
 def pattern_bytes():
  return b''.join(b.read(base+offset,min(2048,0x8ed8-offset)) for offset in range(0,0x8ed8,2048))
 before=pattern_bytes();b.press(0);b.run(500);added=pattern_bytes();frame('trig1-grid-entry')
 b.press(0);b.run(500);removed=pattern_bytes()
 changed=[i for i,(a,c) in enumerate(zip(before,added)) if a!=c]
 restored=[i for i in changed if added[i]!=removed[i] and before[i]==removed[i]]
 print('TRIG1 grid changes',[hex(i) for i in changed[:32]],'restored',[hex(i) for i in restored[:32]],flush=True)
 assert before[0x48d7]^added[0x48d7]==1,'MIDI step-1 mask did not toggle'
 assert removed[0x48d7]==before[0x48d7],'MIDI step-1 mask did not restore'
 b.press(0x29);b.run(500)
 print('TRIG1 pattern selection and grid entry/removal passed',flush=True)
 old=tx();turn(4);sent=tx()[len(old):];print('first turn',sent.hex(),flush=True)
 assert len(sent)==3 and sent[:2]==bytes.fromhex('b54a'),sent.hex()
 frame('level-cc74-value')
 def set_level(want):
  for _ in range(6):
   now=b.read(b.origin+b.symbols['state']+2468,1)[0]
   if now==want:return
   turn(max(-127,min(127,want-now)))
  raise AssertionError('LEVEL target not reached')
 set_level(0);frame('level-min')
 movement=[4,4,16,-4,1,-1,63,-127]
 expected=0
 for i,delta in enumerate(movement):
  before=tx();turn(delta);expected=max(0,min(127,expected+delta))
  sent=tx()[len(before):]
  assert sent in [bytes([0xb5,74,expected]),bytes([74,expected])],('MIDI movement',delta,sent.hex(),expected)
  assert b.read(b.origin+b.symbols['state']+2468,1)[0]==expected
  frame('midi-motion-'+str(i))
 set_level(64);frame('level-mid');b.run(3000);frame('level-idle')
 mid=(out/'level-mid.lcd.bin').read_bytes();idle=(out/'level-idle.lcd.bin').read_bytes()
 for x in range(44,59):
  for y in range(0,33):
   at=x*8+7-y//8;bit=1<<(y&7)
   assert mid[at]&bit==idle[at]&bit,'LEVEL display expired while idle'
 print('persistent LEV display verified after idle',flush=True)
 set_level(127);frame('level-max')
 old=tx();b.key(0x2d,True);turn(4);b.key(0x2d,False);assert tx()==old,'FUNC+LEVEL sent assigned CC'
 print('FUNC passthrough passed',flush=True)
 for d in [124]*5:turn(d)
 old=tx();turn(4);assert tx()==old,'Upper clamp sent duplicate'
 for d in [-128]*4:turn(d)
 old=tx();turn(-4);assert tx()==old,'Lower clamp sent duplicate'
 b.press(0x11);old=tx();turn(4);assert tx()==old,'OFF track sent assigned CC';frame('level-off-track')
 b.press(0x10);b.setup();b.press(0x3e);assert b.number('chosen_cc')==75;turn(4);b.press(0x32)
 b.press(0x3e);assert b.number('chosen_cc')==75;b.press(0x32)
 print('range, track isolation, cancel passed',flush=True)
 b.press(0x32)
 for key,label,want in [(0x22,'SRC',0x400bc6b8),(0x23,'ARP',0x400cfeb6),(0x24,'LFO',0x400bc030),(0x25,'FX1',0x400bc9b2),(0x26,'FX2',0x400bcce0)]:
  b.press(key);b.run(1200)
  layer=int.from_bytes(b.read(0x400bcd14,4),'big')
  if any(b.read(layer+8,4)):b.press(0x32);b.run(900)
  assert not any(b.read(layer+8,4))
  old=tx();turn(4);sent=tx()[len(old):];assert (len(sent)==3 and sent[:2]==bytes.fromhex('b54a')) or (len(sent)==2 and sent[0]==74),(label,sent.hex())
  b.run(1200)
  for _ in range(5):
   b.press(key);b.press(key);b.run(500)
   if any(b.read(want+8,4)):break
  assert any(b.read(want+8,4))
  old=tx();turn(4);assert tx()==old,(label,'setup sent own CC')
  b.press(0x32);b.run(1000)
  print(label,'main sends; SETUP passes stock',flush=True)
 b.press(0x35);assert not any(b.read(0x80000012,4));old=b.read(b.origin+b.symbols['state']+2468,8);turn(4);assert b.read(b.origin+b.symbols['state']+2468,8)==old;print('audio passthrough passed',flush=True);frame('audio-level')
 # Native audio LEVEL uses live state, separate from the bank-file cache.
 # Reach the lower clamp through panel turns, then capture matched values.
 turn(-127);turn(-127);b.run(1000);frame('audio-level-0')
 for i,delta in enumerate(movement):
  turn(delta);frame('audio-motion-'+str(i))
  actual=(out/('midi-motion-'+str(i)+'.lcd.bin')).read_bytes()
  reference=(out/('audio-motion-'+str(i)+'.lcd.bin')).read_bytes()
  for x in range(44,59):
   for y in range(33):
    at=x*8+7-y//8;bit=1<<(y&7)
    assert actual[at]&bit==reference[at]&bit,('native LEVEL response mismatch',delta,x,y)
 print('MIDI and audio LEVEL match for identical panel movement',flush=True)
 turn(64);b.run(1000);frame('audio-level-64')
 turn(63);b.run(1000);frame('audio-level-127')
 b.run(3000);frame('audio-level-idle')
 for value,midi_frame in [(0,'level-min'),(64,'level-idle'),(127,'level-max')]:
  reference=(out/('audio-level-'+str(value)+'.lcd.bin')).read_bytes()
  actual=(out/(midi_frame+'.lcd.bin')).read_bytes()
  for x in range(44,59):
   for y in range(33):
    at=x*8+7-y//8;bit=1<<(y&7)
    assert actual[at]&bit==reference[at]&bit,('audio LEV mismatch',value,x,y)
 print('native audio LEV pixels match at 0, 64 and 127',flush=True)
 b.press(0x35);b.run(1500)
 b.key(0x2d,True);b.press(0x1c);b.key(0x2d,False);b.run(1000);b.context('project menu');frame('project-menu');old=b.read(b.origin+b.symbols['state']+2468,8);turn(4);assert b.read(b.origin+b.symbols['state']+2468,8)==old;print('menu passthrough passed',flush=True);b.press(0x32)
 b.run(4000);print('saved LEVEL value',b.read(b.origin+b.symbols['state']+2468,8).hex(),flush=True)
 print('PASS native LEVEL assignment, CC bytes, clamp, modifiers, track isolation, cancel',flush=True)
finally:b.close()
