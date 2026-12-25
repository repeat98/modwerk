# SPDX-License-Identifier: MIT
"""Compile the reviewed hybrid controller only for the paired base."""
from dataclasses import replace
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent


def port(module, sdk_root, work):
    if module.name != 'amiga' or len(module.linked) != 1 or module.linked[0].source != 'modules/amiga/amiga_core.s':
        raise ValueError('Unexpected Amiga controller input')
    work = Path(work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    source = work / 'amiga.s'
    subprocess.run(['m68k-elf-gcc', '-mcpu=5475', '-msoft-float', '-O2', '-ffreestanding', '-fno-builtin',
                    '-fno-common', '-fno-jump-tables', '-fno-asynchronous-unwind-tables', '-fno-ident',
                    '-fomit-frame-pointer', '-DAMIGA_HYBRID_DSP', '-I', HERE, '-I', HERE.parent / 'include',
                    '-S', 'amiga.c', '-o', source], cwd=Path(sdk_root) / 'modules/amiga', check=True)
    return replace(module, linked=(replace(module.linked[0], source=str(source)),))
