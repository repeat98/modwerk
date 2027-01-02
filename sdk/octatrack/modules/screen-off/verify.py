#!/usr/bin/env python3
"""SCREEN OFF's gate: screen_off.c compiled for the host and driven with keys, ticks and frames.

    python3 -B verify.py

UP is 0x33 and NO is 0x32. The chord is NO pressed while UP is already down. The model below is stock's side of it:
the composer's compare-and-send with its two buffers, the panel, and the screensaver in the UI tick after the
module's tick. Checked: the chord, the black panel, the true front buffer (the picture over USB), the saver held off,
the way back, removal while black, the base's own messages, and the MKI's cleared frame.
"""
import ctypes
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
UP, NO, PLAY, STOP = 0x33, 0x32, 0x28, 0x27
FRAME = 1024
failed = []
passed = []


def check(name, ok):
    print(('[PASS] ' if ok else '[FAIL] ') + name)
    (passed if ok else failed).append(name)


def compiler():
    for name in ('gcc', 'cc', r'C:\msys64\mingw64\bin\gcc.exe', r'C:\msys64\usr\bin\gcc.exe'):
        found = shutil.which(name) or (name if pathlib.Path(name).is_file() else None)
        if found:
            return found
    sys.exit('[FAIL] no host C compiler (gcc or cc)')


class Api(ctypes.Structure):
    _fields_ = [('value', ctypes.c_uint32)]


class State(ctypes.Structure):
    _fields_ = [('magic', ctypes.c_uint32), ('up', ctypes.c_uint8), ('off', ctypes.c_uint8),
                ('no_down', ctypes.c_uint8), ('take', ctypes.c_uint8), ('toggles', ctypes.c_uint32),
                ('dark', ctypes.c_uint8), ('lit', ctypes.c_uint8), ('peek', ctypes.c_uint8), ('stop', ctypes.c_uint8)]


def page(seed):
    return bytes((x * 7 + seed * 31) & 0xff for x in range(FRAME))


def put(frame, x0, y0, x1, y1, on=1):
    for x in range(x0, x1 + 1):
        for y in range(y0, y1 + 1):
            bit = 63 - y
            at, mask = x * 8 + (bit >> 3), 0x80 >> (bit & 7)
            frame[at] = frame[at] | mask if on else frame[at] & ~mask & 0xff


def update_page(step):
    """status.c update_screen: the inverted title band, then the steps' rule (row 43) or the verdict's (row 39)."""
    f = bytearray(FRAME)
    put(f, 0, 0, 127, 8)
    put(f, 44, 2, 84, 6, 0)  # the title's letters, somewhere in the middle
    put(f, 20, 13, 100, 17)
    put(f, 0, 43, 127, 43) if step else put(f, 10, 39, 117, 39)
    return bytes(f)


def sync_box(under):
    """status.c sync_box over a page."""
    f = bytearray(under)
    put(f, 14, 12, 113, 51, 0)
    for edge in ((14, 12, 113, 12), (14, 51, 113, 51), (14, 12, 14, 51), (113, 12, 113, 51), (14, 22, 113, 22)):
        put(f, *edge)
    put(f, 40, 15, 87, 19), put(f, 30, 27, 97, 31), put(f, 20, 36, 85, 44)
    return bytes(f)


class Unit:
    """Stock around the module: one UI task, its events in turn."""

    def __init__(self, lib, mkii=1):
        self.lib, self.installed, self.page = lib, True, page(1)
        self.panel, self.level, self.dirty, self.sent, self.busy = bytearray(FRAME), 255, 1, 0, False
        self.word('so_mkii').value = mkii
        self.word('so_saver_state').value = self.word('so_saver_count').value = 0
        ctypes.memset(lib.so_state_for_test(), 0, ctypes.sizeof(State))
        self.front = (ctypes.c_ubyte * FRAME).in_dll(lib, 'so_front')
        ctypes.memset(self.front, 0, FRAME)
        self.wipes = self.word('so_wipes').value
        self.redraws = self.word('so_redraws').value

    def word(self, name):
        return ctypes.c_uint32.in_dll(self.lib, name)

    def wipe(self):
        ctypes.memset(self.front, 0, FRAME)
        self.panel[:] = bytes(FRAME)

    def key(self, code, down):
        self.word('so_saver_count').value = 0
        if not self.installed:
            return 0
        shows, took = self.word('so_shows').value, self.lib.so_key(code, int(down))
        if self.word('so_shows').value != shows:
            self.panel[:] = bytes(self.front)
        return took

    def chord(self):
        self.key(UP, 1), self.key(NO, 1), self.key(NO, 0), self.key(UP, 0)

    def compose(self):
        back = (ctypes.c_ubyte * FRAME)(*self.page)
        if self.installed:
            self.lib.so_draw(back)
        if not (self.installed and self.lib.so_hold(back)):
            for at in range(0, FRAME, 8):
                if bytes(back[at:at + 8]) != bytes(self.front[at:at + 8]):
                    self.panel[at:at + 8] = back[at:at + 8]
                    self.sent += 1
        ctypes.memmove(self.front, back, FRAME)

    def tick(self, times=1):
        state, count = self.word('so_saver_state'), self.word('so_saver_count')
        api = Api()
        for _ in range(times):
            if self.installed:
                self.lib.so_tick(ctypes.byref(api))
                if self.word('so_wipes').value != self.wipes:
                    self.wipes = self.word('so_wipes').value
                    self.panel[:] = bytes(FRAME)
                if self.word('so_redraws').value != self.redraws:
                    self.redraws, self.dirty = self.word('so_redraws').value, 1
            if self.busy:  # stock draws inside its tick, before the saver
                self.compose()
            if self.word('so_mkii').value:  # 0x4005239a
                if state.value == 1:
                    if count.value == 0:
                        state.value, self.level = 0, 255
                    elif count.value > 215999:
                        state.value = 2
                        self.wipe()
                elif state.value == 2:
                    if count.value == 0:
                        state.value, self.level, self.dirty = 0, 255, 1
                elif state.value == 0 and count.value > 17999:
                    state.value, self.level = 1, 0
                if count.value <= 215999:
                    count.value += 1
            if self.dirty and state.value != 2:
                self.dirty = 0
                self.compose()
        return api.value

    def show(self, seed):
        self.page, self.dirty = seed if isinstance(seed, bytes) else page(seed), 1
        self.tick()

    def shown(self):
        return bytes(self.panel)

    def usb(self):
        return bytes(self.front)


with tempfile.TemporaryDirectory() as tmp:
    dll = pathlib.Path(tmp) / 'screen_off.dll'
    env = os.environ.copy()
    mingw = pathlib.Path(r'C:\msys64\mingw64\bin')
    if mingw.is_dir():
        env['PATH'] = str(mingw) + os.pathsep + env.get('PATH', '')
        os.environ['PATH'] = env['PATH']
    subprocess.run([compiler(), '-O2', '-shared', '-fPIC', '-DSO_HOST', '-o', str(dll), str(HERE / 'screen_off.c')],
                   check=True, env=env)
    lib = ctypes.CDLL(str(dll))
    lib.so_key.argtypes = [ctypes.c_int, ctypes.c_int]
    lib.so_draw.argtypes = [ctypes.c_void_p]
    lib.so_hold.argtypes = [ctypes.c_void_p]
    lib.so_draw.restype = None
    lib.so_tick.argtypes = [ctypes.POINTER(Api)]
    lib.so_tick.restype = None
    lib.so_state_for_test.restype = ctypes.POINTER(State)
    BLACK = bytes(FRAME)

    # The chord
    u = Unit(lib)
    check('NO alone is not taken', u.key(NO, 1) == 0 and u.key(NO, 0) == 0)
    check('the screen stays on', u.tick() == 0 and u.shown() == page(1) == u.usb())
    check('UP alone is not taken', u.key(UP, 1) == 0)
    check('NO while UP is held is taken', u.key(NO, 1) == 1)
    check('the panel is black after the next tick', u.tick() == 0b11 and u.shown() == BLACK)
    check('a repeat of the held NO does not toggle back', u.key(NO, 1) == 1 and u.tick() & 1 == 1)
    check('the release of that NO is taken', u.key(NO, 0) == 1)
    check('releasing UP is not taken', u.key(UP, 0) == 0)
    check('another key still passes while black', u.key(PLAY, 1) == 0 and u.key(PLAY, 0) == 0)

    # The picture over USB, and nothing to the panel
    check('the front buffer is the true page', u.usb() == page(1))
    sent = u.sent
    for n in range(2, 12):
        u.show(n)
        if u.usb() != page(n) or u.shown() != BLACK:
            break
    check('ten more pages: each in the front buffer, none on the panel', n == 11 and u.usb() == page(11) and u.sent == sent)
    u.chord()
    check('the chord again brings the whole page back', u.tick() & 1 == 0 and u.tick() == 4 and u.shown() == page(11) == u.usb())
    check('the saver starts over at full brightness', u.word('so_saver_state').value == 0 and u.level == 255)

    check('NO pressed before UP does not blank', u.key(NO, 1) == 0 and u.key(UP, 1) == 0 and u.tick() & 1 == 0)
    u.key(NO, 0), u.key(UP, 0)
    check('UP released before NO still keeps the blank', u.key(UP, 1) == 0 and u.key(NO, 1) == 1 and u.key(UP, 0) == 0)
    check('that NO release is still taken', u.key(NO, 0) == 1 and u.tick() & 1 == 1)
    u.chord(), u.tick(2)
    check('the following chord restores the screen', u.shown() == page(11))
    u.word('so_row_up').value = 1
    check('the panel row alone counts as UP held', u.key(NO, 1) == 1 and u.key(NO, 0) == 1 and u.tick() & 1 == 1)
    u.key(NO, 1), u.key(NO, 0), u.tick(2)
    u.word('so_row_up').value = 0

    # Stock's saver
    u = Unit(lib)
    u.tick(18002)
    check('the model dims after five minutes', u.level == 0 and u.word('so_saver_state').value == 1)
    u.chord()
    u.tick(230000)
    check('over an hour black: stock never turns the page off', u.word('so_saver_state').value == 1 and u.usb() == page(1))
    u.show(5)
    check('a page drawn after that hour is in the front buffer', u.usb() == page(5) and u.shown() == BLACK)
    u.busy = True
    u.tick(5)
    check('a page drawn inside stock\'s tick does not let the saver through', u.word('so_saver_state').value == 1 and u.usb() == page(5))
    u.busy = False
    u.word('so_saver_state').value = 2
    u.wipe(), u.tick(2)
    check('a saver that went off all the same is undone', u.word('so_saver_state').value == 1 and u.usb() == page(5) and u.shown() == BLACK)
    u.chord(), u.tick(3)
    check('back from it: the page, at full brightness', u.shown() == page(5) and u.level == 255)
    u = Unit(lib)
    u.tick(216005)
    check('the model turns off after an hour', u.word('so_saver_state').value == 2 and u.shown() == BLACK)
    u.chord(), u.tick(3)
    check('the chord out of stock\'s own off: black, with a true page over USB', u.shown() == BLACK and u.usb() == page(1))
    u.chord(), u.tick(3)
    check('and back', u.shown() == page(1) and u.level == 255)

    # Removal while black
    for event, when in ((0, 'at rest'), (1, 'just after an event that cleared the count and drew')):
        u = Unit(lib)
        u.tick(3), u.chord(), u.tick(3)
        if event:  # the UI loop composes at the end of the same event, before the next tick
            u.word('so_saver_count').value = 0
            u.compose()
        u.installed = False
        u.tick(2)
        check('removed while black (%s): stock sees its own off' % when, u.word('so_saver_state').value == 2 and u.usb() == BLACK)
        u.key(PLAY, 1), u.key(PLAY, 0), u.tick(3)
        check('and the next key brings the whole page back', u.shown() == page(1) and u.level == 255)

    # The base's own STOP, before it changes modules while a pattern plays
    u = Unit(lib)
    u.tick(3), u.chord(), u.tick(3)
    u.word('so_row_stop').value = 1
    u.key(STOP, 1)
    u.tick(2)
    check('a finger on STOP shows nothing', u.shown() == BLACK)
    check('while it is down the front buffer is black like the panel', u.usb() == BLACK)
    u.word('so_row_stop').value = 0
    u.key(STOP, 0), u.tick(5)
    check('let go: still nothing, and the page over USB again', u.shown() == BLACK and u.usb() == page(1))
    u.key(STOP, 1), u.key(STOP, 0)
    check('the base\'s STOP shows the page, before any tick or redraw', u.shown() == page(1) == u.usb())
    u.tick(40)
    check('for half a second', u.shown() == BLACK and u.usb() == page(1) and u.word('so_saver_state').value == 1)
    u.word('so_row_stop').value = 1
    u.key(STOP, 1)
    u.word('so_row_stop').value = 0
    u.key(STOP, 0)
    u.tick()
    check('also when its press was read before its release was posted', u.shown() == page(1) == u.usb())
    u.installed = False
    u.word('so_saver_count').value = 0
    u.show(4), u.tick(5)
    check('removed then: the whole page, without a key', u.shown() == page(4) and u.word('so_saver_state').value == 0)

    u = Unit(lib)
    u.tick(3), u.chord(), u.tick(3)
    u.word('so_row_stop').value = 1
    u.key(STOP, 1)
    u.word('so_row_stop').value = 0
    u.key(STOP, 0)
    u.installed = False
    u.show(8), u.tick(5)
    check('removed right after that release: the whole page, without a key', u.shown() == page(8) and u.word('so_saver_state').value == 0)
    for drawn in (0, 1):  # the module gone before the release, with and without a page drawn in between
        u = Unit(lib)
        u.tick(3), u.chord(), u.tick(3)
        u.word('so_row_stop').value = 1
        u.key(STOP, 1)
        if drawn:
            u.tick(2)
        u.installed = False
        u.word('so_row_stop').value = 0
        u.key(STOP, 0), u.show(6), u.tick(5)
        check('removed between the base\'s press and its release%s: the whole page, without a key' % (', a page later' if drawn else ''),
              u.shown() == page(6) == u.usb() and u.word('so_saver_state').value == 0 and u.level == 255)

    # BASE UPDATE
    u = Unit(lib)
    u.tick(3), u.chord(), u.tick(3)
    for step, what in ((1, 'a step'), (0, 'the verdict')):
        u.show(update_page(step))
        check('BASE UPDATE lights the panel while black: ' + what, u.shown() == update_page(step) == u.usb())
    u.show(7)
    u.tick(2)
    check('and it is black again after it', u.shown() == BLACK and u.usb() == page(7))
    near = bytearray(update_page(1))
    put(near, 0, 43, 3, 43, 0)
    u.show(bytes(near))
    check('a page that only resembles it stays dark', u.shown() == BLACK)

    # MODWERK SYNC, and a removal under it, with a playing pattern's event before the saver's next tick
    u = Unit(lib)
    u.tick(3), u.chord(), u.tick(3)
    u.show(sync_box(page(3)))
    check('MODWERK SYNC lights the panel while black', u.shown() == sync_box(page(3)) == u.usb())
    u.show(3)
    u.tick(2)
    check('and it is black again after it', u.shown() == BLACK and u.usb() == page(3))
    u.show(sync_box(page(3)))
    u.installed = False
    u.word('so_saver_count').value = 0
    u.show(3)
    u.tick(5)
    check('removed under the box: the whole page, without a key', u.shown() == page(3) and u.word('so_saver_state').value == 0)
    near = bytearray(sync_box(page(3)))
    put(near, 60, 13, 60, 13)
    u = Unit(lib)
    u.tick(3), u.chord(), u.tick(3), u.show(bytes(near))
    check('a box that only resembles it stays dark', u.shown() == BLACK)

    # MKI
    u = Unit(lib, mkii=0)
    u.tick(2), u.chord(), u.tick(2)
    check('MKI: the frame itself is cleared', u.shown() == BLACK and u.usb() == BLACK and u.word('so_saver_state').value == 0)
    u.chord(), u.tick(2)
    check('MKI: and back', u.shown() == page(1))

    # State
    u = Unit(lib)
    s = lib.so_state_for_test()
    s.contents.magic, s.contents.off, s.contents.dark = 0xDEADBEEF, 1, 1
    check('a garbage state is a fresh module', u.key(NO, 1) == 0 and u.key(NO, 0) == 0 and u.tick(2) == 0 and u.shown() == page(1))
    check('a null frame is ignored', lib.so_draw(None) is None)

    if sys.platform == 'win32':
        import _ctypes
        _ctypes.FreeLibrary(lib._handle)

print('%d passed, %d failed' % (len(passed), len(failed)))
sys.exit(1 if failed else 0)
