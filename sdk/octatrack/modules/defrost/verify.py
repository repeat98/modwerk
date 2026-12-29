#!/usr/bin/env python3
"""DEFROST's gate: defrost.c compiled for the host against a fake 0x80000000 page, driven tick by tick.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- at rest (playing, same Part) nothing changes
- STOP takes FB of each frozen echo (FX2 DELAY with LOCK on or FB 127) down to 60 in the lane, the scene output and both
  record copies over 0.3 s, leaves everything else, and puts the own FB back at PLAY or 20 s later
- an echo that cannot loop, another FX2, VOL, SEND and LOCK are left alone
- a Part or bank change while it rings takes FB down to 60 the same way, only on tracks no trig has loaded the new Part
  on, until one does or the tail is gone, by TIME and tempo
- STOP during a Part hold keeps FB 60 and the own FB still comes back
- once another effect takes FX2 the hold ends and nothing more is written, so that effect keeps the values stock gave
  it; a Part change with another effect already running writes nothing
- a Part loaded without a trig (chosen by hand, or with a pattern while stopped) fades with its own FB kept for later
- a trig that comes in the middle of a tick is never overwritten, and never missed
- a trig on the same place in the frame as the last one is one too, with no AMP HOLD either (the frame's voice starts); on a muted or soloed-out track it does not end the fade
- a tick in the middle of a Part chosen by hand sees no trig in it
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
TRANSPORT, BANK, PART, TEMPO = 0x65b8, 0x1828, 0x1829, 0x181c  # what the sequencer plays
T_BANK, T_PART = 0x182a, 0x1832     # what each track has loaded
FX2, VOL, LOCK = 56, 28, 52
L_LOCK = 0x3c
PLACE, AGE, MUTED, SOLOED, MACHINE = 0x485b, 0x485c, 0x0a, 0x0b, 0xeb4
STATE = 140                       # bytes of struct defrost_state: 12 + 8 tracks of 16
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
    stub.write_text('#include <stdint.h>\nuint8_t defrost_ram[0x10000];\nuint32_t defrost_events[2];\nvoid (*irq)(void);\nvoid defrost_irq(void) { if (irq) irq(); }\n')
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DDEFROST_HOST', '-o', str(so), str(HERE / 'defrost.c'), str(stub)],
                   check=True)
    lib = ctypes.CDLL(str(so))
    ram = (ctypes.c_uint8 * 0x10000).in_dll(lib, 'defrost_ram')
    state = (ctypes.c_uint8 * STATE).in_dll(lib, 'df')
    api = Api()
    events = (ctypes.c_uint8 * 8).in_dll(lib, 'defrost_events')

    def age(t, v=None):
        """The time since the track's trig, in the host's own order; it runs while AMP HOLD does."""
        a = slice(AGE + 8 * t, AGE + 8 * t + 4)
        if v is not None:
            ram[a] = list(v.to_bytes(4, sys.byteorder))
        return int.from_bytes(bytes(ram[a]), sys.byteorder)

    def tick(n=1):
        for _ in range(n):
            for t in range(8):
                if age(t):
                    age(t, age(t) + 1000)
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

    def tempo(bpm):
        ram[TEMPO:TEMPO + 4] = list(int(bpm * 24).to_bytes(4, sys.byteorder))

    def change(part=None, bank=None):
        """The new pattern's first step: stock moves to its Part and marks every track as holding none."""
        if bank is not None:
            ram[BANK] = bank
        if part is not None:
            ram[PART] = part
        for t in range(8):
            ram[T_BANK + t] = ram[T_PART + t] = 255

    def stop():
        """STOP: stock marks the tracks too."""
        play(False)
        change()
        for t in range(8):
            age(t, 0)

    def by_hand(part, vals=None):
        """A Part chosen by hand, or with a pattern while stopped: stock loads it into all eight tracks, no trig."""
        ram[PART] = part
        for t in range(8):
            ram[T_BANK + t], ram[T_PART + t] = ram[BANK], part
        if vals:
            setvals(0, vals)

    def load(t, vals=None, same=False, held=True):
        """A trig: stock starts the voice, stamps the track and, the first time, writes the Part's values."""
        if not same:
            ram[PLACE + 8 * t] = (ram[PLACE + 8 * t] + 2) & 15
        age(t, 16 if held else 0)
        events[t] |= 16                             # for the one frame the voice starts in
        lib.defrost_frame()
        events[t] = 0
        lib.defrost_frame()
        ram[T_BANK + t], ram[T_PART + t] = ram[BANK], ram[PART]
        if vals:
            setvals(t, vals)

    LOW = {(40, 60, 100, 30, 60, 0)}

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
        tempo(120)
        for i in range(STATE):
            state[i] = 0xa5                         # garbage, as a card build leaves .bss
        tick()                                      # first tick: state set up, nothing done
        tick()

    fresh()
    before = snap()
    tick(600)
    check('at rest nothing changes', snap() == before)

    stop()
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
    stop()
    tick(100)
    play(True)
    tick()
    check('PLAY puts its own FB back at once', vals(0) == {ECHO}, str(vals(0)))

    for name, field, value in (('another Part', 'part', 2), ('another bank', 'bank', 5)):
        fresh()
        change(**{field: value})
        tick()
        check(f'{name}: nothing written in the tick of the change', vals(0) == {ECHO})
        tick()
        check(f'{name}: FB starts falling, no jump', 60 < ram[lane(0) + 25] < 127, str(ram[lane(0) + 25]))
        tick(18)
        check(f'{name}: FB 60 on each frozen echo after 0.3 s, lower stays', vals(0) == LOW and vals(3) == {LOCKED},
              f'{vals(0)} {vals(3)}')
        check(f'{name}: the others untouched', vals(1) == {DYING} and vals(2) == {ECHO})
        tick(460)                                   # TIME 40: 480 ticks
        check(f'{name}: held 8 s, less a tick', vals(0) == LOW)
        tick()
        check(f'{name}: then its own FB', vals(0) == {ECHO} and vals(3) == {LOCKED}, f'{vals(0)} {vals(3)}')
        tick(120)                                   # T4's hold (TIME 50) ends too
        after = snap()
        tick(600)
        check(f'{name}: and nothing more', snap() == after)

    fresh()
    change(2)
    tick(40)
    stop()
    tick(19)
    check('STOP during a Part hold keeps FB 60', vals(0) == LOW, str(vals(0)))
    tick(1200)
    check('its own FB still comes back', vals(0) == {ECHO}, str(vals(0)))

    # Case 8: as many repeats at a slow tempo (30 BPM lasted three).
    for bpm, time, ticks in ((120, 0, 240), (120, 20, 240), (120, 40, 480), (120, 127, 1524), (60, 40, 480), (30, 40, 960), (30, 127, 3048)):
        fresh()
        tempo(bpm)
        setvals(0, (time,) + ECHO[1:])
        change(2)
        tick(ticks)
        low = ram[lane(0) + 25]
        tick()
        check(f'Part change at {bpm} BPM, TIME {time}: held {ticks} ticks', low == 60 and ram[lane(0) + 25] == 127, f'{low} {ram[lane(0) + 25]}')
    fresh()
    tempo(30)
    setvals(0, (127,) + ECHO[1:])
    stop()
    tick(3048)
    check('STOP at 30 BPM, TIME 127: held until the tail is gone', ram[lane(0) + 25] == 60)
    tick()
    check('then its own FB, slow tempo', ram[lane(0) + 25] == 127)
    fresh()
    tempo(0)
    change(2)
    tick(60)
    check('no tempo yet: still fades', vals(0) == LOW)

    NEW = (24, 110, 90, 10, 50, 20)                 # the new Part's DELAY
    for name, new in (('another FB', NEW), ('FB 127', ECHO), ('FB 60, the value Defrost holds (case 6)', (40, 60, 100, 30, 60, 0))):
        fresh()
        change(2)
        tick(60)
        load(3)
        tick()
        check(f'a trig on another track changes nothing here ({name})', vals(0) == LOW, str(vals(0)))
        load(0, new)
        tick()
        check(f'the first trig loads {name}: it stays as stock wrote it', vals(0) == {new}, str(vals(0)))
        tick(1300)
        check(f'and nothing more ({name})', vals(0) == {new}, str(vals(0)))

    for late in (0, 1, 8):                          # case 5: the new values may come some ticks after the change
        fresh()
        change(2)
        tick(late)
        load(0, NEW)
        tick(300)
        check(f'a trig {late} ticks after the Part change loads it: its values stay', vals(0) == {NEW}, str(vals(0)))

    # Case 1: a trig just before the change still belongs to the old Part (0.2.0 took it for the new one's).
    for early in range(6):
        fresh()
        load(0, ECHO)
        tick(early)
        change(2)
        tick(60)
        check(f'a trig of the old Part {early} ticks before the change: fades', vals(0) == LOW, str(vals(0)))

    # Case 2: a second Part change during the hold.
    for gap in (3, 12, 30, 200):
        fresh()
        change(2)
        tick(gap)
        change(3)
        tick(60)
        check(f'two Part changes {gap} ticks apart: FB stays 60', vals(0) == LOW, str(vals(0)))
        tick(700)
        check(f'then its own FB ({gap})', vals(0) == {ECHO}, str(vals(0)))
    fresh()
    change(2)
    tick(60)
    change(0)
    tick(60)
    check('back to the first Part during the hold: the fade goes on', vals(0) == LOW, str(vals(0)))
    # Case 3: PLAY soon after STOP into another Part.
    for gap in (0, 1, 20):
        fresh()
        stop()
        tick(60)
        play(True)
        tick(gap)
        change(2)
        tick(60)
        check(f'STOP, PLAY, another Part {gap} ticks later, no trig: fades', vals(0) == LOW, str(vals(0)))
    fresh()
    stop()
    tick(30)
    change(2)
    tick(30)
    play(True)
    tick(60)
    check('another pattern chosen while stopped, then PLAY without a trig: the old echo stays down', vals(0) == LOW, str(vals(0)))
    load(0, ECHO)
    tick(60)
    check('until the track\'s first trig', vals(0) == {ECHO}, str(vals(0)))
    # The note of a row on another Part keeps its echo (MKII recordings, 22 December 2026).
    for late in (0, 1, 5, 20, 29):
        fresh()
        stop()
        tick(1300)                                  # the STOP tail is over
        play(True)
        tick(late)
        change(2)
        load(0, ECHO)
        tick(120)
        check(f'PLAY into another Part {late} ticks later with a note: it keeps its frozen echo', vals(0) == {ECHO}, str(vals(0)))

    fresh()
    change(2)
    tick(60)
    stop()
    tick(30)
    play(True)
    tick(30)
    check('STOP and PLAY during a Part hold, no trig: the old echo stays down', vals(0) == LOW, str(vals(0)))

    # Case 4: STOP and a Part change in one tick, with a trig of the old Part just before.
    fresh()
    load(0, ECHO)
    stop()
    change(2)
    tick(60)
    check('STOP and a Part change in one tick: fades', vals(0) == LOW, str(vals(0)))

    # Case 7: stock stops a voice (the end of a sample, STOP, a pattern change): no trig, so nothing here ends the fade.
    fresh()
    load(0, ECHO)
    change(2)
    tick(300)
    check('a long hold without a trig goes on', vals(0) == LOW, str(vals(0)))
    # A trig after PLAY loads the same Part again: stock's values, in the tick of PLAY or later.
    for late in (0, 1, 60):
        fresh()
        stop()
        tick(60)
        play(True)
        tick(late)
        load(0, NEW)
        tick(60)
        check(f'PLAY, a trig {late} ticks later: its values stay', vals(0) == {NEW}, str(vals(0)))

    NEW127 = (24, 127, 90, 10, 50, 20)
    # A Part chosen by hand while playing.
    fresh()
    by_hand(2, NEW127)
    tick(60)
    check('a Part chosen by hand: fades', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
    load(0)
    tick()
    check('until the first trig: the new Part\'s FB', vals(0) == {NEW127}, str(vals(0)))
    tick(600)
    check('and nothing more after it', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    by_hand(2, NEW127)
    tick(241)
    check('without a trig: the new Part\'s FB once the tail is gone', vals(0) == {NEW127} or ram[lane(0) + 25] == 60, str(vals(0)))
    tick(60)
    check('and it stays', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    by_hand(2, NEW)
    tick(60)
    check('a Part chosen by hand whose echo dies by itself: untouched', vals(0) == {NEW}, str(vals(0)))
    fresh()
    by_hand(2, (10, 127, 20, 30, 40, 50))           # another effect, its slot B at 127: stock's values first, its id a tick later
    tick()
    for c in (0, 1):
        ram[rec(0, c) + FX2 + 1] = 20
    tick(300)
    check('a Part with another effect chosen by hand: nothing written', vals(0) == {(10, 127, 20, 30, 40, 50)}, str(vals(0)))
    # Eight trigs on the first step are trigs.
    fresh()
    ram[PART] = 2
    for t in range(8):
        load(t)
    setvals(0, NEW127)
    tick(60)
    check('all eight tracks trig on the first step: no fade', vals(0) == {NEW127}, str(vals(0)))
    # A pattern on another Part chosen while the STOP tail rings.
    for gap in (0, 5, 60):
        fresh()
        stop()
        tick(gap)
        by_hand(2, NEW127)
        tick(60)
        check(f'another Part chosen {gap} ticks after STOP: the tail goes on dying', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
        play(True)
        tick(30)
        check(f'PLAY without a trig: still ({gap})', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
        load(0)
        tick()
        check(f'its first trig: the new Part\'s FB ({gap})', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    stop()
    tick(60)
    by_hand(2, NEW127)
    tick(60)
    play(True)
    load(0)
    tick()
    check('a trig in the tick of PLAY: the new Part\'s FB at once', vals(0) == {NEW127}, str(vals(0)))
    # The first note after each PLAY has the place of the last one, and next to no AMP HOLD leaves no AGE: heard on an
    # MKII, 27 December 2026 (stop in one Part, choose another, PLAY: the notes' echo died).
    for late in (0, 1, 60):
        fresh()
        load(0, held=False)
        tick(60)
        stop()
        tick(60)
        by_hand(2, NEW127)
        tick(60)
        play(True)
        tick(late)
        load(0, same=True, held=False)
        tick()
        check(f'PLAY, a note {late} ticks later at the place of the last, no AMP HOLD: it keeps its frozen echo', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    stop()
    tick(60)
    load(0, same=True, held=False)
    by_hand(2, NEW127)
    tick(60)
    play(True)
    tick(60)
    check('a voice started by hand while stopped is not the note after PLAY', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
    fresh()
    stop()
    tick(1300)
    by_hand(2, NEW127)
    tick(5)
    play(True)
    load(0)
    tick(60)
    check('another pattern, then PLAY with a note: it keeps its frozen echo', vals(0) == {NEW127}, str(vals(0)))

    # The frame interrupt loads a Part (or writes FB) between the tick's look and its write.
    IRQ = ctypes.CFUNCTYPE(None)
    hook = ctypes.c_void_p.in_dll(lib, 'irq')
    for at in range(2, 24):
        fresh()
        change(2)
        tick(at)
        fired = []

        def once():
            if not fired:
                fired.append(1)
                load(0, NEW)
        cb = IRQ(once)
        hook.value = ctypes.cast(cb, ctypes.c_void_p).value
        tick()
        hook.value = None
        if not fired:
            continue
        tick(300)
        check(f'a trig inside tick {at} of the ramp: its FB stays', vals(0) == {NEW}, str(vals(0)))

    # A trig on the same place in the frame as the track's last one (one in sixteen).
    fresh()
    load(0)
    tick(60)
    by_hand(2, NEW127)
    tick(60)
    load(0, same=True)
    tick()
    check('a trig on the same place after a Part chosen by hand: its FB at once', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    load(0)
    tick(60)
    by_hand(2, NEW127)
    age(0, 0)                                       # AMP HOLD of the old note ends
    tick(60)
    check('the end of an old note is no trig', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
    load(0)
    age(0, 0)                                       # a note so short that no tick sees its hold run
    tick()
    check('a very short note is one: its FB at once', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    for t in range(8):
        load(t)
    tick(60)
    ram[PART] = 2
    for t in range(8):
        load(t, same=True)
    setvals(0, NEW127)
    tick(60)
    check('all eight tracks trig on the same place in a new Part: no fade', vals(0) == {NEW127}, str(vals(0)))

    fresh()
    change(2)
    tick(60)
    for t in range(1, 8):
        load(t)
    tick(60)
    load(0, NEW127, same=True)
    tick(60)
    check('the last of the eight tracks to load the new Part: it keeps its echo', vals(0) == {NEW127}, str(vals(0)))
    fresh()
    change(2)
    tick(60)
    for t in range(1, 8):
        load(t)
    tick(60)
    load(0, NEW127, same=True)
    age(0, 0)
    tick(60)
    check('the same without a trace of its trig (AMP HOLD 0)', vals(0) == {NEW127}, str(vals(0)))
    for busy in (1, 4):                             # other tracks trig in the tick of the choice
        fresh()
        by_hand(0)
        tick()
        by_hand(2, NEW127)
        for t in range(8 - busy, 8):
            load(t)
        tick(60)
        check(f'a Part chosen by hand while {busy} other tracks trig: fades', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
    fresh()
    load(0)
    stop()
    tick(60)
    play(True)
    for t in range(8):
        load(t, same=True)
    setvals(0, ECHO)
    tick(60)
    check('all eight tracks trig in the tick of PLAY: the note keeps its echo', vals(0) == {ECHO}, str(vals(0)))
    fresh()
    change(2)
    tick(60)
    for t in (0, 1, 2):                             # at 120 BPM every second bar has the same place; AMP HOLD 0
        load(t, NEW127 if not t else None, same=True)
        age(t, 0)
    tick(60)
    check('three tracks trig together without a trace: the note keeps its echo', vals(0) == {NEW127}, str(vals(0)))
    # By hand while tracks still wait for their first trig of the last Part.
    for done in (0, 8):
        for waiting in ((0,), (0, 5), range(8)):
            fresh()
            by_hand(0)
            tick()
            change(1)
            for t in range(8):
                if t not in waiting:
                    load(t)
            tick(60)
            ram[PART] = 2
            for t in range(done):
                ram[T_PART + t], ram[T_BANK + t] = 2, ram[BANK]
            if done:
                setvals(0, NEW127)
            tick()
            by_hand(2, None if done else NEW127)
            tick(60)
            check(f'by hand with {len(waiting)} tracks waiting, seen with {done} loaded: fades', ram[lane(0) + 25] == 60, str(vals(0)))
    fresh()
    change(2)
    tick(60)
    by_hand(2, NEW127)
    tick(60)
    check('the Part that plays loaded again by hand: the old echo goes on dying', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
    fresh()
    stop()
    tick(60)
    by_hand(2, NEW127)
    play(True)
    tick(60)
    check('another pattern and PLAY in one tick, no trig: the old echo goes on dying', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))
    for late in (0, 1):
        fresh()
        ram[MUTED] = 1
        stop()
        tick(60)
        play(True)
        tick(late)
        load(0, ECHO)
        tick(60)
        check(f'PLAY on the same Part, a muted track loads {late} ticks later: its own FB is back', vals(0) == {ECHO}, str(vals(0)))

    # Muted or soloed out (Mute Modes' OTFX lets the trigs run): the old echo is all one hears.
    for name, mute, solo, dies in (('muted', 1, 0, True), ('another track soloed', 0, 4, True), ('soloed', 0, 1, False), ('another track muted', 2, 0, False)):
        fresh()
        ram[MUTED], ram[SOLOED] = mute, solo
        change(2)
        load(0, NEW127)
        tick(60)
        check(f'a trig in the first step, {name}: {"fades" if dies else "keeps its echo"}', (ram[lane(0) + 25] == 60) == dies, str(vals(0)))
        fresh()
        change(2)
        tick(60)
        ram[MUTED], ram[SOLOED] = mute, solo
        load(0, NEW127)
        tick(60)
        load(0)
        tick(60)
        check(f'trigs during the hold, {name}: {"it goes on" if dies else "it ends"}', (ram[lane(0) + 25] == 60) == dies, str(vals(0)))
        ram[MUTED] = ram[SOLOED] = 0
        tick()
        check(f'heard again, {name}: the new FB', vals(0) == {NEW127}, str(vals(0)))
    for name, regs, dies in (('muted, but soloed', {MUTED: 1, SOLOED: 1}, False),
                             ('muted, heard through a NEIGHBOR', {MUTED: 1, MACHINE + 1: 3}, False),
                             ('heard through two NEIGHBORs, the last one muted', {MUTED: 4, MACHINE + 1: 3, MACHINE + 2: 3}, True)):
        fresh()
        for a, v in regs.items():
            ram[a] = v
        change(2)
        load(0, NEW127)
        tick(60)
        check(f'a trig in the new Part, {name}: {"fades" if dies else "keeps its echo"}', (ram[lane(0) + 25] == 60) == dies, str(vals(0)))
    fresh()
    ram[MUTED] = 1
    change(2)
    tick(60)
    ram[MUTED] = 0
    tick(60)
    check('unmuted without a trig in between: the old echo goes on dying', vals(0) == LOW, str(vals(0)))
    fresh()
    ram[MUTED] = 1
    load(0)
    tick()
    stop()
    ram[MUTED] = 0
    tick(60)
    check('a silent trig, STOP, unmuted: the tail goes on dying', vals(0) == LOW, str(vals(0)))

    # The tick runs in the middle of a Part chosen by hand: some tracks have it, the others not yet.
    for done in range(9):
        fresh()
        by_hand(0)
        tick(5)
        ram[PART] = 2
        for t in range(done):
            ram[T_PART + t] = 2
        if done:
            setvals(0, NEW127)
        tick()
        by_hand(2, NEW127)
        tick(60)
        check(f'a Part chosen by hand, seen with {done} tracks loaded: fades', vals(0) == {(24, 60, 90, 10, 50, 20)}, str(vals(0)))

    # Stock's interrupt at each place the tick can take one.
    def at_irq(n, act):
        """One tick with act() at its nth way into masked code; whether it got there."""
        seen = []

        def f():
            seen.append(1)
            if len(seen) == n:
                act()
        cb = IRQ(f)
        hook.value = ctypes.cast(cb, ctypes.c_void_p).value
        tick()
        hook.value = None
        return len(seen) >= n

    def new_note():
        change(2)
        load(0, NEW127)

    for n in (1, 2, 3):
        fresh()
        change(1)                                   # T1 and T4 held, so that the tick writes
        tick(5)
        if at_irq(n, new_note):
            tick(60)
            check(f'the new Part and its note inside the tick (place {n}): it keeps its echo', vals(0) == {NEW127}, str(vals(0)))
    for name, end in (('the last tick of a hold', lambda: tick(30)), ('the tick of PLAY', lambda: play(True))):
        for n in (1, 2):
            fresh()
            stop()
            tick()
            by_hand(0, ECHO)                        # loaded again (a second STOP), so that the change below shows
            tick(30)
            end()
            if name != 'the tick of PLAY':
                while ram[lane(0) + 25] == 60 and int.from_bytes(bytes(state[12:14]), sys.byteorder) > 1:
                    tick()
            fired = at_irq(n, lambda: change(0))
            tick(4000)
            check(f'tracks lose their Part in {name} (place {n}): the own FB still comes back', fired and vals(0) == {ECHO}, str(vals(0)))

    LOFI = (0, 0, 0, 55, 0, 101)                    # LOFI's page 1 as read on the MKI: slot B 0, the FB Defrost writes

    def switch(t):
        """The track's trig switches FX2 to the new Part's effect: stock writes that effect's values."""
        for c in (0, 1):
            ram[rec(t, c) + FX2 + 1] = 20
        setvals(t, LOFI)

    fresh()
    change(2)                                   # the running DELAY keeps its values until the trig
    tick(40)
    check('Part change to another effect: FB 60 while DELAY still runs', vals(0) == {(40, 60, 100, 30, 60, 0)}, str(vals(0)))
    switch(0)
    tick()
    check('then the new effect keeps its own values: nothing written', vals(0) == {LOFI}, str(vals(0)))
    tick(600)
    check('and nothing more is written there', vals(0) == {LOFI}, str(vals(0)))

    fresh()
    change(2)
    tick(40)
    stop()
    tick(5)
    switch(0)
    tick()
    check('STOP during that hold, then the effect switches: nothing written', vals(0) == {LOFI}, str(vals(0)))
    tick(1300)
    check('and STOP took no other hold there', vals(0) == {LOFI}, str(vals(0)))

    fresh()
    for c in (0, 1):
        ram[rec(0, c) + FX2 + 1] = 20               # the effect switched before the Part change was seen
    change(2)
    tick(300)
    check('Part change with another effect already running: nothing written', vals(0) == {ECHO}, str(vals(0)))

    fresh()
    stop()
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
