#!/usr/bin/env python3
"""Rebuild braids_*.s from an eurorack checkout (commit 08460a6):  python3 engine/regen.py <eurorack>"""
import pathlib, subprocess, sys, tempfile, shutil

HERE = pathlib.Path(__file__).resolve().parent
OUT = HERE.parent
FLAGS = ['-mcpu=54455', '-msoft-float', '-O2', '-fno-exceptions', '-fno-rtti', '-fno-threadsafe-statics', '-fno-pic',
         '-fno-pie', '-fno-stack-protector', '-fomit-frame-pointer', '-fno-jump-tables', '-fno-asynchronous-unwind-tables',
         '-fno-weak', '-ffreestanding', '-fno-builtin', '-fno-common', '-fno-ident', '-fno-tree-loop-distribute-patterns',
         '-DTEST']
UNITS = {'braids_res': 'braids/resources.cc', 'braids_ana': 'braids/analog_oscillator.cc',
         'braids_dig': 'braids/digital_oscillator.cc', 'braids_mac': 'braids/macro_oscillator.cc',
         'braids_rnd': 'stmlib/utils/random.cc', 'braids_glue': 'braids_glue.cc'}

with tempfile.TemporaryDirectory() as td:
    tree = pathlib.Path(td) / 'src'
    subprocess.run([sys.executable, '-B', str(HERE / 'gen_tables.py'), sys.argv[1], str(tree)], check=True)
    subprocess.run([sys.executable, '-B', str(HERE / 'aligera.py'), str(tree)], check=True)
    shutil.copy(HERE / 'braids_glue.cc', tree / 'braids_glue.cc')
    for name, source in UNITS.items():
        asm = pathlib.Path(td) / (name + '.s')
        subprocess.run(['m68k-linux-gnu-g++', *FLAGS, '-I', '.', '-S', source, '-o', str(asm)], check=True, cwd=tree)
        text = ''.join(l for l in asm.read_text().splitlines(True) if '.note.GNU-stack' not in l)
        (OUT / (name + '.s')).write_text('| Braids (c) Emilie Gillet, MIT; compiled by engine/regen.py. Do not edit.\n' + text)
