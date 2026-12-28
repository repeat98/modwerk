"""Check the auditioned mix and the fixed offsets used by engine.asm."""

from pathlib import Path
from runpy import run_path
import unittest

voice = run_path(str(Path(__file__).with_name("voice.py")))
wet = voice["wet"]
table = voice["TABLE"]


class TapeEchoTests(unittest.TestCase):
    def test_mix(self):
        for fb in range(128):
            gains = [wet(i, fb) for i in range(128)]
            self.assertEqual(gains[0], 0)
            self.assertEqual(gains, sorted(gains))
            if fb >= 84:
                for i, g in enumerate(gains):
                    self.assertAlmostEqual(g, min(1, i / 64))
            if fb <= 64:
                self.assertAlmostEqual(gains[-1], 10 ** (6 / 20))

    def test_tables(self):
        self.assertEqual(len(table), 1552)
        self.assertTrue(all(0 <= v < 1 << 24 for v in table))
        self.assertEqual(table[919:931], voice["DIVISIONS"])
        self.assertEqual(
            table[770:898], tuple(voice["q"](wet(m, 0) / 2) for m in range(128))
        )
        self.assertEqual(table[898], 0)
        self.assertEqual(table[918], 0x7FFFFF)
        fir = table[931:992]
        self.assertEqual(fir, fir[::-1])
        self.assertLess(abs(sum((v ^ 0x800000) - 0x800000 for v in fir) - 2**23), 12)


if __name__ == "__main__":
    unittest.main()
