# SPDX-License-Identifier: GPL-3.0-or-later
"""Host regressions. All inputs are generated here."""
from array import array
import math
import shutil
import tempfile
import unittest

from reference.render import library, render, MODES


@unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
class Elastic(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory()
        cls.engine = library(cls.work.name)

    @classmethod
    def tearDownClass(cls):
        cls.work.cleanup()

    def test_exact_unity_and_partial_block(self):
        audio = array('f', (math.sin(i * .37) for i in range(1994)))
        for mode in MODES:
            out, _ = render(self.engine, audio, 1994, 997, mode=mode)
            self.assertEqual(out, audio * 2)

    def test_off_grid_and_one_sided_attacks(self):
        audio = array('f', [0]) * 192000
        marks = [0, 9472, 24000, 41747, 60000, 84493]
        for k, pos in enumerate(marks):
            audio[2 * pos + k % 2] = 1
        for bpm in (75, 95, 123, 170):
            period = 48000 * 240 / bpm
            frames = round(3 * period)
            out, hits = render(self.engine, audio, frames, period)
            self.assertEqual(hits, len(marks))
            actual = [(i//2, i%2) for i, v in enumerate(out) if v > .5]
            expected = [((k + p/96000) * period, j%2) for k in range(3) for j,p in enumerate(marks)]
            self.assertEqual(len(actual), len(expected))
            for (p, side), (q, channel) in zip(actual, expected):
                self.assertEqual(side, channel)
                self.assertLess(abs(p - q), 32)

    def test_timing_and_pitch_are_independent(self):
        src = array('f')
        for i in range(96000):
            v = .6 * math.sin(2 * math.pi * 220 * i / 48000)
            src.extend((v, -v))
        for tune in (-7, 0, 7):
            for bpm in (95, 155):
                period = 48000 * 240 / bpm
                out, _ = render(self.engine, src, round(period), period, tune, 'flow')
                self.assertEqual(out[::2], array('f', (-v for v in out[1::2])))
                mono = out[::2]
                edges = [i for i in range(1,len(mono)) if mono[i-1] <= 0 < mono[i]]
                f = 48000 * (len(edges)-1)/(edges[-1]-edges[0])
                self.assertAlmostEqual(f, 220 * 2 ** (tune / 12), delta=1)
                self.assertGreater(sum(x*x for x in mono)/len(mono), .13)

    def test_short_regions_and_extremes(self):
        for mode in MODES:
            for n in (1, 2, 31, 32, 513, 1951):
                audio = array('f', [0.25, -0.5]) * n
                for pitch in (-60, 60):
                    out, _ = render(self.engine, audio, 4097, n * 1.24, pitch, mode)
                    self.assertEqual(out, array('f', [.25, -.5]) * 4097)
        with self.assertRaises(ValueError):
            render(self.engine, audio, 32, 0)


if __name__ == '__main__':
    unittest.main()
