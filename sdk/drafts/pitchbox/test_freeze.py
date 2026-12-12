#!/usr/bin/env python3
"""Pitchbox's FDBK 127 freeze on the unit's case, in the model (no DSP tools): python3 -B test_freeze.py.

Its own file because it renders 20 s of audio sample by sample: test_reference.py stays within a host test's time.
"""
import math
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference as R  # noqa: E402
from test_reference import knobs, steps  # noqa: E402


def drums(n, seed=7):
    """A drum loop's shape at 120 BPM: a kick (a falling sine) on 1 and 3, noise bursts on 2 and 4 and short hats on
    the eighths, exact zeros between the hits (the unit's case, step 11 on 46665a4c)."""
    s, x = seed, [0.0] * n
    def noise():
        nonlocal s
        s = (s * 1103515245 + 12345) & 0x7fffffff
        return s / 0x3fffffff - 1
    eighth = int(R.FS * 0.25)
    for k, at in enumerate(range(0, n, eighth)):
        if k % 4 == 0:
            for i in range(min(4000, n - at)):
                x[at + i] += 0.6 * math.exp(-i / 1200) * math.sin(2 * math.pi * (50 + 70 * math.exp(-i / 300)) * i / R.FS)
        if k % 4 == 2:
            for i in range(min(3000, n - at)):
                x[at + i] += 0.3 * math.exp(-i / 800) * noise()
        for i in range(min(600, n - at)):
            x[at + i] += 0.1 * math.exp(-i / 150) * noise()
    return [round(v * (R.Q - 1)) for v in x]


class FreezeHolds(unittest.TestCase):
    """The unit's case (46665a4c, 11 December 2026): a drum loop with gaps on the unit's 8-frame calls, FDBK 127 for 4 s
    at PTCH -12, 0, +3 and +12, MIX 127, the pattern stopping halfway, then FDBK 0. The frozen sound holds (no faster
    than 1 dB a second down, never up), stays sound rather than DC, and lets go smoothly with no burst."""

    def test_a_drum_loop_freezes_and_lets_go(self):
        fs, n = int(R.FS), R.N
        t_in, t_stop, t_out, total = 0.5, 2.5, 4.5, 5.0
        x = drums(int(t_stop * fs)) + [0] * int((total - t_stop) * fs)
        for ptch in (0, 12, 15, 24):
            rows = {0: knobs(mix=127, ptch=ptch), int(t_in * fs) // 8: knobs(fdbk=127, mix=127, ptch=ptch),
                    int(t_out * fs) // 8: knobs(fdbk=0, mix=127, ptch=ptch)}
            y = R.render(x, x, rows, frames=8)[0]

            def loops(a, b):                                    # four loops a window (PTCH -12 plays the held loop
                return [y[i:i + 4 * n] for i in range(int(a * fs), int(b * fs) - 4 * n + 1, n)]   # at half speed)

            def db(seg):
                return 10 * math.log10(max(sum(v * v for v in seg) / len(seg), 1) / R.Q ** 2)
            held = loops(t_in + 0.2, t_out)                    # after the 46 ms crossfade, whole loops
            lv = [db(seg) for seg in held]
            span = (len(held) - 1) * n / R.FS
            self.assertGreater(lv[0], -35, ptch)
            first, last = sum(lv[:3]) / 3, sum(lv[-3:]) / 3
            self.assertLess(max(lv) - lv[0], 1.0, (ptch, lv))  # never grows: within the windows' own ripple
            self.assertLess(last - first, 0.3, (ptch, lv))
            self.assertLess(first - last, 1.0 * span, (ptch, lv))   # at most 1 dB a second down
            for seg in held:                                    # sound, not DC: the mean far under the level
                mean = sum(seg) / len(seg)
                rms = math.sqrt(sum(v * v for v in seg) / len(seg))
                self.assertLess(abs(mean), 0.1 * rms, ptch)
            # letting go: no burst (nothing after FDBK 0 louder than the held sound), no click (no step larger than the
            # held sound's own) and, nothing coming in, exact silence within 0.3 s
            after = y[int(t_out * fs):]
            during = y[int((t_in + 0.2) * fs):int(t_out * fs)]
            self.assertLessEqual(max(abs(v) for v in after), max(abs(v) for v in during), ptch)
            self.assertLessEqual(max(steps(after)), max(steps(during)), ptch)
            self.assertFalse(any(after[int(0.3 * fs):]), ptch)




if __name__ == "__main__":
    unittest.main(verbosity=1)
