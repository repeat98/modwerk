#!/usr/bin/env python3
"""DEFROST's gate: defrost.c compiled for the host against a fake 0x80000000 page, driven tick by tick.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- at rest (playing, same Part) nothing changes
- STOP takes FB of each frozen echo (FX2 DELAY with LOCK on or FB 127) down to 60 in the lane, the scene output and both
  record copies over 0.3 s, leaves everything else, and puts the own FB back at PLAY or 20 s later
- an echo that cannot loop, another FX2, VOL, SEND and LOCK are left alone
- a Part or bank change while it rings takes FB down to 60 the same way, until the track's first trig or for 4 to 20 s by TIME
- STOP during a Part hold keeps FB 60 and the own FB still comes back
- once another effect takes FX2 the hold ends and nothing more is written, so that effect keeps the values stock gave
  it; a Part change with another effect already running writes nothing
- a lock or knob that takes FB ends the hold on that track and keeps its value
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
FX2, VOL, LOCK = 56, 28, 52
L_LOCK = 0x3c
STATE = 62                        # bytes of struct defrost_state: 14 + 8 tracks of 6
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
    state = (ctypes.c_uint8 * STATE).in_dll(lib, 'df')
    api = Api()

    def tick(n=1):
        for _ in range(n):
            lib.defrost_tick(ctypes.byref(api))

    def rec(t, copy=0):
        return RECORDS + copy * PONG + 64 * t

    def lane(t):
        return LANES + 72 * t

    def setvals(t, vals):
        """FX2 page 1 (six values) as stock leaves them: lane, scene output, both record copies."""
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

    def play(on):
        ram[TRANSPORT:TRANSPORT + 4] = list(int(on).to_bytes(4, sys.byteorder))  # the host reads the word in its own order

    def snap():
        return bytes(ram[0:0x1000])

    ECHO = (40, 127, 100, 30, 60, 0)        # TIME FB VOL BASE WDTH SEND: frozen by FB 127, SEND locked to 0
    LOCKED = (50, 50, 100, 30, 60, 64)      # frozen by LOCK
    DYING = (40, 90, 100, 30, 60, 0)        # LOCK off, FB under 127: dies by itself

    def fresh(playing=True):
        for i in range(0x10000):
            ram[i] = 0
        setfx(0, 8, 0, ECHO)
        setfx(1, 8, 0, DYING)
        setfx(2, 20, 1, ECHO)                       # a reverb
        setfx(3, 8, 1, LOCKED)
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
    f = ram[lane(0) + 25]
    check('STOP: FB starts falling, no jump', 60 < f < 127, str(f))
    tick(18)
    check('STOP: FB 60 everywhere after 0.3 s, the rest kept', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    check('STOP: an FB under 60 stays', vals(3) == {LOCKED})
    check('LOCK, SEND and VOL untouched',
          ram[lane(3) + L_LOCK] == 1 and ram[rec(3) + LOCK] == 1 and ram[rec(0) + VOL + 1] == 0x5a)
    check('an echo that cannot loop is untouched', vals(1) == {DYING})
    check('a reverb is untouched', vals(2) == {ECHO})
    check('DIAG counts one hold', api.value == 1, str(api.value))
    tick(1181)
    check('held 20 s, less a tick', vals(0) == {(40, 60, 100, 30, 60, 0)})
    tick()
    check('then its own FB, while still stopped', vals(0) == {ECHO}, str(vals(0)))
    after = snap()
    tick(600)
    check('and nothing more', snap() == after)

    fresh()
    play(False)
    tick(100)
    play(True)
    tick()
    check('PLAY puts its own FB back at once', vals(0) == {ECHO}, str(vals(0)))

    for name, field, value in (('another Part', PART, 2), ('another bank', BANK, 5)):
        fresh()
        ram[field] = value
        tick()
        check(f'{name}: nothing written in the tick of the change', vals(0) == {ECHO})
        tick()
        check(f'{name}: FB starts falling, no jump', 0 < ram[lane(0) + 25] < 127, str(ram[lane(0) + 25]))
        tick(18)
        check(f'{name}: FB 60 on each frozen echo after 0.3 s, lower stays', vals(0) == {(40, 60, 100, 30, 60, 0)} and vals(3) == {LOCKED},
              f'{vals(0)} {vals(3)}')
        check(f'{name}: the others untouched', vals(1) == {DYING} and vals(2) == {ECHO})
        tick(460)                                   # TIME 40: 480 ticks
        check(f'{name}: held 8 s, less a tick', vals(0) == {(40, 60, 100, 30, 60, 0)})
        tick()
        check(f'{name}: then its own FB', vals(0) == {ECHO} and vals(3) == {LOCKED}, f'{vals(0)} {vals(3)}')
        tick(120)                                   # T4's hold (TIME 50) ends too
        after = snap()
        tick(600)
        check(f'{name}: and nothing more', snap() == after)

    fresh()
    ram[PART] = 2
    tick(19)
    play(False)
    tick(19)
    check('STOP during a Part hold keeps FB 60', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    tick(1200)
    check('its own FB still comes back', vals(0) == {ECHO}, str(vals(0)))

    for time, ticks in ((0, 240), (20, 240), (40, 480), (127, 1200)):
        fresh()
        setvals(0, (time,) + ECHO[1:])
        ram[PART] = 2
        tick(ticks)
        low = ram[lane(0) + 25]
        tick()
        check(f'Part change at TIME {time}: held {ticks} ticks', low == 60 and ram[lane(0) + 25] == 127, f'{low} {ram[lane(0) + 25]}')

    fresh()
    ram[PART] = 2
    tick(60)
    lib.defrost_trig(3)
    lib.defrost_trig(8)                             # not a track
    tick()
    check('a trig on another track changes nothing here', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    lib.defrost_trig(0)
    tick()
    check('the first trig puts its own FB back at once', vals(0) == {ECHO}, str(vals(0)))
    tick(600)
    check('and it stays', vals(0) == {ECHO})
    fresh()
    ram[PART] = 2
    lib.defrost_trig(0)
    tick(30)
    check('a trig at the Part change itself: no fade there, the other track unaffected', vals(0) == {ECHO} and vals(3) == {LOCKED})
    # PLAY takes the arrangement back to a row on another Part: the tick saw the new Part after the row's first note and
    # faded that note's echo (MKII recordings, 22 December 2026).
    for late in (1, 5, 20, 29):
        fresh()
        play(False)
        tick(1300)                                  # the STOP tail is over
        lib.defrost_trig(0)
        play(True)
        tick(late)
        ram[PART] = 2
        tick(120)
        check(f'PLAY into another Part seen {late} ticks after its first note: the note keeps its frozen echo', vals(0) == {ECHO}, str(vals(0)))
    fresh()
    play(False)
    tick(1300)
    play(True)
    tick(40)
    ram[PART] = 2
    tick(60)
    check('a Part change later than half a second after PLAY fades', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    fresh()
    lib.defrost_trig(0)
    tick(8)
    ram[PART] = 2
    tick(60)
    check('a note from before the Part change does not stop the fade', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    fresh()
    play(False)
    tick(30)
    lib.defrost_trig(0)
    tick(30)
    check('a voice started while stopped leaves the STOP tail', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))

    LOFI = (0, 0, 0, 55, 0, 101)                    # LOFI's page 1 as read on the MKI: slot B 0, the FB Defrost writes

    def switch(t):
        """The track's trig switches FX2 to the new Part's effect: stock writes that effect's values."""
        for c in (0, 1):
            ram[rec(t, c) + FX2 + 1] = 20
        setvals(t, LOFI)

    fresh()
    ram[PART] = 2                                   # the running DELAY keeps its values until the trig
    tick(20)
    check('Part change to another effect: FB 60 while DELAY still runs', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    switch(0)
    tick()
    check('then the new effect keeps its own values: nothing written', vals(0) == {LOFI}, str(vals(0)))
    tick(600)
    check('and nothing more is written there', vals(0) == {LOFI}, str(vals(0)))

    fresh()
    ram[PART] = 2
    tick(20)
    play(False)
    tick(5)
    switch(0)
    tick()
    check('STOP during that hold, then the effect switches: nothing written', vals(0) == {LOFI}, str(vals(0)))
    tick(1300)
    check('and STOP took no other hold there', vals(0) == {LOFI}, str(vals(0)))

    fresh()
    for c in (0, 1):
        ram[rec(0, c) + FX2 + 1] = 20               # the effect switched before the Part change was seen
    ram[PART] = 2
    tick(300)
    check('Part change with another effect already running: nothing written', vals(0) == {ECHO}, str(vals(0)))

    fresh()
    play(False)
    tick()
    ram[lane(0) + 25] = 77                          # a knob or lock took FB
    tick(1300)
    check('a taken FB keeps its value', ram[lane(0) + 25] == 77)

    fresh(playing=False)                            # stopped when the module starts: no edge
    tick(200)
    check('already stopped: no hold', vals(0) == {ECHO})

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('defrost_core.s matches defrost.c', r.returncode == 0, r.stdout + r.stderr)
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated unit not compared')

sys.exit(1 if failed else 0)
