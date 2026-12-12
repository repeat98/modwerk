#!/usr/bin/env python3
"""SLICE MEM's gate: slice_mem.c compiled for the host and driven with panel events.

    python3 -B verify.py

The firmware memory the module reads and writes (OS 1.40C addresses) is a
sparse model in the harness below: the panel's track and pattern, the trig
mode and SLICES page, GRID RECORDING, the held trig keys, a bank blob with its
battery-backed copy and edited marks. Stock placing a trig is modelled by
setting the step's bit in the track's trig mask while its key is held.

Checks: the PROJ > MODWERK > SETTINGS record (SLICE MEM: OFF, ON) and that OFF,
as installed, changes nothing; the key is never taken; the slice played in SLICES mode is remembered
per track (page * 16 + key); a trig placed in GRID RECORDING gets STRT =
slice * 2 in the blob and its copy once every trig key is up, with the bank
and project edited marks and one call of stock's after-edit routine; a step
that already had a trig, or a STRT lock, is left alone; MIDI mode, a popup,
another track, pattern or bank, or no remembered slice change nothing; trig
presses that pick a bank or a pattern neither play a slice nor place a trig;
steps 32-63 use the mask's other word.
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
failed, passed = [], []

HARNESS = r"""
#include <stdint.h>
#include <string.h>
#include <stdlib.h>

struct region { uint32_t base, size; uint8_t *mem; };
static struct region regions[] = {
    { 0x100b14c0u, 0x20u, 0 },      /* UI track, UI pattern */
    { 0x100f8590u, 0x10u, 0 },      /* project edited */
    { 0x1001614eu, 0x90000u, 0 },   /* battery-backed patterns */
    { 0x460d1600u, 0x600u, 0 },     /* trig mode, SLICES page, GRID REC, held trigs, popup */
    { 0x46c82450u, 0x10u, 0 },      /* bank blob pointer */
    { 0x80000000u, 0x20u, 0 },      /* MIDI mode */
    { 0x800065b0u, 0x20u, 0 },      /* current and queued bank and pattern */
    { 0x20000000u, 0x9c000u, 0 },   /* the bank blob */
};
#define NREG (sizeof regions / sizeof regions[0])
static int edits, faults;

volatile uint8_t *sm_mem(uint32_t a, uint32_t len)
{
    for (unsigned i = 0; i < NREG; i++)
        if (a >= regions[i].base && a + len <= regions[i].base + regions[i].size)
            return regions[i].mem + (a - regions[i].base);
    faults++;
    static uint8_t junk[8];
    return junk;
}
void sm_edit_done(void) { edits++; }

void h_reset(void)
{
    for (unsigned i = 0; i < NREG; i++) {
        if (!regions[i].mem) regions[i].mem = malloc(regions[i].size);
        memset(regions[i].mem, 0, regions[i].size);
    }
    edits = faults = 0;
    *(uint32_t *)sm_mem(0x46c82456u, 4) = 0x20000000u;     /* the blob */
    /* every STRT lock empty: 0xff in the locks of every step of every track */
    for (unsigned p = 0; p < 16; p++)
        for (unsigned t = 0; t < 8; t++)
            for (unsigned s = 0; s < 64; s++)
                *sm_mem(0x20000000u + p * 0x8ed8u + t * 0x91au + 0x59u + s * 32u + 1u, 1) = 0xff;
}
void h_set8(uint32_t a, uint8_t v) { *sm_mem(a, 1) = v; }
void h_set16(uint32_t a, uint16_t v) { *(uint16_t *)sm_mem(a, 2) = v; }
void h_set32(uint32_t a, uint32_t v) { *(uint32_t *)sm_mem(a, 4) = v; }
uint32_t h_get8(uint32_t a) { return *sm_mem(a, 1); }
uint32_t h_get32(uint32_t a) { return *(uint32_t *)sm_mem(a, 4); }
int h_edits(void) { return edits; }
int h_faults(void) { return faults; }

static uint32_t trk(unsigned p, unsigned t) { return 0x20000000u + p * 0x8ed8u + t * 0x91au; }
void h_place(unsigned p, unsigned t, unsigned s)   /* stock places a trig: big-endian 64-bit mask, step s = bit s */
{
    uint32_t word = trk(p, t) + (s >= 32 ? 0u : 4u);
    unsigned b = s & 31u;
    *sm_mem(word + 3u - b / 8u, 1) |= (uint8_t)(1u << (b % 8u));
}
uint32_t h_strt(unsigned p, unsigned t, unsigned s) { return *sm_mem(trk(p, t) + 0x59u + s * 32u + 1u, 1); }
uint32_t h_strt_copy(unsigned p, unsigned t, unsigned s)
{
    return *sm_mem(0x1001614eu + (trk(p, t) - 0x20000000u) + 0x59u + s * 32u + 1u, 1);
}
void h_lock(unsigned p, unsigned t, unsigned s, uint8_t v) { *sm_mem(trk(p, t) + 0x59u + s * 32u + 1u, 1) = v; }
"""

# OS 1.40C addresses the harness sets
UI_TRACK, UI_PATTERN = 0x100b14cc, 0x100b14d0
TRIG_MODE, SLICE_PAGE, GRID_REC, HELD, MODAL = 0x460d16f0, 0x460d16f4, 0x460d1736, 0x460d174a, 0x460d1aec
MIDI_MODE, PROJECT_EDITED, BANK_EDITED = 0x80000012, 0x100f8598, 0x20000000 + 0x9b332
CUR_BANK = 0x800065bd
KEY_PATTERN, KEY_BANK, KEY_NO = 0x2e, 0x2f, 0x32
SLICES = 3


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (' (%s)' % detail if detail and not ok else ''))
    (passed if ok else failed).append(name)


def compiler():
    for name in ('gcc', 'cc', 'clang'):
        found = shutil.which(name)
        if found:
            return found
    sys.exit('[FAIL] no host C compiler (gcc, cc or clang)')


with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    (tmp / 'harness.c').write_text(HARNESS)
    lib = tmp / 'slice_mem.so'
    subprocess.run([compiler(), '-std=c99', '-O1', '-Wall', '-Werror', '-Wno-unused-function', '-shared', '-fPIC',
                    '-DSM_HOST', '-o', str(lib), str(HERE / 'slice_mem.c'), str(tmp / 'harness.c')], check=True)
    m = ctypes.CDLL(str(lib))
    for f in ('h_get8', 'h_get32', 'h_strt', 'h_strt_copy'):
        getattr(m, f).restype = ctypes.c_uint32
    m.h_set8.argtypes = [ctypes.c_uint32, ctypes.c_uint8]
    m.h_set16.argtypes = [ctypes.c_uint32, ctypes.c_uint16]
    m.h_set32.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
    m.h_lock.argtypes = [ctypes.c_uint, ctypes.c_uint, ctypes.c_uint, ctypes.c_uint8]

    def fresh(track=0, pattern=0):
        """Fresh firmware memory. The module's own RAM carries on: each case leaves no snapshot behind,
        and the remembered slices it relies on are named in it."""
        m.h_reset()
        m.h_set8(UI_TRACK, track)
        m.h_set8(UI_PATTERN, pattern)

    def key(code, pressed=1):
        return m.sm_key(code, pressed)

    def tick():
        m.sm_tick(None)

    def play_slice(code, page=0):
        m.h_set32(GRID_REC, 0)
        m.h_set32(TRIG_MODE, SLICES)
        m.h_set32(SLICE_PAGE, page)
        r = key(code)
        key(code, 0)
        return r

    def grid_place(steps, pattern=0, track=0, release=True):
        """GRID RECORDING: press each trig key, stock places its trig, then all keys up."""
        m.h_set32(GRID_REC, 1)
        held = 0
        for s in steps:
            key(s % 16)
            held |= 1 << (s % 16)
            m.h_set16(HELD, held)
            m.h_place(pattern, track, s)
        tick()                                   # still held: nothing yet
        if release:
            m.h_set16(HELD, 0)
            tick()

    # ---- 0. the setting ----------------------------------------------------
    m.sm_setting_label.restype = ctypes.c_char_p
    m.sm_setting_choice.restype = ctypes.c_char_p
    check('PROJ > MODWERK > SETTINGS row: label SLICE MEM, choices OFF then ON (a new unit starts OFF)',
          m.sm_setting_label() == b'SLICE MEM' and m.sm_setting_count() == 2
          and [m.sm_setting_choice(i) for i in range(2)] == [b'OFF', b'ON'])
    fresh()
    taken = play_slice(5, page=1)
    grid_place([3])
    check('OFF (as installed): no slice remembered, nothing written, the key not taken',
          taken == 0 and m.sm_last_slice(0) == -1 and m.h_strt(0, 0, 3) == 0xff and m.h_edits() == 0)
    m.sm_setting_apply(1)

    # ---- 1. remembering ----------------------------------------------------
    fresh()
    taken = play_slice(5, page=1)
    check('the key is never taken (SLICES mode)', taken == 0)
    check('SLICES: page 2 key 6 is slice 21 on the panel track', m.sm_last_slice(0) == 21)
    m.h_set8(UI_TRACK, 3)
    play_slice(0, page=3)
    check('slices are per track: T4 slice 48, T1 still 21', m.sm_last_slice(3) == 48 and m.sm_last_slice(0) == 21)
    m.h_set32(TRIG_MODE, 0)
    key(9)
    check('outside SLICES mode a trig key changes nothing', m.sm_last_slice(3) == 48)

    # ---- 2. placing --------------------------------------------------------
    m.h_set8(UI_TRACK, 0)
    m.h_set32(TRIG_MODE, 0)
    m.h_set32(GRID_REC, 1)
    check('the key is never taken (GRID RECORDING)', key(3) == 0)
    key(3, 0)
    m.h_set16(HELD, 1 << 3)
    m.h_place(0, 0, 3)
    tick()
    check('nothing is written while a trig key is held', m.h_strt(0, 0, 3) == 0xff and m.h_edits() == 0)
    m.h_set16(HELD, 0)
    tick()
    check('the new trig gets STRT = slice 21 * 2 = 42', m.h_strt(0, 0, 3) == 42, m.h_strt(0, 0, 3))
    check('the battery-backed copy gets the same byte', m.h_strt_copy(0, 0, 3) == 42)
    check('bank and project edited marks set, stock after-edit called once',
          m.h_get32(BANK_EDITED) == 1 and m.h_get32(PROJECT_EDITED) == 1 and m.h_edits() == 1)
    tick()
    check('a later tick writes nothing more', m.h_edits() == 1)

    # ---- 3. what is left alone --------------------------------------------
    fresh()
    play_slice(4)
    m.h_place(0, 0, 7)                           # a trig already there
    m.h_lock(0, 0, 9, 10)                        # a STRT the user turned while holding step 9
    grid_place([7, 9, 11])
    check('a step that already had a trig keeps its STRT', m.h_strt(0, 0, 7) == 0xff)
    check('a STRT lock the user set wins', m.h_strt(0, 0, 9) == 10)
    check('the other new trig gets slice 4 (STRT 8)', m.h_strt(0, 0, 11) == 8)
    check('several trigs, one after-edit call', m.h_edits() == 1)

    fresh()
    play_slice(2)
    m.h_set32(MIDI_MODE, 1)
    grid_place([1])
    check('MIDI mode: nothing written', m.h_strt(0, 0, 1) == 0xff and m.h_edits() == 0)

    fresh()
    play_slice(2)
    m.h_set32(MODAL, 1)
    grid_place([1])
    check('a popup open at the press: nothing written', m.h_strt(0, 0, 1) == 0xff and m.h_edits() == 0)

    fresh()
    play_slice(2)
    grid_place([1], release=False)
    m.h_set8(UI_TRACK, 1)
    m.h_set16(HELD, 0)
    tick()
    check('the panel moved to another track before release: nothing written', m.h_strt(0, 0, 1) == 0xff)

    fresh()
    play_slice(2)
    grid_place([1], release=False)
    m.h_set8(UI_PATTERN, 5)
    m.h_set16(HELD, 0)
    tick()
    check('another pattern before release: nothing written', m.h_strt(0, 0, 1) == 0xff)

    fresh(track=6)
    grid_place([1], track=6)
    check('no slice played on this track yet: nothing written', m.h_strt(0, 6, 1) == 0xff and m.h_edits() == 0)

    fresh()
    play_slice(2)
    grid_place([1], release=False)
    m.h_set32(GRID_REC, 0)
    m.h_set16(HELD, 0)
    tick()
    check('GRID RECORDING left before release: nothing written', m.h_strt(0, 0, 1) == 0xff)

    fresh()
    m.h_set8(CUR_BANK, 7)
    play_slice(2)
    grid_place([1], release=False)
    m.h_set8(CUR_BANK, 6)                        # another bank, its same pattern number, loaded
    m.h_place(0, 0, 9)                           # with trigs of its own
    m.h_set16(HELD, 0)
    tick()
    check('another bank before release: nothing written in it',
          m.h_strt(0, 0, 1) == 0xff and m.h_strt(0, 0, 9) == 0xff and m.h_edits() == 0)

    # ---- 3b. bank and pattern picks are not slices or placements ------------
    def press(code):
        key(code)
        key(code, 0)

    fresh()
    play_slice(2)
    key(KEY_BANK)
    m.h_set32(GRID_REC, 0)
    press(6)                                     # bank G
    press(0)                                     # pattern 1
    key(KEY_BANK, 0)
    check('BANK held: its trig presses do not change the remembered slice', m.sm_last_slice(0) == 2)
    m.h_set32(GRID_REC, 1)
    key(KEY_BANK)
    press(6)
    m.h_place(0, 0, 6)                           # stand-in for the trigs a new bank brings
    press(0)
    key(KEY_BANK, 0)
    tick()
    check('BANK held in GRID RECORDING: no snapshot, nothing written',
          m.h_strt(0, 0, 6) == 0xff and m.h_edits() == 0)
    m.h_set32(GRID_REC, 0)
    press(KEY_BANK)
    press(6)
    press(0)
    check('BANK, then a bank and a pattern trig: neither is a slice', m.sm_last_slice(0) == 2)
    press(9)
    check('the trig after the pick plays a slice again', m.sm_last_slice(0) == 9)
    press(KEY_BANK)
    press(KEY_NO)
    press(4)
    check('NO closes the bank window: the next trig plays a slice', m.sm_last_slice(0) == 4)
    press(KEY_BANK)
    for _ in range(240):
        tick()
    press(5)
    check('the bank window ends after four seconds (240 ticks)', m.sm_last_slice(0) == 5)
    key(KEY_PATTERN)
    press(11)
    key(KEY_PATTERN, 0)
    check('PATTERN held: its trig presses do not change the remembered slice', m.sm_last_slice(0) == 5)
    press(12)
    check('after PATTERN is released the next trig plays a slice', m.sm_last_slice(0) == 12)
    m.sm_setting_apply(0)
    press(KEY_BANK)
    m.sm_setting_apply(1)
    press(6)
    press(0)
    press(3)
    check('a bank pick begun while OFF is still a pick once ON', m.sm_last_slice(0) == 3)

    # ---- 4. the far steps and the far slices ------------------------------
    fresh(pattern=9)
    play_slice(15, page=3)
    grid_place([40, 63], pattern=9)
    check('slice 63 (page 4, key 16) gives STRT 126 on steps 41 and 64 of pattern 10',
          m.h_strt(9, 0, 40) == 126 and m.h_strt(9, 0, 63) == 126 and m.h_strt(9, 0, 8) == 0xff)

    # ---- 5. switched OFF and ON again --------------------------------------
    fresh()
    play_slice(6)
    grid_place([2], release=False)
    m.sm_setting_apply(0)
    m.h_set16(HELD, 0)
    tick()
    check('switched OFF while a trig is held: nothing written', m.h_strt(0, 0, 2) == 0xff and m.h_edits() == 0)
    m.h_set32(GRID_REC, 0)
    m.h_set32(TRIG_MODE, SLICES)
    key(9)
    check('OFF: a slice played is not remembered (T1 keeps slice 6)', m.sm_last_slice(0) == 6)
    m.sm_setting_apply(1)
    fresh()
    grid_place([4])
    check('ON again: the slice remembered before still applies (STRT 12)', m.h_strt(0, 0, 4) == 12 and m.h_edits() == 1)

    check('every memory access fell inside the modelled firmware areas', m.h_faults() == 0, m.h_faults())

print('%d passed, %d failed' % (len(passed), len(failed)))
sys.exit(1 if failed else 0)
