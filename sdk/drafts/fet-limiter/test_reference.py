#!/usr/bin/env python3
"""FET Limiter's host test: no DSP tools, no firmware. reference.py's constants against the formulas they come
from, and the model's behaviour: the ratios, the attack and the two-stage release, MIX, silence and no wrap at
full gain. verify.py holds engine.asm to the same model in dsp_host, bit for bit.

    python3 -B test_reference.py
"""
import math
import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402


def tone(hz, db, n):
    amp = 10 ** (db / 20)
    return [round(amp * (R.Q - 1) * math.sin(2 * math.pi * hz * i / R.FS)) for i in range(n)]


def knobs(**kw):
    row = list(R.DEFAULTS)
    for name, value in kw.items():
        row[R.KNOBS.index(name.upper())] = value
    return tuple(row)


def peak_db(xs):
    return 20 * math.log10(max(1, max(abs(v) for v in xs)) / R.Q)


def settled(db, k, hz=1000, n=16 * 600):
    x = tone(hz, db, n)
    out, _, _ = R.render(x, x, {0: k})
    return peak_db(out[-2000:])


class Constants(unittest.TestCase):
    def test_every_constant_rounds_its_formula(self):
        for name, (word, value) in R.FORMULAS.items():
            self.assertLessEqual(abs(R.s24(word) - round(value * R.Q)), 1, name)

    def test_coefficient_cubics_follow_their_times(self):
        for c, tau in ((R.ATK_C, R.atk_tau), (R.REL_C, R.rel_tau)):
            for k in range(128):
                got = R.poly3(k << 16, c) / R.Q
                self.assertLess(abs(got / R.onepole(tau(k)) - 1), 0.06, (k, got))

    def test_log_and_exp_within_a_tenth_of_a_db(self):
        for i in range(1, 400):
            e = 10 ** (-i / 20)                           # 1 dB steps, down to 8 octaves
            if e < 2 ** -8:
                break
            lu = R.log_lu(round(e * R.Q) << 24) / R.Q
            self.assertLess(abs(lu * 16 - math.log2(e)) * 6.0206, 0.1, e)


class Behaviour(unittest.TestCase):
    def test_below_the_threshold_it_is_unity_gain(self):
        for rat in range(4):
            self.assertAlmostEqual(settled(-30, knobs(rat=rat)), -30, delta=0.1)

    def test_each_ratio_near_its_slope(self):
        for rat, ratio in enumerate((4, 8, 12, 20)):
            thr = R.THRESHOLDS_DB[rat]
            lo, hi_ = settled(thr + 4, knobs(rat=rat)), settled(thr + 10, knobs(rat=rat))
            self.assertAlmostEqual(6 / (hi_ - lo), ratio, delta=ratio * 0.15, msg=R.RATIOS[rat])

    def test_all_turns_a_louder_input_down(self):
        self.assertLess(settled(0, knobs(rat=4)), settled(-10, knobs(rat=4)))

    def test_inpt_drives_into_the_threshold_and_out_sets_the_level(self):
        self.assertLess(settled(-24, knobs(inpt=127)), -24 + 23.6 - 3)        # INPT +23.6 dB, limited
        self.assertAlmostEqual(settled(-30, knobs(out=96)), -30 + 12, delta=0.2)

    def test_attack_catches_a_step_and_atk_slows_it(self):
        n = 16 * 100
        x = [0] * 800 + tone(1000, 0, n - 800)
        fast, _, _ = R.render(x, x, {0: knobs(atk=127)})
        slow, _, _ = R.render(x, x, {0: knobs(atk=0)})
        win = slice(800, 800 + 88)                        # the first 2 ms
        self.assertLess(peak_db(fast[win]), peak_db(slow[win]))

    def test_a_short_peak_lets_go_quicker_than_held_limiting(self):
        def recovery(hold):
            n = 16 * 2000
            x = [round(v * 10 ** ((0 if 800 <= i < 800 + hold else -30) / 20) / 10 ** (-30 / 20))
                 for i, v in enumerate(tone(1000, -30, n))]
            out, _, _ = R.render(x, x, {0: knobs(rel=64)})
            after = out[800 + hold + 4410:800 + hold + 4410 + 441]   # 100 ms after the peak ends
            return peak_db(after)
        self.assertGreater(recovery(220), recovery(22050) + 3)

    def test_mix_zero_is_an_exact_passthrough(self):
        x = tone(440, -1, 16 * 200)
        out, _, _ = R.render(x, x, {0: knobs(mix=0, inpt=127)})
        self.assertEqual(out, x)

    def test_no_wrap_at_full_gain(self):
        n = 16 * 100
        x = [0] * 40 + [R.Q - 1] * (n - 40)
        out, _, _ = R.render(x, x, {0: (127, 127, 127, 127, 4, 127)})
        self.assertTrue(all(v >= 0 for v in out))

    def test_silence_stays_silence(self):
        z = [0] * 4096
        for k in (R.DEFAULTS, R.DEAREST, (0,) * 6):
            out_l, out_r, _ = R.render(z, z, {0: k})
            self.assertFalse(any(out_l + out_r))


if __name__ == "__main__":
    unittest.main()
