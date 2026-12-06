#!/usr/bin/env python3
"""TRIG MUTE's gate: trig_mute.c compiled for the host against a model of the stock
memory it reads and the stock routine it calls.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- TRIG + FUNC in GRID RECORDING mutes the held step, again unmutes it; tm_muted() reports it
- several held steps follow the lowest one; a mask bit whose key is up does not count; the page base counts
- the held trigs are kept (used flag, pending masks cleared) and the LEDs redrawn
- FUNC stays stock: no trig held, GRID RECORDING off, a MIDI track, an edit state, UP or DOWN down
- a taken press takes its release, once; no other key is taken
- another bank's gesture starts a clean table; tm_muted() answers 0 for another bank and out of range
- a state of garbage (card builds do not zero .bss) behaves as a fresh one
- trig_mute_core.s is what trig_mute.c generates (when m68k-elf-gcc is on PATH)
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
DOWN, FUNC, UP, PAGE = 0x20, 0x2d, 0x33, 0x1b
KEY_STATE, HELD_TRIGS, HELD_PAGE, GRID = 0x46c7d8f1, 0x460d174a, 0x460d174c, 0x460d1736
MIDI_MODE, EDIT, BANK_PTR, CUR_TRACK, CUR_PAT = 0x80000012, 0x460d5db4, 0x46c82456, 0x100b14cc, 0x100b14d0
TRIG_USED, PEND_KEEP, PEND_X, LEDS = 0x460d173a, 0x460d1a9e, 0x460d10dc, 0x400418e0

SHIM = r'''
#include <stdint.h>
#define SLOTS (1u << 16)
static uint32_t keys[SLOTS]; static uint8_t vals[SLOTS], used[SLOTS];
static uint32_t slot(uint32_t a) { uint32_t h = (a * 2654435761u) & (SLOTS - 1);
    while (used[h] && keys[h] != a) h = (h + 1) & (SLOTS - 1); return h; }
void mem_set(uint32_t a, uint8_t v) { uint32_t h = slot(a); used[h] = 1; keys[h] = a; vals[h] = v; }
int mem_get(uint32_t a) { uint32_t h = slot(a); return used[h] ? vals[h] : 0; }
void mem_clear(void) { for (uint32_t i = 0; i < SLOTS; ++i) used[i] = 0; }
uint32_t tm_r(uint32_t a, unsigned n) { uint32_t v = 0; for (unsigned i = 0; i < n; ++i) v = v << 8 | (uint32_t)mem_get(a + i); return v; }
void tm_w(uint32_t a, unsigned n, uint32_t v) { for (unsigned i = 0; i < n; ++i) mem_set(a + i, (uint8_t)(v >> 8 * (n - 1 - i))); }
uint32_t calls[16]; int ncalls;
void tm_call(uint32_t f) { if (ncalls < 16) calls[ncalls] = f; ncalls++; }
'''

failed = []


def check(name, ok):
    print(('[PASS] ' if ok else '[FAIL] ') + name)
    if not ok:
        failed.append(name)


with tempfile.TemporaryDirectory() as tmp:
    shim = pathlib.Path(tmp) / 'shim.c'
    shim.write_text(SHIM)
    so = pathlib.Path(tmp) / 'tm.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DTM_HOST', '-o', str(so),
                    str(HERE / 'trig_mute.c'), str(shim)], check=True)
    lib = ctypes.CDLL(str(so), mode=ctypes.RTLD_LOCAL)
    lib.tm_key.argtypes, lib.tm_key.restype = [ctypes.c_int, ctypes.c_int], ctypes.c_int
    lib.tm_muted.argtypes, lib.tm_muted.restype = [ctypes.c_uint] * 3, ctypes.c_int
    lib.mem_set.argtypes, lib.mem_get.argtypes = [ctypes.c_uint32, ctypes.c_uint8], [ctypes.c_uint32]
    lib.tm_state.argtypes, lib.tm_state.restype = [ctypes.POINTER(ctypes.c_uint)], ctypes.c_void_p
    ncalls = ctypes.c_int.in_dll(lib, 'ncalls')
    calls = (ctypes.c_uint32 * 16).in_dll(lib, 'calls')

    def w(addr, n, v):
        for i in range(n):
            lib.mem_set(addr + i, (v >> 8 * (n - 1 - i)) & 0xff)

    def r(addr, n=1):
        v = 0
        for i in range(n):
            v = v << 8 | lib.mem_get(addr + i)
        return v

    def scene(held=(), page=0, track=2, pattern=5, bank=0x47000000, grid=1, midi=0, edit=0, down=()):
        lib.mem_clear()
        ncalls.value = 0
        mask = 0
        for k in held:
            mask |= 1 << k
            w(KEY_STATE + k * 24, 1, 1)
        for k in down:
            w(KEY_STATE + k * 24, 1, 1)
        w(HELD_TRIGS, 2, mask)
        w(HELD_PAGE, 4, page)
        w(GRID, 4, grid)
        w(MIDI_MODE, 4, midi)
        w(EDIT, 4, edit)
        w(BANK_PTR, 4, bank)
        w(CUR_TRACK, 1, track)
        w(CUR_PAT, 1, pattern)

    def press(code=FUNC):
        return lib.tm_key(code, 1)

    def release(code=FUNC):
        return lib.tm_key(code, 0)

    # garbage state first: card builds do not zero .bss
    n = ctypes.c_uint()
    base = lib.tm_state(ctypes.byref(n))
    ctypes.memset(base, 0xa5, n.value)
    scene()
    check('a garbage state mutes nothing', lib.tm_muted(5, 2, 3) == 0)

    scene(held=(3,))
    check('TRIG + FUNC is taken', press() == 1)
    check('the held step is muted', lib.tm_muted(5, 2, 3) == 1)
    check('its neighbours and other tracks are not', lib.tm_muted(5, 2, 4) == 0 and lib.tm_muted(5, 1, 3) == 0
          and lib.tm_muted(4, 2, 3) == 0)
    check('the held trig is kept and the LEDs redrawn',
          r(TRIG_USED, 4) == 1 and ncalls.value == 1 and calls[0] == LEDS)
    check('its release is taken once', release() == 1 and release() == 0)
    press()
    check('a second press unmutes it', lib.tm_muted(5, 2, 3) == 0)

    scene(held=(0, 5, 9), page=16)
    w(KEY_STATE + 5 * 24, 1, 0)  # bit 5 set but its key is up
    press()
    check('held steps on page 2 are muted', lib.tm_muted(5, 2, 16) == 1 and lib.tm_muted(5, 2, 25) == 1)
    check('a mask bit whose key is up does not count', lib.tm_muted(5, 2, 21) == 0)
    # unmute step 16 only, then hold 16 and 25: the lowest (16, unmuted) decides, so both become muted
    scene(held=(0,), page=16)
    press()
    scene(held=(0, 9), page=16)
    press()
    check('several held steps follow the lowest one', lib.tm_muted(5, 2, 16) == 1 and lib.tm_muted(5, 2, 25) == 1)

    for name, kw in [('no trig held', {}), ('GRID RECORDING off', {'grid': 0}), ('a MIDI track', {'midi': 1}),
                     ('an edit state', {'edit': 1}), ('UP down', {'down': (UP,)}), ('DOWN down', {'down': (DOWN,)})]:
        scene(held=kw.pop('held', (3,)) if kw else (), **kw)
        before = lib.tm_muted(5, 2, 3)
        ok = press() == 0 and release() == 0 and ncalls.value == 0 and lib.tm_muted(5, 2, 3) == before
        check(f'FUNC stays stock with {name}', ok)

    scene(held=(3,))
    check('no other key is taken', press(PAGE) == 0 and release(PAGE) == 0 and press(3) == 0)

    scene(held=(7,), bank=0x47000000)
    press()
    w(BANK_PTR, 4, 0x48000000)
    check('another bank reads nothing muted', lib.tm_muted(5, 2, 7) == 0)
    scene(held=(1,), bank=0x48000000)
    press()
    w(BANK_PTR, 4, 0x47000000)
    check('another bank\'s gesture starts a clean table', lib.tm_muted(5, 2, 7) == 0)
    check('out of range asks answer 0', lib.tm_muted(16, 0, 0) == 0 and lib.tm_muted(0, 8, 0) == 0
          and lib.tm_muted(0, 0, 64) == 0)

if shutil.which('m68k-elf-gcc'):
    gen = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('trig_mute_core.s matches trig_mute.c', gen.returncode == 0)
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated-unit check')

sys.exit(1 if failed else 0)
