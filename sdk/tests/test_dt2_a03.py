# SPDX-License-Identifier: GPL-3.0-or-later
"""An A03 hit can change shape at almost the same level."""
from pathlib import Path
import runpy
import subprocess
import sys
import tempfile
import unittest
import wave

try:
    import numpy as np
except ImportError:
    np = None


@unittest.skipUnless(np, 'numpy is not installed')
class A03Entry(unittest.TestCase):
    def setUp(self):
        self.tool = Path(__file__).parents[2] / 'scripts/digitakt-ii-transitions.py'
        module = runpy.run_path(str(self.tool))
        self.compare = module['compare']
        self.a03 = module['compare_a03']
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.take = Path(temp.name) / 'test.wav'
        self.hit = np.random.default_rng(42).integers(-16000, 16001, (5984, 2), dtype=np.int16)
        self.hit[0] = 10000

    def analyse(self, entries, repeat=None, trim=0):
        audio = np.zeros((768000 * (len(entries) - 1) + 487000 - trim, 2), dtype='<i2')
        for index, entry in enumerate(entries):
            a02 = 192417 + index * 768000
            for offset in (0, 96000):
                audio[a02 + offset:a02 + offset + 5984] = self.hit
            a03 = a02 + 192000
            audio[a03:a03 + 5984] = entry
            start = a03 + 96000
            source = self.hit if repeat is None else repeat
            audio[start:start + 5984] = source[:len(audio[start:start + 5984])]
        with wave.open(str(self.take), 'wb') as wav:
            wav.setparams((2, 2, 48000, 0, 'NONE', ''))
            wav.writeframes(audio.tobytes())
        rows = list(self.compare(self.take, 4))
        self.assertTrue(all(delta == 0 for *_, delta in rows))
        return list(self.a03(self.take, rows))

    def test_equal_level_different_waveform(self):
        good, changed = self.analyse([self.hit, self.hit[::-1]])
        self.assertEqual([good[0], changed[0]], [384417, 1152417])
        self.assertAlmostEqual(good[2], 1)
        self.assertEqual(changed[1], 0)
        self.assertLess(abs(changed[2]), .05)

    def test_level_change_without_a_waveform_change(self):
        _, delta, score = self.analyse([self.hit // 4])[0]
        self.assertAlmostEqual(delta, -12.04, places=2)
        self.assertAlmostEqual(score, 1, places=6)

    def test_keeps_the_stereo_channels_and_the_sample_grid(self):
        inverted, swapped, delayed = self.analyse([-self.hit, self.hit[:, ::-1], np.roll(self.hit, 32, axis=0)])
        self.assertAlmostEqual(inverted[2], -1)
        self.assertLess(abs(swapped[2]), .05)
        self.assertLess(abs(delayed[2]), .05)

    def test_silence_is_reported_without_dividing_by_zero(self):
        _, delta, score = self.analyse([np.zeros_like(self.hit)])[0]
        self.assertLess(delta, -100)
        self.assertIsNone(score)

    def test_requires_an_audible_repeat(self):
        with self.assertRaisesRegex(ValueError, 'quiet A03 repeat'):
            self.analyse([self.hit], self.hit // 32)

    def test_rejects_an_incomplete_last_pair(self):
        with self.assertRaisesRegex(ValueError, 'Incomplete A03'):
            self.analyse([self.hit, self.hit], trim=600)

    def test_command_reports_a_short_pair_before_printing_results(self):
        with self.assertRaisesRegex(ValueError, 'Incomplete A03'):
            self.analyse([self.hit], trim=600)
        result = subprocess.run([sys.executable, '-B', self.tool, self.take, '--patterns', '4', '--check-a03'],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 2)
        self.assertEqual(result.stdout, '')
        self.assertIn('Incomplete A03 pair', result.stderr)
        self.assertNotIn('Traceback', result.stderr)

    def test_requires_the_four_pattern_grid(self):
        result = subprocess.run([sys.executable, '-B', self.tool, self.take, '--check-a03'],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 2)
        self.assertIn('requires --patterns 4', result.stderr)


if __name__ == '__main__':
    unittest.main()
