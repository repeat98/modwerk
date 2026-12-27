#!/usr/bin/env python3
"""MULTI SAMPLE's gate for the tracks VOIC borrows: multi_keep.h compiled for the host, with project hooks and files.

    python3 -B test_multi_keep.py            # needs cc; m68k-elf-gcc for the generated-unit check

Simulated: the project folder (a dict of files) and the project names stock compares while a load runs. A power cycle is
the library loaded afresh, with the files and the Part's stamps kept. The keyboard, the page and the audio need the base:
the emulator or a unit (TESTING.md).
"""
import ctypes
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
CUR_NAME, JOB_NAME = 0x100F8378, 0x460BDEC1
failed = []
mem, files, project = {}, {}, ['/SET/ONE']


def check(name, ok):
    print(('[PASS] ' if ok else '[FAIL] ') + name)
    if not ok:
        failed.append(name)


def set_name(base, text):
    for i, ch in enumerate(text.encode() + b'\0'):
        mem[base + i] = ch


SHIM = r'''
#include <stdint.h>
#include "multi_keep.h"
uint8_t (*h_rd8)(uint32_t); const char *(*h_dir)(void); int (*h_exists)(const char *);
int (*h_read)(const char *, uint8_t *, unsigned, uint8_t *, unsigned);
int (*h_write)(const char *, const uint8_t *, unsigned, const uint8_t *, unsigned);
int (*h_copy)(const char *, const char *);
uint8_t keep_host_rd8(uint32_t a) { return h_rd8(a); }
const char *keep_host_dir(void) { return h_dir(); }
int keep_host_exists(const char *p) { return h_exists(p); }
int keep_host_read(const char *p, uint8_t *h, unsigned hn, uint8_t *b, unsigned max) { return h_read(p, h, hn, b, max); }
int keep_host_write(const char *p, const uint8_t *h, unsigned hn, const uint8_t *b, unsigned n) { return h_write(p, h, hn, b, n); }
int keep_host_copy(const char *t, const char *f) { return h_copy(t, f); }
static struct keep from;
unsigned t_borrow(unsigned t, unsigned mark)
{
    for (unsigned i = 0; i < KEEP_DATA; ++i) from.data[i] = (uint8_t)(mark + i);
    for (unsigned i = 0; i < 512u; ++i) from.scenes[i] = (uint8_t)(mark * 7u + i);
    return keep_take(&from, t);
}
int t_held(unsigned t, unsigned stamp, unsigned mark)
{
    struct keep *k = keep_find(t, stamp);
    if (!k) return 0;
    for (unsigned i = 0; i < KEEP_DATA; ++i) if (k->data[i] != (uint8_t)(mark + i)) return 0;
    for (unsigned i = 0; i < 512u; ++i) if (k->scenes[i] != (uint8_t)(mark * 7u + i)) return 0;
    return 1;
}
int t_back(unsigned t, unsigned stamp) { struct keep *k = keep_find(t, stamp); if (k) keep_back(k); return k != 0; }
void t_ticks(unsigned n) { kp.ticks += n; keep_fresh(); }
int t_dirty(void) { return kp.dirty; }
unsigned t_count(const uint8_t *h) { return keep_count(h); }
'''


def h_read(path, head, hn, body, most):
    data = files.get(path.decode())
    if data is None or len(data) < hn:
        return 0
    ctypes.memmove(head, data[:hn], hn)
    count = data[4] if data[:4] == b'MPK2' and data[4] <= 64 and data[5] < 128 else 0
    n = count * 640
    if n and n <= most:
        if len(data) < hn + n:
            return 0
        ctypes.memmove(body, data[hn:hn + n], n)
    return 1


def h_write(path, head, hn, body, n):
    files[path.decode()] = ctypes.string_at(head, hn) + (ctypes.string_at(body, n) if n else b'')
    return 1


def h_copy(to, source):
    if source.decode() not in files:
        return 0
    files[to.decode()] = files[source.decode()]
    return 1


_dir = ctypes.create_string_buffer(256)


def h_dir():
    _dir.value = project[0].encode()
    return ctypes.addressof(_dir)


C, P, U = ctypes.c_char_p, ctypes.c_void_p, ctypes.c_uint
HOOKS = {
    'h_rd8': ctypes.CFUNCTYPE(ctypes.c_uint8, ctypes.c_uint32)(lambda a: mem.get(a, 0)),
    'h_dir': ctypes.CFUNCTYPE(P)(h_dir),
    'h_exists': ctypes.CFUNCTYPE(ctypes.c_int, C)(lambda p: int(p.decode() in files)),
    'h_read': ctypes.CFUNCTYPE(ctypes.c_int, C, P, U, P, U)(h_read),
    'h_write': ctypes.CFUNCTYPE(ctypes.c_int, C, P, U, P, U)(h_write),
    'h_copy': ctypes.CFUNCTYPE(ctypes.c_int, C, C)(h_copy),
}

with tempfile.TemporaryDirectory() as tmp:
    tmp = pathlib.Path(tmp)
    (tmp / 'shim.c').write_text(SHIM)
    cc = shutil.which('gcc') or shutil.which('cc') or sys.exit('[FAIL] no host C compiler (gcc or cc)')
    built = tmp / 'keep.so'
    subprocess.run([cc, '-O2', '-shared', '-fPIC', '-Wall', '-Werror', '-DKEEP_HOST', '-I', str(HERE), '-o', str(built),
                    str(tmp / 'shim.c')], check=True)
    boots = []

    def power_on(name):
        """A fresh copy of the module, installed into the project already open."""
        path = tmp / f'boot{len(boots)}.so'
        shutil.copy(built, path)
        lib = ctypes.CDLL(str(path))
        boots.append(lib)
        for hook, fn in HOOKS.items():
            P.in_dll(lib, hook).value = ctypes.cast(fn, P).value
        project[0] = '/SET/' + name
        set_name(CUR_NAME, name)
        set_name(JOB_NAME, name)
        lib.keep_ev_modules_ready()
        return lib

    def load(lib, name):
        """PROJECT > CHANGE: stock's directory still names the last project until the load is done."""
        set_name(JOB_NAME, name)
        lib.keep_ev_banks_load()
        lib.keep_ev_banks_loaded()
        project[0] = '/SET/' + name
        set_name(CUR_NAME, name)
        lib.keep_ev_project_new()

    m = power_on('ONE')
    a = m.t_borrow(1, 10)
    b = m.t_borrow(2, 20)
    check('two borrowed tracks keep an original each', a and b and a != b and m.t_held(1, a, 10) and m.t_held(2, b, 20))
    check('an original answers only for its own track', not m.t_held(2, a, 10))
    m.keep_ev_bank_written()
    check('the bank writer writes multi.work', '/SET/ONE/multi.work' in files and not m.t_dirty())

    m = power_on('ONE')
    check('after a power cycle both originals are back', m.t_held(1, a, 10) and m.t_held(2, b, 20))

    c = m.t_borrow(1, 30)
    check('the same track borrowed in a second Part keeps both originals', c != a and m.t_held(1, a, 10) and m.t_held(1, c, 30))
    d = m.t_borrow(1, 10)
    check('the same original again shares its record', d == a)
    m.t_back(1, a)
    m.t_back(1, a)
    check('given back, it can still be read until its room is needed', m.t_held(1, a, 10))

    m.keep_ev_project_store()
    m.keep_ev_project_stored()
    check('SAVE PROJECT writes multi.strd', files['/SET/ONE/multi.strd'] == files['/SET/ONE/multi.work'])
    e = m.t_borrow(3, 40)
    m.keep_ev_bank_written()
    m.keep_ev_project_reloaded()
    m.keep_ev_project_new()
    check('RELOAD PROJECT brings the saved originals back', m.t_held(1, c, 30) and not m.t_held(3, e, 40))

    m = power_on('ONE')
    project[0] = '/SET/TWO'
    set_name(CUR_NAME, 'TWO')
    m.keep_ev_bank_written()
    check('SAVE TO NEW with nothing changed copies the file', files.get('/SET/TWO/multi.work') == files['/SET/ONE/multi.work'])
    m = power_on('TWO')
    check('and the new project has its originals after a power cycle', m.t_held(1, c, 30) and m.t_held(2, b, 20))

    m.keep_ev_project_new()
    m.t_ticks(5)
    check('leaving USB DISK MODE keeps the originals', m.t_held(1, c, 30) and m.t_held(2, b, 20))
    m.t_ticks(700)

    m.keep_ev_project_new()
    project[0] = '/SET/EMPTY'
    set_name(CUR_NAME, 'EMPTY')
    m.t_ticks(1)
    m.keep_ev_bank_written()
    check('a new project starts with none', not m.t_held(1, c, 30) and '/SET/EMPTY/multi.work' not in files)

    load(m, 'ONE')
    m.keep_ev_bank_written()
    check('PROJECT > CHANGE brings that project\'s originals', m.t_held(1, c, 30) and m.t_held(2, b, 20))
    f = m.t_borrow(4, 60)
    load(m, 'TWO')
    m.keep_ev_bank_written()
    check('a change not written yet goes to the project it belongs to', not m.t_held(4, f, 60))
    load(m, 'ONE')
    m.keep_ev_bank_written()
    check('and is there on the way back', m.t_held(4, f, 60))

    m = power_on('FULL')
    stamps = [m.t_borrow(i % 7 + 1, i) for i in range(64)]
    check('64 originals fit', all(stamps) and len(set(stamps)) == 64)
    check('with none free, VOIC is refused and none is lost',
          m.t_borrow(1, 200) == 0 and all(m.t_held(i % 7 + 1, s, i) for i, s in enumerate(stamps)))
    m.t_back(1, stamps[0])
    check('one given back makes room', m.t_borrow(1, 200) != 0 and m.t_held(2, stamps[1], 1))

    for name, bad in (('cut short', files['/SET/ONE/multi.work'][:900]), ('with a wrong byte', b''.join(
            (files['/SET/ONE/multi.work'][:300], bytes([files['/SET/ONE/multi.work'][300] ^ 1]), files['/SET/ONE/multi.work'][301:])))):
        files['/SET/BAD/multi.work'] = bad
        m = power_on('BAD')
        refused = m.t_borrow(1, 5) == 0
        m.keep_ev_bank_written()
        check(f'a file {name} is not written over, and VOIC borrows nothing', refused and files['/SET/BAD/multi.work'] == bad)

if shutil.which('m68k-elf-gcc'):
    done = subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check'], capture_output=True, text=True)
    if 'unrecognized command-line option' in done.stderr:
        print('[SKIP] multi_core.s against multi_machine.c: this m68k-elf-gcc is older than the one that builds it')
    else:
        check('multi_core.s is generated from multi_machine.c', done.returncode == 0)
else:
    print('[SKIP] multi_core.s against multi_machine.c: no m68k-elf-gcc')
print(f'{len(failed)} failed')
sys.exit(bool(failed))
