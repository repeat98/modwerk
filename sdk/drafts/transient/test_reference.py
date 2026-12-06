#!/usr/bin/env python3
"""Transient's host test: no DSP tools, no firmware. reference.py's constants against the formulas they come
from, and the model's behaviour against the double-precision law: exact passthroughs, the same gain at any
level, no pumping on a steady tone, ATCK on onsets and SUST on tails. verify.py holds engine.asm to the same
model in dsp_host.

    python3 -B test_reference.py
"""
import math
import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402

Q = R.Q
N = 4410 * 5


def hits(amp, n=N, every=4410, decay=0.05, hz=150):
    return [round(amp * (Q - 1) * math.sin(2 * math.pi * hz * i / R.FS) * math.exp(-((i % every) / R.FS) / decay))
            for i in range(n)]


def gain_db(out, x, i):
    return 20 * math.log10(abs(out[i]) / abs(x[i]))


ONSET, TAIL = 4410 * 3 + 300, 4410 * 3 + 3000   # 6.8 ms and 68 ms into the fourth hit


class Constants(unittest.TestCase):
    def test_every_constant_rounds_its_formula(self):
        for name, value in R.FORMULAS.items():
            self.assertLessEqual(abs(R.s24(R.WORDS[name]) - round(value * Q)), 1, name)

    def test_exp2_and_log2_track_the_exact_functions(self):
        for k in range(-750, 0, 7):
            h = k / 1000
            got = R.exp2(R.ld(round(h * Q))) / Q
            self.assertLess(abs(math.log2(got) - 16 * h), 0.01, h)
        for e in range(-16 * 8, 0):
            p = round(2 ** (e / 8) * Q) if e else Q - 1
            want = math.log2(p / Q) / 32
            self.assertLess(abs(R.log2w(R.ld(p)) / Q - want), 0.01 / 32, e)


class Behaviour(unittest.TestCase):
    def test_defaults_and_mix_zero_are_exact_passthroughs(self):
        x = hits(0.7)
        self.assertEqual(R.render(x, x, {0: R.DEFAULTS})[0], x)
        self.assertEqual(R.render(x, x, {0: (127, 0, 127, 127, 0)})[0], x)

    def test_atck_and_sust_act_where_they_should(self):
        x = hits(0.5)
        up = R.render(x, x, {0: (127, 64, 40, 64, 127)})[0]
        self.assertGreater(gain_db(up, x, ONSET), 4)
        self.assertAlmostEqual(gain_db(up, x, TAIL), 0, delta=0.05)
        down = R.render(x, x, {0: (0, 64, 40, 64, 127)})[0]
        self.assertLess(gain_db(down, x, ONSET), -4)
        tail = R.render(x, x, {0: (64, 127, 40, 64, 127)})[0]
        self.assertGreater(gain_db(tail, x, TAIL), 4)
        self.assertAlmostEqual(gain_db(tail, x, ONSET), 0, delta=0.05)

    def test_time_lengthens_the_onset(self):
        x = hits(0.5)
        short = R.render(x, x, {0: (127, 64, 0, 64, 127)})[0]
        long = R.render(x, x, {0: (127, 64, 127, 64, 127)})[0]
        self.assertGreater(gain_db(long, x, ONSET), gain_db(short, x, ONSET) + 3)

    def test_the_same_gain_at_any_level(self):
        knobs = (127, 127, 40, 64, 127)
        ref = None
        for amp in (0.9, 0.05, 0.003):
            x = hits(amp)
            out = R.render(x, x, {0: knobs})[0]
            g = [gain_db(out, x, i) for i in (ONSET, TAIL)]
            ref = ref or g
            for a, b in zip(g, ref):
                self.assertAlmostEqual(a, b, delta=0.25, msg=f"amp {amp}")

    def test_a_steady_tone_is_not_pumped(self):
        for hz in (50, 1000):
            t = [round(0.5 * Q * math.sin(2 * math.pi * hz * i / R.FS)) for i in range(N)]
            out = R.render(t, t, {0: (127, 127, 40, 64, 127)})[0]
            g = [gain_db(out, t, i) for i in range(N // 2, N) if abs(t[i]) > Q * 0.1]
            self.assertLess(max(g) - min(g), 0.1, hz)

    def test_out_trims_by_twelve_db(self):
        x = hits(0.2)
        out = R.render(x, x, {0: (64, 64, 40, 127, 127)})[0]
        self.assertAlmostEqual(gain_db(out, x, TAIL), 12 * 63 / 64 * 20 * math.log10(2) / 6, delta=0.1)

    def test_the_model_follows_the_law(self):
        for knobs in ((127, 0, 40, 64, 127), (0, 127, 100, 40, 90)):
            x = hits(0.4)
            fixed = R.render(x, x, {0: knobs})[0]
            exact = R.float_model([v / Q for v in x], [v / Q for v in x], knobs)[0]
            for i in range(4410, N, 37):
                if abs(x[i]) > Q * 0.01:
                    self.assertLess(abs(gain_db(fixed, x, i) - 20 * math.log10(abs(exact[i] * Q / x[i]))), 0.3,
                                    f"{knobs} at {i}")

    def test_silence_in_silence_out(self):
        z = [0] * 16 * 100
        for knobs in (R.DEFAULTS, R.DEAREST, (0,) * 5, (127,) * 5):
            self.assertFalse(any(R.render(z, z, {0: knobs})[0]))


if __name__ == "__main__":
    unittest.main()
