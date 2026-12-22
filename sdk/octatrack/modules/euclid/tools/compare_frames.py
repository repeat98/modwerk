#!/usr/bin/env python3
"""Compare the assembled hooks with a Git revision, without firmware or a device."""
import os
from pathlib import Path
import statistics
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
MODULE = HERE.parent
ROOT = MODULE.parents[3]
OCTABAM = Path(os.environ.get('OCTABAM', Path.home() / '.cache/modwerk-upstream/octabam'))


def build_probe(work):
    emu = OCTABAM / 'out/emu'
    libs = ['libot_machine.a', 'mc68k/lib68kEmu.a', 'dsp56300/dsp56kEmu/libdsp56kEmu.a',
            'dsp56300/dsp56kBase/libdsp56kBase.a', 'dsp56300/asmjit/libasmjit.a']
    exe = work / 'probe'
    subprocess.run(['c++', '-std=c++17', '-O2', '-I', OCTABAM / 'tools/emu/ot_emu',
                    '-I', OCTABAM / 'vendor', '-I', OCTABAM / 'vendor/dsp56300/source',
                    HERE / 'frame_probe.cpp', *(emu / lib for lib in libs), '-o', exe], check=True)
    return exe


def link(work, name, source):
    asm, obj, elf, binary = [work / (name + suffix) for suffix in ('.s', '.o', '.elf', '.bin')]
    asm.write_bytes(source)
    subprocess.run(['m68k-elf-as', '-mcpu=5475', asm, '-o', obj], check=True)
    subprocess.run(['m68k-elf-ld', '-Ttext=0x47000000', '-e', 'eu_frame_hook', obj, '-o', elf], check=True)
    subprocess.run(['m68k-elf-objcopy', '-O', 'binary', elf, binary], check=True)
    lines = subprocess.check_output(['m68k-elf-nm', elf], text=True).splitlines()
    symbols = {row[2]: '0x' + row[0] for line in lines if len(row := line.split()) == 3}
    return [binary, *(symbols['eu_' + s] for s in ('frame_hook', 'start_hook', 'resume_hook', 'clock', 'states'))]


def measure(exe, image, slots, mode):
    result = subprocess.run([exe, *image, str(slots), str(mode)], stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        sys.exit(f'Probe failed ({result.returncode}): {result.stderr.decode()}')
    rows = [line.split(b' ', 1) for line in result.stdout.splitlines()]
    if len(rows) != 11025:
        sys.exit(f'Incomplete trace of {len(rows)} blocks')
    counts = [int(n) for n, _ in rows]
    return [values for _, values in rows], (counts[0], statistics.mean(counts[1:]), max(counts[1:]))


def main(work, rev):
    subprocess.run([sys.executable, MODULE / 'generate_control.py', '--check'], check=True)
    asm = MODULE / 'control.s'
    previous = subprocess.check_output(['git', 'show', f'{rev}:{asm.relative_to(ROOT).as_posix()}'], cwd=ROOT)
    exe = build_probe(work)
    a, b = link(work, 'old', previous), link(work, 'new', asm.read_bytes())
    print('V4e instructions per block, first / subsequent mean / subsequent peak')
    for slots, mode in [(0, 0), (1, 0), (1, 1), (1, 2), (1, 3), (4, 0), (16, 4)]:
        label = f"{slots:2} {['ENV', 'GATE', 'RAND', 'LOOP', 'edits'][mode]:5}"
        old, before = measure(exe, a, slots, mode)
        new, after = measure(exe, b, slots, mode)
        if old != new:
            block = next(i for i, pair in enumerate(zip(old, new)) if pair[0] != pair[1])
            sys.exit(f'{label} different output or state at block {block}')
        print(label, '%d / %.1f / %d' % before, '->', '%d / %.1f / %d' % after)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='euclid-') as tmp:
        main(Path(tmp), sys.argv[1] if len(sys.argv) > 1 else '36456d1df')
