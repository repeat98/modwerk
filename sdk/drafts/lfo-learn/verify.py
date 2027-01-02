"""LFO LEARN gate: the C core's host test, and lfo_learn.s as the reviewed GCC compiles lfo_learn.c (when on PATH)."""
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
with tempfile.TemporaryDirectory() as scratch:
    exe = pathlib.Path(scratch) / 'test_lfo_learn'
    subprocess.run(['cc', '-std=c99', '-Wall', '-Wextra', '-Werror', '-o', str(exe), str(HERE / 'test_lfo_learn.c')],
                   check=True)
    subprocess.run([str(exe)], check=True)
    gcc = shutil.which('m68k-elf-gcc')
    if gcc:
        out = pathlib.Path(scratch) / 'lfo_learn.s'
        subprocess.run([gcc, '-mcpu=5475', '-O2', '-ffreestanding', '-fno-builtin', '-fno-common', '-fno-pic',
                        '-fno-late-combine-instructions', '-S', str(HERE / 'lfo_learn.c'), '-o', str(out)], check=True)
        if out.read_text() != (HERE / 'lfo_learn.s').read_text():
            sys.exit('[FAIL] lfo_learn.s is not what m68k-elf-gcc makes of lfo_learn.c: regenerate it (README).')
        print('[ok] lfo_learn.s matches lfo_learn.c')
    else:
        print('[skip] m68k-elf-gcc not on PATH: lfo_learn.s not compared')
print('[ok] lfo-learn')
