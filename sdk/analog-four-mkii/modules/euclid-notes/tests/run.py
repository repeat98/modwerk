#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Host behavior/sanitizer checks and optional ColdFire object measurement.
Does not build firmware or claim device qualification. Outputs stay in temp.
"""
import argparse
import pathlib
import shutil
import subprocess
import struct
import tempfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
p = argparse.ArgumentParser()
p.add_argument('--cross', default='m68k-elf-', help='GCC/binutils prefix')
p.add_argument('--out', type=pathlib.Path, help='Keep PBM previews and object report here')
a = p.parse_args()
cc = shutil.which('clang') or shutil.which('cc')
if not cc:
    raise SystemExit('A host C compiler is required')

def run(args, **kw):
    return subprocess.run([str(x) for x in args], check=True, **kw)

with tempfile.TemporaryDirectory(prefix='euclid-notes-') as tmp:
    out = a.out.resolve() if a.out else pathlib.Path(tmp)
    out.mkdir(parents=True, exist_ok=True)
    src = [ROOT/'src'/f'{x}.c' for x in ('engine','ui','display')]
    flags = ['-std=c11','-O1','-Wall','-Wextra','-Werror','-fsanitize=address,undefined','-I'+str(ROOT/'src')]
    run([cc,*flags,*src,ROOT/'tests/test_engine.c','-o',out/'test-engine'])
    run([out/'test-engine'])
    run([cc,*flags,ROOT/'src/engine.c',ROOT/'src/settings_codec.c',
         ROOT/'tests/test_settings_codec.c','-o',out/'test-settings'])
    run([out/'test-settings'])
    run([cc,*flags,*src,ROOT/'tests/render.c','-o',out/'render'])
    for i, name in enumerate(('euclid','vary')):
        with (out/f'{name}.pbm').open('w') as f:
            run([out/'render',i],stdout=f)
    cross = shutil.which(a.cross+'gcc')
    if cross:
        run([cross,'-mcpu=54418','-Os','-ffreestanding','-I'+str(ROOT/'src'),'-c',
             ROOT/'tests/sizes.c','-o',out/'sizes.o'])
        run([a.cross+'objcopy','-O','binary','--only-section=.rodata',out/'sizes.o',out/'sizes.bin'])
        sizes=struct.unpack('>4I',(out/'sizes.bin').read_bytes())
        print('ColdFire ABI: settings=%d pattern=%d cursor=%d snapshot=%d bytes' % sizes)
        (out/'target-sizes.txt').write_text(str(sizes)+'\n')
        objects = []
        for source in src:
            obj = out/(source.stem+'.o'); objects.append(obj)
            run([cross,'-mcpu=54418','-Os','-ffreestanding','-fno-builtin','-fno-common',
                 '-Wall','-Wextra','-Werror','-fstack-usage','-c',source,'-o',obj])
        result=run([a.cross+'size',*objects],capture_output=True,text=True)
        print(result.stdout)
        (out/'object-sizes.txt').write_text(result.stdout)
        print('Object sizes exclude the unimplemented adapter, linker padding and core; not a final mod-memory figure.')
    else:
        print('ColdFire compilation NOT RUN: install m68k-elf-gcc or set --cross.')
