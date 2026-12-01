#!/usr/bin/env python3
"""Fuzzbox's host test: no DSP tools, no firmware. reference.py's constants against the formulas they come
from, and the model's behaviour: exact silence, settled tails, every mode distorting, the knobs doing what
their docs say. verify.py holds engine.asm to the same model in dsp_host.

    python3 -B test_reference.py
"""
import math
import pathlib
import re
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402

N = 16 * 200


def tone(hz, amp, n=N):
    return [round(amp * math.sin(2 * math.pi * hz * i / R.FS) * (R.Q - 1)) for i in range(n)]


def knobs(mode, **kw):
    row = list(R.DEFAULTS)
    for name, value in kw.items():
        row[R.KNOBS.index(name.upper())] = value
    row[6] = mode
    return tuple(row)


def rms(xs):
    return math.sqrt(sum(v * v for v in xs) / max(1, len(xs)))


def thd(out, period=100, periods=44):
    """Harmonics 2-10 against the fundamental, over whole periods of a 441 Hz tone (100 samples), so a linear
    filter's gain or phase cannot read as distortion."""
    seg = out[-period * periods:]
    n = len(seg)

    def mag(h):
        re_ = sum(v * math.cos(2 * math.pi * h * i / period) for i, v in enumerate(seg))
        im = sum(v * math.sin(2 * math.pi * h * i / period) for i, v in enumerate(seg))
        return math.hypot(re_, im) / n
    return math.sqrt(sum(mag(h) ** 2 for h in range(2, 11))) / max(1e-9, mag(1))


class Constants(unittest.TestCase):
    def test_every_mode_constant_rounds_its_formula(self):
        for (mode, off), value in R.FORMULAS.items():
            want = round(value * R.Q)
            self.assertLessEqual(abs(R.s24(R.MODES[mode][off]) - want), 1, f"mode {mode} ${off:02x}")

    def test_fixed_constants(self):
        self.assertLessEqual(abs(R.KD - round(R.KD_FORMULA * R.Q)), 1)
        for word, value in R.SUST_FORMULAS.items():
            self.assertLessEqual(abs(word - round(value * R.Q)), 1)

    def test_engine_carries_the_same_hex(self):
        text = (HERE / "engine.asm").read_text().lower()
        words = {R.KD, R.SUST_G2, R.SUST_KH, R.VOL_TOP}
        for table in R.MODES.values():
            words |= {w for w in table.values() if w}
        for w in words:
            self.assertIn(f"#>${w:06x}", text)

    def test_gain_stays_inside_the_accumulator(self):
        # u = lp G 512 with |lp| <= 1 must stay under the 8 guard bits' 256.
        for table in R.MODES.values():
            self.assertLess((table[R.C0] + table[R.C1]) * 512 / R.Q, 256)

    def test_tone_coefficients_stay_in_range(self):
        for table in R.MODES.values():
            for t in (0, 0.5, 1):
                k = (R.s24(table[R.P0]) + R.s24(table[R.P1]) * t + R.s24(table[R.P2]) * t * t) / R.Q
                self.assertTrue(0 < k < 1, k)
            for d in (0, 1):
                k = (R.s24(table[R.B0]) + R.s24(table[R.B1]) * d) / R.Q
                self.assertTrue(0 < k < 1, k)

    def test_labels(self):
        text = (HERE / "engine.asm").read_text()
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", text, re.M)
        self.assertFalse([(a, b) for a in labels for b in labels if a != b and b.startswith(a)])


class Behaviour(unittest.TestCase):
    def test_silence_in_silence_out(self):
        z = [0] * N
        for mode in range(3):
            for row in (knobs(mode), R.DEAREST[:6] + (mode,), (0,) * 6 + (mode,)):
                l, r, _ = R.render(z, z, {0: row})
                self.assertFalse(any(l + r), (mode, row))

    def test_a_tail_settles_to_exact_silence(self):
        x = tone(220, 0.5, 4410) + [0] * (int(R.FS) * 2)
        for mode in range(3):
            l, r, _ = R.render(x, x, {0: R.DEAREST[:6] + (mode,)})
            self.assertFalse(any(l[-int(R.FS) // 2:] + r[-int(R.FS) // 2:]), mode)

    def test_every_mode_distorts_and_more_with_dist(self):
        x = tone(441, 0.06)
        for mode in range(3):
            lo = thd(R.render(x, x, {0: knobs(mode, dist=0)})[0])
            hi = thd(R.render(x, x, {0: knobs(mode, dist=127)})[0])
            self.assertGreater(hi, 0.2, mode)
            self.assertGreater(hi, lo, (mode, lo, hi))

    def test_vol_is_a_fourth_power_taper(self):
        # VOL 64 was matched to the dry level by ear on the author's unit (12 dB under the old square law);
        # VOL 127 is (127/64)^4 above it, about +23.8 dB.
        x = tone(220, 0.25)
        for mode in range(3):
            lo = rms(R.render(x, x, {0: knobs(mode, dist=64, vol=64)})[0][N // 2:])
            hi = rms(R.render(x, x, {0: knobs(mode, dist=64, vol=127)})[0][N // 2:])
            self.assertAlmostEqual(20 * math.log10(hi / lo), 80 * math.log10(127 / 64), delta=0.5)

    def test_mix_zero_is_nearly_dry(self):
        x = tone(220, 0.25)
        out = R.render(x, x, {0: knobs(0, mix=0)})[0]
        self.assertLessEqual(max(abs(a - b) for a, b in zip(x, out)), 1)

    def test_tone_brightens(self):
        x = [((i * 2654435761) % 4093) * 2000 - 4093000 for i in range(N)]
        for mode in range(3):
            dark = R.render(x, x, {0: knobs(mode, tone=0)})[0][N // 2:]
            bright = R.render(x, x, {0: knobs(mode, tone=127)})[0][N // 2:]
            d = rms([b - a for a, b in zip(dark, dark[1:])]) / rms(dark)
            b = rms([b - a for a, b in zip(bright, bright[1:])]) / rms(bright)
            self.assertGreater(b, d, mode)


if __name__ == "__main__":
    unittest.main()
