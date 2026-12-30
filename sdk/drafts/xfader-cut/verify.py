#!/usr/bin/env python3
"""XFADER CUT's gate (host only).

    python3 -B verify.py      # m68k-elf-as for the unit check; SKIPs that part without it

1. manifest.py patches nine stock sites, each behind a length and SHA-256 guard as long as its patch,
   and runtime.json answers ev_in_use, with the audio frame's site as the one that rests.
2. The offsets the source uses agree with each other, and no star is a value stock stores itself
   (0, 126 on XVOL, 127, or -1 for no lock).
3. unit.s assembles for ColdFire, defines every symbol a detour or runtime.json names, and
   references nothing undefined (the stock addresses are constants).

What it cannot see: the gestures, the text and the cut. Those results, from an emulator and from a
unit, are in TESTING.md.
"""
import ast
import json
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + 'xfader-cut: ' + name + (f' ({detail})' if detail and not ok else ''))
    if not ok:
        failed.append(name)


SITES = {0x40053130: ('xc_enc_a', 12), 0x400536D6: ('xc_enc_b', 10), 0x4004DA92: ('xc_box', 6),
         0x40053350: ('xc_pre_a', 6), 0x40053920: ('xc_pre_b', 6), 0x4003B484: ('xc_text', 8),
         0x400476FE: ('xc_knob_a', 12), 0x4004776E: ('xc_knob_b', 12), 0x4000CF40: ('xc_join', 10)}
source = (HERE / 'unit.s').read_text(encoding='utf-8')

# 1. the manifest and the hook
tree = ast.parse((HERE / 'manifest.py').read_text(encoding='utf-8'))
found = {}
for call in (n for n in ast.walk(tree) if isinstance(n, ast.Call) and getattr(n.func, 'id', '') == 'Detour'):
    guard = call.args[1]
    pad = next((k.value.value for k in call.keywords if k.arg == 'pad_to'), 6)
    ok = guard.args[0].value == call.args[0].value and guard.args[1].value == pad and len(guard.args[2].value) == 64
    found[call.args[0].value] = (call.args[3].value, pad if ok else None)
check('nine guarded detours, each guard as long as its patch', found == SITES, str(found))
runtime = json.loads((HERE / 'runtime.json').read_text(encoding='utf-8'))
check('runtime.json: ev_in_use -> xc_in_use only, and 0x4000cf40 rests',
      [(s['event'], s['fn']) for s in runtime['subscribe']] == [('ev_in_use', 'xc_in_use')] and runtime['rests'] == ['0x4000cf40'])

# 2. the constants
equ = {}
for name, value in re.findall(r'^\s*\.equ\s+(\w+),\s*([^|\n]+)', source, re.M):
    equ[name] = eval(value.strip(), {'__builtins__': {}}, dict(equ))  # numbers and earlier names only
check('MIN* and MAX* are not values stock stores', equ['MIN_STAR'] not in (0, 127) and equ['MAX_STAR'] not in (0, 127)
      and equ['PRE_MAX'] not in (0, 126, 127) and equ['MIN_STAR'] not in (equ['MAX_STAR'], equ['PRE_MAX']))
check('the B end is 0 to 2 and is left at 4', 2 * equ['STEP'] <= equ['B_IN'] < 3 * equ['STEP'] <= equ['B_HOLD'] < 4 * equ['STEP'])
check('the A end is 127 and is left at 125', equ['STEP'] <= equ['A_HOLD'] < 2 * equ['STEP'])

# 3. the unit
if not shutil.which('m68k-elf-as'):
    print('[SKIP] xfader-cut: no m68k-elf-as here, the unit is not assembled')
else:
    with tempfile.TemporaryDirectory() as tmp:
        obj = pathlib.Path(tmp) / 'unit.o'
        run = subprocess.run(['m68k-elf-as', '-mcpu=5475', '-o', str(obj), str(HERE / 'unit.s')],
                             capture_output=True, text=True)
        check('unit.s assembles', run.returncode == 0, run.stderr.strip())
        if run.returncode == 0:
            nm = subprocess.run(['m68k-elf-nm', str(obj)], capture_output=True, text=True, check=True).stdout
            defined = set(re.findall(r'^\S+ T (\S+)$', nm, re.M))
            wanted = {symbol for symbol, _ in SITES.values()} | {s['fn'] for s in runtime['subscribe']}
            check('every detour and runtime symbol is a global in the unit', wanted <= defined, f'missing {wanted - defined}')
            check('no undefined symbol', not re.findall(r'^\s+U (\S+)$', nm, re.M))

if failed:
    sys.exit(f'[FAIL] xfader-cut: {len(failed)} check(s)')
print('[PASS] xfader-cut: host checks (behaviour: TESTING.md)')
