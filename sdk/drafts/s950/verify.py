#!/usr/bin/env python3
"""S950's gate: s950_crunch from s950.c compiled for the host.

    python3 -B verify.py            # needs cc; m68k-elf-gcc for the generated-unit check

It checks the engine only. The START and render glue, the page and the machine
list need the base: the emulator or a unit (TESTING.md).
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


class Voice(ctypes.Structure):
    _fields_ = [('l', ctypes.c_int32), ('r', ctypes.c_int32), ('phase', ctypes.c_uint32)]


with tempfile.TemporaryDirectory() as tmp:
    so = pathlib.Path(tmp) / 's950.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DS950_HOST', '-o', str(so), str(HERE / 's950.c')], check=True)
    lib = ctypes.CDLL(str(so))

    def crunch(samples, srr, bits, voice=None):
        voice = voice or Voice(0, 0, 0x10000)
        a = (ctypes.c_int32 * len(samples))(*samples)
        lib.s950_crunch(ctypes.byref(voice), a, len(samples) // 2, srr, bits)
        return list(a)

    ramp = [((i * 0x01234567) & 0x7fffffff) - 0x40000000 for i in range(64)]
    check('SRR 0, BITS 16 leaves every sample as it was', crunch(ramp, 0, 12) == ramp)
    out = crunch(ramp, 0, 8)
    check('BITS 12 keeps the top 12 bits', all(v & 0xfffff == 0 for v in out))
    check('BITS 12 rounds to nearest (within half a step)', all(abs(o - i) <= 0x80000 for o, i in zip(out, ramp)))
    check('BITS 4 keeps the top 4 bits', all(v & 0x0fffffff == 0 for v in crunch(ramp, 0, 0)))
    top = crunch([0x7fffffff, -0x80000000], 0, 8)
    check('full scale does not wrap', top[0] > 0 and top[1] == -0x80000000, str(top))
    out = crunch(ramp, 16, 12)  # half the storage rate
    check('SRR 16 holds each stored sample for two frames',
          all(out[4 * i:4 * i + 2] == out[4 * i + 2:4 * i + 4] == ramp[4 * i:4 * i + 2] for i in range(16)))
    out = crunch(ramp, 127, 12)
    runs = sum(1 for i in range(2, 64, 2) if out[i] != out[i - 2]) + 1
    check('SRR 127 stores about one frame in nine', 3 <= runs <= 4, str(runs))
    v = Voice(0, 0, 0x10000)
    whole = crunch(ramp, 40, 8)
    parts = crunch(ramp[:22], 40, 8, v) + crunch(ramp[22:], 40, 8, v)
    check('split into two calls it renders the same', whole == parts)
    garbage = Voice(0x5a5a5a5a, 0x5a5a5a5a, 0xa5a5a5a5)
    check('a garbage state takes a sample at once', crunch(ramp, 127, 12, garbage)[:2] == ramp[:2])
    check('out-of-range controls are clamped', crunch(ramp, 255, 255) == crunch(ramp, 127, 12))

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('s950_core.s matches s950.c', r.returncode == 0, (r.stdout + r.stderr).strip()[-300:])
else:
    print('[SKIP] s950_core.s regeneration: m68k-elf-gcc not on PATH')

sys.exit(1 if failed else 0)
