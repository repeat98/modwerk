# SPDX-License-Identifier: GPL-3.0-or-later
"""Grain's controller for the base that hosts its DSP engine: grain_machine.c with the sender (modules/grain/dsp/send.h)."""
from dataclasses import replace
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[2] / 'runtime'))
import m68k_codegen  # noqa: E402


def sender(folder, out):
    """grain_machine.c as ColdFire assembly, sending; else as the module's generate.py compiles it for the card."""
    subprocess.run(['m68k-elf-gcc', '-mcpu=54455', '-msoft-float', '-O2', *m68k_codegen.FLAGS, '-ffreestanding', '-fno-builtin',
                    '-fno-common', '-fno-jump-tables', '-fno-asynchronous-unwind-tables', '-fno-ident', '-fomit-frame-pointer',
                    '-DGRAN_SEND', '-I', HERE, '-I', HERE.parent / 'include', '-S', 'grain_machine.c', '-o', out], cwd=folder, check=True)
    obj = Path(out).with_suffix('.check.o')
    subprocess.run(['m68k-elf-as', '-mcpu=54455', out, '-o', obj], check=True)
    m68k_codegen.check_mcf54455([obj])


def port(module, sdk_root, work):
    if module.name != 'grain' or len(module.linked) != 1 or module.linked[0].source != 'modules/grain/grain_core.s':
        raise ValueError('Unexpected Grain controller input')
    work = Path(work).resolve()
    work.mkdir(parents=True, exist_ok=True)
    source = work / 'grain.s'
    sender(Path(sdk_root) / 'modules/grain', source)
    return replace(module, linked=(replace(module.linked[0], source=str(source)),))
