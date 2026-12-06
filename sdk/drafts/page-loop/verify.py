#!/usr/bin/env python3
"""PAGE LOOP's gate (host only).

    python3 -B verify.py      # m68k-elf-as for the unit check; SKIPs that part without it

1. Every stock-site guard in manifest.py (address, length, SHA-256) is the stock bytes Hteah's manifest
   names at octabam ad1523f2 (upstream/modules/page-loop/manifest.py), and the port keeps each site
   ; octabam's layer repoint (SymbolRef, PL_KEYS) is gone.
2. runtime.json subscribes pl_key to module_key, and nothing else.
3. pageloop.s assembles for ColdFire, defines every symbol a detour or runtime.json names and
   references nothing undefined (the stock addresses are .set constants).

What it cannot see: the gesture and the looped page in time on a unit, or under ot_emu with the
base. upstream/tools/verify/verify_page_loop.py is octabam's emulator gate for that (8thmyth); it needs
octabam's image builder and is not run here. Those results go in TESTING.md.
"""
import ast
import hashlib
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
    print(('[PASS] ' if ok else '[FAIL] ') + 'page-loop: ' + name + (f' ({detail})' if detail and not ok else ''))
    if not ok:
        failed.append(name)


def calls(tree, name):
    return [n for n in ast.walk(tree) if isinstance(n, ast.Call) and getattr(n.func, 'id', None) == name]


def const(node):
    # upstream's H = bytes.fromhex, one argument written as "..".replace(" ", ""): evaluate the constant expression
    return eval(compile(ast.Expression(node), 'manifest', 'eval'), {'__builtins__': {}, 'H': bytes.fromhex, 'bytes': bytes})


ours = ast.parse((HERE / 'manifest.py').read_text())
theirs = ast.parse((HERE / 'upstream/modules/page-loop/manifest.py').read_text())

# 1. guards against upstream's stock bytes
up_sites = {const(c.args[0]): (const(c.args[1]), c.args[3].value) for c in calls(theirs, 'Detour')}
guards = {}
for c in calls(ours, 'stock_guard'):
    guards[const(c.args[0])] = (const(c.args[1]), c.args[2].value)
our_sites = {const(c.args[0]): c.args[3].value for c in calls(ours, 'Detour')}
check('the same six detour sites as upstream', set(our_sites) == set(up_sites), f'{sorted(map(hex, our_sites))}')
check('no poke (upstream has none)', not calls(ours, 'Poke'))
for addr, stock in [(a, e) for a, (e, _) in up_sites.items()]:
    length, digest = guards.get(addr, (None, None))
    check(f'guard {addr:#x} = upstream stock bytes ({len(stock)} bytes, SHA-256)',
          length == len(stock) and digest == hashlib.sha256(stock).hexdigest(), f'{length} {digest}')
for addr, symbol in our_sites.items():
    check(f'detour {addr:#x} -> {symbol}, as upstream', up_sites.get(addr, (None, None))[1] == symbol)
check('no layer repoint (SymbolRef / PL_KEYS) left', not calls(ours, 'SymbolRef')
      and 'PL_KEYS:' not in (HERE / 'pageloop.s').read_text())

# 2. runtime.json
runtime = json.loads((HERE / 'runtime.json').read_text())
check('runtime.json: module_key -> pl_key only',
      runtime.get('schema') == 1 and runtime.get('subscribe') == [{'event': 'module_key', 'fn': 'pl_key'}]
      and set(runtime) == {'schema', 'subscribe'})

# 3. the unit
if not shutil.which('m68k-elf-as'):
    print('[SKIP] page-loop: no m68k-elf-as here, the unit is not assembled')
else:
    with tempfile.TemporaryDirectory() as tmp:
        obj = pathlib.Path(tmp) / 'pageloop.o'
        run = subprocess.run(['m68k-elf-as', '-mcpu=54455', '-o', str(obj), str(HERE / 'pageloop.s')],
                             capture_output=True, text=True)
        check('pageloop.s assembles', run.returncode == 0, run.stderr.strip())
        if run.returncode == 0:
            nm = subprocess.run(['m68k-elf-nm', str(obj)], capture_output=True, text=True, check=True).stdout
            defined = set(re.findall(r'^\S+ T (\S+)$', nm, re.M))
            undefined = re.findall(r'^\s+U (\S+)$', nm, re.M)
            wanted = set(our_sites.values()) | {s['fn'] for s in runtime['subscribe']}
            check('every detour and runtime symbol is a global in the unit', wanted <= defined, f'missing {wanted - defined}')
            check('no undefined symbol', not undefined, f'{undefined}')

if failed:
    sys.exit(f'[FAIL] page-loop: {len(failed)} check(s)')
print('[PASS] page-loop: host checks (behaviour is not tested here: TESTING.md)')
