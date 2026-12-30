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
        words = {R.KD, R.SUST_G2, R.SUST_KH, R.VOL_TOP, R.TK, R.KO, R.M_FLOOR}
        for table in R.MODES.values():
            words |= {w for w in table.values() if w}
        for w in words:
            # a constant with sixteen low zero bits may be a one-word load of its top byte: move #$05,y0
            short = [] if w & 0xffff else [f"move    #${w >> 16:02x},{r}" for r in ("x0", "x1", "y0", "y1")]
            self.assertTrue(any(form in text for form in [f"#>${w:06x}", *short]), f"${w:06x}")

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
        for mode in range(4):
            for row in (knobs(mode), R.DEAREST[:6] + (mode, 0, 127), (0,) * 6 + (mode, 0, 0)):
                l, r, _ = R.render(z, z, {0: row})
                self.assertFalse(any(l + r), (mode, row))

    def test_a_tail_settles_to_exact_silence(self):
        x = tone(220, 0.5, 4410) + [0] * (int(R.FS) * 2)
        for mode in range(4):
            l, r, _ = R.render(x, x, {0: R.DEAREST[:6] + (mode, 0, 127)})
            self.assertFalse(any(l[-int(R.FS) // 2:] + r[-int(R.FS) // 2:]), mode)

    def test_every_mode_distorts_and_more_with_dist(self):
        x = tone(441, 0.06)
        for mode in range(4):
            lo = thd(R.render(x, x, {0: knobs(mode, dist=0)})[0])
            hi = thd(R.render(x, x, {0: knobs(mode, dist=127)})[0])
            self.assertGreater(hi, 0.2, mode)
            self.assertGreater(hi, lo, (mode, lo, hi))

    def test_vol_is_a_fourth_power_taper(self):
        # VOL 127 is (127/64)^4 above VOL 64, about +23.8 dB (a quiet track, so neither clips at full scale).
        x = tone(220, 0.01)
        for mode in range(4):
            lo = rms(R.render(x, x, {0: knobs(mode, dist=64, vol=64)})[0][N // 2:])
            hi = rms(R.render(x, x, {0: knobs(mode, dist=64, vol=127)})[0][N // 2:])
            self.assertAlmostEqual(20 * math.log10(hi / lo), 80 * math.log10(127 / 64), delta=0.5)

    def test_mix_zero_is_nearly_dry(self):
        x = tone(220, 0.25)
        out = R.render(x, x, {0: knobs(0, mix=0)})[0]
        self.assertLessEqual(max(abs(a - b) for a, b in zip(x, out)), 1)

    def test_tone_brightens(self):
        x = [((i * 2654435761) % 4093) * 2000 - 4093000 for i in range(N)]
        for mode in range(4):
            dark = R.render(x, x, {0: knobs(mode, tone=0)})[0][N // 2:]
            bright = R.render(x, x, {0: knobs(mode, tone=127)})[0][N // 2:]
            d = rms([b - a for a, b in zip(dark, dark[1:])]) / rms(dark)
            b = rms([b - a for a, b in zip(bright, bright[1:])]) / rms(bright)
            self.assertGreater(b, d, mode)

    def test_vol_64_follows_the_track(self):
        # 0.2.0: at the defaults the fuzz sits within 3 dB of the dry track from -14 to -6 dBFS in every mode
        # (0.1.0 fell 8 to 22 dB under a loud track), and VOL 64 still meets a quiet one as before
        n = 16 * 1400
        for amp in (0.2, 0.5):
            x = tone(110, amp, n)
            for mode in range(4):
                y = R.render(x, x, {0: knobs(mode)})[0]
                db = 20 * math.log10(rms(y[n // 2:]) / rms(x[n // 2:]))
                self.assertLess(abs(db), 3, (amp, mode, db))

    def test_the_follower_falls_slowly(self):
        # a note's decay inside a phrase keeps its sustain: after the input stops, the follower takes over
        # half a second to fall by half
        m = R.Model()
        x = tone(110, 0.5, 16 * 800)
        for b in range(0, len(x), 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(0)))
        top = m.x[0x43]
        for _ in range(int(R.FS * 0.5 / 16)):
            m.call([(0, 0)] * 16, R.pblock(knobs(0)))
        self.assertGreater(m.x[0x43], top // 2)

    def test_sust_band_limit_narrows_with_dist(self):
        k = [R.s24(R.MODES[0][R.B0]) + R.s24(R.MODES[0][R.B1]) * d for d in (0, 1)]
        self.assertGreater(k[0], k[1])

    def test_sput_0_is_the_fuzz_as_before_and_127_breaks_a_decay_up(self):
        n = 16 * 2700
        x = [round(v * math.exp(-3 * i / n)) for i, v in enumerate(tone(220, 0.4, n))]
        for mode in range(4):
            off = R.render(x, x, {0: knobs(mode, sput=0)})[0]
            on = R.render(x, x, {0: knobs(mode, sput=127)})[0]
            tail = slice(3 * n // 4, n)
            quiet = lambda y: sum(1 for v in y[tail] if abs(v) < R.Q // 1000) / (n // 4)  # noqa: E731
            self.assertLess(quiet(off), 0.05, mode)
            self.assertGreater(quiet(on), 0.5, mode)

    def test_octv_rings_an_octave_up(self):
        # a clean-ish input through OCTV has more energy at twice the frequency than SUST or VINT give it
        x = tone(441, 0.05)
        def ratio(mode):
            y = R.render(x, x, {0: knobs(mode, dist=0, tone=127)})[0][-4400:]
            mag = lambda h: math.hypot(sum(v * math.cos(2 * math.pi * h * i / 100) for i, v in enumerate(y)),  # noqa: E731
                                       sum(v * math.sin(2 * math.pi * h * i / 100) for i, v in enumerate(y)))
            return mag(2) / mag(1)
        self.assertGreater(ratio(3), 2 * max(ratio(0), ratio(1)))

    def test_a_part_saved_with_0_1_0_opens_with_sput_off(self):
        # 0.1.0 left slot 7 to its donor (DARK REV, default 64 there) and slot 8 at the donor's 0: SPUT reads slot 8
        x = tone(220, 0.3)
        old = list(R.DEFAULTS)
        old[7] = 64
        for mode in range(3):
            self.assertEqual(R.render(x, x, {0: knobs(mode)})[0], R.render(x, x, {0: tuple(old[:6]) + (mode, 64, 0)})[0])

    def test_octv_starts_clean_at_a_swap(self):
        m = R.Model()
        x = tone(110, 0.5, 16 * 300)
        for b in range(0, len(x), 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(3)))
        self.assertNotEqual(m.x[0x0c], 0)
        m.x[0x40] = 0
        m.mode()
        self.assertEqual((m.x[0x0c], m.x[0x0d], m.x[0x1c], m.x[0x1d]), (0, 0, 0, 0))


if __name__ == "__main__":
    unittest.main()
