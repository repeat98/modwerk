#!/usr/bin/env python3
"""QUICK FILL TRIG CONDITION's gate: quick_fill.c compiled for the host against a
model of the stock memory it reads and the stock routines it calls.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- TRIG + PAGE in GRID RECORDING cycles the held step's condition: none -> FILL -> NOT FILL -> none; any other -> FILL
- the trig word's other bits stay; the battery copy, the edited flags and the keep tail are written; stock's
  calls run in order (per step 0x40027e00, then rebuild 0x4009da20, LEDs, MICRO TIMING 0x400435c4(LEFT, 1))
- several held trigs all take the step after the lowest one's condition; a mask bit whose key is up does not count
- the page base, a MIDI track (its own words, rebuild track + 8)
- PAGE stays stock: no trig held, GRID RECORDING off, FUNC/UP/DOWN down, a window binding PAGE, an audio track's
  machine 4, edit states 1-3, LEFT not routed to MICRO TIMING while it is closed
- a taken press takes its release, once, even after the trig was let go; no other key is taken
- a state of garbage (card builds do not zero .bss) behaves as a fresh one
- quick_fill_core.s is what quick_fill.c generates (when m68k-elf-gcc is on PATH)
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
PAGE, DOWN, FUNC, UP, LEFT = 0x1b, 0x20, 0x2d, 0x33, 0x34
KEY_CACHE, KEY_STATE, PAGE_HANDLER = 0x46c7d8de, 0x46c7d8f1, 0x4004ffc4
HELD_TRIGS, HELD_PAGE, GRID, MIDI_MODE, EDIT = 0x460d174a, 0x460d174c, 0x460d1736, 0x80000012, 0x460d5db4
BANK_PTR, CUR_TRACK, CUR_PART, CUR_PAT, CS1 = 0x46c82456, 0x100b14cc, 0x100b14cf, 0x100b14d0, 0x1001614e
EDITED, TRIG_USED, PEND_KEEP, PEND_X = 0x100f8598, 0x460d173a, 0x460d1a9e, 0x460d10dc
BANK = 0x47000000
UNDO_OFF, REBUILD, LEDS, MT, MT_WINDOW = 0x40027e00, 0x4009da20, 0x400418e0, 0x400435c4, 0x460d1014

SHIM = r'''
#include <stdint.h>
#define SLOTS (1u << 20)
static uint32_t keys[SLOTS]; static uint8_t vals[SLOTS], used[SLOTS];
static uint32_t slot(uint32_t a) { uint32_t h = (a * 2654435761u) & (SLOTS - 1);
    while (used[h] && keys[h] != a) h = (h + 1) & (SLOTS - 1); return h; }
void mem_set(uint32_t a, uint8_t v) { uint32_t h = slot(a); used[h] = 1; keys[h] = a; vals[h] = v; }
int mem_get(uint32_t a) { uint32_t h = slot(a); return used[h] ? vals[h] : 0; }
void mem_clear(void) { for (uint32_t i = 0; i < SLOTS; ++i) used[i] = 0; }
uint32_t qfc_r(uint32_t a, unsigned n) { uint32_t v = 0; for (unsigned i = 0; i < n; ++i) v = v << 8 | (uint32_t)mem_get(a + i); return v; }
void qfc_w(uint32_t a, unsigned n, uint32_t v) { for (unsigned i = 0; i < n; ++i) mem_set(a + i, (uint8_t)(v >> 8 * (n - 1 - i))); }
uint32_t calls[64][3]; int ncalls;
void qfc_call(uint32_t f, int a, int b) { if (ncalls < 64) { calls[ncalls][0] = f; calls[ncalls][1] = (uint32_t)a; calls[ncalls][2] = (uint32_t)b; } ncalls++; }
'''

failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


with tempfile.TemporaryDirectory() as tmp:
    shim = pathlib.Path(tmp) / 'shim.c'
    shim.write_text(SHIM)
    so = pathlib.Path(tmp) / 'qfc.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DQFC_HOST', '-o', str(so),
                    str(HERE / 'quick_fill.c'), str(shim)], check=True)
    lib = ctypes.CDLL(str(so), mode=ctypes.RTLD_LOCAL)
    lib.qfc_key.argtypes, lib.qfc_key.restype = [ctypes.c_int, ctypes.c_int], ctypes.c_int
    lib.mem_set.argtypes, lib.mem_get.argtypes = [ctypes.c_uint32, ctypes.c_uint8], [ctypes.c_uint32]
    lib.qfc_state.argtypes, lib.qfc_state.restype = [ctypes.POINTER(ctypes.c_uint)], ctypes.c_void_p
    ncalls = ctypes.c_int.in_dll(lib, 'ncalls')
    calls = (ctypes.c_uint32 * 3 * 64).in_dll(lib, 'calls')

    def w(addr, n, v):
        for i in range(n):
            lib.mem_set(addr + i, (v >> 8 * (n - 1 - i)) & 0xff)

    def r(addr, n=1):
        v = 0
        for i in range(n):
            v = v << 8 | lib.mem_get(addr + i)
        return v

    def take_calls():
        out = [tuple(calls[i]) for i in range(min(ncalls.value, 64))]
        ncalls.value = 0
        return out

    def down(code, on=True):
        w(KEY_STATE + code * 24, 1, 1 if on else 0)

    def setup(track=2, pat=1, part=0, midi=False, edit=0, machine=0, page=0):
        lib.mem_clear()
        ncalls.value = 0
        w(BANK_PTR, 4, BANK); w(CUR_TRACK, 1, track); w(CUR_PAT, 1, pat); w(CUR_PART, 1, part)
        w(MIDI_MODE, 4, 1 if midi else 0); w(EDIT, 4, edit); w(GRID, 4, 1); w(HELD_PAGE, 4, page)
        w(KEY_CACHE + PAGE * 24, 4, PAGE_HANDLER)
        w(KEY_CACHE + LEFT * 24, 4, MT)          # the trig-held layer routes LEFT to MICRO TIMING
        w(BANK + 0x8ed80 + part * 0x18b2 + 0x22 + track, 1, machine)
        for i in range(5):
            w(PEND_KEEP + 2 * i, 2, 0xffff)
        w(PEND_X, 2, 0xffff)

    def hold(*keys):
        mask = 0
        for k in keys:
            mask |= 1 << k
            down(k)
        w(HELD_TRIGS, 2, mask)

    def cond_at(step, track=2, pat=1, midi=False, base=BANK):
        words = pat * 0x8ed8 + (0x48d0 + track * 0x8b0 + 0x830 if midi else track * 0x91a + 0x89a)
        return base + words + step * 2 + 1

    page = lambda pressed: lib.qfc_key(PAGE, int(pressed))

    # One trig, audio track 3 (index 2), pattern 2: the cycle and everything it writes.
    setup()
    hold(4)
    at = cond_at(4)
    w(at, 1, 0x80)                       # micro-timing bit 7 set, no condition
    cs1 = at - BANK + CS1
    w(cs1, 1, 0x80)
    check('TRIG + PAGE is taken', page(True) == 1)
    check('none -> FILL, bit 7 kept', r(at) == 0x81, hex(r(at)))
    check('the battery copy takes it too', r(cs1) == 0x81, hex(r(cs1)))
    check('the bank and the edited flags are set', r(BANK + 0x9b332, 4) == 1 and r(EDITED, 4) == 1)
    check('the held trigs count as used', r(TRIG_USED, 4) == 1)
    check('the pending masks are cleared', all(r(PEND_KEEP + 2 * i, 2) == 0 for i in range(5)) and r(PEND_X, 2) == 0)
    got = take_calls()
    check('stock calls: undo-off, rebuild(track), LEDs, MICRO TIMING(LEFT, press)',
          got == [(UNDO_OFF, 0, 0), (REBUILD, 2, 0), (LEDS, 0, 0), (MT, LEFT, 1)], str([tuple(hex(x) for x in c) for c in got]))
    check('its release is taken', page(False) == 1)
    check('a second release is not', page(False) == 0)
    page(True); page(False)
    check('FILL -> NOT FILL', r(at) == 0x82, hex(r(at)))
    page(True); page(False)
    check('NOT FILL -> none', r(at) == 0x80, hex(r(at)))
    w(at, 1, 0x1e)                       # 30: 1:2
    page(True); page(False)
    check('a ratio -> FILL', r(at) == 0x01, hex(r(at)))
    w(at, 1, 0x07)                       # 1st
    page(True); page(False)
    check('1ST -> FILL', r(at) == 0x01, hex(r(at)))

    # The release after the trig was let go is still taken.
    take_calls()
    page(True)
    down(4, False)
    check('a taken press\'s release is taken after the trig is let go', page(False) == 1)

    # Several trigs: the lowest decides, all take it; a mask bit whose key is up does not count.
    setup()
    hold(2, 9)
    w(HELD_TRIGS, 2, (1 << 2) | (1 << 9) | (1 << 12))   # 12 in the mask, its key up
    w(cond_at(2), 1, 0x01); w(cond_at(9), 1, 0x1e); w(cond_at(12), 1, 0x05)
    page(True); page(False)
    check('two held trigs both take the step after the lowest one\'s (FILL -> NOT FILL)',
          r(cond_at(2)) == 0x02 and r(cond_at(9)) == 0x02, f'{r(cond_at(2)):#x} {r(cond_at(9)):#x}')
    check('a mask bit whose key is up is left alone', r(cond_at(12)) == 0x05)
    check('undo-off runs once a step', [c[0] for c in take_calls()].count(UNDO_OFF) == 2)

    # The page base.
    setup(page=32)
    hold(1)
    w(cond_at(33), 1, 0)
    page(True); page(False)
    check('page 3: TRIG 2 is step 34', r(cond_at(33)) == 0x01 and r(cond_at(1)) == 0)

    # A MIDI track: its own words, rebuild track + 8; machine 4 is not looked at.
    setup(track=5, midi=True, machine=4)
    hold(0)
    page(True); page(False)
    check('MIDI track 6: its trig word takes FILL', r(cond_at(0, track=5, midi=True)) == 0x01)
    check('MIDI: rebuild(track + 8)', (REBUILD, 13, 0) in take_calls())

    # PAGE stays stock.
    def stays(name, prep):
        setup()
        hold(3)
        prep()
        before = r(cond_at(3))
        p, rl = page(True), page(False)
        check(name, p == 0 and rl == 0 and r(cond_at(3)) == before and ncalls.value == 0)

    stays('no trig held: PAGE is stock', lambda: (down(3, False), w(HELD_TRIGS, 2, 0)))
    stays('a mask bit with its key up: PAGE is stock', lambda: down(3, False))
    stays('GRID RECORDING off: PAGE is stock', lambda: w(GRID, 4, 0))
    stays('FUNC + PAGE is stock', lambda: down(FUNC))
    stays('UP + PAGE (fill) is stock', lambda: down(UP))
    stays('DOWN + PAGE (fill) is stock', lambda: down(DOWN))
    stays('a window binding PAGE keeps it', lambda: w(KEY_CACHE + PAGE * 24, 4, 0x40012345))
    stays('audio machine 4 outside an edit state: stock', lambda: w(BANK + 0x8ed80 + 0x22 + 2, 1, 4))
    stays('edit state 1: stock (stock opens no MICRO TIMING)', lambda: w(EDIT, 4, 1))
    stays('edit state 2: stock', lambda: w(EDIT, 4, 2))
    stays('edit state 3: stock (MICRO TIMING writes no condition)', lambda: w(EDIT, 4, 3))
    stays('LEFT not routed to MICRO TIMING, window closed: stock', lambda: w(KEY_CACHE + LEFT * 24, 4, 0x40012345))
    setup()
    hold(3)
    w(KEY_CACHE + LEFT * 24, 4, 0x4002d8f8); w(MT_WINDOW, 4, 0x46c7d384)   # MICRO TIMING open: its layer has LEFT
    check('MICRO TIMING already open: taken', page(True) == 1 and r(cond_at(3)) == 0x01)
    check('  ..and refreshed through stock\'s TRIG + LEFT handler', take_calls()[-1] == (MT, LEFT, 1))
    check('  ..its release taken', page(False) == 1)
    for name, prep in (('MICRO TIMING open, edit state 1: stock', lambda: w(EDIT, 4, 1)),
                       ('MICRO TIMING open, audio machine 4: stock', lambda: w(BANK + 0x8ed80 + 0x22 + 2, 1, 4))):
        setup(); hold(3)
        w(KEY_CACHE + LEFT * 24, 4, 0x4002d8f8); w(MT_WINDOW, 4, 0x46c7d384)
        prep()
        check(name, page(True) == 0 and page(False) == 0 and r(cond_at(3)) == 0)

    # A taken press whose release was lost does not swallow the release of a press stock takes.
    setup()
    hold(3)
    page(True)
    w(GRID, 4, 0)
    check('a press stock takes owns its release, after a lost one', page(True) == 0 and page(False) == 0)

    # No other key is taken.
    setup()
    hold(3)
    others = [k for k in range(0x40) if k != PAGE]
    check('no other key is taken, pressed or released',
          all(lib.qfc_key(k, 1) == 0 and lib.qfc_key(k, 0) == 0 for k in others))

    # Garbage state.
    n = ctypes.c_uint()
    addr = lib.qfc_state(ctypes.byref(n))
    ctypes.memset(addr, 0xa5, n.value)
    setup()
    check('a garbage state takes no stray release', page(False) == 0)

if shutil.which('m68k-elf-gcc'):
    r_ = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('quick_fill_core.s matches quick_fill.c', r_.returncode == 0, (r_.stdout + r_.stderr).strip())
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated-unit check')

if failed:
    sys.exit(f'{len(failed)} check(s) failed')
print('all checks passed')
