#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Build and exercise a UI-only A4 emulator probe using pinned core-a4 0.2.
All firmware, packages, snapshots and logs stay outside the repository.
No hardware access, downloads or uploads. This is not the complete module.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys

MODULE = Path(__file__).resolve().parents[1]
REPO = MODULE.parents[3]
STOCK_SHA = '5aea489db3e747547f71d5e08a2d20253149fe6258defad60306402d2fc23cb5'
CORE_REV = 'f02be99b631f4869133dc014af5b290d372b8a4a'


def main():
    p = argparse.ArgumentParser(description=__doc__)
    for flag in ('stock', 'elekloader', 'emulator', 'out'):
        p.add_argument('--'+flag, type=Path, required=True)
    p.add_argument('--cross', default='m68k-elf-')
    a = p.parse_args()
    for name in ('stock', 'elekloader', 'emulator', 'out'):
        setattr(a, name, getattr(a, name).resolve())
    sys.path.insert(0, str(REPO/'sdk'))
    import firmware_codec
    firmware_codec.use_elekloader(a.elekloader)
    if a.out == REPO or REPO in a.out.parents:
        p.error('--out must be outside the repository')
    if hashlib.sha256(a.stock.read_bytes()).hexdigest() != STOCK_SHA:
        p.error('This probe requires the inspected stock A4 MKII OS 1.56')
    rev = subprocess.check_output(['git', '-C', str(a.elekloader), 'rev-parse', 'HEAD'], text=True).strip()
    if rev != CORE_REV:
        p.error('Use the pinned elekloader checkout at '+CORE_REV)
    a.out.mkdir(parents=True, exist_ok=True)
    package = a.out/'package'
    package.mkdir(exist_ok=True)
    sources = ['stock_ui.c', 'stock_a4.c', 'engine.c', 'ui.c', 'display.c', 'apply_a4.c']
    for name in sources:
        shutil.copyfile(MODULE/'src'/name, package/name)
    for header in (MODULE/'src').glob('*.h'):
        shutil.copyfile(header, package/header.name)
    shutil.copyfile(MODULE/'src/main.c', package/'native_ui.c')
    tables = [('core_pages', 'en_euclid_page'), ('core_pages', 'en_vary_page'),
              ('core_view_pages', 'en_euclid_view'), ('core_view_pages', 'en_vary_view')]
    declaration = {'id': 'euclid-notes', 'version': '0.1.0-experimental', 'title': 'Euclid UI probe',
                   'category': 'Tests', 'license': 'GPL-3.0-or-later',
                   'device': 'analog-four-mk2', 'os': '1.56',
                   'sources': sources+['native_ui.c'],
                   'cflags': ['-Os', '-mcpu=54418', '-Wextra', '-Werror'],
                   'subscribe': [{'event': 'ev_tick', 'fn': 'en_tick', 'order': 60}],
                   'contribute': [{'to': table, 'order': 60+i, 'data': '00000000',
                                   'relocs': [[0, 'abs32', 'sym:'+symbol, 0]]}
                                  for i, (table, symbol) in enumerate(tables)],
                   'requires': ['core'], 'resources': {'core': '0.2'},
                   }
    (package/'mod.json').write_text(json.dumps(declaration, indent=2)+'\n')
    env = dict(os.environ, ELEKLOADER_CROSS=a.cross, DTEMU_FW=str(a.stock))

    def run(args, name, **kwargs):
        with (a.out/(name+'.log')).open('w') as log:
            subprocess.run(list(map(str, args)), check=True, stdout=log,
                           stderr=subprocess.STDOUT, env=env, timeout=120, **kwargs)
        return (a.out/(name+'.log')).read_text()

    def elekloader_command(module, *args):
        return [sys.executable, MODULE/'tests/elekloader_cli.py', a.elekloader, module, *args]

    core = a.elekloader/'mods/core-a4'
    run(elekloader_command('elekloader.sdk.build', core, '--stock', a.stock), 'build-core')
    build_log = run(elekloader_command('elekloader.sdk.build', package,
                    '--stock', a.stock), 'build-ui')
    image = a.out/'ui-only.syx'
    link_log = run(elekloader_command('elekloader.patch', '--stock', a.stock,
                   '--mod', core/'out/core-0.2.elemod', '--mod',
                   package/'out/euclid-notes-0.1.0-experimental.elemod', '--out', image,
                   '--version', 'EU01'), 'link-ui')
    # analog-emu recognizes the exact stock A4 hash, but not modified A4 images.
    # Keep its verified stock profile and replace the linked main image in RAM
    # before the first instruction. No emulator source/profile check is changed.
    from elekloader import formats
    parsed, dev, _ = formats.load(a.stock)
    before = formats.main_image(parsed, dev)
    after = formats.main_image(formats.parse(image, dev), dev)
    after += bytes(-len(after) % 4)
    before += bytes(len(after)-len(before))
    pokes = [f'{dev.main_load+i:x}={int.from_bytes(after[i:i+4], "big"):08x}'
             for i in range(0, len(after), 4) if after[i:i+4] != before[i:i+4]]
    boot = a.emulator/'target/release/dtboot'
    peek = a.emulator/'target/release/dtpeek'
    initial = a.out/'initial.snap'
    for start in range(0, len(pokes), 1500):
        args = [boot, a.stock, '--instr', '0', '--save', initial]
        if start:
            args += ['--load', initial]
        for value in pokes[start:start+1500]:
            args += ['--poke', value]
        run(args, 'prepare-'+str(start))

    def drive(name, snapshot, duration, *events):
        target = a.out/(name+'.snap')
        env['DTBOOT_END_PNG'] = str(a.out/(name+'.png'))
        run([boot, a.stock, '--load', snapshot, '--instr', duration,
             '--every', duration, '--save', target, *events], name)
        return target

    def memory(snapshot, address, size):
        text = subprocess.check_output([str(peek), str(snapshot), 'mem',
                                        hex(address), str(size)], env=env, text=True)
        return bytes.fromhex(' '.join(line.split(': ', 1)[1] for line in text.splitlines()
                                      if re.match(r'^[0-9a-f]{8}: ', line)))

    def settings(snapshot, track):
        return list(memory(snapshot, 0x47bff000+track*32, 17))

    euclid = drive('euclid', initial, '3500M', '--press', 'NOTE@3100M',
                   '--press', 'NOTE@3200M', '--press', 'NOTE@3300M')
    raw=0x4066ac36
    before=memory(euclid,raw,6*0x3b1)
    occupied=drive('occupied',euclid,'500M','--press','NOTE@3550M','--turn','9:4@3650Mx1')
    assert memory(occupied,raw,6*0x3b1)==before,'Occupied track was modified'
    # Model an empty track in the emulator only; ordinary stock clear workflow
    # still needs qualification. All non-flag bytes remain stock baseline.
    pokes=[]
    for offset in range(0,128,4):pokes+=['--poke',f'{raw+offset:x}=00000000']
    empty=drive('empty',occupied,'100M',*pokes)
    baseline=memory(empty,raw,6*0x3b1)
    generated=drive('generated',empty,'300M','--turn','9:4@4150Mx1')
    data=memory(generated,raw,6*0x3b1)
    assert data[0x3b1:]==baseline[0x3b1:],'Other tracks changed'
    length=int.from_bytes(data[0x1c5:0x1c7],'big')
    hits=[]
    for i in range(length):
        on=bool(int.from_bytes(data[i*2:i*2+2],'big')&1)
        if on:
            hits.append(i)
            assert 60<=data[0x80+i]<=71 and data[0x80+i]%12 in (0,2,4,5,7,9,11)
            assert data[0xc0+i]==100 and data[0x100+i]==6
    assert len(hits)==4,('Wrong hit count',length,hits)
    again=drive('occupied-again',generated,'300M','--turn','9:4@4450Mx1')
    assert memory(again,raw,6*0x3b1)==data,'Second generation changed occupied track'
    playing=drive('playing-empty',empty,'300M','--press','PLAY@4150M')
    blocked=drive('running-blocked',playing,'300M','--turn','9:4@4450Mx1')
    assert memory(blocked,raw,6*0x3b1)==memory(playing,raw,6*0x3b1),'Running generation modified pattern'
    variation_base=drive("variation-base",initial,"3500M")
    variation_records=[]
    for track in range(4):
        target=raw+track*0x3b1
        clear=[]
        for offset in range(0,128,4):clear+=['--poke',f'{target+offset:x}=00000000']
        trial=drive('variation-track-'+str(track+1),variation_base,'1100M',
                    '--press',f'TRACK{track+1}@3550M',
                    '--press','NOTE@3650M','--press','NOTE@3750M','--press','NOTE@3850M',
                    '--turn','2:28@3900Mx1','--turn','7:-12@3920Mx1',
                    '--turn','8:8@3940Mx1','--turn','3:12@3960Mx1',
                    '--press','NOTE@4000M','--turn','2:4@4050Mx1',
                    '--turn','9:4@4200Mx1',*clear)
        result=memory(trial,raw,6*0x3b1)
        original=memory(variation_base,raw,6*0x3b1)
        for other in range(6):
            if other!=track:assert result[other*0x3b1:(other+1)*0x3b1]==original[other*0x3b1:(other+1)*0x3b1]
        t=result[track*0x3b1:(track+1)*0x3b1]
        n=int.from_bytes(t[0x1c5:0x1c7],'big')
        positions=[i for i in range(n) if int.from_bytes(t[i*2:i*2+2],'big')&1]
        assert len(positions)==min(11,n),(track,n,positions)
        for i in range(n):
            assert (i in positions)==(((i+n-3)%n*min(11,n))%n<min(11,n)),'Rotation differs'
        for i in positions:
            assert 24<=t[0x80+i]<=95 and t[0x80+i]%12 in (0,2,4,5,7,9,11)
            assert 80<=t[0xc0+i]<=120
        variation_records.append({'track':track+1,'length':n,'hits':positions,'randomVelocityBounds':[80,120],'octaves':[-3,2]})
    cleared=drive('stock-cleared',generated,'500M','--press','RECORD@4450M',
                  '--press','FUNC@4550M:250M','--press','PLAY@4600M')
    cleared_data=memory(cleared,raw,6*0x3b1)
    assert all(not(cleared_data[i*2+1]&3) for i in range(64))
    assert cleared_data[0x3b1:]==data[0x3b1:],'Stock clear altered other tracks'
    regenerated=drive('stock-regenerated',cleared,'500M','--turn','9:4@5000Mx1')
    regen=memory(regenerated,raw,6*0x3b1)
    assert sum(bool(regen[i*2+1]&1) for i in range(64))==4,'Stock cleared track rejected'
    assert regen[0x3b1:]==data[0x3b1:]
    report={'hardwareTested':False,'integratedMinimalBuild':True,
            'imageSha256':hashlib.sha256(image.read_bytes()).hexdigest(),
            'assertions':['occupied track rejected','empty stopped track generates four hits',
                          'C major middle octave','fixed velocity and half-step gate',
                          'five other tracks unchanged','second generation rejected',
                          'playing transport rejected','stock clear and regeneration'],
            'length':length,'hits':hits,'variationTracks':variation_records,'buildLog':build_log,'linkLog':link_log}
    (a.out/'minimal-evidence.json').write_text(json.dumps(report,indent=2)+'\n')
    print('PASS integrated minimal generation and guards; hardware and save/reload untested')

if __name__=='__main__':main()
