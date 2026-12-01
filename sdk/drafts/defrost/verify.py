#!/usr/bin/env python3
"""DEFROST's gate: defrost.c compiled for the host against a fake 0x80000000 page and bank, driven tick by tick.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- at rest (playing, same Part) nothing changes
- STOP drops FB of each frozen echo (FX2 DELAY with LOCK on or FB 127) to 105 in the lane, the scene output and both
  record copies, keeps SEND and LOCK, holds it while stopped and puts the own FB back at PLAY
- an echo that cannot loop, another FX2 and VOL are left alone
- a Part change while it rings, the new Part with another FX2 there: the DELAY's own six values come back with FB 122
  until the track's effect changes, then the new Part's values
- a Part change to a Part with DELAY there too: the new FB lowered to 122 for 20 s of playing, then its own
- STOP during a Part hold lowers FB to 105 and keeps the hold
- a lock or knob that takes a slot ends the hold on that track and keeps its value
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
RECORDS, PONG, LANES, OUTS = 0x110, 0x200, 0x810, 0xa50
TRANSPORT, BANK, PART = 0x65b8, 0x02, 0x03
PART_FX2, PART_SIZE = 0x8ed88, 0x18b2
FX2, VOL, LOCK = 56, 28, 52
L_LOCK = 0x3c
STATE = 334                       # bytes of struct defrost_state: 14 + 8 tracks of 40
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
    stub.write_text('#include <stdint.h>\nuint8_t defrost_ram[0x10000];\nuint8_t defrost_bank[0x9b340];\n')
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DDEFROST_HOST', '-o', str(so), str(HERE / 'defrost.c'), str(stub)],
                   check=True)
    lib = ctypes.CDLL(str(so))
    ram = (ctypes.c_uint8 * 0x10000).in_dll(lib, 'defrost_ram')
    bank = (ctypes.c_uint8 * 0x9b340).in_dll(lib, 'defrost_bank')
    api = Api()

    def tick(n=1):
        for _ in range(n):
            lib.defrost_tick(ctypes.byref(api))

    def rec(t, copy=0):
        return RECORDS + copy * PONG + 64 * t

    def lane(t):
        return LANES + 72 * t

    def setvals(t, vals):
        """FX2 page 1 (six values) as a Part change or a trig leaves them: lane, scene output, both copies."""
        for k, v in enumerate(vals):
            ram[lane(t) + 24 + k] = v
            ram[OUTS + 64 * t + 48 + 2 * k] = v
            for c in (0, 1):
                ram[rec(t, c) + 24 + 2 * k] = v

    def setfx(t, fx2, lock, vals):
        for c in (0, 1):
            ram[rec(t, c) + FX2], ram[rec(t, c) + FX2 + 1] = 0, fx2
            ram[rec(t, c) + LOCK], ram[rec(t, c) + VOL + 1] = lock, 0x5a
        ram[lane(t) + L_LOCK] = lock
        setvals(t, vals)

    def vals(t):
        """FX2 page 1 as the lane, the scene output and both record copies hold it (one tuple when they agree)."""
        return {tuple(ram[lane(t) + 24 + k] for k in range(6)),
                tuple(ram[OUTS + 64 * t + 48 + 2 * k] for k in range(6)),
                tuple(ram[rec(t) + 24 + 2 * k] for k in range(6)),
                tuple(ram[rec(t, 1) + 24 + 2 * k] for k in range(6))}

    def setup(t, vals=None):
        """FX2 SETUP (six values): set them in the lane and both record copies, or read them (one tuple when they agree)."""
        if vals is not None:
            for k, v in enumerate(vals):
                ram[lane(t) + 0x38 + k] = v
                for c in (0, 1):
                    ram[rec(t, c) + 48 + k] = v
        return {tuple(ram[lane(t) + 0x38 + k] for k in range(6)),
                tuple(ram[rec(t) + 48 + k] for k in range(6)), tuple(ram[rec(t, 1) + 48 + k] for k in range(6))}

    def play(on):
        ram[TRANSPORT:TRANSPORT + 4] = list(int(on).to_bytes(4, sys.byteorder))  # the host reads the word in its own order

    def part_fx2(part, t, fx2):
        bank[part * PART_SIZE + PART_FX2 + t] = fx2

    def snap():
        return bytes(ram[0:0x1000])

    state = (ctypes.c_uint8 * STATE).in_dll(lib, 'df')
    ECHO = (40, 127, 100, 30, 60, 0)        # TIME FB VOL BASE WDTH SEND: frozen by FB 127, SEND locked to 0
    LOCKED = (50, 90, 100, 30, 60, 64)      # frozen by LOCK
    LOFI = (11, 22, 33, 44, 55, 66)
    ECHO_SETUP = (1, 0, 127, 1, 1, 0)       # X TAPE DIR SYNC LOCK PASS
    LOFI_SETUP = (7, 8, 9, 10, 0, 12)

    def fresh(playing=True):
        for i in range(0x10000):
            ram[i] = 0
        for i in range(len(bank)):
            bank[i] = 0
        setfx(0, 8, 0, ECHO)
        setfx(1, 8, 0, (40, 90, 100, 30, 60, 0))   # an echo that dies by itself
        setfx(2, 20, 1, ECHO)                       # a reverb
        setfx(3, 8, 1, LOCKED)
        setup(0, ECHO_SETUP)
        play(playing)
        for i in range(STATE):
            state[i] = 0xa5                         # garbage, as a card build leaves .bss
        tick()                                      # first tick: state set up, nothing done
        tick()                                      # the next one sees the frozen echoes

    fresh()
    before = snap()
    tick(600)
    check('at rest nothing changes', snap() == before)

    play(False)
    tick()
    check('STOP: FB 105 everywhere, the rest kept', vals(0) == {(40, 105, 100, 30, 60, 0)}, str(vals(0)))
    check('STOP: an FB under 105 stays, LOCK and SEND kept',
          vals(3) == {LOCKED} and ram[lane(3) + L_LOCK] == 1 and ram[rec(3) + LOCK] == 1)
    check('an echo that cannot loop is untouched', vals(1) == {(40, 90, 100, 30, 60, 0)})
    check('a reverb is untouched', vals(2) == {ECHO})
    check('VOL and its low byte untouched', ram[rec(0) + VOL + 1] == 0x5a)
    check('DIAG counts one fade', api.value == 1, str(api.value))
    tick(3000)
    check('stopped: held until PLAY', vals(0) == {(40, 105, 100, 30, 60, 0)})
    play(True)
    tick()
    check('PLAY puts its own FB back', vals(0) == {ECHO}, str(vals(0)))
    after = snap()
    tick(600)
    check('and nothing more', snap() == after)

    for name, field, value in (('another Part', PART, 2), ('another bank', BANK, 5)):
        fresh()
        part = value if field == PART else 0
        part_fx2(part, 0, 0x1c)                     # LOFI waits on T1 in the new Part
        part_fx2(part, 3, 8)                        # DELAY on T4 there too
        ram[field] = value                          # stock applies the new Part's values at once...
        setvals(0, LOFI)
        setup(0, LOFI_SETUP)
        setvals(3, (50, 127, 100, 30, 60, 64))
        tick()                                      # ...and keeps the running effects
        check(f'{name}, other effect there: its SETUP page back too', setup(0) == {ECHO_SETUP}, str(setup(0)))
        check(f'{name}, other effect there: the DELAY keeps its values, FB 122',
              vals(0) == {(40, 122, 100, 30, 60, 0)}, str(vals(0)))
        check(f'{name}, DELAY there too: its own values, FB 122', vals(3) == {(50, 122, 100, 30, 60, 64)}, str(vals(3)))
        tick(1198)
        check(f'{name}: both held 20 s of playing, less a tick',
              vals(0) == {(40, 122, 100, 30, 60, 0)} and vals(3) == {(50, 122, 100, 30, 60, 64)})
        tick()
        check(f'{name}: then the DELAY there too has its own FB', vals(3) == {(50, 127, 100, 30, 60, 64)}, str(vals(3)))
        check(f'{name}: the other one still holds the DELAY', vals(0) == {(40, 122, 100, 30, 60, 0)})
        for c in (0, 1):                            # the track's trig: LOFI runs
            ram[rec(0, c) + FX2 + 1] = 0x1c
        tick()
        check(f'{name}: once the effect changed, the new values', vals(0) == {LOFI} and setup(0) == {LOFI_SETUP},
              f'{vals(0)} {setup(0)}')
        after = snap()
        tick(600)
        check(f'{name}: and nothing more', snap() == after)

    fresh()
    part_fx2(2, 0, 0x1c)
    ram[PART] = 2
    setvals(0, LOFI)
    tick()
    play(False)
    tick()
    check('STOP during a Part hold: FB 105, the DELAY values kept', vals(0) == {(40, 105, 100, 30, 60, 0)}, str(vals(0)))
    play(True)
    tick(100)
    check('PLAY does not end a Part hold', vals(0) == {(40, 105, 100, 30, 60, 0)})

    fresh()
    play(False)
    tick()
    ram[lane(0) + 25] = 77                          # a knob or lock took FB
    play(True)
    tick()
    check('a taken slot keeps its value', ram[lane(0) + 25] == 77)

    fresh(playing=False)                            # stopped when the module starts: no edge
    tick(200)
    check('already stopped: no fade', vals(0) == {ECHO})

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('defrost_core.s matches defrost.c', r.returncode == 0, r.stdout + r.stderr)
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated unit not compared')

sys.exit(1 if failed else 0)
