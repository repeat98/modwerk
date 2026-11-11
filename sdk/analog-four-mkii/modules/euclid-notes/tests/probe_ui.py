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
    sources = ['stock_ui.c', 'stock_a4.c', 'engine.c', 'ui.c', 'display.c',
               'settings_codec.c', 'store_a4.c']
    for name in sources:
        shutil.copyfile(MODULE/'src'/name, package/name)
    for header in (MODULE/'src').glob('*.h'):
        shutil.copyfile(header, package/header.name)
    shutil.copyfile(MODULE/'tests/native_ui.c', package/'native_ui.c')
    tables = [('core_pages', 'en_euclid_page'), ('core_pages', 'en_vary_page'),
              ('core_view_pages', 'en_euclid_view'), ('core_view_pages', 'en_vary_view')]
    declaration = {'id': 'euclid-ui-probe', 'version': '0.1', 'title': 'Euclid UI probe',
                   'category': 'Tests', 'license': 'GPL-3.0-or-later',
                   'device': 'analog-four-mk2', 'os': '1.56',
                   'sources': sources+['native_ui.c'],
                   'cflags': ['-Os', '-mcpu=54418', '-Wextra', '-Werror'],
                   'subscribe': [{'event': 'ev_tick', 'fn': 'en_ui_test_tick', 'order': 60}],
                   'contribute': [{'to': table, 'order': 60+i, 'data': '00000000',
                                   'relocs': [[0, 'abs32', 'sym:'+symbol, 0]]}
                                  for i, (table, symbol) in enumerate(tables)],
                   'requires': ['core'], 'resources': {'core': '0.2'},
                   'storage': [{'sym': 'en_a4_preferences', 'scope': 'track', 'bits': 16}]+
                              [{'sym': 'en_a4_variation_t'+str(i), 'scope': 'pattern', 'bits': 30}
                               for i in range(1, 5)]}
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
                   package/'out/euclid-ui-probe-0.1.elemod', '--out', image,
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
    defaults = [0, 16, 4, 0, 8, 0, 1, 0, 0, 100, 0, 100, 0, 0, 100, 80, 120]
    assert settings(euclid, 0) == defaults, 'Initial settings differ'
    vary = drive('vary', euclid, '600M', '--turn', '0:4@3550Mx1',
                 '--turn', '1:4@3570Mx1', '--turn', '7:-12@3590Mx1',
                 '--turn', '8:8@3610Mx1', '--press', 'NOTE@3650M',
                 '--turn', '2:4@3750Mx1', '--turn', '0:4@3770Mx1',
                 '--turn', '3:4@3790Mx1')
    expected = [1, 17, 4, 0, 8, 0, 1, 253, 2, 100, 1, 100, 1, 1, 100, 80, 120]
    assert settings(vary, 0) == expected, 'Native encoder mapping differs'
    menu = drive('global-menu', vary, '200M', '--press', 'GLOBAL@4150M')
    second = drive('track-two', menu, '600M', '--press', 'NO@4350M',
                   '--press', 'TRACK2@4450M', '--press', 'NOTE@4550M',
                   '--press', 'NOTE@4650M', '--press', 'NOTE@4750M',
                   '--turn', '1:8@4800Mx1')
    assert settings(second, 0) == expected, 'Track change altered track one'
    second_expected = defaults.copy()
    second_expected[1] = 18
    assert settings(second, 1) == second_expected, 'Track two encoder did not target track two'
    assert int.from_bytes(memory(second, 0x47bff100, 4), 'big') == 3, 'Native core storage round trip failed'
    fx = drive('fx-note', second, '600M', '--press', 'FX@4950M',
               '--press', 'NOTE@5050M', '--press', 'NOTE@5150M', '--press', 'NOTE@5250M')
    assert settings(fx, 0) == expected and settings(fx, 1) == second_expected
    drive('return-track-one', fx, '500M', '--press', 'TRACK1@5550M')
    own_sources = ['src/'+name for name in sources]+['src/stock_ui.h', 'src/stock_a4.h',
                   'src/engine.h', 'src/ui.h', 'src/display.h', 'src/store_a4.h',
                   'src/settings_codec.h', 'tests/native_ui.c', 'tests/probe_ui.py']
    report = {'kind': 'native-ui-only-probe', 'hardwareTested': False,
              'sequencerImplemented': False, 'coreRevision': rev, 'stockSha256': STOCK_SHA,
              'privateBuildSha256': hashlib.sha256(image.read_bytes()).hexdigest(),
              'sourceSha256': {name: hashlib.sha256((MODULE/name).read_bytes()).hexdigest()
                               for name in own_sources},
              'assertions': ['default settings', 'encoder mapping including octave bounds',
                             'pitch/velocity loop options', 'independent track settings',
                             'FX selection preserves synth settings',
                             'core storage write/read round trip on two tracks'],
              'visualReviewRequired': ['euclid', 'vary', 'global-menu', 'track-two',
                                       'fx-note', 'return-track-one'],
              'buildLog': build_log.strip(), 'linkLog': link_log.strip()}
    (a.out/'ui-evidence.json').write_text(json.dumps(report, indent=2)+'\n')
    print('PASS native UI controls and track isolation. Inspect the six PNGs; not sequencer qualification.')


if __name__ == '__main__':
    main()
