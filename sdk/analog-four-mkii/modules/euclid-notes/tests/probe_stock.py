#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Reproduce OS 1.56 stock UI/setter observations using local analog-emu.

No firmware is downloaded or uploaded. All snapshots/screens/logs go to --out,
which must be outside the checkout. This tests stock, not Euclid Notes firmware.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess

STOCK_SHA256 = '5aea489db3e747547f71d5e08a2d20253149fe6258defad60306402d2fc23cb5'
SETTERS = {'note': (0, 0x400b540e, 0x80),
           'velocity': (1, 0x400b549e, 0xc0),
           'length': (2, 0x400b552e, 0x100)}
ROOT = Path(__file__).resolve().parents[5]


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--stock', type=Path, required=True)
    p.add_argument('--emulator', type=Path, required=True,
                   help='analog-emu checkout with release dtboot/dtpeek binaries')
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--cross', help='Optional ColdFire prefix: also run the native bridge probe')
    a = p.parse_args()
    a.stock, a.emulator, a.out = (x.resolve() for x in (a.stock, a.emulator, a.out))
    if a.out == ROOT or ROOT in a.out.parents:
        p.error('--out must be outside the repository: snapshots contain stock data')
    if hashlib.sha256(a.stock.read_bytes()).hexdigest() != STOCK_SHA256:
        p.error('Stock hash differs from the inspected A4 MKII OS 1.56')
    a.out.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ, DTEMU_FW=str(a.stock))
    boot = a.emulator/'target/release/dtboot'
    peek = a.emulator/'target/release/dtpeek'

    def run_boot(name, *args):
        snapshot = a.out/f'{name}.snap'
        log = a.out/f'{name}.log'
        with log.open('w') as f:
            subprocess.run([str(boot), str(a.stock), *map(str, args),
                            '--save', str(snapshot)], check=True, stdout=f,
                           stderr=subprocess.STDOUT, timeout=120,
                           env=dict(env, DTBOOT_END_PNG=str(a.out/f'{name}.png')))
        return snapshot, log.read_text()

    def memory(snapshot, address, count):
        s = subprocess.check_output([str(peek), str(snapshot), 'mem',
                                     hex(address), str(count)], env=env, text=True)
        data = bytes.fromhex(' '.join(line.split(': ', 1)[1]
                                    for line in s.splitlines()
                                    if re.match(r'^[0-9a-f]{8}: ', line)))
        if len(data) != count:
            raise RuntimeError('Unexpected dtpeek memory output')
        return data

    def word(data, offset):
        return int.from_bytes(data[offset:offset+4], 'big')

    baseline, _ = run_boot('stock', '--instr', '3G', '--every', '3G')
    page, _ = run_boot('note-page', '--load', baseline, '--instr', '250M',
                       '--every', '250M', '--press', 'NOTE@3010M',
                       '--press', 'RECORD@3070M')
    records = []
    native_records = []
    pattern_records = []
    # Every experiment starts at the same state; absolute emulator clocks
    # continue across snapshot loads. A4 TRACK1 is a track; T1 is trig step 1.
    for track in range(1, 5):
        for name, (encoder, setter, offset) in SETTERS.items():
            label = f'track-{track}-{name}'
            snap, log = run_boot(label, '--load', page, '--instr', '600M',
                                '--every', '600M', '--press', f'TRACK{track}@3260M',
                                '--press', 'T1@3320M:400M', '--nudge',
                                f'{encoder}:1@3390Mx5/30M', '--break', hex(setter))
            if f'BREAK at 0x{setter:08x}' not in log:
                raise RuntimeError(f'{label}: expected setter was not called; inspect local log')
            match = re.search(r'stack at a7=[0-9a-f]+: ([0-9a-f ]+)', log)
            if not match:
                raise RuntimeError(f'{label}: missing call arguments')
            ret, obj, step, value, *_ = [int(x, 16) for x in match[1].split()]
            data = memory(snap, obj, 0x50)
            if word(data, 0) != 0x401a52c4 or step != 0:
                raise RuntimeError(f'{label}: unexpected Track vtable or step')
            raw = word(data, 0x10)
            parent = word(data, 0x4c)
            if obj != parent + 0x70 + (track-1)*0x68:
                raise RuntimeError(f'{label}: selected track does not match parent layout')
            before = memory(snap, raw, 0x3b1)
            finished, _ = run_boot(label+'-finished', '--load', snap,
                                   '--instr', '200M', '--every', '200M')
            after = memory(finished, raw, 0x3b1)
            if after[offset] != value:
                raise RuntimeError(f'{label}: setter result differs from argument')
            changed = [i for i in range(len(before)) if before[i] != after[i]]
            if any(i != offset for i in changed):
                raise RuntimeError(f'{label}: unexpected other raw track edits: {changed}')
            records.append({'track': track, 'parameter': name,
                            'setter': hex(setter), 'caller_return': hex(ret),
                            'raw_offset': hex(offset), 'step': step,
                            'before': before[offset], 'after': after[offset],
                            'expected': value, 'changed_offsets': changed})
            print(f'{label}: stock setter and track selection verified', flush=True)
    if a.cross:
        module = Path(__file__).resolve().parents[1]
        linker = a.out/'probe.ld'
        linker.write_text('SECTIONS { . = 0x47be0000; .text : { *(.probe_entry) '
                          '*(.text*) *(.rodata*) } .data : { *(.data*) } '
                          '.bss : { *(.bss*) } }\n')
        subprocess.run([a.cross+'gcc', '-mcpu=54418', '-Os', '-ffreestanding',
                        '-fno-builtin', '-fno-common', '-nostdlib', '-Wall', '-Wextra',
                        '-Werror', '-I'+str(module/'src'), '-Wl,-T,'+str(linker),
                        str(module/'tests/native_probe.c'), str(module/'src/stock_a4.c'),
                        '-o', str(a.out/'probe.elf')], check=True)
        subprocess.run([a.cross+'objcopy', '-O', 'binary', str(a.out/'probe.elf'),
                        str(a.out/'probe.bin')], check=True)
        code = (a.out/'probe.bin').read_bytes()
        code += bytes(-len(code) % 4)
        if len(code) >= 0x1f000:
            raise RuntimeError('Probe overlaps its emulator-only result mailbox')
        # Redirect the NOTE editor's call target, not the stock setter itself.
        # This private RAM experiment is deliberately not a module patch claim.
        pokes = ['--poke', '4009ede4=47be0000']
        for i in range(0, len(code), 4):
            pokes += ['--poke', f'{0x47be0000+i:x}={word(code, i):08x}']
        for track in range(1, 5):
            snap, _ = run_boot(f'native-track-{track}', '--load', page,
                               '--instr', '600M', '--every', '600M', '--press',
                               f'TRACK{track}@3260M', '--press', 'T1@3320M:400M',
                               '--nudge', '0:1@3390Mx1', *pokes)
            result = memory(snap, 0x47bff000, 16)
            if word(result, 0) != 0x45554e31 or word(result, 4) != track-1:
                raise RuntimeError(f'Native bridge failed for track {track}')
            obj = word(result, 8)
            raw = word(memory(snap, obj, 0x14), 0x10)
            if memory(snap, raw+0x80, 1)[0] != word(result, 12):
                raise RuntimeError('Native note result differs from supplied value')
            if memory(snap, raw+0xc0, 1)[0] != 91:
                raise RuntimeError('Native velocity result differs from supplied value')
            native_records.append({'track': track, 'note': word(result, 12),
                                   'velocity': 91, 'invalid_and_stale_rejected': True})
            print(f'track-{track}: compiled native bridge passed', flush=True)
        subprocess.run([a.cross+'gcc', '-mcpu=54418', '-Os', '-ffreestanding',
                        '-fno-builtin', '-fno-common', '-nostdlib', '-Wall', '-Wextra',
                        '-Werror', '-I'+str(module/'src'), '-Wl,-T,'+str(linker),
                        str(module/'tests/native_pattern_probe.c'), str(module/'src/stock_a4.c'),
                        str(module/'src/engine.c'), str(module/'src/apply_a4.c'), '-o', str(a.out/'pattern-probe.elf')], check=True)
        subprocess.run([a.cross+'objcopy', '-O', 'binary', str(a.out/'pattern-probe.elf'),
                        str(a.out/'pattern-probe.bin')], check=True)
        code = (a.out/'pattern-probe.bin').read_bytes()
        code += bytes(-len(code) % 4)
        if len(code) >= 0x1f000:
            raise RuntimeError('Pattern probe overlaps its mailbox')
        pokes = ['--poke', '4009ede4=47be0000']
        for i in range(0, len(code), 4):
            pokes += ['--poke', f'{0x47be0000+i:x}={word(code, i):08x}']
        for track in range(1, 5):
            snap, _ = run_boot(f'pattern-track-{track}', '--load', page,
                               '--instr', '600M', '--every', '600M', '--press',
                               f'TRACK{track}@3260M', '--press', 'T1@3320M:400M',
                               '--nudge', '0:1@3390Mx1', *pokes)
            result = memory(snap, 0x47bff000, 16)
            if word(result,0)!=0x45555031 or word(result,4)!=track-1:
                raise RuntimeError(f'Pattern generation failed for track {track}')
            obj=word(result,8)
            raw=word(memory(snap,obj,0x14),0x10)
            base=raw-(track-1)*0x3b1
            before=memory(page,base,6*0x3b1)
            after=memory(snap,base,6*0x3b1)
            for other in range(6):
                if other!=track-1:
                    assert before[other*0x3b1:(other+1)*0x3b1]==after[other*0x3b1:(other+1)*0x3b1], 'Other track altered'
            data=memory(snap,raw,0x3b1)
            notes=memory(snap,0x47bff100,64)
            velocities=memory(snap,0x47bff140,64)
            hits=0
            for step in range(64):
                on=(step*20)%64<20
                assert bool(int.from_bytes(data[step*2:step*2+2],'big')&1)==on
                if on:
                    hits+=1
                    assert data[0x80+step]==notes[step] and 24<=notes[step]<=95
                    assert notes[step]%12 in (0,2,4,5,7,9,11)
                    assert data[0xc0+step]==velocities[step] and 80<=velocities[step]<=120
                    assert data[0x100+step]==6, 'Default half-step duration differs'
            assert hits==20 and int.from_bytes(data[0x1c5:0x1c7],'big')==64
            pattern_records.append({'track':track,'steps':64,'hits':hits,
                                    'scale':'C major','octaves':[-3,2],
                                    'velocity_bounds':[80,120],'length_code':6,
                                    'other_five_tracks_unchanged':True})
            print(f'track-{track}: 20/64 native trigs, pitch/velocity/length and isolation passed',flush=True)
    module = Path(__file__).resolve().parents[1]
    source_hashes = {name: hashlib.sha256((module/name).read_bytes()).hexdigest()
                     for name in ('src/stock_a4.c', 'src/stock_a4.h',
                                  'tests/native_probe.c', 'tests/native_pattern_probe.c', 'src/engine.c',
                                  'src/engine.h', 'tests/probe_stock.py')}
    report = {'stock_sha256': STOCK_SHA256, 'scope': 'stock UI setters and optional native bridge',
              'hardware_tested': False, 'module_tested': False, 'observations': records,
              'native_bridge': native_records, 'native_patterns': pattern_records, 'source_sha256': source_hashes}
    (a.out/'stock-setters.json').write_text(json.dumps(report, indent=2)+'\n')
    print('PASS: twelve stock setter probes. This does not qualify a module.')


if __name__ == '__main__':
    main()
