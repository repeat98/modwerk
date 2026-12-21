"""Run both source engines in the private base's real site 5 dispatcher."""
import sys
import subprocess
from pathlib import Path
from verify_native import SDK, link, MASK, SEED, STATE

sys.path.insert(0, str(SDK/'tests'))
from test_resident_engines import (ResidentEngines, resident_source, resident_dsp as dsp,
                                   placed, RECEIVER_ORIGIN, ACTIVE)


def check(tag, fixture):
    work = Path(fixture.work.name)
    assemble = fixture.packages.assemble
    loader = resident_source.load_loader()
    demand = dsp.place_resident(fixture.ob, tag, 0x2000, str(work), assemble, dsp.ALLOWED[tag])

    def receiver(size):
        text = loader.receiver_source(loader.RECEIVER.read_text(), (0x7c8, 0x7c9), size, tag=tag, ids=128,
                                      hook_control=dsp.receiver_control(demand), hook_reset=dsp.receiver_reset(demand))
        return assemble(text, RECEIVER_ORIGIN, str(work))

    size = demand['origin'] - receiver(1200)[1]['dltable']
    words, labels = receiver(size)
    control = labels['hookcontrol']
    stock = int(dsp.LEDGER['sites'][5]['exit'][tag], 16)
    steps = []

    def load(space, addr, values):
        steps.extend(f'{space} {addr+i} {v & MASK}' for i,v in enumerate(values))

    load('P', RECEIVER_ORIGIN, words)
    load('P', demand['origin'], demand['words'])
    load('P', labels['hookready'], [dsp.ALLOWED[tag]])
    unit, site = link(work)
    assert site == 5
    for bit, engine in [(4,fixture.ab),(16,unit)]:
        size -= len(engine['words'])
        assert size > 64
        load('P', labels['dltable']+size, placed(engine,tag,labels['dltable']+size,dsp.chain_exits(demand)[site]))
        steps.append(f"PKT {control} {bit} {size} {len(engine['words'])}")
    steps.append(f'PKT {control} 0 20 0')
    # Two saws, an open filter, four notes.
    record = [0x464c,0,0x4f54]+[0]*5+[0,4096,0,0,0]*2+[500,0]
    for step in (99535,125406,149133,187883):
        record += [step >> 16,step & 0xffff]*2+[16000,12000,12000,24000]
    for case in ('stock','analog','float','float-only','disabled'):
        if case == 'float-only':
            steps.append(f'PKT {control} 20 16 0')
        if case == 'disabled':
            steps.append(f'PKT {control} 16 0 0')
        steps.extend(['FILL x 0 32768 0','FILL y 0 32768 0','ZERO',*ACTIVE[4][:-2]])
        load('X', 0, [0]*32)
        load('X', STATE, SEED)
        load('X', fixture.ab['address'], fixture.ab['init'])
        if case == 'analog':
            steps.extend(ACTIVE[4][-2:])
        elif case != 'stock':
            load('X', 0x5000, record)
        steps.extend(['SP',f"GO {demand['labels']['hch5']} 400000 {stock+1}",'SP','DUMP x 0 32'])
    path = work/'float-chain.txt'
    path.write_text('\n'.join(steps)+'\n')
    result = subprocess.run([fixture.harness(),path],check=True,capture_output=True,text=True,timeout=60)
    rows = [line.split() for line in result.stdout.splitlines() if line.startswith(('SP ','S ','D ','A '))]
    assert [r[1] for r in rows if r[0]=='A'] == ['1']*5, rows[:4]
    assert [r[2] for r in rows if r[0]=='S'] == list('12221'), rows
    stack = [r[1] for r in rows if r[0]=='SP']
    print('hardware stack at the chain',set(stack))
    assert len(stack)==10 and stack[::2]==stack[1::2]
    audio = [list(map(int,r[3:])) for r in rows if r[0]=='D']
    assert len(audio)==5 and not any(audio[0]+audio[4])
    assert len(audio[2])==32 and any(audio[2]) and audio[2]==audio[3]
    assert audio[2][::2]==audio[2][1::2]
    print(tag, 'stock pass, Analog BD exit, FLOAT stereo with and without Analog BD, disabled pass, stack balanced')


if __name__ == '__main__':
    ResidentEngines.setUpClass()
    try:
        for core in 'AB':
            check(core,ResidentEngines)
    finally:
        ResidentEngines.tearDownClass()
