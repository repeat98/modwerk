#!/usr/bin/env python3
"""Phaser's host test: no DSP tools, no firmware. reference.py's constants against the formulas they come from, and
the model's behaviour: exact silence, MIX 0 exactly dry, STGS/2 notches where the table puts them, FB's resonance,
the FREE and BEAT rates. verify.py holds engine.asm to the same model in dsp_host.

    python3 -B test_reference.py
"""
import cmath
import math
import pathlib
import re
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


def noise(n, amp=0.3, seed=1):
    out, x = [], seed
    for _ in range(n):
        x = (x * 1103515245 + 12345) & 0x7fffffff
        out.append(round(((x >> 8) / (1 << 23) - 0.5) * 2 * amp * (R.Q - 1)))
    return out


def response(row, n=2048, freqs=None):
    """|H| in dB of the effect at fixed knobs (DEP 0 holds the sweep still), from its impulse response."""
    lead = 16 * 64
    x = [0] * lead + [R.Q // 4] + [0] * (n - 1)
    y = R.render(x, x, {0: row})[0][lead:]
    freqs = freqs or [20 * 2 ** (k / 24) for k in range(24 * 10)]
    out = []
    for f in freqs:
        w = 2 * math.pi * f / R.FS
        h = sum(v * cmath.exp(-1j * w * i) for i, v in enumerate(y)) / (R.Q // 4)
        out.append(20 * math.log10(max(abs(h), 1e-9)))
    return freqs, out


def notches(freqs, db, depth=-12):
    """Local minima deeper than `depth` dB."""
    return [freqs[i] for i in range(1, len(db) - 1) if db[i] < db[i - 1] and db[i] <= db[i + 1] and db[i] < depth]


class Constants(unittest.TestCase):
    def test_table_rounds_its_formula_and_rises(self):
        for k, word in enumerate(R.TABLE):
            self.assertLessEqual(abs(R.s24(word) - round(R.coefficient(k / 16) * R.Q)), 1)
        vals = [R.s24(w) for w in R.TABLE]
        self.assertEqual(vals, sorted(vals))
        self.assertTrue(all(-R.Q < v < 0 for v in vals))

    def test_coefficient_puts_minus_90_degrees_where_it_says(self):
        for x in (0, 0.5, 1):
            c = R.coefficient(x)
            f = R.F_LO * 2 ** (R.OCTAVES * x)
            z = cmath.exp(-2j * math.pi * f / R.FS)
            self.assertAlmostEqual(cmath.phase((c + z) / (1 + c * z)), -math.pi / 2, places=6)

    def test_beat_constant(self):
        self.assertLessEqual(abs(R.K_BEAT - round(R.beat_k() * R.Q)), 1)

    def test_engine_carries_the_same_hex(self):
        text = (HERE / "engine.asm").read_text().lower()
        for w in R.TABLE + (R.K_BEAT, R.FB_MAX):
            self.assertIn(f"#>${w:06x}", text)

    def test_labels(self):
        labels = re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", (HERE / "engine.asm").read_text(), re.M)
        self.assertFalse([(a, b) for a in labels for b in labels if a != b and b.startswith(a)])


class Behaviour(unittest.TestCase):
    def test_silence_in_silence_out(self):
        z = [0] * (16 * 200)
        for row in (R.DEFAULTS, R.DEAREST, (0,) * 9, knobs(stgs=2, fb=0)):
            l, r, _ = R.render(z, z, {0: row})
            self.assertFalse(any(l + r), row)

    def test_mix_zero_is_exactly_dry(self):
        x, y = noise(16 * 100, 0.7, 1), noise(16 * 100, 0.7, 2)
        for row in (knobs(mix=0), knobs(mix=0, stgs=3, fb=127, sync=1, spd=127)):
            l, r, _ = R.render(x, y, {0: row})
            self.assertEqual((l, r), (x, y))

    def test_stgs_over_two_notches_at_full_mix(self):
        # DEP 0 holds the sweep at CENT; 4/6/8/12 stages give 2/3/4/6 notches in the audio band
        for stgs, n in enumerate(R.STAGES):
            freqs, db = response(knobs(dep=0, cent=40, stgs=stgs, fb=64))
            found = [f for f in notches(freqs, db) if f < 20000]
            self.assertEqual(len(found), n // 2, (n, [round(f) for f in found]))

    def test_cent_moves_the_notches_up(self):
        lo = notches(*response(knobs(dep=0, cent=20, stgs=0)))
        hi = notches(*response(knobs(dep=0, cent=100, stgs=0)))
        self.assertGreater(hi[0], 2 * lo[0])

    def test_first_notch_of_four_stages_where_the_table_says(self):
        # four stages at -45 degrees each: the notch sits where one stage's phase is -45 degrees
        x = 48 / 128
        c = R.coefficient(x)
        freqs = [100 * 2 ** (k / 96) for k in range(96 * 7)]
        want = min(freqs, key=lambda f: abs(cmath.phase((c + cmath.exp(-2j * math.pi * f / R.FS))
                                                       / (1 + c * cmath.exp(-2j * math.pi * f / R.FS))) + math.pi / 4))
        got = notches(*response(knobs(dep=0, cent=48, stgs=0), freqs=freqs))[0]
        self.assertLess(abs(math.log2(got / want)), 0.05, (got, want))

    def test_feedback_resonates(self):
        flat = response(knobs(dep=0, cent=64, stgs=1, fb=64))[1]
        pos = response(knobs(dep=0, cent=64, stgs=1, fb=127))[1]
        neg = response(knobs(dep=0, cent=64, stgs=1, fb=0))[1]
        self.assertGreater(max(pos), max(flat) + 6)
        self.assertGreater(max(neg), max(flat) + 6)

    def test_free_rate_range(self):
        for spd, hz in ((0, 0.042), (127, 7.8)):
            m = R.Model()
            m.call([(0, 0)], R.pblock(knobs(spd=spd)))
            inc = m.x[0x2a] + m.x[0x2b] / (1 << 24)
            self.assertAlmostEqual(inc * R.FS / (1 << 24), hz, delta=hz * 0.05)

    def test_beat_rate_follows_the_tempo(self):
        for bpm in (60, 120, 133, 175):
            for i, quarters in enumerate((32, 16, 8, 4, 2, 1, 0.5, 0.25)):
                m = R.Model()
                m.call([(0, 0)], R.pblock(knobs(spd=16 * i + 5, sync=1), {0x13: (bpm * 24) << 8}))
                inc = m.x[0x2a] + m.x[0x2b] / (1 << 24)
                want = (1 << 24) * bpm / 60 / quarters / R.FS
                self.assertAlmostEqual(inc / want, 1, delta=1e-4, msg=(bpm, i))

    def test_no_tempo_word_reads_120(self):
        a, b = R.Model(), R.Model()
        a.call([(0, 0)], R.pblock(knobs(sync=1)))
        b.call([(0, 0)], R.pblock(knobs(sync=1), {0x13: (120 * 24) << 8}))
        self.assertEqual(a.x[0x2a:0x2c], b.x[0x2a:0x2c])

    def test_slot_test(self):
        # state blocks $6100 + $100 (3 pos + slot): FX1 first, FX2 second
        self.assertEqual(R.tempo_offset(0x6100), R.FX1_TEMPO)
        self.assertEqual(R.tempo_offset(0x6200), R.FX2_TEMPO)
        self.assertEqual(R.tempo_offset(0x6100 + 0x100 * (3 * 7 + 1)), R.FX2_TEMPO)
        self.assertEqual(R.tempo_offset(0x6100 + 0x100 * (3 * 7)), R.FX1_TEMPO)

    def test_the_sweep_moves(self):
        m = R.Model()
        cs = set()
        for _ in range(int(R.FS * 2 / 16)):
            m.call([(0, 0)] * 16, R.pblock(knobs(spd=127)))
            cs.add(m.x[0x41])
        self.assertGreater(max(cs) - min(cs), R.Q // 4)

    def test_a_stgs_change_starts_clean(self):
        m = R.Model()
        x = noise(16 * 50)
        for b in range(0, len(x), 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(stgs=3)))
        self.assertTrue(any(m.x[0:0x0d]))
        m.call([], R.pblock(knobs(stgs=0)))
        self.assertFalse(any(m.x[0:0x20]))

    def test_loud_input_at_full_feedback_stays_bounded(self):
        x = noise(16 * 600, 1.0)
        l, r, _ = R.render(x, x, {0: R.DEAREST})
        self.assertTrue(all(-R.Q <= v < R.Q for v in l + r))


if __name__ == "__main__":
    unittest.main()
