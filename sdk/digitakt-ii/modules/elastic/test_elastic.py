# SPDX-License-Identifier: GPL-3.0-or-later
"""Host regressions. All inputs are generated here."""
from array import array
import math
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from reference.check_tone import measure
from reference.render import library, read, render, write, MODES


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

    def test_beat_joins_do_not_click(self):
        # A soft kick returns to zero before every onset. A jump back into
        # its louder sustain or a hard reset shows up as an isolated step.
        kick = array('f')
        for i in range(6000):
            env = (1 - math.exp(-i / 25)) * math.exp(-i / 1850)
            env *= 1 - math.exp(-(6000 - i) / 60)
            v = .72 * math.sin(math.tau * 63 * i / 48000) * env
            kick.extend((v, -.7 * v))
        for bpm, tune in ((95, 0), (95, -7), (75, 7), (170, 0)):
            with self.subTest(bpm=bpm, tune=tune):
                period = 48000 * 240 / bpm
                out, hits = render(self.engine, kick * 16, round(2 * period), period, tune)
                self.assertEqual(hits, 16)
                for side in range(2):
                    signal = out[side::2]
                    src = kick[side::2]
                    slope = max(abs(a - b) for a, b in zip(src, src[1:]))
                    worst = max(abs(a - b) for a, b in zip(signal, signal[1:]))
                    self.assertLess(worst, 1.5 * slope * 2 ** (tune / 12))
                    self.assertGreater(max(map(abs, signal)), .95 * max(map(abs, src)))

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

    def test_tone_at_the_native_step_duration(self):
        src = array('f', (math.sin(math.tau * (i // 2) / 48) for i in range(96000)))
        out, _ = render(self.engine, src, 48000, 7058 * 16, mode='flow')
        freq, residual = measure(out[-49600::2], 1000)
        self.assertAlmostEqual(freq, 1000, delta=1)
        self.assertLess(residual, .05)
        # Regression sensitivity to the unaligned player's 987.5 Hz result.
        wrong = [math.sin(math.tau * 987.5 * i / 48000) for i in range(24800)]
        self.assertGreater(measure(wrong, 1000)[1], .95)
        with self.assertRaises(ValueError):
            measure([0.] * 128, 1000)

    def test_sinc_retains_brightness_and_rejects_aliases(self):
        src = array('f')
        for i in range(9600):
            v = .6 * math.sin(math.tau * 18000 * i / 48000)
            src.extend((v, -v))
        # Match transport to pitch to measure the interpolation in isolation.
        down, _ = render(self.engine, src, 19200, 19200, -12, 'grain', sinc=True)
        error = [x - .6 * math.sin(math.tau * 9000 * i / 48000)
                 for i, x in enumerate(down[::2])]
        self.assertLess(max(map(abs, error)), .001)
        self.assertEqual(down[::2], array('f', (-v for v in down[1::2])))
        # At double rate a source above 12 kHz would fold back into the mix.
        up, _ = render(self.engine, src, 4800, 4800, 12, 'grain', sinc=True)
        self.assertLess(max(map(abs, up)), .001)

    def test_sinc_keeps_the_next_hit_out_of_the_tail(self):
        src = array('f', [0., 0.]) * 12000
        src[2 * 6000] = 1
        out, hits = render(self.engine, src, 16000, 16000, -7, sensitivity=.8, sinc=True)
        self.assertEqual(hits, 2)
        self.assertFalse(any(out[:2 * 8000]))
        self.assertAlmostEqual(out[2 * 8000], 1)
        self.assertFalse(any(out[1::2]))
        for mode in MODES:
            short, _ = render(self.engine, array('f', [.25, -.5]), 2049, 1.5, -7,
                              mode, sinc=True)
            self.assertLess(max(abs(v - .25) for v in short[::2]), 1e-6)
            self.assertLess(max(abs(v + .5) for v in short[1::2]), 1e-6)

    def test_freeze_holds_the_initial_region(self):
        src = array('f', [.5, -.5]) * 4096 + array('f', [0., 0.]) * 4096
        out, _ = render(self.engine, src, 24000, math.inf, mode='flow')
        self.assertEqual(out, array('f', [.5, -.5]) * 24000)

    def test_reverse_region_double_rate_and_output_safety(self):
        root = Path(self.work.name)
        src, dest = root / 'in.wav', root / 'out.wav'
        audio = array('f', [0., 0.]) * 96000
        audio[48000:48004] = array('f', [.5, -.25, -.5, .25])
        write(src, audio)
        cmd = [sys.executable, '-B', str(Path(__file__).parent / 'reference/render.py'),
               str(src), str(dest), '--start', '.25', '--length', '.5', '--bpm', '120',
               '--bars', '1', '--rate', '-2']
        subprocess.run(cmd, check=True, capture_output=True)
        expected = array('f', [0., 0.]) * 47998 + array('f', [-.5, .25, .5, -.25])
        self.assertEqual(read(dest), expected * 2)
        rejected = subprocess.run(cmd, capture_output=True)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn(b'unused output path', rejected.stderr)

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
