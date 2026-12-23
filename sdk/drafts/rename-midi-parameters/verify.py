#!/usr/bin/env python3
"""RENAME MIDI PARAMETERS' gate: rename_midi.c compiled for the host, driven with panel events, project hooks and files.

    python3 -B verify.py

Simulated: the panel's held keys, the page in front, stock's name editor, the project names and folder. It proves the
module's own logic, not the stock addresses, the screen or a unit.
"""
import ctypes as C
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
CUE, FUNC, A = 0x2A, 0x2D, 0x38
HELD, MIDI, TRACK, LAYER, EDITOR, POPUP = 0x46100B18, 0x80000012, 0x100B14CC, 0x400BCD14, 0x460E7612, 0x460E5E30
CUR, JOB = 0x100F8378, 0x460BDEC1
CTRL1, CTRL2, MAIN, FX1 = 0x400D42F4, 0x400D4486, 0x400BB7C8, 0x400BC9B2
WORK = '/ccnames.work'
passed, failed = 0, 0


def check(name, ok):
    global passed, failed
    print(('[PASS] ' if ok else '[FAIL] ') + name)
    if ok:
        passed += 1
    else:
        failed += 1


m8, m32, files = {}, {}, {}
now = {'page': CTRL1, 'dir': '/SET/P1', 'edit': None, 'fail_write': False, 'free': 1, 'posts': [], 'messages': []}
_dir = C.create_string_buffer(300)


def projdir():
    _dir.value = now['dir'].encode()
    return C.addressof(_dir)


def write(path, data, n):
    if now['fail_write']:
        return 0
    files[path.decode()] = bytes(data[:n])
    return 1


def read(path, out, n):
    d = files.get(path.decode())
    if d is None or len(d) < n:
        return 0
    C.memmove(out, d, n)
    return 1


def copy(to, frm):
    if frm.decode() not in files:
        return 0
    files[to.decode()] = files[frm.decode()]
    return 1


P, U, S = C.c_void_p, C.c_uint32, C.c_char_p
HOOKS = {
    'rd32': (C.CFUNCTYPE(U, U), 'uint32_t', 'uint32_t a', 'a', lambda a: m32.get(a, 0)),
    'rd8': (C.CFUNCTYPE(C.c_uint8, U), 'uint8_t', 'uint32_t a', 'a', lambda a: m8.get(a, 0)),
    'page': (C.CFUNCTYPE(U), 'uint32_t', 'void', '', lambda: now['page']),
    'redraw': (C.CFUNCTYPE(None), 'void', 'void', '', lambda: None),
    'editor': (C.CFUNCTYPE(None, C.c_uint, S, P), 'void', 'unsigned n, const char *t, char *b', 'n, t, b',
               lambda n, t, b: now.__setitem__('edit', (n, t, b))),
    'projdir': (C.CFUNCTYPE(P), 'const char *', 'void', '', projdir),
    'exists': (C.CFUNCTYPE(C.c_int, S), 'int', 'const char *p', 'p', lambda p: int(p.decode() in files)),
    'read': (C.CFUNCTYPE(C.c_int, S, P, C.c_uint), 'int', 'const char *p, uint8_t *b, unsigned n', 'p, b, n', read),
    'write': (C.CFUNCTYPE(C.c_int, S, C.POINTER(C.c_uint8), C.c_uint), 'int',
              'const char *p, const uint8_t *b, unsigned n', 'p, b, n', write),
    'copy': (C.CFUNCTYPE(C.c_int, S, S), 'int', 'const char *t, const char *f', 't, f', copy),
    'card_free': (C.CFUNCTYPE(C.c_int), 'int', 'void', '', lambda: now['free']),
    'post': (C.CFUNCTYPE(None, P), 'void', 'void *r', 'r', lambda r: now['posts'].append(r)),
    'track_copy': (C.CFUNCTYPE(C.c_int, C.c_int, C.c_int), 'int', 'int p, int t', 'p, t', lambda p, t: now.update(clip=8) or 1),
    'track_paste': (C.CFUNCTYPE(C.c_int, C.c_int, C.c_int), 'int', 'int p, int t', 'p, t', lambda p, t: int(now.get('clip') == 8)),
    'track_undo': (C.CFUNCTYPE(C.c_int, C.c_int, C.c_int, C.c_int), 'int', 'int k, int p, int t', 'k, p, t', lambda k, p, t: now.get('undo', 0)),
    'message': (C.CFUNCTYPE(None, S), 'void', 'const char *t', 't', lambda t: now['messages'].append(t.decode())),
}
SHIM = '#include <stdint.h>\n' + ''.join(
    f'{r} (*p_{n})({a}); {r} h_{n}({a}) {{ {"" if r == "void" else "return "}p_{n}({c}); }}\n'
    for n, (_, r, a, c, _f) in HOOKS.items())


def main():
    cc = shutil.which('gcc') or shutil.which('cc')
    if not cc:
        sys.exit('[FAIL] no host C compiler (gcc or cc)')
    with tempfile.TemporaryDirectory() as td:
        shim, so = pathlib.Path(td) / 'shim.c', pathlib.Path(td) / 'rmp.so'
        shim.write_text(SHIM)
        subprocess.run([cc, '-O2', '-shared', '-fPIC', '-Wall', '-Wextra', '-Werror', '-DRMP_HOST', '-o', str(so),
                        str(HERE / 'rename_midi.c'), str(shim)], check=True)
        run(so)
    if shutil.which('m68k-elf-gcc'):
        check('rename_midi_core.s is generated from rename_midi.c',
              subprocess.run([sys.executable, '-B', str(HERE / 'generate.py'), '--check']).returncode == 0)
    print(f'{passed} passed, {failed} failed')
    sys.exit(1 if failed else 0)


def run(so):
    keep = []

    def fresh():
        """A newly installed module: its own copy of the library, so its memory starts empty."""
        n = len(keep)
        mine = so.with_name(f'rmp{n}.so')
        shutil.copy(so, mine)
        lib = C.CDLL(str(mine))
        lib.rmp_label.restype, lib.rmp_label.argtypes = S, [U, C.c_uint, S]
        for name, (ty, _r, _a, _c, fn) in HOOKS.items():
            cb = ty(fn)
            keep.append(cb)
            P.in_dll(lib, 'p_' + name).value = C.cast(cb, P).value
        keep.append(lib)
        return lib

    def name(base, text):
        for i in range(32):
            m8[base + i] = (text.encode() + bytes(32))[i]

    lib = fresh()

    def key(code, down):
        row, bit = HELD + (code >> 3), 1 << (code & 7)
        m8[row] = m8.get(row, 0) | bit if down else m8.get(row, 0) & ~bit
        return lib.rmp_key(code, int(down))

    def click(slot, mod=CUE):
        now['edit'] = None
        if mod is not None:
            key(mod, 1)
        r = key(A + slot, 1), key(A + slot, 0)
        if mod is not None:
            key(mod, 0)
        return r

    def typed(text, ok=1):
        """What stock does on YES: the text without trailing spaces, no end of its own, then zeros up to a zero."""
        n, _t, b = now['edit']
        if ok:
            t = text[:n].rstrip(' ').encode()
            C.memmove(b, t, len(t))
            i = len(t)
            while C.string_at(b + i, 1) != b'\0':
                C.memset(b + i, 0, 1)
                i += 1
        lib.rmp_named(ok)

    def label(slot, page=CTRL1):
        return lib.rmp_label(page, slot, b'STOCK').decode()

    def ticks(n):
        for _ in range(n):
            lib.rmp_tick(None)

    def load(project, checks=True, wait=30):
        """LOAD of a project as stock runs it: job 3 checks its banks, job 4 makes an empty project, then switches the
        folder (0x4009000c) and reads the banks. The bank job's own name (0x460bdec1) still says the last project."""
        lib.rmp_banks_load(); lib.rmp_banks_loaded() if checks else None
        ticks(wait); card()
        between = label(2)
        lib.rmp_project_new()
        now['dir'] = '/SET/' + project; name(CUR, project)
        lib.rmp_bank_load(0xffff, 0x400853de)
        ticks(1); card(); lib.rmp_bank_written(); ticks(400); card()
        return between

    def card():
        """Stock's card task: job 40 with the module's record, as 0x40084996 calls the copy."""
        n = len(now['posts'])
        for r in now['posts']:
            assert C.string_at(r, 1) == b'\x28' and C.string_at(r + 1, 1) != b'\0' and C.string_at(r + 261, 1) != b'\0'
            assert C.string_at(r + 522, 12) == bytes(12)
            lib.rmp_copy(P(r + 261), P(r + 1), 1)
        now['posts'].clear()
        return n

    name(CUR, 'P1')
    name(JOB, '')
    m32.update({MIDI: 1, LAYER: MAIN})
    check('before the project is read the labels are stock and a click says so',
          label(2) == 'STOCK' and click(2) == (1, 1) and now['edit'] is None and now['messages'] == ['CC NAMES NOT READY'])
    now['messages'].clear()
    ticks(59)
    check('the base has a second to call the module', not now['posts'])
    ticks(2); card()
    check("without that call (the base's card gate stays shut) the module reads by itself", click(2) == (1, 1) and now['edit'])
    typed('', 0)
    lib = fresh()
    lib.rmp_modules_ready()

    # the gesture
    check('CUE + click C on CONTROL 1 is taken and opens the editor for 4 characters',
          click(2) == (1, 1) and now['edit'][0] == 4)
    typed('CUTF')
    check('YES names CC1 on this track', label(2) == 'CUTF' and label(3) == 'STOCK')
    check('the first two knobs, PB and AT, are left to stock', click(0) == (0, 0) and click(1) == (0, 0) and label(0) == 'STOCK')
    check('a click without CUE goes to stock', click(2, None) == (0, 0) and now['edit'] is None)
    check("FUNC + click (stock's ON/OFF) goes to stock", click(2, FUNC) == (0, 0) and now['edit'] is None)
    key(FUNC, 1)
    check('CUE + FUNC + click goes to stock', click(2) == (0, 0))
    key(FUNC, 0)
    key(CUE, 1); key(A + 2, 1)
    check('a turn of the clicked knob is taken, another knob turns as stock',
          lib.rmp_enc(2, 1) == 1 and lib.rmp_enc(3, 1) == 0 and lib.rmp_enc(6, 1) == 0)
    key(CUE, 0)
    now['edit'] = None
    check('CUE released first: the editor still opens on the release', key(A + 2, 0) == 1 and now['edit'] is not None)
    check('and the knob turns again after it', lib.rmp_enc(2, 1) == 0)
    check('the editor opens on the name there is', C.string_at(now['edit'][2]) == b'CUTF')
    typed('XXXX', 0)
    check('NO keeps the old name', label(2) == 'CUTF')
    click(2); typed('AB')
    check('a shorter name leaves nothing of the longer one', label(2) == 'AB')
    click(2); typed('5%%X')
    check('% is doubled for stock\'s format string', label(2) == '5%%%%X')
    click(2); typed('    ')
    check('an empty name brings the stock label back', label(2) == 'STOCK')

    # pages, tracks, layers
    now['page'] = CTRL2
    for s in range(6):
        click(s); typed(f'N{s + 5}')
    check('all six knobs of CONTROL 2 take names', [label(s, CTRL2) for s in range(6)] == ['N5', 'N6', 'N7', 'N8', 'N9', 'N10'])
    check('CONTROL 1 is not touched by them', [label(s) for s in range(6)] == ['STOCK'] * 6)
    m8[TRACK] = 7
    check('another MIDI track has its own names', label(0, CTRL2) == 'STOCK')
    click(5); typed('LAST')
    check('track 8 CC10, the last name, holds', label(5, CTRL2) == 'LAST')
    m8[TRACK] = 0
    check('and track 1 kept its own', label(5, CTRL2) == 'N10')
    now['page'] = 0x400D0000
    check('another page: stock label, stock click', label(2, 0x400D0000) == 'STOCK' and click(2) == (0, 0))
    now['page'] = CTRL1
    m32[MIDI] = 0
    check('audio tracks: stock', click(2) == (0, 0))
    m32[MIDI] = 1
    for where, what in ((EDITOR, 'the name editor'), (POPUP, 'a menu')):
        m32[where] = 1
        check(f'{what} open: stock', click(2) == (0, 0))
        m32[where] = 0
    # stock's eight SETUP records: LAYER keeps the last one opened, whatever page it belongs to
    for setup in (MAIN, 0x400BB974, 0x400BC030, 0x400BC25A, 0x400BC484, 0x400BC6B8, FX1, 0x400BCCE0):
        m32.update({LAYER: setup, setup + 8: 1})
        check(f'SETUP window {setup:#x} open: stock', click(2) == (0, 0))
        m32[setup + 8] = 0
        check(f'and closed again: taken', click(2) == (1, 1))
        typed('', 0)
    m32[LAYER] = MAIN

    # files
    p1, w1 = '/SET/P1', '/SET/P1' + WORK
    now['free'] = 0
    ticks(10)
    check('while stock uses the card the module waits', not now['posts'] and w1 not in files)
    now['free'] = 1
    ticks(10)
    check('then it posts one job, and only one', len(now['posts']) == 1)
    now['fail_write'] = True
    card(); ticks(1)
    check('a failed write is told', now['messages'] == ['CC NAMES NOT SAVED'])
    now['fail_write'] = False
    ticks(300); card(); ticks(300)
    check('and tried again, then nothing more is posted', len(files.get(w1, b'')) == 324 and not now['posts'])
    check('the message comes once', len(now['messages']) == 1)
    click(2); typed('NOW1'); ticks(1)
    check('YES writes the name at once, with no project save', card() == 1 and b'NOW1' in files[w1])
    before = files[w1]
    click(2); typed('XXXX', 0); ticks(300)
    check('NO writes nothing', not now['posts'])
    click(2); typed('NOW1'); ticks(300)
    check('YES on the same name writes nothing', not now['posts'] and files[w1] == before)
    click(2); typed('ONE'); ticks(1); click(3); typed('TWO'); card(); ticks(1); card()
    check('two names in a row are both written', b'ONE' in files[w1] and b'TWO' in files[w1])
    files['/A'] = b'other'
    a, b = C.create_string_buffer(b'/A'), C.create_string_buffer(b'/B')
    check("stock's own copies still copy", lib.rmp_copy(b, a, 1) == 1 and files['/B'] == b'other')

    lib = fresh(); lib.rmp_modules_ready()
    check('a power cycle: the names come back from the file', label(2) == 'ONE' and label(0, CTRL2) == 'N5')

    # SAVE PROJECT and RELOAD PROJECT; the load steps stock runs after a reload vary
    s1 = p1 + '/ccnames.strd'
    name(JOB, 'P9')                                       # a load long ago named another project
    lib.rmp_project_reloaded(); lib.rmp_project_new(); ticks(400); card()
    check('RELOAD of a project saved before it had names: none', label(2) == 'STOCK' and label(0, CTRL2) == 'STOCK')
    click(2); typed('SAVD')
    lib.rmp_project_stored()
    check('SAVE PROJECT takes a name given just before it', b'SAVD' in files.get(s1, b''))
    for banks in (False, True):
        click(2); typed('LATR'); ticks(1); card()
        check('a later name is on the card at once, the save point stays', b'LATR' in files[w1] and b'SAVD' in files[s1])
        click(3); typed('XTRA')                           # not yet on the card
        lib.rmp_project_reloaded()
        if banks:
            lib.rmp_banks_load(); lib.rmp_banks_loaded()
        lib.rmp_project_new(); lib.rmp_bank_load(0xffff, 0x400853de); ticks(400); card()
        check('RELOAD PROJECT brings back the names of the last save' + (', bank loads included' if banks else ''),
              label(2) == 'SAVD' and label(3) == 'STOCK' and files[w1] == files[s1])
    lib2, lib = lib, fresh(); lib.rmp_modules_ready()
    check('and a power cycle after it keeps them', label(2) == 'SAVD')
    lib = lib2

    # USB DISK MODE's end: stock's new-project step, the same folder
    lib.rmp_project_new(); ticks(100)
    click(2); typed('KEEP'); ticks(400); card()
    check('leaving USB DISK MODE loses no name', label(2) == 'KEEP' and b'KEEP' in files[w1])

    # SAVE TO NEW
    ticks(1800)
    now['dir'] = '/SET/P2'; name(CUR, 'P2')
    lib.rmp_bank_written()
    check('SAVE TO NEW copies the names', files.get('/SET/P2' + WORK) == files[w1])
    click(2); typed('NEWP'); ticks(1); card()
    check('and the old project keeps its own', b'NEWP' in files['/SET/P2' + WORK] and b'NEWP' not in files[w1])

    # a new project, with a name given just before it
    click(3); typed('LATE')
    lib.rmp_project_new()
    now['dir'] = '/SET/P3'; name(CUR, 'P3')
    ticks(1); card()
    check('a new project starts without names', label(2) == 'STOCK' and '/SET/P3' + WORK not in files)
    check('and the last name went to the project it was given in', b'LATE' in files['/SET/P2' + WORK])

    # load another project (the bank job's name is the project in use, as after any bank load on the unit)
    name(JOB, 'P3')
    check('during a load the labels are stock', load('P1') == 'STOCK')
    check("LOAD PROJECT brings that project's names, without any save", label(2) == 'KEEP')
    check('and writes none of them elsewhere', '/SET/P3' + WORK not in files)
    name(JOB, 'P1')
    click(2); typed('MINE'); ticks(1); card()
    before = files[w1]
    click(3); typed('LAST')                               # not on the card yet when the load begins
    check("until the folder changes, the last project's names are not read again", load('P5', wait=900) == 'STOCK')
    check('a project never opened before has no names', label(2) == 'STOCK' and '/SET/P5' + WORK not in files)
    check('a name given just before the load went to its own project', b'LAST' in files[w1])
    click(2); typed('OTHR'); ticks(1); card()
    load('P1')
    check('and going back, each project has its own', label(2) == 'MINE' and b'OTHR' in files['/SET/P5' + WORK]
          and b'OTHR' not in files[w1])
    load('P6', checks=False); load('P7'); load('P8')
    check('one load after another leaves no file behind', not [f for f in files if f[:7] in ('/SET/P6', '/SET/P7', '/SET/P8')])
    load('P1')
    lib.rmp_banks_load(); ticks(3700); card()
    check('a load that never comes through: the project in use gets its names back', label(2) == 'MINE')
    lib.rmp_project_new(); now['dir'] = '/SET/P5'; name(CUR, 'P5'); lib.rmp_bank_load(0xffff, 0x400853de)
    check('a load without its first job reads the new project too', label(2) == 'OTHR')
    lib.rmp_bank_load(0x0001, 0x40085458); ticks(5)
    check('a single bank read changes nothing', label(2) == 'OTHR' and not now['posts'])

    # COPY, PASTE and UNDO MIDI TRACK
    load('P1'); ticks(5); card()
    track = lambda t: m8.__setitem__(TRACK, t)
    now['clip'] = 8
    track(3); click(2); typed('OWN'); ticks(1); card()
    check('a track copied before the module came: its paste leaves the names', lib.rmp_track_paste(0, 3) == 1 and label(2) == 'OWN')
    track(0); lib.rmp_track_copy(0, 0)
    one = [label(k) for k in range(2, 6)] + [label(k, CTRL2) for k in range(6)]
    track(3)
    check('PASTE MIDI TRACK brings the names of the copied track',
          lib.rmp_track_paste(0, 3) == 1 and [label(k) for k in range(2, 6)] + [label(k, CTRL2) for k in range(6)] == one and one[0] == 'MINE')
    ticks(1); card()
    check('and they are on the card at once', files[w1].count(b'MINE') == 2)
    now['undo'] = 1
    check('UNDO puts the old names back', lib.rmp_track_undo(13, 0, 3) == 1 and label(2) == 'OWN')
    ticks(1); card()
    click(2); typed('NEW'); lib.rmp_track_undo(13, 0, 3)
    check('an undo of something else changes no name', label(2) == 'NEW')
    now['undo'] = 0; now['clip'] = 3
    check('a clipboard without a MIDI track pastes nothing', lib.rmp_track_paste(0, 3) == 0 and label(2) == 'NEW')
    now['clip'] = 8
    load('P5'); lib.rmp_track_paste(0, 3)
    check('a track pasted into another project brings its names', label(2) == 'MINE')
    now['undo'] = 1; load('P1'); lib.rmp_track_undo(13, 0, 3)
    check('an undo after a project change touches no name', label(2) == 'NEW')
    now['undo'] = 0; track(0)

    # a damaged file
    now['messages'].clear()
    files['/SET/P4' + WORK] = b'garbage'
    load('P4')
    click(2); typed('XY'); ticks(300); card()
    check('a file that does not read is never written over, and the musician is told',
          files['/SET/P4' + WORK] == b'garbage' and now['messages'] == ['CC NAMES NOT SAVED'])


if __name__ == '__main__':
    main()
