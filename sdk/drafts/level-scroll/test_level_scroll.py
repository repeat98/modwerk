#!/usr/bin/env python3
"""Host test for level_scroll.c: when a LEVEL turn is taken, and where the cursor lands.

    python3 -B sdk/drafts/level-scroll/test_level_scroll.py
"""
import ctypes
import pathlib
import shutil
import subprocess
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
LOADER = next(p for up in HERE.parents if (p := up / 'runtime/loader').is_dir())
CC = next((c for c in ('gcc', 'cc', 'clang') if shutil.which(c)), None)
UP, LEVEL = 0x46c7d8de + 24 * 0x33, 0x46c7dede + 20 * 6
WINDOW, MENU_LIST, FILE_LIST = 0x460e5e30, 0x460e5e38, 0x460e7086
MENU_UP, MENU_PAGE_UP, FILE_UP, FILE_PAGE_UP = 0x4006d938, 0x4006d8e0, 0x40076f5c, 0x40076e88
FILE_LEVEL, ATTR_UP, ATTR_LEVEL, SLICE_LEVEL = 0x40076900, 0x4006f088, 0x4006ecf8, 0x40072a68
# name: list, draw routine, UP's live handler, LEVEL's live handler
PLACES = {'menu': (MENU_LIST, 0x4006d784, MENU_UP, 0), 'file': (FILE_LIST, 0x4006df20, FILE_UP, FILE_LEVEL)}
FILE_DRAW, FILE_ASK = 0x4006df20, 0x4006dbdc

MODEL = r'''
#include <stdint.h>
static struct { uint32_t at, value; } cell[32];
static unsigned cells;
int unknown, selects, draws; uint32_t selected, drawn;
static uint32_t *find(uint32_t at)
{
    for (unsigned i = 0; i < cells; ++i) if (cell[i].at == at) return &cell[i].value;
    return 0;
}
void h_reset(void) { cells = 0; unknown = selects = draws = 0; selected = drawn = 0; }
void h_set(uint32_t at, uint32_t value)
{
    uint32_t *p = find(at);
    if (p) *p = value; else { cell[cells].at = at; cell[cells++].value = value; }
}
uint32_t ls_read(uint32_t at) { uint32_t *p = find(at); if (!p) { ++unknown; return 0; } return *p; }
void ls_select(uint32_t list, int32_t row) { ++selects; selected = list; h_set(list + 8u, (uint32_t)row); }
void ls_draw(uint32_t routine) { ++draws; drawn = routine; }
'''


@unittest.skipUnless(CC, 'no host C compiler')
class LevelScroll(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        out = pathlib.Path(cls.tmp.name)
        (out / 'model.c').write_text(MODEL)
        lib = out / 'level_scroll.so'
        subprocess.run([CC, '-std=c99', '-Wall', '-Wextra', '-Werror', '-shared', '-fPIC', '-DLS_HOST', '-I', str(LOADER),
                        '-o', str(lib), str(HERE / 'level_scroll.c'), str(out / 'model.c')], check=True)
        cls.m = ctypes.CDLL(str(lib))
        cls.m.h_set.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
        cls.m.ls_read.argtypes = [ctypes.c_uint32]
        cls.m.ls_read.restype = ctypes.c_uint32

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def open(self, place='menu', rows=6, row=0, up=None, level=None, window=0x1234):
        at, _, its_up, its_level = PLACES[place]
        self.at = at
        self.m.h_reset()
        self.tick()
        self.tick()
        self.m.h_reset()
        for cell, value in ((UP, its_up if up is None else up), (LEVEL, its_level if level is None else level),
                            (WINDOW, window), (at + 8, row), (at + 16, rows)):
            self.m.h_set(cell, value)

    def tick(self):
        self.m.module_tick(None)

    def draws(self):
        return self.count('draws'), self.count('drawn')

    def turn(self, delta, encoder=6):
        return self.m.module_enc(encoder, delta)

    def count(self, name):
        return ctypes.c_uint32.in_dll(self.m, name).value

    def stock(self, *turn):
        """The turn goes on to stock and nothing is touched."""
        self.assertEqual(self.turn(*turn), 0)
        self.assertEqual((self.count('selects'), self.count('draws'), self.count('unknown')), (0, 0, 0))

    def test_every_row_and_turn_lands_and_stops_at_the_ends(self):
        for place, (at, draw, _, _) in PLACES.items():
            for rows in range(1, 13):
                for row in range(rows):
                    for delta in (*range(-14, 0), *range(1, 15), -2**31, 2**31 - 1):
                        self.open(place, rows, row)
                        self.assertEqual(self.turn(delta), 1)
                        want = min(max(row + delta, 0), rows - 1)
                        self.assertEqual(self.m.ls_read(at + 8), want)
                        moved = int(want != row)
                        self.assertEqual((self.count('selects'), self.count('draws')), (moved, moved))
                        self.assertEqual((self.count('selected'), self.count('drawn')), (at * moved, draw * moved))
                        self.assertEqual(self.count('unknown'), 0)

    def test_menu_closed(self):
        self.open(window=0)
        self.stock(1)

    def test_file_does_not_need_a_menu_window(self):
        self.open('file', window=0)
        self.assertEqual(self.turn(1), 1)

    def test_file_draws_at_once_then_once_a_tick(self):
        self.open('file', rows=12)
        self.turn(1)
        self.assertEqual(self.draws(), (1, FILE_DRAW))
        for n in range(2, 6):           # three more turns, then the tick that draws them together
            for _ in range(3):
                self.turn(1 if n % 2 else -1)
                self.assertEqual(self.count('draws'), n - 1)
            self.tick()
            self.assertEqual(self.draws(), (n, FILE_DRAW))
        self.tick()                     # nothing new: no draw, and the next turn draws at once
        self.assertEqual(self.count('draws'), 5)
        self.turn(1)
        self.assertEqual(self.draws(), (6, FILE_DRAW))

    def test_a_row_waiting_when_something_opens_is_left_to_stock(self):
        for up, level in ((MENU_UP, 0), (ATTR_UP, ATTR_LEVEL), (FILE_UP, 0), (0, FILE_LEVEL)):
            self.open('file')
            self.turn(1)
            self.turn(1)
            self.m.h_set(UP, up)
            self.m.h_set(LEVEL, level)
            self.tick()
            self.assertEqual(self.draws(), (2, FILE_ASK))
            self.tick()
            self.assertEqual(self.count('draws'), 2)

    def test_an_idle_tick_reads_and_draws_nothing(self):
        self.open()
        self.m.h_reset()
        for _ in range(3):
            self.tick()
        self.assertEqual((self.count('draws'), self.count('unknown')), (0, 0))

    def test_menu_draws_every_turn(self):
        for _ in range(3):
            self.open('menu')
            for n in range(1, 4):
                self.turn(1)
                self.assertEqual(self.draws(), (n, 0x4006d784))

    def test_other_encoders_and_no_turn(self):
        for place in PLACES:
            for encoder in (0, 1, 2, 3, 4, 5, 7):
                self.open(place)
                self.stock(1, encoder)
            self.open(place)
            self.stock(0)

    def test_up_belongs_to_something_else(self):
        """A window on top, FUNC held, or another page."""
        for place in PLACES:
            for up in (0, 0x40012345, MENU_PAGE_UP, FILE_PAGE_UP, ATTR_UP):
                self.open(place, up=up)
                self.stock(1)

    def test_level_has_a_use(self):
        for place in PLACES:
            for level in (0x40012345, ATTR_LEVEL, SLICE_LEVEL):
                self.open(place, level=level)
                self.stock(1)

    def test_the_two_places_are_not_mixed(self):
        self.open('menu', level=FILE_LEVEL)
        self.stock(1)
        self.open('file', level=0)
        self.stock(1)

    def test_attr_is_left_alone(self):
        self.open('file', up=ATTR_UP, level=ATTR_LEVEL)
        self.stock(1)

    def test_an_impossible_list_is_left_alone(self):
        for place in PLACES:
            for rows, row in ((0, 0), (6, 6), (6, 0xffffffff), (65, 0), (0xffffffff, 0)):
                self.open(place, rows, row)
                self.stock(1)


if __name__ == '__main__':
    unittest.main()
