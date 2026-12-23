#!/usr/bin/env python3
"""IMPROVED READOUTS' gate: readouts.c compiled for the host against the laws it prints, and envelope.s's values
against the DSP's law.

    python3 -B verify.py            # needs a host C compiler (cc); m68k-elf-gcc for the generated-unit check

- every value of every knob, at tempos 30..300 with SYNC on and off, against the law in doubles
  (within the last digit shown and 0.2 %, or 0.01 ms or Hz, the code's unit), the law rising with the knob and never printing backwards
- the texts: at most 5 characters, the m/s/k changes at 9.95, 999.5 and 9995, 0, INF, OPEN
- the curve: 0 instant, the agreed steps, 10 s at 127, no two positions with one time; the FILTER in whole blocks up to 5 ms
- the values envelope.s gives the DSP play the times shown, at every tempo, none instant or endless by accident
- AMP reads SYNC, tempo and the hold table of the current track and Part; HOLD with SYNC on is stock's
- WDTH follows the BASE drawn before it; values outside 0..127 are clamped
- BASE's and WDTH's dial take the knob record that has risen further; any other knob keeps its own
- a locked value whose text fills the box gets a column more each side, and no other draw does
- curve.h and readouts_core.s are what their sources generate (when m68k-elf-gcc is on PATH)
"""
import ctypes
import math
import pathlib
import shutil
import subprocess
import sys
import tempfile

import curve
import generate

HERE = pathlib.Path(__file__).resolve().parent
TEMPO24, BANK_PTR, CUR_TRACK, CUR_PART = 0x80001814, 0x46c82456, 0x100b14cc, 0x100b14cf
HOLD_TIMES, POP, BANK = 0x400a9690, 0x46c7d248, 0x47000000

SHIM = r'''
#include <stdint.h>
#include <string.h>
#define SLOTS (1u << 14)
static uint32_t keys[SLOTS]; static uint8_t vals[SLOTS], used[SLOTS];
static uint32_t slot(uint32_t a) { uint32_t h = (a * 2654435761u) >> 18;
    while (used[h] && keys[h] != a) h = (h + 1) & (SLOTS - 1); return h; }
void mem_set(uint32_t a, uint8_t v) { uint32_t h = slot(a); used[h] = 1; keys[h] = a; vals[h] = v; }
uint32_t ir_r(uint32_t a, unsigned n) { uint32_t v = 0; for (unsigned i = 0; i < n; ++i) { uint32_t h = slot(a + i); v = v << 8 | (used[h] ? vals[h] : 0u); } return v; }
void ir_stock_hold(char *p, int v) { strcpy(p, v == 14 ? "1.0" : "1.375"); }
int dial[7], inverts, box[2][5]; char drawn[16];
void ir_stock_dial(int x, int y, int k, int v, int flags, void *f, void *s) {
    dial[0] = x; dial[1] = y; dial[2] = k; dial[3] = v; dial[4] = flags; dial[6] = (int)(uintptr_t)s;
    drawn[0] = 0; if (v >= 0 && f) ((void (*)(char *, int))f)(drawn, v); }
void ir_stock_invert(void *s, int x0, int y0, int x1, int y1, int mode) {
    if (inverts < 2) { box[inverts][0] = x0; box[inverts][1] = y0; box[inverts][2] = x1; box[inverts][3] = y1; box[inverts][4] = mode + (int)(uintptr_t)s; } inverts++; }
'''

failed = []


def check(name, ok, detail=''):
    print(('[PASS] ' if ok else '[FAIL] ') + name + (f': {detail}' if detail and not ok else ''))
    if not ok:
        failed.append(name)


def value(s):
    """What a text says in ms or Hz, and the step of its last digit."""
    unit = 1000 if s[-1] in 'sk' else 1
    s = s.rstrip('skm')
    return float(s) * unit, 10.0 ** -len(s.partition('.')[2]) * unit


FULL, FILT = curve.CURVES['full'], curve.CURVES['octatrack-filter']
near = lambda a, b: abs(a - b) < 1e-6
check('the curve: 0.4 to 3 ms by 0.1, to 5 by 0.2, to 10 by 0.5, to 20 by 1, to 30 by 2, 10 s',
      FULL[0] == 0 and near(FULL[1], 0.4) and near(FULL[127], 10000) and all(
          near(FULL[k], t) for k, t in ((27, 3), (28, 3.2), (37, 5), (38, 5.5), (47, 10), (48, 11), (57, 20), (58, 22), (62, 30))))
check('its steps never shrink below 0.1 ms or grow past 10 % above 30 ms',
      all(b - a > 0.0999 for a, b in zip(FULL[1:], FULL[2:])) and all(b / a < 1.1 for a, b in zip(FULL[62:], FULL[63:])))
check('the FILTER: whole blocks to 5.1 ms, then the same steps', all(near(FILT[k], k * 16 / 44.1) for k in range(15))
      and FILT[15:25] == FULL[38:48] and near(FILT[127], 10000) and all(b > a for a, b in zip(FILT, FILT[1:])))


def played(v, word):
    """The DSP's ramp in ms for a value and a tempo word (P:$754)."""
    return 3.90625 * 2 ** (v / 256 * 120 / 1024) * 2880 / word


vals = {k: [round(x) for x in v] for k, v in generate.tables().items()}
vals['REL'] = [x + generate.rel() if x else 0 for x in vals['ir_amp']]
bad = [(k, i) for k, times, rel in (('ir_amp', FULL, 1), ('REL', FULL, 0.51941), ('ir_flt', FILT, 1)) for i in range(1, 128)
       if abs(played(vals[k][i], 32767) * rel / times[i] - 1) > 0.0015 or vals[k][i] < 0x80 or (k != 'REL' and vals[k][i] > 32480)]
check("envelope.s's values play the curve", not bad and all(v[0] == 0 for v in vals.values()), str(bad[:6]))
check("a FILTER time of whole blocks ends inside its last block", all(k - 1 < played(vals['ir_flt'][k], 32767) * 44.1 / 16 <= k for k in range(1, 15)))
words = [int(x) for l in generate.value_tables().splitlines() if '.word' in l for x in l.split('.word')[1].split(',')]
check('the tables hold them, 129 rising words each', words == [x for k in ('ir_amp', 'ir_flt') for x in vals[k] + vals[k][-1:]]
      and all(a <= b <= a + 0xffff for k in ('ir_amp', 'ir_flt') for a, b in zip(vals[k], vals[k][1:])))

with tempfile.TemporaryDirectory() as tmp:
    shim = pathlib.Path(tmp) / 'shim.c'
    shim.write_text(SHIM)
    so = pathlib.Path(tmp) / 'ir.so'
    subprocess.run(['cc', '-O2', '-shared', '-fPIC', '-DIR_HOST', '-Wall', '-Wextra', '-Werror', '-o', str(so),
                    str(HERE / 'readouts.c'), str(shim)], check=True)
    lib = ctypes.CDLL(str(so), mode=ctypes.RTLD_LOCAL)
    lib.mem_set.argtypes = [ctypes.c_uint32, ctypes.c_uint8]
    lib.ir_dial.argtypes = [ctypes.c_int] * 5 + [ctypes.c_void_p] * 2
    dial = (ctypes.c_int * 7).in_dll(lib, 'dial')
    inverts = ctypes.c_int.in_dll(lib, 'inverts')
    box = (ctypes.c_int * 5 * 2).in_dll(lib, 'box')
    drawn = (ctypes.c_char * 16).in_dll(lib, 'drawn')

    def w(addr, n, v):
        for i in range(n):
            lib.mem_set(addr + i, v >> 8 * (n - 1 - i) & 0xff)

    def txt(name, v):
        buf = ctypes.create_string_buffer(b'\xaa' * 16, 17)
        getattr(lib, name)(buf, ctypes.c_int(v))
        raw = buf.raw[:17]
        assert 0 in raw[:16], (name, v, raw)
        return raw[:raw.index(0)].decode('latin1')

    def sync(track, part, on):
        w(BANK + 0x8ed80 + part * 0x18b2 + 0x2f9 + 30 * track, 1, on)

    w(BANK_PTR, 4, BANK)

    def sweep(name, law, skip=()):
        """Every value 0..126 against law(v): inside the last digit and 0.2 % (or 0.01, the code's unit), never backwards."""
        last, bad = -1.0, []
        for v in range(127):
            if v in skip:
                continue
            s = txt(name, v)
            got, step = value(s)
            want = law(v)
            if abs(got - want) > step / 2 + max(want * 0.002, 0.01) or got < last or len(s) > 5:
                bad.append((v, s, round(want, 3)))
            last = got
        return bad

    bad = []
    scaled = lambda t, bpm, least: 0 if t == 0 else t if bpm == 120 else max(t * 120 / bpm, least)
    for bpm24 in (720, 1441, 2160, 2880, 3192, 4100, 7200):
        w(TEMPO24, 4, bpm24)
        for on in (0, 1):
            for track, part in ((0, 0), (7, 3), (4, 1)):
                w(CUR_TRACK, 1, track)
                w(CUR_PART, 1, part)
                sync(track, part, on)
                bpm = bpm24 / 24 if on else 120
                bad += sweep('ir_amp_atk', lambda v: scaled(FULL[v], bpm, 0.36))
                bad += sweep('ir_amp_rel', lambda v: scaled(FULL[v], bpm, 0.19))
                sync(track, part, 0)
        bad += sweep('ir_flt_time', lambda v: FILT[v])
    check('envelope times at seven tempos, SYNC on and off, three tracks and Parts', not bad, str(bad[:6]))

    w(CUR_TRACK, 1, 2)
    w(CUR_PART, 1, 0)
    sync(1, 0, 1), sync(3, 0, 1), sync(2, 1, 1)
    w(TEMPO24, 4, 1440)
    check("a neighbour's SYNC does not count", txt('ir_amp_atk', 32) == '4.0m', txt('ir_amp_atk', 32))
    sync(2, 0, 1)
    check("the track's own does", txt('ir_amp_atk', 32) == '8.0m', txt('ir_amp_atk', 32))
    check('HOLD with SYNC on is stock\'s text', [txt('ir_amp_hold', v) for v in (14, 20, 127)] == ['1.0', '1.375', 'INF'])
    sync(2, 0, 0)
    # The length table is stock's, so a model of it: 1/128 step to 128 steps, in samples * tempo24.
    model = [44100 * 60 / 4 * 24 * 2.0 ** (-7 + 14 * v / 126) for v in range(128)]
    for v, n in enumerate(model):
        w(HOLD_TIMES + 4 * v, 4, int(n))
    bad = sweep('ir_amp_hold', lambda v: int(model[v]) / 2880 / 44.1)
    check('HOLD with SYNC off is a time at 120 BPM', not bad, str(bad[:6]))
    w(HOLD_TIMES + 4 * 5, 4, 0xffffffff - 635)
    check('the longest table entry does not wrap', txt('ir_amp_hold', 5) == '33.8s', txt('ir_amp_hold', 5))
    check('ends: 0, INF', [txt('ir_amp_atk', 0), txt('ir_amp_rel', 0), txt('ir_amp_rel', 127), txt('ir_amp_hold', 127),
                           txt('ir_flt_time', 0)] == ['0', '0', 'INF', 'INF', '0'])
    w(TEMPO24, 4, 720)
    check('the FILTER does not follow the tempo', [txt('ir_flt_time', v) for v in (1, 2, 14, 15, 64, 127)]
          == ['0.4m', '0.7m', '5.1m', '5.5m', '156m', '10.0s'], str([txt('ir_flt_time', v) for v in (1, 2, 14, 15, 64, 127)]))
    sync(2, 0, 1)
    check('the longest attack at 30 BPM', txt('ir_amp_atk', 127) == '40.0s', txt('ir_amp_atk', 127))
    w(TEMPO24, 4, 7200)
    check('the shortest times at 300 BPM', [txt(n, 1) for n in ('ir_amp_atk', 'ir_amp_rel')] == ['0.4m', '0.2m'])
    w(TEMPO24, 4, 0)
    check('no tempo yet reads as 120 BPM', txt('ir_amp_atk', 64) == '36m', txt('ir_amp_atk', 64))
    w(BANK_PTR, 4, 0)
    check('no bank yet: AMP as with SYNC off', txt('ir_amp_atk', 64) == '36m', txt('ir_amp_atk', 64))
    off, tempo_was = ctypes.c_int.in_dll(lib, 'ir_offset'), ctypes.c_uint.in_dll(lib, 'ir_tempo')
    bad = []
    for t24 in range(1, 65536, 7):
        got = lib.ir_env_tempo(t24)
        if abs(got - 2184.5333 * math.log2(2880 / t24)) > 1.5 or off.value != got or tempo_was.value != t24:
            bad.append((t24, got))
    check('the tempo as a value, 1..65535', not bad and lib.ir_env_tempo(0) == 0 and lib.ir_env_tempo(2880) == 0, str(bad[:4]))
    w(BANK_PTR, 4, BANK)

    bad = sweep('ir_flt_base', lambda v: 4.925 * 4400 ** (v / 128))
    bad += sweep('ir_eq_freq', lambda v: 5 * 4400 ** (v / 128))
    bad += sweep('ir_dj_low', lambda v: 125 * 4 ** (v / 128))
    bad += sweep('ir_dj_high', lambda v: 1000 * 10 ** (v / 128))
    check('FILTER, EQUALIZER and DJ EQUALIZER frequencies', not bad, str(bad[:6]))
    check('their ends', [txt(n, v) for n in ('ir_flt_base', 'ir_eq_freq', 'ir_dj_low', 'ir_dj_high') for v in (0, 127)]
          == ['4.9', '20.3k', '5.0', '20.6k', '125', '495', '1.00k', '9.82k'])
    bad = []
    for base in range(128):
        for width in range(128):
            txt('ir_flt_base', base)
            s = txt('ir_flt_wdth', width)
            want = 'OPEN' if base + width >= 127 else txt('ir_flt_base', base + width)
            if s != want:
                bad.append((base, width, s, want))
    check('WDTH reads the upper end for every BASE, OPEN from 127', not bad, str(bad[:4]))
    txt('ir_flt_base', -1)
    check('out-of-range values clamp', [txt('ir_flt_wdth', -5), txt('ir_flt_base', 200), txt('ir_eq_freq', -1),
                                        txt('ir_flt_time', 300)] == ['4.9', '20.3k', '5.0', txt('ir_flt_time', 127)])

    def draw(name, knob, v=77, flags=9, a=0, b=0):
        w(POP, 4, a & 0xffffffff)
        w(POP + 20, 4, b & 0xffffffff)
        inverts.value = 0
        lib.ir_dial(60, 36, knob, v, flags, ctypes.cast(getattr(lib, name), ctypes.c_void_p), 0x5678)
        return list(dial), drawn.value.decode(), [list(box[i]) for i in range(min(inverts.value, 2))], inverts.value

    rises = ((0, 0), (6, 0), (0, 6), (2, 5), (0x7fffffff, 0x7fffffff))
    got = [draw(n, k, a=a, b=b)[0][2] for k, n in enumerate(('ir_flt_base', 'ir_flt_wdth')) for a, b in rises]
    check('BASE and WDTH share the risen record', got == [0, 0, 1, 1, 0] * 2, str(got))
    got = [draw(n, k, a=0, b=6)[0][2] for n, k in (('ir_flt_time', 4), ('ir_flt_time', 5), ('ir_amp_atk', 0), ('ir_eq_freq', 0), ('ir_dj_low', 0))]
    check('any other knob keeps its own', got == [4, 5, 0, 0, 0], str(got))
    check("the dial's other arguments pass through", draw('ir_flt_wdth', 1, a=6)[0] == [60, 36, 0, 77, 9, 0, 0x5678])
    sides = [[60, 37, 60, 54, 0x5677], [78, 37, 78, 54, 0x5677]]
    got = [draw('ir_eq_freq', 0, v, 1) for v in (100, 127, 64, 0)]
    check('a locked text of five characters widens its box', [(g[1], g[2], g[3]) for g in got]
          == [('3.51k', sides, 2), ('20.6k', sides, 2), ('332', [], 0), ('5.0', [], 0)], str(got))
    sync(2, 0, 1)
    got = [draw('ir_amp_hold', 1, v, 1)[3] for v in (14, 20, 127)]
    check("stock's HOLD steps too", got == [0, 2, 0], str(got))
    check('no other draw widens it: not locked, small dial, no value', [draw('ir_eq_freq', 0, v, f)[3] for v, f in
          ((100, 0), (100, 8), (100, 3), (100, 11), (-1, 1))] == [0] * 5)
    draw('ir_eq_freq', 0, 100, 1)
    check('a wide text does not widen the next', draw('ir_flt_wdth', 1, 127, 1)[1:] == ('OPEN', [], 0))

if shutil.which('m68k-elf-gcc'):
    done = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('curve.h and readouts_core.s are what their sources generate', done.returncode == 0, done.stdout + done.stderr)
else:
    print('[SKIP] readouts_core.s: no m68k-elf-gcc')

sys.exit(f'{len(failed)} failed' if failed else 0)
