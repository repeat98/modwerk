#!/usr/bin/env python3
"""LFO VIEW's gate: lfo_view.c compiled for the host and driven with frames, keys, turns and ticks.

    python3 -B verify.py

The firmware memory the module reads and writes (OS 1.40C addresses) is a
sparse model in the harness below: the panel's track, Part, page, trig mode,
MIDI mode and window, the bank blob's Part bytes (the knob values, LFO speeds,
depths, destinations and waveforms), the LFO engine's live parameter records,
stock's dial records, its trig LED layer and DMA timer 3. Stock routines the
module calls (the page descriptor, the page-1 writer, the redraw, the LEDs and
the key handler) are stubs that record their calls.

Checks: the PROJ > MODWERK > SETTINGS record (LFO VIEW: OFF, ON) and that OFF,
as installed, draws nothing and takes no key, turn or tick; with ON, a dial and
the LFO numbers on a knob an LFO modulates and nothing on the others; the
dotted outline at depth 0 (stock's default: every LFO on PITCH); no dial for a
destination past stock's 30 (another module's); [UP]/[DOWN] held: SPD / DEP of
the selected LFOs on the turned knob through the page-1 writer, clamped to
0-127, trigs 11-13 switching LFOs, the LEDs painted on entry and only when
what they show changes, stock's LED layer back on release; a tap latches and a
second tap lets go; [FUNC]+[UP] and MIDI mode stay stock's; another trig mode
shows TRACKS while held and comes back; [YES] in LFO SETUP closes it with [NO]
and opens the parameter's page; OFF while latched gives everything back; the
module reads and writes only the modelled memory.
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
    { 0x20000000u, 0x90000u, 0 },   /* the bank blob (Part 0 at its start) */
    { 0x30000000u, 0x100u, 0 },     /* the page descriptor */
    { 0x460d1600u, 0x600u, 0 },     /* trig mode, page, window, LFO SETUP's list */
    { 0x460e7600u, 0x40u, 0 },      /* stock's trig LED layer */
    { 0x46c7d200u, 0x100u, 0 },     /* stock's dial records */
    { 0x46c82450u, 0x10u, 0 },      /* bank blob pointer */
    { 0x80000000u, 0x800u, 0 },     /* active track, Part, MIDI mode, LFO engine records */
    { 0xfc07c000u, 0x10u, 0 },      /* DMA timer 3 */
};
#define NREG (sizeof regions / sizeof regions[0])
static int faults;
int writes, write_t[16], write_flat[16], write_v[16];
int redraws, leds_calls, led_on_calls, keys, key_code[16], key_down[16];
uint32_t led_red_on, led_green_on;   /* bit per trig: the last on() for its red / green LED */

volatile uint8_t *lv_mem(uint32_t a, uint32_t len)
{
    for (unsigned i = 0; i < NREG; i++)
        if (a >= regions[i].base && a + len <= regions[i].base + regions[i].size)
            return regions[i].mem + (a - regions[i].base);
    faults++;
    static uint8_t junk[8];
    return junk;
}
uint32_t lv_fw_page_desc(int32_t t, int32_t page) { (void)t; (void)page; return 0x30000000u; }
void lv_fw_page1_write(int32_t t, int32_t flat, int32_t v)
{
    if (writes < 16) { write_t[writes] = t; write_flat[writes] = flat; write_v[writes] = v; }
    writes++;
    *lv_mem(0x20000000u + 0x8ee9au + (uint32_t)t * 24u + (uint32_t)(flat - 6), 1) = (uint8_t)v;
}
void lv_fw_redraw(void) { redraws++; }
void lv_fw_leds(int which) { (void)which; leds_calls++; }
void lv_fw_led_on(uint32_t led)
{
    led_on_calls++;
    if (led & 1) led_green_on |= 1u << (led / 2); else led_red_on |= 1u << (led / 2);
}
void lv_fw_led_off(uint32_t led)
{
    if (led & 1) led_green_on &= ~(1u << (led / 2)); else led_red_on &= ~(1u << (led / 2));
}
void lv_fw_led_level(uint32_t led, int32_t level) { (void)led; (void)level; }
int lv_fw_key(int32_t code, int32_t pressed)
{
    if (keys < 16) { key_code[keys] = code; key_down[keys] = pressed; }
    keys++;
    return 0;
}

void h_reset(void)
{
    for (unsigned i = 0; i < NREG; i++) {
        if (!regions[i].mem) regions[i].mem = malloc(regions[i].size);
        memset(regions[i].mem, 0, regions[i].size);
    }
    faults = writes = redraws = leds_calls = led_on_calls = keys = 0;
    led_red_on = led_green_on = 0;
    *(uint32_t *)lv_mem(0x46c82456u, 4) = 0x20000000u;
    /* every slot: values 0..127 (lo 0, count 128), descriptor words big-endian */
    for (unsigned s = 0; s < 6; s++) {
        volatile uint8_t *lo = lv_mem(0x30000000u + 0x6au + 4u * s, 4), *cnt = lv_mem(0x30000000u + 0x9au + 4u * s, 4);
        lo[0] = lo[1] = lo[2] = lo[3] = 0;
        cnt[0] = cnt[1] = cnt[2] = 0; cnt[3] = 128;
    }
    *(uint32_t *)lv_mem(0x460e762cu, 4) = 0x40123456u;   /* stock's LED layer set up */
    *(uint32_t *)lv_mem(0x460e7630u, 4) = 0x40123460u;
}
void h_counts(void) { writes = redraws = leds_calls = led_on_calls = keys = 0; }
void h_set8(uint32_t a, uint8_t v) { *lv_mem(a, 1) = v; }
void h_set16(uint32_t a, int16_t v) { *(int16_t *)lv_mem(a, 2) = v; }
void h_set32(uint32_t a, uint32_t v) { *(uint32_t *)lv_mem(a, 4) = v; }
uint32_t h_get8(uint32_t a) { return *lv_mem(a, 1); }
uint32_t h_get32(uint32_t a) { return *(uint32_t *)lv_mem(a, 4); }
int h_faults(void) { return faults; }
"""

# OS 1.40C addresses the harness sets
TRIG_MODE, PAGE, WINDOW, SETUP_LFO = 0x460d16f0, 0x460d1687, 0x460d175c, 0x460d1a35
SETUP_WIN = 0x46c7d34c
LED_DRAW, LED_TICK = 0x460e762c, 0x460e7630
ACTIVE, MIDI_MODE, DTCN3 = 0x80000000, 0x80000012, 0xfc07c00c
DB = 0x20000000
P_SRC, P_LFO, P_SETUP = 0x8edaa, 0x8ee9a, 0x8f072
KEY_UP, KEY_DOWN, KEY_FUNC, KEY_YES, KEY_NO = 0x33, 0x20, 0x2d, 0x31, 0x32
MS = 132000


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (' (%s)' % detail if detail and not ok else ''))
    (passed if ok else failed).append(name)


def compiler():
    for name in ('gcc', 'cc', 'clang'):
        found = shutil.which(name)
        if found:
            return found
    sys.exit('[FAIL] no host C compiler (gcc, cc or clang)')


def param_frame():
    """A Track Parameter page as stock composes it: the dividers and every cell's dial at rest."""
    f = bytearray(1024)

    def put(x, y):
        f[x * 8 + 7 - y // 8] |= 1 << (y % 8)

    for y in (2, 4, 6, 8):
        put(79, y)
        put(99, y)
    for x in range(63, 76, 2):
        put(x, 28)
    for s in range(6):
        cx, top = 69 + 20 * (s % 3), 28 * (s // 3)
        y = top + 13
        for dx in (-1, 0, 1):
            put(cx + dx, y)
        for k in (4, 5, 6):
            put(cx - 5, y + k)
            put(cx + 5, y + k)
    return f


def cell_bytes(f, s):
    """The pixels of cell s's dial area, as a tuple, to compare frames cell by cell."""
    cx, top = 69 + 20 * (s % 3), 28 * (s // 3)
    return tuple((f[x * 8 + 7 - y // 8] >> (y % 8)) & 1 for x in range(cx - 9, cx + 10) for y in range(top + 9, top + 27))


with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    (tmp / 'harness.c').write_text(HARNESS)
    lib = tmp / 'lfo_view.so'
    subprocess.run([compiler(), '-std=c99', '-O1', '-Wall', '-Werror', '-Wno-unused-function', '-shared', '-fPIC',
                    '-DLV_HOST', '-o', str(lib), str(HERE / 'lfo_view.c'), str(tmp / 'harness.c')], check=True)
    m = ctypes.CDLL(str(lib))
    for f in ('h_get8', 'h_get32'):
        getattr(m, f).restype = ctypes.c_uint32
    m.h_set8.argtypes = [ctypes.c_uint32, ctypes.c_uint8]
    m.h_set16.argtypes = [ctypes.c_uint32, ctypes.c_int16]
    m.h_set32.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
    m.lv_setting_label.restype = ctypes.c_char_p
    m.lv_setting_choice.restype = ctypes.c_char_p
    I = lambda name: ctypes.c_int.in_dll(m, name).value
    U = lambda name: ctypes.c_uint32.in_dll(m, name).value
    I_at = lambda name, i: (ctypes.c_int * 16).in_dll(m, name)[i]

    def lfo(t, i, pmtr, depth=64, speed=32, wave=0):
        m.h_set8(DB + P_SETUP + t * 30 + i, pmtr)
        m.h_set8(DB + P_SETUP + t * 30 + 3 + i, wave)
        m.h_set8(DB + P_LFO + t * 24 + 3 + i, depth)
        m.h_set8(DB + P_LFO + t * 24 + i, speed)

    def fresh(track=0, page=0):
        """Fresh firmware memory, with LFOs 1-3 moved off page `page` (to the LFO page's knobs)."""
        m.h_reset()
        m.h_set8(ACTIVE, track)
        m.h_set8(PAGE, page)
        for t in range(8):
            for i in range(3):
                lfo(t, i, 6 + i if page != 1 else 12 + i, depth=0)

    def draw():
        f = param_frame()
        buf = (ctypes.c_uint8 * 1024).from_buffer(f)
        m.lv_draw(buf)
        return f

    def key(code, pressed=1):
        return m.lv_key(code, pressed)

    def tick(n=1):
        for _ in range(n):
            m.lv_tick(None)

    def at(ms):
        m.h_set32(DTCN3, ms * MS)

    def lfo_speed(t, i):
        return m.h_get8(DB + P_LFO + t * 24 + i)

    def lfo_depth(t, i):
        return m.h_get8(DB + P_LFO + t * 24 + 3 + i)

    # ---- the setting record --------------------------------------------------------------------
    check('setting row is labelled LFO VIEW', m.lv_setting_label() == b'LFO VIEW')
    check('setting offers OFF, ON with OFF first',
          m.lv_setting_count() == 2 and m.lv_setting_choice(0) == b'OFF' and m.lv_setting_choice(1) == b'ON')

    # ---- OFF, as installed ---------------------------------------------------------------------
    fresh()
    lfo(0, 0, 0, depth=64)
    check('OFF: a modulated knob is drawn as stock', bytes(draw()) == bytes(param_frame()))
    check('OFF: [UP] is not taken', key(KEY_UP) == 0)
    key(KEY_UP, 0)
    check('OFF: a knob turn is not taken', m.lv_enc(0, 5) == 0)
    m.h_counts()
    tick(5)
    check('OFF: the tick does nothing', I('leds_calls') == 0 and I('led_on_calls') == 0 and I('keys') == 0)

    # ---- ON: the dials -------------------------------------------------------------------------
    m.lv_setting_apply(1)
    fresh()
    lfo(0, 0, 0, depth=64)                      # LFO 1 on PTCH (SRC page, slot 0)
    m.h_set8(DB + P_SRC + 0, 64)                # the knob at the middle
    m.h_set16(0x80000510 + 0x180 * 1, 64 << 8)  # the engine's live value: 64
    f = draw()
    stock = param_frame()
    check('ON: the modulated knob gets the LFO dial', cell_bytes(f, 0) != cell_bytes(stock, 0))
    check('ON: knobs no LFO modulates stay stock', all(cell_bytes(f, s) == cell_bytes(stock, s) for s in range(1, 6)))
    check('ON: the dividers are left alone', f[79 * 8 + 7] == stock[79 * 8 + 7] and f[99 * 8 + 7] == stock[99 * 8 + 7])

    fresh()
    for i in range(3):
        lfo(0, i, 0, depth=0)                   # stock's default: every LFO on PITCH, depth 0
    f0 = draw()
    fresh()
    for i in range(3):
        lfo(0, i, 0, depth=40)
    f1 = draw()
    check('depth 0: a dial is still drawn (the dotted outline)', cell_bytes(f0, 0) != cell_bytes(stock, 0))
    check('depth 0 and depth 40 draw different rings', cell_bytes(f0, 0) != cell_bytes(f1, 0))

    fresh()
    lfo(0, 0, 39, depth=64)                     # another module's destination past stock's 30
    check("another module's destination draws nothing", bytes(draw()) == bytes(param_frame()))

    fresh()
    lfo(0, 0, 0, depth=64)
    m.h_set32(TRIG_MODE, 3)
    check('another trig mode: no dial', bytes(draw()) == bytes(param_frame()))
    fresh()
    lfo(0, 0, 0, depth=64)
    m.h_set32(MIDI_MODE, 1)
    check('MIDI tracks: no dial', bytes(draw()) == bytes(param_frame()))

    fresh(track=0, page=0)
    lfo(0, 0, 0, depth=64)
    lfo(0, 1, 0, depth=32)
    lfo(0, 2, 3, depth=10)
    blank = bytearray(1024)
    m.lv_draw((ctypes.c_uint8 * 1024).from_buffer(blank))
    check('not a Track Parameter page: nothing drawn', bytes(blank) == bytes(1024))

    # ---- [UP] / [DOWN] + a knob --------------------------------------------------------------------
    fresh()
    lfo(0, 0, 0, depth=50, speed=20)            # LFOs 1 and 2 on PTCH, LFO 3 on slot 3
    lfo(0, 1, 0, depth=60, speed=30)
    lfo(0, 2, 3, depth=70, speed=40)
    draw()                                      # the module sees the parameter page
    m.h_counts()
    at(1000)
    check('[UP] on a parameter page is taken', key(KEY_UP) == 1)
    check('entering: stock trig LED layer set aside', m.h_get32(LED_DRAW) == 0 and m.h_get32(LED_TICK) == 0)
    check('entering: trigs 11-12 red (LFOs 1-2 on this page), 13 red too (LFO 3 here)',
          (U('led_red_on') >> 10) & 7 == 7)
    check('[UP] + knob A: taken', m.lv_enc(0, 5) == 1)
    check('[UP] + knob A: SPD of LFOs 1 and 2 only', lfo_speed(0, 0) == 25 and lfo_speed(0, 1) == 35 and lfo_speed(0, 2) == 40)
    check('through the page-1 writer, LFO page flats 6 and 7',
          I('writes') == 2 and I_at('write_flat', 0) == 6 and I_at('write_flat', 1) == 7)
    m.h_counts()
    tick(3)
    check('LEDs not repainted while nothing changes', I('led_on_calls') == 0)
    at(2000)
    key(KEY_UP, 0)
    check('released after use: momentary, LED layer back',
          m.lv_mod_key() == 0 and m.h_get32(LED_DRAW) == 0x40123456 and m.h_get32(LED_TICK) == 0x40123460)
    check('released: stock LEDs repainted', I('leds_calls') == 2)
    check('without [UP]: a knob turn is stock', m.lv_enc(0, 5) == 0)

    # [DOWN]: depth, clamped; trig 11 switches LFO 1 off
    draw()
    at(3000)
    key(KEY_DOWN)
    key(10)
    key(10, 0)
    check('trig 11 switches LFO 1 off', m.lv_selection(0) == 6)
    m.h_counts()
    m.lv_enc(0, 100)
    check('[DOWN] + knob A: DEP of LFO 2 only, clamped to 127', lfo_depth(0, 0) == 50 and lfo_depth(0, 1) == 127)
    m.lv_enc(0, -200)
    check('[DOWN] + knob A: clamped to 0', lfo_depth(0, 1) == 0)
    m.h_counts()
    m.h_set8(PAGE, 0)
    tick()
    check('selection change seen: no repaint needed when unchanged', I('led_on_calls') == 0)
    key(11)
    key(11, 0)
    check('trig 12 switches LFO 2 off, LEDs repainted at once', m.lv_selection(0) == 4 and I('led_on_calls') > 0)
    key(KEY_DOWN, 0)

    # an LFO given another destination puts the selection back to all on
    lfo(0, 0, 1, depth=50)
    draw()
    key(KEY_UP)
    check('a new destination: the track selection back to all on', m.lv_selection(0) == 7)
    m.lv_enc(5, 1)
    key(KEY_UP, 0)

    # tap latches, a second tap lets go
    fresh()
    lfo(0, 0, 0, depth=50)
    draw()
    at(10000)
    key(KEY_UP)
    at(10100)
    key(KEY_UP, 0)
    check('a tap latches', m.lv_mod_key() == KEY_UP and m.lv_latched() == KEY_UP)
    draw()
    tick()
    check('latched: still on after a tick on the page', m.lv_mod_key() == KEY_UP)
    at(11000)
    key(KEY_UP)
    at(11100)
    key(KEY_UP, 0)
    check('a second tap lets go', m.lv_mod_key() == 0 and m.h_get32(LED_DRAW) == 0x40123456)

    # latched, leaving the page lets go after a quarter second
    at(12000)
    draw()
    key(KEY_UP)
    at(12100)
    key(KEY_UP, 0)
    blank = bytearray(1024)
    m.lv_draw((ctypes.c_uint8 * 1024).from_buffer(blank))
    tick(16)
    check('latched, off the page for 16 ticks: let go', m.lv_mod_key() == 0 and m.h_get32(LED_DRAW) == 0x40123456)

    # stock's: [FUNC] + [UP], MIDI, a window, a held trig
    fresh()
    draw()
    key(KEY_FUNC)
    check('[FUNC] + [UP] stays stock', key(KEY_UP) == 0)
    key(KEY_UP, 0)
    key(KEY_FUNC, 0)
    m.h_set32(MIDI_MODE, 1)
    check('MIDI mode: [UP] stays stock', key(KEY_UP) == 0)
    key(KEY_UP, 0)
    m.h_set32(MIDI_MODE, 0)
    m.h_set32(WINDOW, 0x1234)
    check('a window open: [UP] stays stock', key(KEY_UP) == 0)
    key(KEY_UP, 0)
    m.h_set32(WINDOW, 0)
    key(3)
    check('a trig held: [UP] stays stock (locks)', key(KEY_UP) == 0)
    key(KEY_UP, 0)
    key(3, 0)

    # another key held first: [UP]/[DOWN] are stock's or another module's, to their release
    for name, other in (('[TRACK 1]', 0x10), ('[TRACK 8]', 0x17), ('[CUE]', 0x2a), ('[REC]', 0x29), ('[TEMPO]', 0x18)):
        for arrow in (KEY_UP, KEY_DOWN):
            fresh()
            draw()
            key(other)
            went = key(arrow) == 0 and key(arrow, 2) == 0 and m.lv_mod_key() == 0
            key(other, 0)
            went = went and key(arrow, 2) == 0 and key(arrow, 0) == 0 and m.lv_mod_key() == 0
            taken = key(arrow) == 1 and m.lv_mod_key() == arrow
            m.lv_enc(0, 1)
            key(arrow, 0)
            check('%s held, then [%s]: left alone to its release, taken again after' % (name, 'UP' if arrow == KEY_UP else 'DOWN'),
                  went and taken and m.lv_mod_key() == 0)

    fresh()
    draw()
    key(KEY_UP)
    check('[UP] first, then [TRACK 1]: still LFO View, the TRACK key is stock\'s',
          key(0x10) == 0 and m.lv_enc(0, 1) == 1 and m.lv_mod_key() == KEY_UP)
    key(KEY_UP, 0)
    key(0x10, 0)
    check('let go in that order: nothing held', m.lv_mod_key() == 0 and m.h_get32(LED_DRAW) == 0x40123456)

    fresh()
    draw()
    at(15000)
    key(KEY_UP)
    at(15100)
    key(KEY_UP, 0)
    key(0x10)
    check('latched, [TRACK 1] held: [DOWN] left alone', key(KEY_DOWN) == 0 and key(KEY_DOWN, 0) == 0)
    key(0x10, 0)
    check('and the latch stays', m.lv_latched() == KEY_UP and m.lv_mod_key() == KEY_UP)
    key(KEY_FUNC)
    check('latched, [FUNC] + [UP]: stock\'s, the latch goes', key(KEY_UP) == 0 and m.lv_mod_key() == 0)
    key(KEY_UP, 0)
    key(KEY_FUNC, 0)

    fresh()
    draw()
    m.lv_setting_apply(0)
    key(0x10)
    m.lv_setting_apply(1)
    check('a key held across OFF to ON counts', key(KEY_UP) == 0)
    key(KEY_UP, 0)
    key(0x10, 0)

    # another trig mode: TRACKS while held, back after
    fresh()
    lfo(0, 0, 0, depth=50)
    draw()
    m.h_set32(TRIG_MODE, 3)
    m.h_counts()
    at(20000)
    key(KEY_UP)
    check('another trig mode: TRACKS while held', m.h_get32(TRIG_MODE) == 0 and I('redraws') == 1)
    m.lv_enc(0, 1)
    at(21000)
    key(KEY_UP, 0)
    check('released: the trig mode comes back', m.h_get32(TRIG_MODE) == 3 and I('redraws') == 2)

    # OFF while latched gives everything back
    fresh()
    draw()
    m.h_set32(TRIG_MODE, 3)
    at(30000)
    key(KEY_UP)
    at(30100)
    key(KEY_UP, 0)
    m.lv_setting_apply(0)
    check('OFF while latched: LED layer, trig mode back and nothing held',
          m.lv_mod_key() == 0 and m.h_get32(LED_DRAW) == 0x40123456 and m.h_get32(TRIG_MODE) == 3)
    m.lv_setting_apply(1)

    # ---- [YES] in LFO SETUP --------------------------------------------------------------------
    fresh(page=1)
    lfo(0, 1, 14, depth=40)                     # LFO 2 on AMP's third knob (flat 14)
    m.h_set32(WINDOW, SETUP_WIN)
    m.h_set8(SETUP_LFO, 1)
    m.h_counts()
    check('[YES] on LFO 2 in LFO SETUP is taken', key(KEY_YES) == 1)
    check('[YES] release taken too', key(KEY_YES, 0) == 1)
    tick()
    check('the tick closes LFO SETUP with [NO]',
          I('keys') == 2 and I_at('key_code', 0) == KEY_NO and I_at('key_down', 0) == 1 and I_at('key_down', 1) == 0)
    m.h_set32(WINDOW, 0)
    tick()
    check("then opens the parameter's page (AMP)", I('keys') == 4 and I_at('key_code', 2) == 0x23)
    m.h_set32(WINDOW, SETUP_WIN)
    m.h_set8(SETUP_LFO, 3)
    check('[YES] on DESIGN stays stock', key(KEY_YES) == 0)
    key(KEY_YES, 0)
    m.h_set8(SETUP_LFO, 0)
    lfo(0, 0, 39, depth=40)
    check("[YES] on another module's destination stays stock", key(KEY_YES) == 0)
    key(KEY_YES, 0)

    check('only modelled memory read or written', m.h_faults() == 0, '%d faults' % m.h_faults())

print('%d passed, %d failed' % (len(passed), len(failed)))
sys.exit(1 if failed else 0)
