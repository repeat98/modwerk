#!/usr/bin/env python3
"""Pitchbox's FDBK 127 freeze held through exact digital silence (the unit after STOP), in the model: python3 -B
test_freeze_silence.py. Its own file for a host test's time, as test_freeze.py.
"""
import math
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference as R  # noqa: E402
from test_freeze import drums  # noqa: E402
from test_reference import knobs  # noqa: E402


class FreezeThroughSilence(unittest.TestCase):

    def test_the_freeze_holds_through_exact_silence_at_every_pitch(self):
        # the unit after STOP: the input is exact digital zero. Frozen while the loop plays, then 4 s of zeros on the
        # unit's 8-frame calls: the held sound keeps sounding at PTCH -12, -7, 0, +3, +7 and +12, and the quiet rule (a
        # silent input and a faint wet) never fires while frozen, even in a held loop's silent stretches
        fs, n = int(R.FS), R.N
        t_in, t_zero, total = 0.55, 0.75, 4.8           # frozen on the snare at 0.5 s
        x = drums(int(t_zero * fs)) + [0] * int((total - t_zero) * fs)
        for ptch in (0, 5, 12, 15, 19, 24):
            rows = {0: knobs(mix=127, ptch=ptch), int(t_in * fs) // 8: knobs(fdbk=127, mix=127, ptch=ptch)}
            m = R.Model()
            out_, quiet = [], []
            for blk in range(len(x) // 8):
                if blk in rows:
                    row = R.pblock(rows[blk])
                out_ += [l for l, _r in m.call([(v, v) for v in x[8 * blk:8 * blk + 8]], row, ends=False)]
                if blk * 8 > (t_in + 0.1) * fs:
                    quiet.append(m.x[0x26])
            y = [R.s24(v) for v in out_]
            self.assertFalse(any(quiet), ptch)                  # never quiet while frozen
            self.assertEqual(m.x[0x12], R.HALF, ptch)
            held = [y[i:i + 4 * n] for i in range(int((t_zero + 0.05) * fs), len(y) - 4 * n + 1, n)]
            lv = [10 * math.log10(max(sum(v * v for v in seg) / len(seg), 1) / R.Q ** 2) for seg in held]
            span = (len(held) - 1) * n / R.FS
            self.assertGreater(span, 3.0, ptch)                 # about 4 s of zeros measured
            self.assertGreater(min(lv), -40, (ptch, lv))
            self.assertLess(max(lv) - lv[0], 1.0, (ptch, lv))
            self.assertLess(sum(lv[-3:]) / 3 - sum(lv[:3]) / 3, 0.3, (ptch, lv))
            self.assertLess(sum(lv[:3]) / 3 - sum(lv[-3:]) / 3, 1.0 * span, (ptch, lv))
            for seg in held:
                mean = sum(seg) / len(seg)
                self.assertLess(abs(mean), 0.1 * math.sqrt(sum(v * v for v in seg) / len(seg)), ptch)



if __name__ == "__main__":
    unittest.main(verbosity=1)
