#!/usr/bin/env python3
"""PAGE LOOP's gate: pageloop.c compiled for the host against a model of the stock memory it
reads, driven by a model of the sequencer's step pass (add one, compare with the length, clear).

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- no loop: every track steps exactly as stock does
- PAGE held + trig 1-4 in GRID RECORDING starts a loop on the current track (MIDI mode: track 8 + t),
  toasts LOOP PAGE n, marks PAGE used (no page flip) and takes the trig's press and release
- the looped track plays the page's step that matches the true position; other tracks play the pattern
- the same combo ends it (LOOP OFF) and the track lands on the true position, in time with the others
- a short last page loops the steps it has; a page past the length says NO SUCH PAGE and starts nothing
- a pattern change ends the loop; a step byte stock rewrites (PLAY, restart) becomes the true position
- moving the loop to another track lets the first one land
- keys stay stock outside GRID RECORDING, without PAGE held, with FUNC held, PAGE bound elsewhere, trig 5+
- a state of garbage (card builds do not zero .bss) behaves as a fresh one
- pageloop_unit.s is what pageloop.c and hooks.s generate (when m68k-elf-gcc is on PATH)
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
PAGE, FUNC = 0x1b, 0x2d
KEY_STATE, KEY_CACHE, PAGE_HANDLER, PAGE_USED = 0x46c7d8f1, 0x46c7d8de, 0x4004ffc4, 0x460d1754
GRID, MIDI_MODE, CUR_TRACK, CUR_PAT, BANK_PTR = 0x460d1736, 0x80000012, 0x100b14cc, 0x100b14d0, 0x46c82456
BANKS, BANK_LEN, PAT_LEN, TRACK_PAT, TRACK_BANK = 0x400e21e0, 0x9b340, 0x8ed8, 0x46c77b89, 0x46c769b0

SHIM = r'''
#include <stdint.h>
#include <string.h>
#define SLOTS (1u << 16)
static uint32_t keys[SLOTS]; static uint8_t vals[SLOTS], used[SLOTS];
static uint32_t slot(uint32_t a) { uint32_t h = (a * 2654435761u) & (SLOTS - 1);
    while (used[h] && keys[h] != a) h = (h + 1) & (SLOTS - 1); return h; }
void mem_set(uint32_t a, uint8_t v) { uint32_t h = slot(a); used[h] = 1; keys[h] = a; vals[h] = v; }
int mem_get(uint32_t a) { uint32_t h = slot(a); return used[h] ? vals[h] : 0; }
void mem_clear(void) { memset(used, 0, sizeof used); }
uint32_t pl_r(uint32_t a, unsigned n) { uint32_t v = 0; for (unsigned i = 0; i < n; ++i) v = v << 8 | (uint32_t)mem_get(a + i); return v; }
void pl_w(uint32_t a, unsigned n, uint32_t v) { for (unsigned i = 0; i < n; ++i) mem_set(a + i, (uint8_t)(v >> 8 * (n - 1 - i))); }
char toast[32]; int toasts;
void pl_toast(const char *t, int d) { (void)d; strncpy(toast, t, 31); toasts++; }
'''

failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


with tempfile.TemporaryDirectory() as tmp:
    shim = pathlib.Path(tmp) / 'shim.c'
    shim.write_text(SHIM)
    so = pathlib.Path(tmp) / 'pl.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DPL_HOST', '-o', str(so),
                    str(HERE / 'pageloop.c'), str(shim)], check=True)
    lib = ctypes.CDLL(str(so), mode=ctypes.RTLD_LOCAL)
    for fn, args in (('pl_key', [ctypes.c_int, ctypes.c_int]), ('pl_step', [ctypes.c_uint, ctypes.c_uint]),
                     ('pl_wrap', [ctypes.c_uint])):
        getattr(lib, fn).argtypes = args
        getattr(lib, fn).restype = ctypes.c_int if fn == 'pl_key' else ctypes.c_uint
    lib.mem_set.argtypes, lib.mem_get.argtypes = [ctypes.c_uint32, ctypes.c_uint8], [ctypes.c_uint32]
    lib.pl_state_at.argtypes, lib.pl_state_at.restype = [ctypes.POINTER(ctypes.c_uint)], ctypes.c_void_p
    toast = ctypes.create_string_buffer(32)
    toast_buf = (ctypes.c_char * 32).in_dll(lib, 'toast')

    def w(addr, n, v):
        for i in range(n):
            lib.mem_set(addr + i, (v >> 8 * (n - 1 - i)) & 0xff)

    def r(addr, n=1):
        v = 0
        for i in range(n):
            v = v << 8 | lib.mem_get(addr + i)
        return v

    def said():
        return toast_buf.value.decode()

    def pattern(bank, pat, length, per_track=None):
        base = BANKS + bank * BANK_LEN + pat * PAT_LEN
        w(base + 0x8e53, 1, length)
        w(base + 0x8e55, 1, 1 if per_track else 0)
        for t, n in (per_track or {}).items():
            w(base + (0x50 + t * 0x91a if t < 8 else 0x48f8 + (t - 8) * 0x8b0), 1, n)

    def plays(t, bank, pat):
        w(TRACK_PAT + t, 1, pat)
        w(TRACK_BANK + t, 1, bank)

    def setup(midi=False, track=0, bank=0, pat=0):
        lib.mem_clear()
        w(GRID, 4, 1)
        w(MIDI_MODE, 4, 1 if midi else 0)
        w(CUR_TRACK, 1, track)
        w(CUR_PAT, 1, pat)
        w(BANK_PTR, 4, BANKS + bank * BANK_LEN)
        w(KEY_CACHE + PAGE * 24, 4, PAGE_HANDLER)

    def combo(code):
        w(KEY_STATE + PAGE * 24, 1, 1)
        w(PAGE_USED, 4, 0)            # stock's PAGE press clears it
        took = lib.pl_key(code, 1)
        rel = lib.pl_key(code, 0)
        w(KEY_STATE + PAGE * 24, 1, 0)
        return took, rel, r(PAGE_USED, 4)

    class Seq:
        """The sequencer's step pass for a set of tracks, as stock does it around the two detours."""
        def __init__(self, lengths):
            self.len = lengths
            self.byte = {t: 0 for t in lengths}

        def step(self):
            out = {}
            for t, n in self.len.items():
                res = lib.pl_step(t, self.byte[t])
                self.byte[t], true = res & 0xff, res >> 8 & 0xff
                if not n > true:
                    self.byte[t] = lib.pl_wrap(t) & 0xff
                out[t] = self.byte[t]
            return out

    # no loop: stock's steps
    setup()
    pattern(0, 0, 64)
    for t in (0, 1, 9):
        plays(t, 0, 0)
    seq = Seq({0: 64, 1: 64, 9: 64})
    ok = all(seq.step() == {0: i % 64, 1: i % 64, 9: i % 64} for i in range(1, 140))
    check('no loop: every track steps as stock does, wrapping at the length', ok)

    # start page 2 on audio track 0 while playing
    took, rel, used = combo(1)
    check('PAGE + trig 2 in GRID takes the press and its release and marks PAGE used', (took, rel, used) == (1, 1, 1))
    check('it toasts LOOP PAGE 2', said() == 'LOOP PAGE 2', said())
    good = True
    for _ in range(150):
        o = seq.step()
        good &= o[0] == 16 + o[1] % 16 and o[9] == o[1]
    check('the looped track plays page 2 in phase; the others play the pattern', good)
    took, rel, used = combo(1)
    check('the same combo ends it: LOOP OFF', (took, said()) == (1, 'LOOP OFF'), said())
    good = all((lambda o: o[0] == o[1])(seq.step()) for _ in range(80))
    check('after LOOP OFF the track lands where it would have been', good)

    # short last page
    setup()
    pattern(0, 0, 40)
    plays(0, 0, 0)
    plays(1, 0, 0)
    seq = Seq({0: 40, 1: 40})
    combo(2)
    good = True
    for _ in range(120):
        o = seq.step()
        good &= o[0] == 32 + (o[1] % 16) % 8
    check('a 40-step pattern\'s page 3 loops its 8 steps', good and said() == 'LOOP PAGE 3', said())

    # no such page
    setup()
    pattern(0, 0, 16)
    plays(0, 0, 0)
    took, _, _ = combo(1)
    seq = Seq({0: 16})
    check('page 2 of a 16-step pattern says NO SUCH PAGE and starts nothing',
          took == 1 and said() == 'NO SUCH PAGE' and all(seq.step()[0] == i % 16 for i in range(1, 40)), said())

    # per-track length: the track's own length decides the page
    setup(track=3)
    pattern(0, 0, 16, per_track={3: 48})
    plays(3, 0, 0)
    combo(2)
    check('per-track scale: the track\'s own length has page 3', said() == 'LOOP PAGE 3', said())

    # pattern change ends it
    setup()
    pattern(0, 0, 64)
    pattern(0, 1, 64)
    plays(0, 0, 0)
    plays(1, 0, 0)
    seq = Seq({0: 64, 1: 64})
    for _ in range(5):
        seq.step()
    combo(3)
    for _ in range(20):
        seq.step()
    plays(0, 0, 1)
    plays(1, 0, 1)
    seq.byte = {0: 0, 1: 0}       # stock starts the new pattern from its first step
    o = seq.step()
    good = o[0] == o[1] == 1 and all((lambda o: o[0] == o[1])(seq.step()) for _ in range(70))
    check('a pattern change ends the loop; the track plays the new pattern', good)

    # resync: stock rewrites the byte (PLAY, a restart)
    setup()
    pattern(0, 0, 64)
    plays(0, 0, 0)
    plays(1, 0, 0)
    seq = Seq({0: 64, 1: 64})
    combo(1)
    for _ in range(37):
        seq.step()
    seq.byte = {0: 0, 1: 0}
    good = all((lambda o: o[0] == 16 + o[1] % 16)(seq.step()) for _ in range(70))
    check('a byte stock rewrites becomes the true position', good)

    # moving the loop to another track lets the first land
    w(CUR_TRACK, 1, 1)
    combo(0)
    good = all((lambda o: o[1] == o[0] % 16 and o[0] < 64)(seq.step()) for _ in range(70))
    check('a loop moved to track 2 lets track 1 land; track 2 loops page 1', good and said() == 'LOOP PAGE 1')

    # MIDI track
    setup(midi=True, track=2)
    pattern(0, 0, 32)
    plays(10, 0, 0)
    plays(0, 0, 0)
    seq = Seq({10: 32, 0: 32})
    combo(1)
    good = all((lambda o: o[10] == 16 + o[0] % 16)(seq.step()) for _ in range(70))
    check('MIDI mode: the loop is on MIDI track 8 + t', good)

    # keys stay stock
    for name, prep, code in (('GRID RECORDING off', lambda: w(GRID, 4, 0), 0),
                             ('FUNC held', lambda: w(KEY_STATE + FUNC * 24, 1, 1), 0),
                             ('PAGE bound to another handler', lambda: w(KEY_CACHE + PAGE * 24, 4, 0x40012345), 0),
                             ('trig 5', lambda: None, 4)):
        setup()
        pattern(0, 0, 64)
        prep()
        took, rel, used = combo(code)
        check(f'stock keeps PAGE + trig: {name}', (took, rel, used) == (0, 0, 0))
    setup()
    check('a trig without PAGE held stays stock', lib.pl_key(0, 1) == 0 and lib.pl_key(0, 0) == 0)

    # garbage state
    size = ctypes.c_uint()
    at = lib.pl_state_at(ctypes.byref(size))
    ctypes.memset(at, 0xa5, size.value)
    setup()
    pattern(0, 0, 64)
    plays(0, 0, 0)
    seq = Seq({0: 64})
    check('a garbage state behaves as a fresh one', all(seq.step()[0] == i for i in range(1, 30)))

if shutil.which('m68k-elf-gcc'):
    res = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('pageloop_unit.s is what generate.py makes', res.returncode == 0, res.stdout + res.stderr)
else:
    print('[SKIP] m68k-elf-gcc not on PATH: generated-unit check')

sys.exit(1 if failed else 0)
