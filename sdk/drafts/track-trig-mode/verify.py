#!/usr/bin/env python3
"""TRACK TRIG MODE's gate: track_trig_mode.c compiled for the host, driven with the
trig mode, current track and MIDI mode words stock would show tick by tick.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- a pick between CHROMATIC, SLOTS and SLICES is kept for the track; changing track shows the new track's own
- a track with no kept mode shows whatever is showing, and keeps nothing until a pick
- TRACKS, QUICK MUTE and DELAY CONTROL stay global across track changes and are never kept
- stepping out of a global mode lands on the track's kept mode, and never overwrites it
- MIDI mode is left alone, and the audio track's mode comes back after it
- a project load forgets every kept mode
- a mode the module writes is redrawn once, and nothing else is
- a state of garbage (card builds do not zero .bss) behaves as a fresh one
- track_trig_mode_core.s is what track_trig_mode.c generates (when m68k-elf-gcc is on PATH)
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
TRACKS_, CHROM, SLOTS, SLICES, QMUTE, DELAY = range(6)
failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


with tempfile.TemporaryDirectory() as tmp:
    so = pathlib.Path(tmp) / 'ttm.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DTTM_HOST', '-o', str(so), str(HERE / 'track_trig_mode.c')], check=True)

    def fresh(copy=''):
        path = so
        if copy:  # dlopen hands back a loaded library: a second copy has its own state
            path = pathlib.Path(tmp) / copy
            shutil.copy(so, path)
        lib = ctypes.CDLL(str(path), mode=ctypes.RTLD_LOCAL)
        lib.ttm_tick.argtypes = [ctypes.c_void_p]
        return lib

    lib = fresh()
    mode = ctypes.c_uint32.in_dll(lib, 'host_mode')
    track = ctypes.c_uint8.in_dll(lib, 'host_track')
    midi = ctypes.c_uint32.in_dll(lib, 'host_midi')
    draws = ctypes.c_uint32.in_dll(lib, 'host_draws')

    def at(t=None, m=None):
        """Stock moves to track t and/or mode m, then a UI tick runs; returns the mode showing after it."""
        if t is not None:
            track.value = t
        if m is not None:
            mode.value = m
        lib.ttm_tick(None)
        return mode.value

    at(0, CHROM)
    check('first tick changes nothing', mode.value == CHROM)
    at(m=SLOTS)
    check('T2 with nothing kept shows what is showing', at(1) == SLOTS)
    at(m=SLICES)
    before = draws.value
    check('back on T1, its pick (SLOTS) shows', at(0) == SLOTS)
    check('a written mode is redrawn once', draws.value == before + 1)
    before = draws.value
    check('a mode stock already shows is not redrawn', at(0) == SLOTS and draws.value == before)
    check('T2 shows its own pick (SLICES)', at(1) == SLICES)
    check('T3 kept nothing: SLICES stays', at(2) == SLICES)
    at(2, CHROM)
    check('T3 never picked between own modes: still nothing kept, T1 shows SLOTS', at(0) == SLOTS)

    at(0, QMUTE)
    check('QUICK MUTE stays on a track change', at(1) == QMUTE)
    check('and on another', at(0) == QMUTE)
    check('stepping out of QUICK MUTE lands on T1 own (SLOTS), not SLICES', at(m=SLICES) == SLOTS)
    check('T1 still keeps SLOTS after that exit', at(1) == SLICES and at(0) == SLOTS)
    at(m=TRACKS_)
    check('TRACKS stays on a track change', at(1) == TRACKS_)
    check('stepping out of TRACKS lands on T2 own (SLICES)', at(m=CHROM) == SLICES)
    at(4, DELAY)
    check('stepping out of DELAY CONTROL on T5 (nothing kept) keeps the pick', at(m=SLICES) == SLICES)
    check('and keeps nothing for T5: T2 then T5 shows SLICES', at(1) == SLICES and at(4) == SLICES)

    midi.value = 1
    check('MIDI mode: a track or mode change is left alone', at(0, CHROM) == CHROM and at(3, SLOTS) == SLOTS)
    midi.value = 0
    check('back to audio on T1: its own SLOTS shows', at(0, CHROM) == SLOTS)

    lib.ttm_forget()
    check('a project load forgets T1 and T2', at(1, CHROM) == CHROM and at(0) == CHROM)

    lib2 = fresh('ttm2.so')  # its own state, filled with garbage
    lib2.ttm_state.restype = ctypes.c_void_p
    n = ctypes.c_uint()
    addr = lib2.ttm_state(ctypes.byref(n))
    ctypes.memset(addr, 0xa5, n.value)
    m2 = ctypes.c_uint32.in_dll(lib2, 'host_mode')
    t2 = ctypes.c_uint8.in_dll(lib2, 'host_track')
    m2.value, t2.value = CHROM, 0
    lib2.ttm_tick(None)
    t2.value = 1
    lib2.ttm_tick(None)
    check('a garbage state keeps nothing', m2.value == CHROM)

if shutil.which('m68k-elf-gcc'):
    r = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('track_trig_mode_core.s matches track_trig_mode.c', r.returncode == 0, r.stderr.strip() or r.stdout.strip())
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated-unit check')

if failed:
    raise SystemExit(f'{len(failed)} failed')
print('all passed')
