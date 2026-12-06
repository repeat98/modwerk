#!/usr/bin/env python3
"""Drivebox's model, tested on its own (no DSP tools): python3 -B test_reference.py.

verify.py holds engine.asm to this model bit for bit; these tests hold the model to the design.
"""
import math
import pathlib
import random
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference as R  # noqa: E402

FS = int(R.FS)
NAMES = {k.lower(): i for i, k in enumerate(R.KNOBS)}


def knobs(base=R.DEFAULTS, **kw):
    row = list(base)
    for k, v in kw.items():
        row[NAMES[k]] = v
    return tuple(row)


def tone(hz, amp, n):
    return [round(amp * (R.Q - 1) * math.sin(2 * math.pi * hz * i / R.FS)) for i in range(n)]


def noise(seed, n, amp=0.5):
    rnd = random.Random(seed)
    return [round(amp * (rnd.random() * 2 - 1) * (R.Q - 1)) for _ in range(n)]


def rms(v):
    return math.sqrt(sum(x * x for x in v) / len(v)) / R.Q


def band(v, hz):
    """The level of one frequency in v (a single DFT bin, Hann-windowed)."""
    n = len(v)
    re = sum(x * (0.5 - 0.5 * math.cos(2 * math.pi * i / n)) * math.cos(2 * math.pi * hz * i / R.FS) for i, x in enumerate(v))
    im = sum(x * (0.5 - 0.5 * math.cos(2 * math.pi * i / n)) * math.sin(2 * math.pi * hz * i / R.FS) for i, x in enumerate(v))
    return math.hypot(re, im) / n / R.Q


def out(x, row, mode=None):
    if mode is not None:
        row = knobs(row, mode=mode)
    return R.render(x, x, {0: row})[0]


class Constants(unittest.TestCase):
    def test_coefficients_round_their_formulas(self):
        self.assertEqual(R.KD, R.q23(R.onepole(10)))
        self.assertEqual(R.MODES[0][R.KPH], R.q23(R.onepole(4000)))
        self.assertEqual(R.MODES[3][R.BIAS], R.q23(0.35))
        self.assertEqual(R.KB0, R.q23(R.onepole(12000)))

    def test_knob_sweeps_reach_their_ends_and_stay_near_an_even_sweep(self):
        # exact at both ends (the README's figures), within 40 % of an even sweep in Hz between them
        hz = lambda k: -math.log(1 - k / R.Q) * R.FS / (2 * math.pi)  # noqa: E731
        for p, f0, f1 in ((R.TIGHT_FIT, 20, 900), (R.SPLIT_LO, 200 / 2.2, 3000 / 2.2), (R.SPLIT_HI, 200 * 2.2, 3000 * 2.2)):
            self.assertAlmostEqual(hz(R.sweep_k(0, p)), f0, delta=f0 * 0.01)
            self.assertAlmostEqual(hz(R.sweep_k(0x7fffff, p)), f1, delta=f1 * 0.01)
            for i in range(1, 16):
                t = i / 16
                got = hz(R.sweep_k(round(t * 0x7fffff), p))
                self.assertLess(abs(got / (f0 * (f1 / f0) ** t) - 1), 0.4, (f0, t, got))

    def test_mode_names_fit_the_header(self):
        # the mode select names itself with its value: at most five letters (module:doctor checks it too)
        self.assertTrue(all(len(n) <= 5 for n in R.MODE_NAMES))


class Behaviour(unittest.TestCase):
    def test_silence_in_is_silence_out(self):
        z = [0] * 4000
        for m in range(4):
            for row in (R.DEFAULTS, R.DEAREST, (0,) * 12):
                self.assertFalse(any(out(z, row, m)), (m, row))

    def test_a_bursts_tail_ends_in_silence(self):
        x = noise(1, 4410) + [0] * (FS * 2)
        for m in range(4):
            y = out(x, R.DEAREST, m)
            self.assertFalse(any(y[-FS // 2:]), m)

    def test_mix_0_is_the_dry_track(self):
        x = noise(2, 4000)
        for m in range(4):
            self.assertEqual(out(x, knobs(mix=0), m), x)

    def test_levl_64_is_about_the_dry_level(self):
        # a guitar-level tone at the defaults comes out within about 6 dB of the dry track in every mode
        x = tone(110, 0.4, 8000)
        for m in range(4):
            y = out(x, R.DEFAULTS, m)
            ratio = rms(y[3000:]) / rms(x[3000:])
            self.assertTrue(0.5 < ratio < 2.0, (m, ratio))

    def test_gain_drives_harder(self):
        # more GAIN, more odd harmonics against the fundamental (a quiet input, so low GAIN stays below the clip)
        x = tone(220, 0.005, 8192)
        for m in range(4):
            lo, hi = out(x, knobs(gain=10, levl=64, gate=0), m), out(x, knobs(gain=127, levl=64), m)
            h = lambda y: band(y[4096:], 660) / band(y[4096:], 220)  # noqa: E731
            self.assertGreater(h(hi), h(lo), m)

    def test_tube_makes_even_harmonics(self):
        # TUBE's biased stage adds the 2nd harmonic; CRNCH's symmetric one barely does
        x = tone(220, 0.3, 8192)
        h2 = lambda y: band(y[4096:], 440) / band(y[4096:], 220)  # noqa: E731
        self.assertGreater(h2(out(x, R.DEFAULTS, 3)), 3 * h2(out(x, R.DEFAULTS, 0)))

    def test_the_eq_knobs_shape_their_bands(self):
        x = noise(3, 8192, 0.3)
        for m in range(4):
            for name, hz in (("low", 120), ("high", 4000)):
                dn, up = out(x, knobs(**{name: 16}), m), out(x, knobs(**{name: 127}), m)
                self.assertGreater(band(up[4096:], hz), band(dn[4096:], hz), (m, name))

    def test_tight_cuts_the_lows_before_the_drive(self):
        x = tone(60, 0.002, 8192)   # quiet, so the stages stay linear and the cut shows
        for m in range(4):
            loose, tight = out(x, knobs(tight=0), m), out(x, knobs(tight=127), m)
            self.assertLess(band(tight[4096:], 60), band(loose[4096:], 60), m)

    def test_the_cabinet_rolls_off_the_top(self):
        # a 10 kHz tone comes out well below a 1 kHz one; PRES opens it (quiet, so the stages stay linear)
        lo, hi = tone(1000, 0.0005, 8192), tone(10000, 0.0005, 8192)
        for m in range(4):
            r = rms(out(hi, knobs(gain=0), m)[4096:]) / rms(out(lo, knobs(gain=0), m)[4096:])
            r_open = rms(out(hi, knobs(gain=0, pres=127), m)[4096:]) / rms(out(lo, knobs(gain=0, pres=127), m)[4096:])
            self.assertLess(r, 0.5, m)
            self.assertGreater(r_open, r, m)

    def test_the_clipper_band_narrows_with_gain(self):
        m = R.Model()
        m.call([(0, 0)] * 16, R.pblock(knobs(gain=0)))
        wide = m.x[0x2e]
        m.call([(0, 0)] * 16, R.pblock(knobs(gain=127)))
        self.assertLess(m.x[0x2e], wide)

    def test_the_gate_shuts_on_silence_and_holds_through_a_decay(self):
        m = R.Model()
        row = R.pblock(knobs(gate=100))
        loud = tone(220, 0.5, 16 * 200)
        for b in range(0, len(loud), 16):
            m.call([(v, v) for v in loud[b:b + 16]], row)
        self.assertEqual(m.x[0x2f], R.HOLD)
        # a quiet stretch: the hold runs out, then the gate's run falls to nothing
        for _ in range(R.HOLD // 16 + 300):
            m.call([(0, 0)] * 16, row)
        self.assertEqual(m.x[0x2f], 0)
        self.assertLess(m.x[0x2c], 0x10000)

    def test_gate_0_never_shuts(self):
        m = R.Model()
        for _ in range(400):
            m.call([(0, 0)] * 16, R.pblock(knobs(gate=0)))
        self.assertEqual(m.x[0x2c], 0x7fffff)

    def test_sag_squashes_loud_notes(self):
        m0, m1 = R.Model(), R.Model()
        x = tone(220, 0.8, 16 * 100)
        for b in range(0, len(x), 16):
            f = [(v, v) for v in x[b:b + 16]]
            m0.call(f, R.pblock(knobs(sag=0, mode=3)))
            m1.call(f, R.pblock(knobs(sag=127, mode=3)))
        self.assertLess(m1.x[0x20], m0.x[0x20])

    def test_a_mode_change_fades_out_then_swaps(self):
        m = R.Model()
        x = noise(4, 16)
        m.call([(v, v) for v in x], R.pblock(knobs(mode=0)))
        m.call([(v, v) for v in x], R.pblock(knobs(mode=2)))
        self.assertEqual((m.x[0x36], m.x[0x37]), (0, 1))
        self.assertLess(m.x[0x28] + 16 * m.x[0x29], 64)          # LEVL ramps to nothing over this call
        m.call([(v, v) for v in x], R.pblock(knobs(mode=2)))
        self.assertEqual((m.x[0x36], m.x[0x37]), (2, 0))

    def test_a_mode_change_waits_for_silence_when_a_split_shortens_the_fade(self):
        m = R.Model()
        x = noise(5, 16)
        m.call([(v, v) for v in x], R.pblock(knobs(mode=0)))
        m.call([(v, v) for v in x[:5]], R.pblock(knobs(mode=2)))   # a 5-frame call: LEVL only part way down
        self.assertGreater(m.x[0x28], 0)
        m.call([(v, v) for v in x[:5]], R.pblock(knobs(mode=2)))
        self.assertEqual(m.x[0x36], 0)                               # still fading: no swap yet
        for _ in range(4):
            m.call([(v, v) for v in x], R.pblock(knobs(mode=2)))
        self.assertEqual((m.x[0x36], m.x[0x37]), (2, 0))

    def test_a_mode_change_clears_the_dc_blockers(self):
        m = R.Model()
        x = tone(220, 0.5, 16 * 400)
        for b in range(0, len(x), 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(mode=3, sag=127)))
        self.assertNotEqual(m.x[0x09], 0)
        m.mode(2)
        self.assertEqual((m.x[0x09], m.x[0x0a], m.x[0x19], m.x[0x1a]), (0, 0, 0, 0))

    def test_high_and_pres_never_saturate(self):
        for mode in range(4):
            self.assertLess(R.s24(R.MODES[mode][R.VH]) + R.PRES_H, 0x7fffff, mode)

    def test_the_stages_never_wrap(self):
        # the drive's x512 at full GAIN and a full-scale input stays inside the 56-bit accumulator
        for m in range(4):
            g = max(R.s24(R.MODES[m][R.G0]) + R.s24(R.MODES[m][R.G1]), 0) / R.Q
            self.assertLess(g * 512, 256, m)


if __name__ == "__main__":
    unittest.main(verbosity=1)
