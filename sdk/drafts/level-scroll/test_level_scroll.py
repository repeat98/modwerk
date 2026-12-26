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
CC = next((c for c in ('gcc', 'cc', 'clang') if shutil.which(c)), None)
WINDOW, LIST, LAYERS, LAYER, HANDLER = 0x460e5e30, 0x460e5e38, 0x460d165c, 0x400ce0c4, 0x46c7dede + 120
OTHER = 0x400c0000

MODEL = r'''
#include <stdint.h>
static struct { uint32_t at, value; } cell[32];
static unsigned cells;
int unknown, selects, draws;
static uint32_t *find(uint32_t at)
{
    for (unsigned i = 0; i < cells; ++i) if (cell[i].at == at) return &cell[i].value;
    return 0;
}
void h_reset(void) { cells = 0; unknown = selects = draws = 0; }
void h_set(uint32_t at, uint32_t value)
{
    uint32_t *p = find(at);
    if (p) *p = value; else { cell[cells].at = at; cell[cells++].value = value; }
}
uint32_t ls_read(uint32_t at) { uint32_t *p = find(at); if (!p) { ++unknown; return 0; } return *p; }
void ls_select(uint32_t list, int32_t row) { ++selects; if (list != 0x460e5e38u) ++unknown; h_set(list + 8u, (uint32_t)row); }
void ls_draw(void) { ++draws; }
'''


@unittest.skipUnless(CC, 'no host C compiler')
class LevelScroll(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        out = pathlib.Path(cls.tmp.name)
        (out / 'model.c').write_text(MODEL)
        lib = out / 'level_scroll.so'
        subprocess.run([CC, '-std=c99', '-Wall', '-Wextra', '-Werror', '-shared', '-fPIC', '-DLS_HOST',
                        '-o', str(lib), str(HERE / 'level_scroll.c'), str(out / 'model.c')], check=True)
        cls.m = ctypes.CDLL(str(lib))
        cls.m.h_set.argtypes = [ctypes.c_uint32, ctypes.c_uint32]
        cls.m.ls_read.argtypes = [ctypes.c_uint32]
        cls.m.ls_read.restype = ctypes.c_uint32

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def open(self, rows=6, row=0, layers=(OTHER, LAYER), handler=0, window=0x1234):
        self.m.h_reset()
        self.m.h_set(WINDOW, window)
        self.m.h_set(HANDLER, handler)
        self.m.h_set(LIST + 8, row)
        self.m.h_set(LIST + 16, rows)
        self.m.h_set(LAYERS, layers[0] if layers else 0)
        for at, following in zip(layers, (*layers[1:], 0)):
            self.m.h_set(at, following)

    def turn(self, delta, encoder=6):
        return self.m.module_enc(encoder, delta)

    def count(self, name):
        return ctypes.c_int.in_dll(self.m, name).value

    def row(self):
        return self.m.ls_read(LIST + 8)

    def stock(self, *turn):
        """The turn goes on to stock and nothing is touched."""
        self.assertEqual(self.turn(*turn), 0)
        self.assertEqual((self.count('selects'), self.count('draws'), self.count('unknown')), (0, 0, 0))

    def test_every_row_and_turn_lands_and_stops_at_the_ends(self):
        for rows in range(1, 13):
            for row in range(rows):
                for delta in (*range(-14, 0), *range(1, 15), -2**31, 2**31 - 1):
                    self.open(rows, row)
                    self.assertEqual(self.turn(delta), 1)
                    want = min(max(row + delta, 0), rows - 1)
                    self.assertEqual(self.row(), want)
                    moved = int(want != row)
                    self.assertEqual((self.count('selects'), self.count('draws')), (moved, moved))
                    self.assertEqual(self.count('unknown'), 0)

    def test_menu_closed_leaves_level_to_stock(self):
        self.open(window=0)
        self.stock(1)

    def test_other_encoders_and_no_turn(self):
        for encoder in (0, 1, 2, 3, 4, 5, 7):
            self.open()
            self.stock(1, encoder)
        self.open()
        self.stock(0)

    def test_a_layer_on_top_keeps_level(self):
        self.open(layers=(LAYER, OTHER))  # FUNC held, or another window over the menu
        self.stock(1)

    def test_a_live_handler_keeps_level(self):
        self.open(handler=0x40012345)
        self.stock(1)

    def test_menu_layer_not_pushed(self):
        for layers in ((), (OTHER,)):
            self.open(layers=layers)
            self.stock(1)

    def test_a_looping_layer_list_ends(self):
        self.open(layers=(OTHER, LAYER))
        self.m.h_set(LAYER, OTHER)
        self.stock(1)

    def test_an_impossible_list_is_left_alone(self):
        for rows, row in ((0, 0), (6, 6), (6, 0xffffffff), (65, 0), (0xffffffff, 0)):
            self.open(rows, row)
            self.stock(1)


if __name__ == '__main__':
    unittest.main()
