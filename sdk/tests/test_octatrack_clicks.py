# SPDX-License-Identifier: GPL-3.0-or-later
"""scripts/octatrack-clicks.py refuses a take it cannot judge: short, not the length asked for, all zeros, or a channel with no sound."""
import importlib.util, unittest
from pathlib import Path

try:
    import numpy as np
except ImportError:
    np = None


@unittest.skipUnless(np, 'numpy is not installed')
class IncompleteTake(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('clicks', Path(__file__).parents[2] / 'scripts/octatrack-clicks.py')
        cls.clicks = importlib.util.module_from_spec(spec); spec.loader.exec_module(cls.clicks)

    def take(self, seconds, value=0.1):
        return np.full((int(44100 * seconds), 4), value)

    def test_judges_a_whole_take(self):
        self.assertIsNone(self.clicks.incomplete(self.take(3), 44100, 3))
        self.assertIsNone(self.clicks.incomplete(self.take(2.95), 44100, 3))  # within 0.1 s
        self.assertIsNone(self.clicks.incomplete(self.take(1.5), 44100))

    def test_refuses_a_short_or_cut_take(self):
        self.assertIn('incomplete USB capture', self.clicks.incomplete(self.take(0.5), 44100))
        self.assertIn('incomplete USB capture', self.clicks.incomplete(self.take(14.7), 44100, 15))  # 2 % short
        self.assertIsNone(self.clicks.incomplete(self.take(14.9), 44100, 15))

    def test_names_the_microphone_permission_for_zeros(self):
        self.assertIn('microphone access', self.clicks.incomplete(self.take(3, 0.0), 44100, 3))

    def test_refuses_a_channel_with_no_sound(self):
        take = self.take(3)
        take[:, 2:] = 0.00001  # CUE: a track with no sample, under an effect
        self.assertIsNone(self.clicks.silent(take, [0, 1]))
        self.assertIn('channel 2,3 holds no sound', self.clicks.silent(take, [2, 3]))


if __name__ == '__main__':
    unittest.main()
