#!/usr/bin/env python3
"""VCA Comp's host test: no DSP tools, no firmware. reference.py's constants against their formulas and engine.asm,
and the model's behaviour: the static curve (threshold, ratio, knee, OUT), the detector's release rate, and the key.
verify.py holds engine.asm to the same model in dsp_host.

    python3 -B test_reference.py
"""
import math
import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402


def knobs(**kw):
    row = list(R.DEFAULTS)
    for name, value in kw.items():
        row[R.KNOBS.index(name.upper())] = value
    return tuple(row)


def tone(hz, amp, n):
    return [round(amp * math.sin(2 * math.pi * hz * i / R.FS) * (R.Q - 1)) for i in range(n)]


def rms_db(xs):
    return 10 * math.log10(max(1e-30, sum((v / R.Q) ** 2 for v in xs) / len(xs)))


class Constants(unittest.TestCase):
    def test_engine_carries_every_word(self):
        text = (HERE / "engine.asm").read_text().lower()
        for name, word in R.WORDS.items():
            self.assertIn(f"#>${word:06x}", text, name)

    def test_polynomials_are_close(self):
        for i in range(101):
            t = i / 100
            log = sum(c * t ** (k + 1) for k, c in enumerate(R._LOG)) * 2
            self.assertLess(abs(log - math.log2(1 + t)), 3e-4)
            exp = 0.5 + sum(c * t ** (k + 1) for k, c in enumerate(R._EXP))
            self.assertLess(abs(exp / (2 ** t / 2) - 1), 2e-4)


class StaticCurve(unittest.TestCase):
    """gain_db: the gain the model settles to for a steady mean square (a full-scale square wave is 0 dB)."""

    def test_below_threshold_is_unity_exactly(self):
        for thrs in (0, 64, 96, 127):
            t = -50 + 50 * thrs / 127
            self.assertEqual(R.gain_db(knobs(thrs=thrs, knee=0), t - 1), 0.0)
            self.assertEqual(R.gain_db(knobs(thrs=thrs), t - 6), 0.0)    # below the soft knee

    def test_ratio(self):
        # THRS 64 is -24.8 dB; 20 dB over, 1 - 1/ratio of it comes off.
        t = -50 + 50 * 64 / 127
        for rati, k in ((0, 0), (64, 0.504), (96, 0.756), (127, 1.0)):
            got = R.gain_db(knobs(thrs=64, rati=rati, knee=0), t + 20)
            self.assertAlmostEqual(got, -20 * k, delta=0.15, msg=f"RATI {rati}")

    def test_soft_knee(self):
        t = -50 + 50 * 64 / 127
        hard = R.gain_db(knobs(thrs=64, rati=127, knee=0), t)
        soft = R.gain_db(knobs(thrs=64, rati=127), t)
        self.assertAlmostEqual(hard, 0, delta=0.05)
        self.assertAlmostEqual(soft, -1.25, delta=0.1)                   # (h)^2 / 4h = h/4 of the 10 dB knee
        self.assertAlmostEqual(R.gain_db(knobs(thrs=64, rati=127), t + 5), -5, delta=0.1)

    def test_out(self):
        self.assertAlmostEqual(R.gain_db(knobs(out=0, thrs=127), -30), -20, delta=0.05)
        self.assertAlmostEqual(R.gain_db(knobs(out=127, thrs=127), -30), 19.69, delta=0.05)


class Dynamics(unittest.TestCase):
    def test_compresses_a_loud_tone(self):
        n = 16 * 600
        x = tone(220, 0.9, n)
        l, r, _ = R.render(x, x, {0: knobs(thrs=40, rati=127)})
        self.assertLess(rms_db(l[-4410:]), rms_db(x[-4410:]) - 15)

    def test_release_rate(self):
        # A loud tone, then a tone 50 dB quieter: the detector falls about 120 dB a second, so the gain
        # recovers 12 dB in 100 ms.
        n = 16 * 1500
        loud, quiet = tone(220, 0.9, n // 2), tone(220, 0.003, n // 2)
        l, _, _ = R.render(loud + quiet, loud + quiet, {0: knobs(thrs=0, rati=127, knee=0)})
        hop = 441

        def gain_at(i):
            return rms_db(l[i:i + hop]) - rms_db(quiet[:hop])
        start = n // 2
        g0, g1 = gain_at(start + 2 * hop), gain_at(start + 2 * hop + 4410)
        self.assertLess(g0, -30)                                    # still held down
        self.assertAlmostEqual((g1 - g0) / 0.1, 120, delta=25)

    def test_key_bus_changes_the_detector(self):
        n = 16 * 300
        pattern = [round(0.9 * R.Q) if (i // 2) % 8 < 4 else -round(0.9 * R.Q) for i in range(32)]
        y = {0x3bdfe: 0x010000, 0x3bdff: 1}
        for i, w in enumerate(pattern):
            y[0x7e00 + 0x40 + i] = w & 0xffffff
        quiet = tone(330, 0.2, n)
        selfed, _, _ = R.render(quiet, quiet, {0: knobs(thrs=100)}, y=y)
        keyed, _, _ = R.render(quiet, quiet, {0: knobs(thrs=100, key=2)}, y=y)
        self.assertEqual(selfed[-500:], quiet[-500:])                    # under the threshold by itself
        self.assertLess(rms_db(keyed[-2000:]), rms_db(quiet[-2000:]) - 4)  # about 5 dB down at 2:1, by T2's key

    def test_silence(self):
        z = [0] * (16 * 100)
        l, r, _ = R.render(z, z, {0: R.DEAREST})
        self.assertFalse(any(l + r))


if __name__ == "__main__":
    unittest.main()
