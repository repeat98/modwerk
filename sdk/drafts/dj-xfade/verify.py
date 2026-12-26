"""DJ XFADE gates that need no firmware: the curve header and the C logic on the host.

1. xf_tables.h matches gen_tables.py.
2. dj_xfade_core.s matches dj_xfade.c (needs m68k-elf-gcc; skipped with a note without it).
3. test_xfade.c, compiled with the host C compiler: groups, curves (EQP power sum,
   LIN and CUT shapes), clamps, untouched cue/index/split/bus words, the settings page.

Nothing here runs the OS: the hook site, the crossfader address and the sound are
checked under the ColdFire port and on a unit (TESTING.md).
"""
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
INCLUDE = HERE.parents[1] / 'machines' / 'octatrack' / 'include'


def run(cmd):
    print('$', ' '.join(str(c) for c in cmd))
    subprocess.run(cmd, check=True)


def main():
    run([sys.executable, '-B', str(HERE / 'gen_tables.py'), '--check'])
    if shutil.which('m68k-elf-gcc'):
        run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'])
    else:
        print('[NOTE] m68k-elf-gcc not on PATH: dj_xfade_core.s not compared with dj_xfade.c')
    cc = shutil.which('cc') or shutil.which('clang') or shutil.which('gcc')
    if not cc:
        sys.exit('[FAIL] no host C compiler')
    with tempfile.TemporaryDirectory() as td:
        exe = pathlib.Path(td) / 'test_xfade'
        run([cc, '-std=c11', '-O1', '-Wall', '-Wextra', '-Werror', '-I', str(HERE), '-I', str(INCLUDE),
             str(HERE / 'test_xfade.c'), '-lm', '-o', str(exe)])
        run([str(exe)])
    print('[PASS] dj-xfade verify')


if __name__ == '__main__':
    main()
