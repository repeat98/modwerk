#!/usr/bin/env python3
"""Ladder Filter's host test: no DSP tools, no firmware. reference.py's constants against the formulas they come
from, and the model's behaviour: the passthrough, each MODE's slope, resonance, the envelope, the LFO at the
tempo, MIX, silence and the rest. verify.py holds engine.asm to the same model in dsp_host, bit for bit.

    python3 -B test_reference.py
"""
import math
import pathlib
import random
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


def rms_db(xs):
    return 10 * math.log10(max(1e-12, sum(v * v for v in xs) / len(xs))) - 20 * math.log10(R.Q)


def gain(hz, k, n=16 * 500):
    x = tone(hz, -12, n)
    out, _, _ = R.render(x, x, {0: k})
    return rms_db(out[-4000:]) - rms_db(x[-4000:])


class Constants(unittest.TestCase):
    def test_every_constant_rounds_its_formula(self):
        for name, (word, value) in R.FORMULAS.items():
            self.assertLessEqual(abs(R.s24(word) - round(value * R.Q)), 1, name)

    def test_exp2_within_a_third_of_a_percent(self):
        for i in range(0, 1 << 23, 1 << 15):
            got = R.exp2h(i) / R.Q
            self.assertLess(abs(got / (2 ** (i / R.Q) / 2) - 1), 0.003)

    def test_lfo_period_follows_the_tempo(self):
        # one cycle of the 1BAR LFO at 120 BPM is two seconds: 2^48 phase units
        inc = R.mpy(R.mpy(2880, 16) & 0xffffff, R.K[4])
        self.assertAlmostEqual((1 << 48) / inc * 16 / R.FS, 2.0, places=3)


class Behaviour(unittest.TestCase):
    def test_defaults_are_an_exact_passthrough(self):
        x = tone(440, -1, 16 * 200)
        out, _, _ = R.render(x, x, {0: R.DEFAULTS})
        self.assertEqual(out, x)

    def test_mix_zero_is_an_exact_passthrough(self):
        x = tone(440, -1, 16 * 200)
        out, _, _ = R.render(x, x, {0: knobs(freq=30, res=127, driv=127, mix=0)})
        self.assertEqual(out, x)

    def test_low_passes_pass_the_lows_and_cut_the_highs(self):
        for mode, slope in ((0, 24), (1, 12)):
            k = knobs(freq=64, mode=mode)
            self.assertGreater(gain(100, k), -1.0, R.MODES[mode])
            lo, hi_ = gain(4000, k), gain(8000, k)
            self.assertAlmostEqual(lo - hi_, slope, delta=slope * 0.3, msg=R.MODES[mode])

    def test_band_and_high_pass(self):
        bp, hp = knobs(freq=64, mode=2), knobs(freq=64, mode=3)
        self.assertLess(gain(60, bp), -12)
        self.assertLess(gain(8000, bp), -12)
        self.assertLess(gain(60, hp), -30)
        self.assertGreater(gain(8000, hp), -0.5)

    def test_resonance_peaks_at_the_cutoff(self):
        flat, peak = knobs(freq=64, res=0, mode=1), knobs(freq=64, res=100, mode=1)
        fc = 20 * 2 ** (64 / 128 * 16 * R.FORMULAS["CF"][1])
        self.assertGreater(gain(fc, peak) - gain(fc, flat), 9)

    def test_ladder_resonance_is_bounded(self):
        rnd = random.Random(1)
        x = [round(R.Q * (rnd.random() * 2 - 1)) for _ in range(16 * 400)]
        out, _, _ = R.render(x, x, {0: knobs(freq=80, res=127, driv=127)})
        self.assertTrue(all(-R.Q <= v < R.Q for v in out))

    def test_envelope_opens_the_filter(self):
        k0, k1 = knobs(freq=40, env=64, res=1), knobs(freq=40, env=127, res=1)
        self.assertGreater(gain(3000, k1) - gain(3000, k0), 20)

    def test_lfo_moves_the_cutoff(self):
        n = 16 * 4000
        x = tone(2000, -12, n)
        out, _, _ = R.render(x, x, {0: knobs(freq=64, lfo=127, rate=0, res=1)}, tempo=120)
        win = [rms_db(out[i:i + 441]) for i in range(8820, n - 441, 441)]
        self.assertGreater(max(win) - min(win), 10)

    def test_silence_stays_silence_and_the_tail_rests(self):
        z = [0] * 4096
        for k in (R.DEFAULTS, R.DEAREST, (0,) * len(R.KNOBS)):
            out_l, out_r, _ = R.render(z, z, {0: k})
            self.assertFalse(any(out_l + out_r))
        rnd = random.Random(2)
        x = [round(0.5 * R.Q * (rnd.random() * 2 - 1)) if i < 4410 else 0 for i in range(44100 * 2)]
        for mode in range(4):
            out, _, _ = R.render(x, x, {0: knobs(freq=64, res=127, driv=127, mode=mode)})
            self.assertFalse(any(out[-22050:]), R.MODES[mode])


if __name__ == "__main__":
    unittest.main()
