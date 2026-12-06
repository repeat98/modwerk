"""Vocoder's table, checked without the DSP tools: python3 -B test_tables.py."""
import cmath
import math
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import tables as T  # noqa: E402


def s24(w):
    return w - (1 << 24) if w >= 1 << 23 else w


class Table(unittest.TestCase):
    def test_layout(self):
        self.assertEqual(len(T.TABLE), T.REL + 128)
        self.assertTrue(all(0 <= w < 1 << 24 for w in T.TABLE))

    def test_bands_peak_at_0_db_as_stored(self):
        for p in range(T.POSITIONS):
            g, c1h, c2 = (s24(T.TABLE[3 * p + i]) / (1 << 23) for i in range(3))
            z = cmath.exp(1j * 2 * math.pi * T.centre(p) / T.FS)
            gain = abs(g * (1 - z ** -2) / (1 - 2 * c1h / z - c2 / z ** 2))
            self.assertAlmostEqual(gain, 1, delta=0.01, msg=f"position {p}")
            self.assertLess(-c2, 1, msg=f"position {p} is unstable")

    def test_analysis_bands_span_200_hz_to_6k4(self):
        self.assertAlmostEqual(T.centre(3), 200, places=6)
        self.assertAlmostEqual(T.centre(21), 6400, places=6)
        self.assertLess(T.centre(T.POSITIONS - 1), T.FS / 2)

    def test_semitones(self):
        for n in range(T.SEMIS):
            self.assertAlmostEqual(T.TABLE[T.INC + n] / (1 << 23), 2 * T.note_hz(n) / T.FS, delta=1e-6)

    def test_followers_slow_down_as_the_knob_rises(self):
        for base in (T.ATK, T.REL):
            row = T.TABLE[base:base + 128]
            self.assertTrue(all(a > b > 0 for a, b in zip(row, row[1:])))


if __name__ == "__main__":
    unittest.main()
