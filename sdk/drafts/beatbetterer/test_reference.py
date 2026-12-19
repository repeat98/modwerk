#!/usr/bin/env python3
"""Tool-free checks of Beatbetterer's constants and fixed-point model.

    python3 -m unittest -v test_reference.py

No DSP tools, image or firmware are used here; verify.py is the bit-exact gate.
"""
import math
import unittest

import reference as R


class TestConstants(unittest.TestCase):
    def test_filter_coefficients(self):
        for word, hz, formula in ((R.K1, 250, R.FORMULAS[("k1", R.K1)]),
                                  (R.K2, 2500, R.FORMULAS[("k2", R.K2)])):
            self.assertEqual(word, round(formula * (1 << 23)))
            self.assertAlmostEqual(formula, 1 - math.exp(-2 * math.pi * hz / R.FS), places=12)

    def test_mode_tables_round_the_design(self):
        values = {
            0: ((0.36, 0.22, 0.12), (1.05, 1.00, 0.94), (0.25, 0.25, 0.25), 0.16, 1.00, 0.22),
            1: ((0.10, 0.20, 0.42), (0.95, 1.00, 1.09), (0.25, 0.25, 0.25), 0.20, 1.00, 0.22),
            2: ((0.20, 0.36, 0.14), (1.00, 1.06, 0.96), (0.25, 0.25, 0.25), 0.24, 1.00, 0.20),
            3: ((0.30, 0.10, 0.16), (0.90, 1.02, 1.00), (0.20, 0.20, 0.20), 0.36, 1.00, 0.18),
        }
        layout = ((R.WL, 23), (R.WM, 23), (R.WH, 23),
                  (R.G0L, 22), (R.G0M, 22), (R.G0H, 22),
                  (R.TL, 23), (R.TM, 23), (R.TH, 23),
                  (R.WMASTER, 23), (R.GMASTER, 22), (R.TMASTER, 23))
        for mode, (weights, baselines, targets, wm, gm, tm) in values.items():
            real = (*weights, *baselines, *targets, wm, gm, tm)
            for (off, bits), value in zip(layout, real):
                with self.subTest(mode=mode, offset=hex(off)):
                    self.assertEqual(R.MODES[mode][off] & 0xffffff, round(value * (1 << bits)))
                    self.assertEqual(R.FORMULAS[(mode, off)], value)

    def test_mode_tables_are_distinct_voicings(self):
        self.assertEqual(set(R.MODES), {0, 1, 2, 3})
        tables = [tuple(R.MODES[m][off] for off in (R.WL, R.WM, R.WH, R.G0L, R.G0H, R.WMASTER))
                  for m in range(4)]
        self.assertEqual(len(set(tables)), 4)


class TestArithmetic(unittest.TestCase):
    def test_signed_fractional_product(self):
        self.assertEqual(R.mpy(0x400000, 0x400000) >> 24, 0x200000)
        self.assertEqual(R.mpy(-0x400000, 0x200000) >> 24, -0x100000)
        self.assertEqual(R.lim(R.ld(0x7fffff) + (1 << 23)), 0x7fffff)
        self.assertEqual(R.lim(R.ld(-0x800000) - (1 << 23)), -0x800000)

    def test_word_round_trip(self):
        for word in (0, 1, -1, 0x400000, -0x400000, 0x7fffff, -0x800000):
            self.assertEqual(R.s24(word & 0xffffff), word)


class TestModel(unittest.TestCase):
    def test_am_zero_copies_odd_samples_in_every_mode(self):
        frames = [(1, -1), (-3, 5), (0x7fffff, -0x800000), (17, -17)]
        for mode in range(4):
            with self.subTest(mode=mode):
                words = [0] * 12
                words[6] = mode << 16
                self.assertEqual(R.Model().call(frames, words), frames)

    def test_silence_is_exact(self):
        for mode in range(4):
            words = [0] * 12
            words[0] = 127 << 16
            words[6] = mode << 16
            out = R.Model().call([(0, 0)] * 32, words)
            self.assertTrue(all(l == r == 0 for l, r in out))

    def test_all_modes_differ_and_gains_stay_bounded(self):
        signal = [(R.Q - 1 if i % 2 else -R.Q) for i in range(256)]
        outputs = []
        for mode in range(4):
            words = [0] * 12
            words[0] = 127 << 16
            words[6] = mode << 16
            model = R.Model()
            outputs.append(tuple(model.call([(s, -s) for s in signal], words)))
            for base in (0, 0x20):
                for gain in (8, 9, 0xa, 0xb):
                    self.assertGreaterEqual(model.x[base + gain], R.GMIN)
                    self.assertLessEqual(model.x[base + gain], R.GMAX)
        self.assertEqual(len(set(outputs)), 4)


if __name__ == "__main__":
    unittest.main(verbosity=2)
