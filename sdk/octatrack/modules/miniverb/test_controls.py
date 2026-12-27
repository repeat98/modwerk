"""Mini Verb's saved slots and FX2 widgets, without firmware or a DSP host."""
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'octabam' / 'tools'))
from remix.schema import Formatter  # noqa: E402
from manifest import MODULE  # noqa: E402


class MiniVerbControls(unittest.TestCase):
    def test_existing_parts(self):
        self.assertEqual(MODULE.menu.fx2_id, 0x17)
        self.assertEqual([(p.name, p.default, p.count or 128) for p in MODULE.params[:6]], [
            (b'DECAY', 104, 128), (b'DAMP', 70, 128), (b'TONE', 64, 128),
            (b'MOD', 80, 128), (b'RATE', 2, 8), (b'MIX', 40, 128),
        ])

    def test_rate_uses_the_whole_dial(self):
        rate = MODULE.params[4]
        self.assertEqual(rate.formatter, Formatter.WIDE_STEPPED)
        self.assertEqual(rate.labels, ('0.34', '0.67', '1.01', '1.35', '1.68', '2.02', '2.36', '2.69'))

    def test_setup_a_renames_f_without_resetting_it(self):
        self.assertEqual(MODULE.mode_slot, 6)
        mode = MODULE.params[6]
        self.assertEqual((mode.default, mode.count, mode.labels), (0, 2, ('MIX', 'SEND')))
        self.assertTrue(mode.switch_widget)
        self.assertEqual([(v.mode, v.names, v.defaults) for v in MODULE.mode_views],
                         [(0, {5: b'MIX'}, {}), (1, {5: b'SEND'}, {})])


if __name__ == '__main__':
    unittest.main()
