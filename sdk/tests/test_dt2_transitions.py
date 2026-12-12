# SPDX-License-Identifier: GPL-3.0-or-later
"""A silent pattern entry stays measurable on a grid set by the repeat."""
from pathlib import Path
import runpy
import tempfile
import unittest
import wave

try:
    import numpy as np
except ImportError:
    np = None


@unittest.skipUnless(np, 'numpy is not installed')
class TransitionTiming(unittest.TestCase):
    def setUp(self):
        module = runpy.run_path(str(Path(__file__).parents[2] / 'scripts/digitakt-ii-transitions.py'))
        self.compare = module['compare']
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.hit = np.random.default_rng(42).integers(-16000, 16001, (6000, 2), dtype=np.int16)
        self.hit[0] = 10000
        self.reference = self.take('good', [340], entry=True)

    def take(self, name, offsets, *, entry=False, hit=None, busy=False, patterns=2):
        hit = self.hit if hit is None else hit
        stride = 192000 * patterns
        audio = np.zeros((stride * (len(offsets) - 1) + 312000, 2), dtype='<i2')
        for index, offset in enumerate(offsets):
            pos = 192000 + index * stride + offset
            if busy:
                audio[pos - 12000:pos - 6000] = hit
            if entry:
                audio[pos:pos + 6000] = hit
            audio[pos + 6000:pos + 12000] = hit
            audio[pos + 96000:pos + 102000] = hit
        path = self.root / (name + '.wav')
        with wave.open(str(path), 'wb') as wav:
            wav.setparams((2, 2, 48000, 0, 'NONE', ''))
            wav.writeframes(audio.tobytes())
        return path

    def test_silent_entries_remain_on_one_grid(self):
        take = self.take('missing', [741, 741], patterns=4)
        with self.assertRaisesRegex(ValueError, 'No stable'):
            list(self.compare(take, 4))
        rows = list(self.compare(take, 4, self.reference))
        self.assertEqual([r[0] for r in rows], [192741, 960741])
        for _, first, second, repeat, delta in rows:
            self.assertEqual(first, 0)
            self.assertEqual(second, repeat)
            self.assertLess(delta, -100)

    def test_intact_entries_keep_their_levels(self):
        take = self.take('both', [150, 150], entry=True)
        self.assertEqual(list(self.compare(take, 2)), list(self.compare(take, 2, self.reference)))

    def test_refuses_a_moving_grid(self):
        with self.assertRaisesRegex(ValueError, 'No stable'):
            list(self.compare(self.take('drift', [451, 484]), 2, self.reference))

    def test_refuses_a_different_repeat(self):
        with self.assertRaisesRegex(ValueError, 'No unique'):
            list(self.compare(self.take('different', [85], hit=self.hit[::-1]), 2, self.reference))

    def test_refuses_an_ambiguous_repeat(self):
        tone = np.full_like(self.hit, 10000)
        reference = self.take('tone', [450], entry=True, hit=tone)
        with self.assertRaisesRegex(ValueError, 'No unique'):
            list(self.compare(self.take('flat', [890], hit=tone), 2, reference))

    def test_refuses_a_quiet_repeat_even_when_it_matches(self):
        take = self.take('quiet', [940], hit=self.hit // 4)
        with self.assertRaisesRegex(ValueError, 'No loud repeat'):
            list(self.compare(take, 2, self.reference))

    def test_requires_a_reference_with_at_least_one_good_entry(self):
        silent = self.take('empty', [135])
        with self.assertRaisesRegex(ValueError, 'No stable'):
            list(self.compare(self.reference, 2, silent))

    def test_refuses_a_stalled_chain(self):
        with self.assertRaisesRegex(ValueError, 'No quiet A01'):
            list(self.compare(self.take('busy', [0], busy=True), 2, self.reference))


if __name__ == '__main__':
    unittest.main()
