# SPDX-License-Identifier: GPL-3.0-or-later
"""Build the private Syntakt Panel Activity MWRM and print its measurements."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

HERE = Path(__file__).resolve().parent
RUNTIME = HERE.parents[3] / 'runtime'
sys.path[:0] = [str(RUNTIME / 'loader'), str(RUNTIME)]
import build
import m68k_codegen


def link(cross, work, obj):
    images = []
    for origin in (0, build.SHIFT):
        script, elf, binary = (work / f'{origin:x}{suffix}' for suffix in ('.ld', '.elf', '.bin'))
        script.write_text(build.SCRIPT % origin)
        subprocess.run([cross + 'ld', '--orphan-handling=error', '--no-warn-rwx-segments',
                        '-T', script, '-o', elf, obj], check=True)
        subprocess.run([cross + 'objcopy', '-O', 'binary', '-j', '.image', elf, binary], check=True)
        images.append(binary.read_bytes())
    # Read the ELF table directly. The Windows binutils build can stall in nm
    # when it starts its plugin loader.
    symbols = {}
    table = subprocess.check_output([cross + 'readelf', '--symbols', '--wide', work / '0.elf'], text=True)
    for line in table.splitlines():
        fields = line.split()
        if len(fields) == 8 and fields[0].endswith(':') and fields[6].isdigit():
            symbols[fields[7]] = int(fields[1], 16)
    image = images[0]
    if symbols['__image_end'] != len(image):
        raise ValueError('The module image is not contiguous.')
    end = symbols['__bss_end']
    return image, symbols, end - len(image), build.relocations(image, images[1], end)


def main(cross, output):
    major = int(subprocess.check_output([cross + 'gcc', '-dumpversion'], text=True).split('.')[0])
    # GCC 13 and 14 predate late-combine. GCC 15 and later use the shared
    # disabling flag. The generated objects pass the same guard either way.
    flags = m68k_codegen.FLAGS if major >= 15 else ()
    with tempfile.TemporaryDirectory() as work:
        work = Path(work)
        obj = work / 'panel-activity.o'
        subprocess.run([cross + 'gcc', *build.CFLAGS, *flags, '-c', HERE / 'panel-activity.c', '-o', obj], check=True)
        m68k_codegen.check_mcf54455([obj], cross + 'objdump')
        image, symbols, bss, relocations = link(cross, work, obj)
    hooks = [symbols[name] for name in build.HANDLERS]
    package = build.package(image, bss, hooks, relocations, name='syntakt-panel-activity')
    Path(output).write_bytes(package)
    print(json.dumps(dict(image=len(image), bss=bss, resident=len(image) + bss, package=len(package))))


if __name__ == '__main__':
    main(*sys.argv[1:])
