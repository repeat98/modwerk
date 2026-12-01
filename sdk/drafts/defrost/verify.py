#!/usr/bin/env python3
"""DEFROST's gate: defrost.c compiled for the host against a fake 0x80000000 page, driven tick by tick.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- at rest (playing, same Part) nothing in the records changes
- STOP lowers FB of each looping Echo (FX2 id 8, LOCK on or FB 127) to 0 over 360 ticks in the lane, the scene output and both record copies, SEND and LOCK untouched; 2 s later (or at PLAY) the track's own FB comes back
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
LANES, OUTS = 0x810, 0xa50
FX2, FB, VOL, SEND, LOCK = 56, 26, 28, 34, 52
L_FB, L_SEND, L_LOCK = 25, 29, 0x3c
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

    def lane(t):
        return LANES + 72 * t

    def setfx(t, fx2, lock, vol=100, fb=90, send=0):
        for c in (0, 1):
            b = rec(t, c)
            ram[b + FX2], ram[b + FX2 + 1] = 0, fx2
            ram[b + LOCK], ram[b + VOL], ram[b + FB], ram[b + SEND] = lock, vol, fb, send
        ram[lane(t) + L_FB], ram[lane(t) + L_SEND], ram[lane(t) + L_LOCK] = fb, send, lock
        ram[OUTS + 64 * t + 50], ram[OUTS + 64 * t + 58] = fb, send

    def everywhere(t):
        """FB, SEND, LOCK as the lane, the scene output and both record copies hold them."""
        return {(ram[lane(t) + L_FB], ram[lane(t) + L_SEND], ram[lane(t) + L_LOCK]),
                (ram[OUTS + 64 * t + 50], ram[OUTS + 64 * t + 58], ram[rec(t) + LOCK]),
                (ram[rec(t) + FB], ram[rec(t) + SEND], ram[rec(t) + LOCK]),
                (ram[rec(t, 1) + FB], ram[rec(t, 1) + SEND], ram[rec(t, 1) + LOCK])}

    def play(on):
        ram[TRANSPORT:TRANSPORT + 4] = list(int(on).to_bytes(4, sys.byteorder))  # the host reads the word in its own order

    def snap():
        return bytes(ram[0:0x1000])

    def fresh(playing=True):
        for i in range(0x10000):
            ram[i] = 0
        setfx(0, 8, 1)          # frozen Echo
        setfx(1, 8, 0)          # Echo, not frozen
        setfx(4, 8, 0, fb=127)  # Echo frozen by FB 127, LOCK off
        setfx(2, 20, 1)         # a reverb with slot 10 set
        setfx(3, 8, 1, fb=127, send=64)
        play(playing)
        for i in range(30):
            state[i] = 0xa5     # garbage, as a card build leaves .bss
        tick()                  # first tick: state set up, nothing done

    fresh()
    before = snap()
    tick(600)
    check('at rest nothing changes', snap() == before)

    play(False)
    tick(180)
    f0, f3 = ram[lane(0) + L_FB], ram[lane(3) + L_FB]
    check('STOP: halfway FB has fallen an eighth (cubic)', 77 <= f0 <= 81 and 109 <= f3 <= 113, f'{f0} {f3}')
    check('FB written to lane, scene output and both copies', len({x[0] for x in everywhere(0)}) == 1)
    check('LOCK and SEND kept while fading', ram[lane(3) + L_LOCK] == 1 and ram[lane(3) + L_SEND] == 64)
    tick(180)
    for t_ in (0, 3):
        check(f'T{t_ + 1}: FB zero everywhere after 6 s, SEND and LOCK kept', everywhere(t_) == {(0, {0: 0, 3: 64}[t_], 1)}, str(everywhere(t_)))
    check('VOL untouched', ram[rec(0) + VOL] == 100)
    check('FB 127 with LOCK off fades too', everywhere(4) == {(0, 0, 0)}, str(everywhere(4)))
    check('Echo with LOCK off untouched', everywhere(1) == {(90, 0, 0)})
    check('reverb untouched', (ram[rec(2) + VOL], ram[rec(2) + LOCK]) == (100, 1))
    check('DIAG counts one fade', api.value == 1, str(api.value))
    tick(119)
    check('still empty 2 s later, less a tick', everywhere(0) == {(0, 0, 1)})
    tick(1)
    check('then T1 has its own FB, SEND, LOCK back', everywhere(0) == {(90, 0, 1)}, str(everywhere(0)))
    check('and T4', everywhere(3) == {(127, 64, 1)}, str(everywhere(3)))
    after = snap()
    tick(300)
    check('stopped: nothing more', snap() == after)

    fresh()
    play(False)
    tick(60)
    play(True)
    tick()
    check('PLAY mid-fade puts the values back at once', everywhere(0) == {(90, 0, 1)} and everywhere(3) == {(127, 64, 1)})
    after = snap()
    tick(300)
    check('and does nothing more', snap() == after)

    for name, addr, val in (('Part change', PART, 2), ('bank change', BANK, 5)):
        fresh()
        ram[addr] = val
        tick(360)
        check(f'{name} while playing fades', everywhere(0) == {(0, 0, 1)})

    fresh()
    play(False)
    tick(30)
    setfx(0, 8, 1, fb=77)       # a trig rebuilt T1
    tick(330)
    check('trig mid-fade: T1 is stock again', everywhere(0) == {(77, 0, 1)}, str(everywhere(0)))
    check('trig mid-fade: T4 still faded', everywhere(3) == {(0, 64, 1)})

    fresh(playing=False)        # stopped when the module starts: no edge
    tick(200)
    check('already stopped: no fade', everywhere(0) == {(90, 0, 1)})

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('defrost_core.s matches defrost.c', r.returncode == 0, r.stdout + r.stderr)
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated unit not compared')

sys.exit(1 if failed else 0)
