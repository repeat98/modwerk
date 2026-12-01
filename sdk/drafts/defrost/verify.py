#!/usr/bin/env python3
"""DEFROST's gate: defrost.c compiled for the host against a fake 0x80000000 page, driven tick by tick.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- at rest (playing, same Part) nothing in the records changes
- STOP fades VOL of each looping Echo (FX2 id 8, LOCK on or FB 127) to 0 over 180 ticks in both copies, then FB and LOCK to 0
- an Echo with LOCK off, and another FX2, are left alone
- a Part change and a bank change start the same fade, while playing too
- a trig that rebuilds the record mid-fade (VOL no longer what was written) ends the fade on that track only
- a state of garbage (card builds do not zero .bss) behaves as a fresh one, and takes no action on its first tick
- defrost_core.s is what defrost.c generates (when m68k-elf-gcc is on PATH)
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
RECORDS, PONG, TRANSPORT, BANK, PART = 0x110, 0x200, 0x65b8, 0x02, 0x03
FX2, FB, VOL, LOCK = 56, 26, 28, 52
failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


class Api(ctypes.Structure):
    _fields_ = [('value', ctypes.c_uint32)]


with tempfile.TemporaryDirectory() as tmp:
    so = pathlib.Path(tmp) / 'df.so'
    stub = pathlib.Path(tmp) / 'ram.c'
    stub.write_text('#include <stdint.h>\nuint8_t defrost_ram[0x10000];\n')
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DDEFROST_HOST', '-o', str(so), str(HERE / 'defrost.c'), str(stub)],
                   check=True)
    lib = ctypes.CDLL(str(so))
    ram = (ctypes.c_uint8 * 0x10000).in_dll(lib, 'defrost_ram')
    state = (ctypes.c_uint8 * 30).in_dll(lib, 'df')
    api = Api()

    def tick(n=1):
        for _ in range(n):
            lib.defrost_tick(ctypes.byref(api))

    def rec(t, copy=0):
        return RECORDS + copy * PONG + 64 * t

    def setfx(t, fx2, lock, vol=100, fb=90):
        for c in (0, 1):
            b = rec(t, c)
            ram[b + FX2], ram[b + FX2 + 1] = 0, fx2
            ram[b + LOCK], ram[b + VOL], ram[b + FB] = lock, vol, fb

    def play(on):
        ram[TRANSPORT:TRANSPORT + 4] = list(int(on).to_bytes(4, sys.byteorder))  # the host reads the word in its own order

    def snap():
        return bytes(ram[RECORDS:RECORDS + 2 * PONG])

    def fresh(playing=True):
        for i in range(0x10000):
            ram[i] = 0
        setfx(0, 8, 1)          # frozen Echo
        setfx(1, 8, 0)          # Echo, not frozen
        setfx(4, 8, 0, fb=127)  # Echo frozen by FB 127, LOCK off
        setfx(2, 20, 1)         # a reverb with slot 10 set
        setfx(3, 8, 1, vol=127)
        play(playing)
        for i in range(30):
            state[i] = 0xa5     # garbage, as a card build leaves .bss
        tick()                  # first tick: state set up, nothing done

    fresh()
    before = snap()
    tick(600)
    check('at rest nothing changes', snap() == before)

    play(False)
    tick(90)
    v0, v3 = ram[rec(0) + VOL], ram[rec(3) + VOL]
    check('STOP: halfway VOL is about half', 45 <= v0 <= 55 and 58 <= v3 <= 68, f'{v0} {v3}')
    check('both copies written', ram[rec(0, 1) + VOL] == v0 and ram[rec(3, 1) + VOL] == v3)
    check('LOCK still on while fading', ram[rec(0) + LOCK] == 1)
    tick(90)
    for t in (0, 3):
        for c in (0, 1):
            b = rec(t, c)
            check(f'T{t + 1} copy {c}: VOL, FB, LOCK zero after 3 s',
                  (ram[b + VOL], ram[b + FB], ram[b + LOCK]) == (0, 0, 0))
    check('FB 127 with LOCK off fades too', (ram[rec(4) + VOL], ram[rec(4) + FB]) == (0, 0))
    check('Echo with LOCK off untouched', (ram[rec(1) + VOL], ram[rec(1) + FB]) == (100, 90))
    check('reverb untouched', (ram[rec(2) + VOL], ram[rec(2) + LOCK]) == (100, 1))
    check('DIAG counts one fade', api.value == 1, str(api.value))
    after = snap()
    tick(300)
    check('stopped: nothing more', snap() == after)

    for name, addr, val in (('Part change', PART, 2), ('bank change', BANK, 5)):
        fresh()
        ram[addr] = val
        tick(180)
        check(f'{name} while playing fades', (ram[rec(0) + VOL], ram[rec(0) + LOCK]) == (0, 0))

    fresh()
    play(False)
    tick(30)
    setfx(0, 8, 1, vol=77)      # a trig rebuilt T1
    tick(200)
    check('trig mid-fade: T1 is stock again', (ram[rec(0) + VOL], ram[rec(0) + LOCK]) == (77, 1))
    check('trig mid-fade: T4 still faded', (ram[rec(3) + VOL], ram[rec(3) + LOCK]) == (0, 0))

    fresh(playing=False)        # stopped when the module starts: no edge
    tick(200)
    check('already stopped: no fade', ram[rec(0) + VOL] == 100)

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('defrost_core.s matches defrost.c', r.returncode == 0, r.stdout + r.stderr)
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated unit not compared')

sys.exit(1 if failed else 0)
