#!/usr/bin/env python3
"""PATTERN MUTE's gate: pattern_mute.c compiled for the host and driven with panel events, project hooks and files.

    python3 -B verify.py

Simulated: the playing bank and pattern, MIDI mode, the held-key rows, and the project folder (a dict of files). It checks the layer switch, FUNC + TRACK in each layer, the voice-bind
and trig-muted answers per pattern, the overlay, ev_in_use, and the file through save, reload, load and a new project.
It also checks that pattern_mute_core.s is generated from pattern_mute.c.
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
FUNC, T1, PLAY = 0x2D, 0x10, 0x28
SEQ_BANK, SEQ_PATTERN, MIDI_MODE, HELD_ROWS = 0x800065BD, 0x800065BE, 0x80000012, 0x46100B18
PROJECT_BANKS, OTHER_BANKS = 0x400853DE, 0x40085458     # ev_bank_load's callers: a whole project, some banks
failed, passed = [], []


def check(name, ok):
    print(('[PASS] ' if ok else '[FAIL] ') + name)
    (passed if ok else failed).append(name)


mem = {}
files = {}
log = {'messages': [], 'redraws': 0}
pixels = set()
project = ['/AUDIO/SET/PROJ1']


def rd8(address):
    return mem.get(address, 0)


def write_bytes(path, data, n):
    files[path.decode()] = bytes(data[:n])
    return 1


def read_bytes(path, out, n):
    data = files.get(path.decode())
    if data is None or len(data) < n:
        return 0
    ctypes.memmove(out, data, n)
    return 1


def copy(to, frm):
    data = files.get(frm.decode())
    if data is None:
        return 0
    files[to.decode()] = data
    return 1


RD8 = ctypes.CFUNCTYPE(ctypes.c_uint8, ctypes.c_uint32)(rd8)
MSG = ctypes.CFUNCTYPE(None, ctypes.c_char_p)(lambda t: log['messages'].append(t.decode()))
REDRAW = ctypes.CFUNCTYPE(None)(lambda: log.__setitem__('redraws', log['redraws'] + 1))
_dir = ctypes.create_string_buffer(256)


def projdir():
    _dir.value = project[0].encode()
    return ctypes.addressof(_dir)


PROJDIR = ctypes.CFUNCTYPE(ctypes.c_void_p)(projdir)
EXISTS = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_char_p)(lambda p: 1 if p.decode() in files else 0)
READ = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_char_p, ctypes.c_void_p, ctypes.c_uint)(read_bytes)
WRITE = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_char_p, ctypes.POINTER(ctypes.c_uint8), ctypes.c_uint)(write_bytes)
COPY = ctypes.CFUNCTYPE(ctypes.c_int, ctypes.c_char_p, ctypes.c_char_p)(copy)
SET = ctypes.CFUNCTYPE(None, ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_int)(
    lambda f, x, y, on: pixels.add((x, y, on)))

SHIM = r'''
#include <stdint.h>
typedef uint8_t (*rd8_t)(uint32_t);
rd8_t h_rd8; void (*h_msg)(const char *); void (*h_redraw)(void); const char *(*h_projdir)(void);
int (*h_exists)(const char *); int (*h_read)(const char *, uint8_t *, unsigned);
int (*h_write)(const char *, const uint8_t *, unsigned); int (*h_copy)(const char *, const char *);
void (*h_set)(unsigned char *, int, int, int);
uint8_t pm_host_rd8(uint32_t a) { return h_rd8(a); }
void pm_host_message(const char *t) { h_msg(t); }
void pm_host_redraw(void) { h_redraw(); }
const char *pm_host_projdir(void) { return h_projdir(); }
int pm_host_exists(const char *p) { return h_exists(p); }
int pm_host_read(const char *p, uint8_t *b, unsigned n) { return h_read(p, b, n); }
int pm_host_write(const char *p, const uint8_t *b, unsigned n) { return h_write(p, b, n); }
int pm_host_copy(const char *t, const char *f) { return h_copy(t, f); }
void pm_host_set(unsigned char *f, int x, int y, int on) { h_set(f, x, y, on); }
'''


def compiler():
    for name in ('gcc', 'cc'):
        if shutil.which(name):
            return shutil.which(name)
    sys.exit('[FAIL] no host C compiler (gcc or cc)')


with tempfile.TemporaryDirectory() as tmp:
    shim = pathlib.Path(tmp) / 'shim.c'
    shim.write_text(SHIM)
    lib_path = pathlib.Path(tmp) / 'pattern_mute.so'
    subprocess.run([compiler(), '-O2', '-shared', '-fPIC', '-Wall', '-Werror', '-DPM_HOST', '-o', str(lib_path),
                    str(HERE / 'pattern_mute.c'), str(shim)], check=True)
    lib = ctypes.CDLL(str(lib_path))
    for name, fn in (('h_rd8', RD8), ('h_msg', MSG), ('h_redraw', REDRAW), ('h_projdir', PROJDIR), ('h_exists', EXISTS),
                     ('h_read', READ), ('h_write', WRITE), ('h_copy', COPY), ('h_set', SET)):
        ctypes.c_void_p.in_dll(lib, name).value = ctypes.cast(fn, ctypes.c_void_p).value
    lib.pm_key.argtypes = [ctypes.c_int, ctypes.c_int]
    lib.pm_voice_bind.argtypes = [ctypes.c_uint]
    lib.pm_trig_muted.restype = ctypes.c_uint
    lib.pm_in_use.restype = ctypes.c_uint
    lib.pm_draw.argtypes = [ctypes.c_void_p]
    lib.pm_tick.argtypes = [ctypes.c_void_p]
    lib.pm_ev_bank_load.argtypes = [ctypes.c_uint, ctypes.c_uint32]

    def key(code, down):
        held = mem.get(HELD_ROWS + (code >> 3), 0)
        bit = 1 << (code & 7)
        mem[HELD_ROWS + (code >> 3)] = (held | bit) if down else (held & ~bit)
        return lib.pm_key(code, int(down))

    def ticks(n):
        for _ in range(n):
            lib.pm_tick(None)

    def tap_tap():
        key(FUNC, 1); key(FUNC, 0); ticks(5); key(FUNC, 1); key(FUNC, 0)

    def func_track(track):
        key(FUNC, 1)
        taken = key(T1 + track, 1)
        released = key(T1 + track, 0)
        key(FUNC, 0)
        return taken, released

    def pattern(bank, pat):
        mem[SEQ_BANK], mem[SEQ_PATTERN] = bank, pat

    def load(folder):
        """PROJECT > CHANGE as stock 1.40C runs it: the folder changes after ev_project_new, before the bank load."""
        lib.pm_ev_banks_load()
        lib.pm_ev_project_new()
        project[0] = folder
        lib.pm_ev_bank_load(0xFFFF, PROJECT_BANKS)

    def voice(track):
        return lib.pm_voice_bind(track)

    work, strd = project[0] + '/patmute.work', project[0] + '/patmute.strd'
    pattern(0, 0)
    lib.pm_ev_modules_ready()

    # Layer switch
    check('a fresh module starts in GLOBAL: FUNC + T1 goes to stock', func_track(0) == (0, 0) and voice(0) == 0)
    key(FUNC, 1); key(FUNC, 0); ticks(30); key(FUNC, 1); key(FUNC, 0)
    check('two FUNC presses 0.5 s apart do not switch', not log['messages'])
    ticks(30)
    tap_tap()
    check('a double FUNC tap switches to PATTERN and says so', log['messages'] == ['PATTERN MUTE'])
    key(FUNC, 1); key(PLAY, 1); key(PLAY, 0); key(FUNC, 0); ticks(2); key(FUNC, 1); key(FUNC, 0)
    check('FUNC with another key in between is no double tap', log['messages'] == ['PATTERN MUTE'])
    ticks(30)
    check('FUNC is never taken from stock', key(FUNC, 1) == 0 and key(FUNC, 0) == 0)

    # PATTERN edits
    ticks(30)
    check('PATTERN: FUNC + T3 press and release are taken', func_track(2) == (1, 1))
    check('PATTERN: T3 voice binds drop in A01, others pass', voice(2) == 1 and voice(0) == 0 and voice(8) == 0)
    check('ev_trig_muted answers the playing pattern', lib.pm_trig_muted() == 0b100)
    check('ev_in_use answers 1 with a pattern mute', lib.pm_in_use() == 1)
    pattern(0, 1)
    check('A02 has no pattern mute', voice(2) == 0 and lib.pm_trig_muted() == 0)
    func_track(7)
    pattern(3, 15)
    check('D16 has none of them', lib.pm_trig_muted() == 0)
    pattern(0, 0)
    check('back on A01, T3 is still muted', lib.pm_trig_muted() == 0b100)
    func_track(2)
    check('FUNC + T3 again unmutes it', lib.pm_trig_muted() == 0)
    pattern(0, 1)
    check('A02 keeps T8', lib.pm_trig_muted() == 0x80)
    key(FUNC, 1); key(T1, 1)
    check('a key repeat of a taken press does not toggle again', key(T1, 1) == 1 and lib.pm_trig_muted() == 0x81)
    key(T1, 0); key(FUNC, 0)
    check('a track key without FUNC goes to stock', key(T1 + 4, 1) == 0 and key(T1 + 4, 0) == 0)
    mem[MIDI_MODE + 3] = 1
    check('in MIDI mode FUNC + TRACK goes to stock', func_track(1) == (0, 0) and lib.pm_trig_muted() == 0x81)
    mem[MIDI_MODE + 3] = 0

    # Overlay
    pixels.clear()
    lib.pm_draw(None)
    frame = ctypes.create_string_buffer(1024)
    lib.pm_draw(frame)
    check('no overlay while FUNC is up', not pixels)
    key(FUNC, 1)
    lib.pm_draw(frame)
    filled = {(x, y) for x, y, on in pixels if on == 0}
    check('overlay while FUNC is held: T1 cell filled, T2 cell hollow',
          (82, 4) in filled and (88, 4) not in filled and (88, 2) in filled)
    key(FUNC, 0)

    # Back to GLOBAL
    ticks(30)
    tap_tap()
    check('a second double tap goes back to GLOBAL', log['messages'][-1] == 'GLOBAL MUTE')
    check('GLOBAL: FUNC + TRACK goes to stock, pattern mutes still sound', func_track(3) == (0, 0)
          and lib.pm_trig_muted() == 0x81)

    # Files
    check('nothing written before a save', work not in files)
    lib.pm_ev_bank_written()
    check('a background save writes patmute.work', work in files and len(files[work]) == 516
          and files[work][:4] == b'PMU1' and files[work][4 + 1] == 0x81)
    lib.pm_ev_project_store(); lib.pm_ev_project_stored()
    check('SAVE PROJECT copies it to patmute.strd', files.get(strd) == files[work])
    ticks(30); tap_tap(); ticks(30)
    func_track(5)
    lib.pm_ev_bank_written()
    check('an edit after SAVE reaches patmute.work', files[work][4 + 1] == 0xA1)
    lib.pm_ev_project_reloaded(); lib.pm_ev_project_new()
    check('RELOAD PROJECT brings back the saved table', lib.pm_trig_muted() == 0x81 and files[work] == files[strd])

    # RELOAD PROJECT, whichever of stock's load steps follow it.
    lib.pm_ev_project_reloaded(); lib.pm_ev_project_new()
    lib.pm_ev_bank_load(0xFFFF, PROJECT_BANKS)
    check('RELOAD PROJECT reads the saved table through the bank load too', lib.pm_trig_muted() == 0x81)
    lib.pm_ev_project_reloaded(); lib.pm_ev_banks_load(); lib.pm_ev_project_new()
    check('RELOAD PROJECT that also raises ev_banks_load keeps the table', lib.pm_trig_muted() == 0x81)
    saved = files.pop(strd)
    lib.pm_ev_project_reloaded(); lib.pm_ev_project_new()
    check('RELOAD PROJECT without a saved file leaves no pattern mutes', lib.pm_trig_muted() == 0
          and files[work][4:] == bytes(512))
    files[strd] = files[work] = saved

    lib.pm_ev_project_new()
    check('a new project starts empty', lib.pm_trig_muted() == 0 and lib.pm_in_use() == 0)

    # LOAD of another project (#3240): stock's folder is still the last project's until the project's bank load.
    lib.pm_ev_banks_load(); lib.pm_ev_project_new()
    pattern(0, 1)
    check('during a load the last project\'s file is not read', lib.pm_trig_muted() == 0)
    lib.pm_ev_bank_load(0x0002, OTHER_BANKS); lib.pm_ev_bank_written()
    check('nor at another bank load or a bank write', lib.pm_trig_muted() == 0 and files[work] == saved)
    load('/AUDIO/SET/PROJ3')
    check('a project without pattern mutes opens without the last project\'s', lib.pm_trig_muted() == 0
          and lib.pm_in_use() == 0)
    ticks(30); func_track(3); lib.pm_ev_bank_written()
    check('an edit there is saved in its own file, without the last project\'s mutes',
          files['/AUDIO/SET/PROJ3/patmute.work'][4:6] == bytes([0, 0x08]) and files[work] == saved)
    files['/AUDIO/SET/PROJ2/patmute.work'] = b'PMU1' + bytes([0x40] + [0] * 511)
    load('/AUDIO/SET/PROJ2')
    pattern(0, 0)
    check('a project with pattern mutes opens with its own', lib.pm_trig_muted() == 0x40)
    load('/AUDIO/SET/PROJ1')
    pattern(0, 1)
    check('and back in the first project its own are there again', lib.pm_trig_muted() == 0x81)
    load('/AUDIO/SET/PROJ2')
    pattern(0, 0)
    lib.pm_ev_banks_load()
    ticks(3600)
    lib.pm_ev_bank_written()
    check('a load that never ends is given up after a minute', lib.pm_trig_muted() == 0x40)

    # A damaged file is never written over.
    work2 = '/AUDIO/SET/PROJ2/patmute.work'
    files[work2] = b'XXXX' + bytes(512)
    load('/AUDIO/SET/PROJ2')
    ticks(30); key(FUNC, 1); key(FUNC, 0); ticks(30)
    func_track(0)
    lib.pm_ev_bank_written(); lib.pm_ev_project_store()
    check('a damaged patmute.work is left as it is', files[work2][:4] == b'XXXX')

    # Install into a running project, after a power cycle.
    lib.pm_host_reinstall()
    files[work2] = b'PMU1' + bytes([0x02] + [0] * 511)
    lib.pm_ev_modules_ready()
    check('installed into a running project: its file is read', lib.pm_trig_muted() == 0x02)

    # Installed after a RAM boot: no load has run (owner's MKII, 8 December 2026).
    lib.pm_host_reinstall()
    files[work2] = b'PMU1' + bytes([0x04] + [0] * 511)
    lib.pm_ev_modules_ready()
    check('installed with no load before: its file is read', lib.pm_trig_muted() == 0x04)
    ticks(30); tap_tap(); ticks(30)
    check('and FUNC + TRACK in PATTERN is taken, not stock\'s mute', func_track(1) == (1, 1) and lib.pm_trig_muted() == 0x06)
    files['/AUDIO/SET/PROJ2/patmute.strd'] = b'PMU1' + bytes([0x08] + [0] * 511)
    lib.pm_ev_project_reloaded(); lib.pm_ev_project_new()
    check('RELOAD PROJECT with no load before reads the saved table', lib.pm_trig_muted() == 0x08)

if shutil.which('m68k-elf-gcc'):
    gen = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    check('pattern_mute_core.s is generated from pattern_mute.c', gen.returncode == 0)
else:
    print('[SKIP] no m68k-elf-gcc: pattern_mute_core.s not compared with pattern_mute.c')

print('%d passed, %d failed' % (len(passed), len(failed)))
sys.exit(1 if failed else 0)
