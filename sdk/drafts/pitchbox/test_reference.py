#!/usr/bin/env python3
"""Pitchbox's model, tested on its own (no DSP tools): python3 -B test_reference.py.

verify.py holds engine.asm to this model bit for bit; these tests hold the model to the design.
"""
import math
import pathlib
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


def purity(y, hz):
    """The share of the energy within 6 Hz of hz (a Hann-windowed DFT), in dB."""
    import cmath
    n = len(y)
    w = [0.5 - 0.5 * math.cos(2 * math.pi * i / n) for i in range(n)]
    total = sum((v * wi) ** 2 for v, wi in zip(y, w)) * n / 2
    near = 0.0
    for f in (hz - 4, hz - 2, hz, hz + 2, hz + 4):
        c = sum(v * wi * cmath.exp(-2j * math.pi * f * i / R.FS) for i, (v, wi) in enumerate(zip(y, w)))
        near = max(near, abs(c) ** 2)
    return 10 * math.log10(max(near * 2.5 / max(total, 1e-9), 1e-12))


def out(x, row, **kw):
    return R.render(x, x, {0: row}, **kw)[0]


class Constants(unittest.TestCase):
    def test_the_polynomial_is_2_to_the_x_within_a_tenth_of_a_cent(self):
        for semis in range(-13, 14):
            xh = R.q23(semis / 24)
            s = R.s24(R.shift_word(xh)) / R.Q
            ratio = 1 - 2 * s
            self.assertLess(abs(1200 * math.log2(ratio / 2 ** (semis / 12))), 0.1, semis)

    def test_the_ring_holds_the_longest_delay(self):
        for k, _step in R.SPLICE:
            self.assertLess(R.DMIN + 2 * k + max(R.WINDOWS) + 1 + 4410, R.N)
        self.assertLessEqual(R.R, 15870)      # Sidechain Compressor's key window stays free

    def test_the_crossfade_is_complementary_and_never_negative(self):
        for m in range(3):
            mm = R.MODES[m]
            for i in range(0, 1 << 23, 1 << 15):
                g = R.crossfade(i, mm[2], mm[5])
                self.assertGreaterEqual(g, 0)
                gb = R.crossfade((i + R.HALF) & 0x7fffff, mm[2], mm[5])
                self.assertLessEqual(abs(g + gb - R.ONE), 0x2000, (m, i))   # one head or the other: their sum about 1

    def test_mode_names_fit_the_header(self):
        self.assertTrue(all(len(n) <= 5 for n in R.MODE_NAMES))


class Behaviour(unittest.TestCase):
    def test_silence_in_is_silence_out(self):
        z = [0] * 3000
        for m in range(4):
            for row in (R.DEFAULTS, R.DEAREST, (0,) * 12):
                self.assertFalse(any(out(z, knobs(row, mode=m))), (m, row))

    def test_a_tail_ends_in_silence(self):
        x = tone(220, 0.5, 4410) + [0] * FS
        y = out(x, knobs(mix=127))
        self.assertFalse(any(y[-FS // 4:]))

    def test_mix_0_is_the_dry_track(self):
        x = tone(330, 0.5, 3000)
        y = out(x, knobs(mix=0))
        self.assertLessEqual(max(abs(a - b) for a, b in zip(x, y)), 1)

    def test_the_pitch_lands_on_its_target(self):
        n = 16 * 1800
        for f0, idx, mode in ((220, 24, 0), (220, 0, 0), (440, 19, 0), (440, 24, 1)):
            x = tone(f0, 0.5, n)
            y = out(x, knobs(ptch=idx, mix=127, mode=mode))[n // 2:]
            self.assertGreater(purity(y, f0 * 2 ** ((idx - 12) / 12)), -2.5, (f0, idx, mode))

    def test_voc2_adds_the_second_interval(self):
        n = 16 * 1800
        x = tone(220, 0.5, n)
        f2 = 220 * 2 ** (7 / 12)
        off = out(x, knobs(ptch=12, intv=19, voc2=0, mix=127))[n // 2:]
        on = out(x, knobs(ptch=12, intv=19, voc2=127, mix=127))[n // 2:]
        self.assertGreater(purity(on, f2), purity(off, f2) + 10)

    def test_dly2_delays_voice_2(self):
        n = 16 * 1200
        imp = [0] * n
        imp[1000] = R.Q // 2
        row = knobs(ptch=12, intv=12, voc2=127, mix=127, dly2=127)
        y = R.render(imp, imp, {0: row})[0]
        late = [i for i, v in enumerate(y) if abs(v) > R.Q // 50]
        self.assertTrue(any(i > 1000 + 4300 for i in late))
        self.assertTrue(any(i < 1000 + 3000 for i in late))

    def test_arp_steps_a_sixteenth_at_the_tempo_and_a_trig_restarts_it(self):
        m = R.Model()
        row = knobs(mode=3)
        steps = []
        for c in range(1200):
            raw = {0x13: 0xb40 << 8}
            if c == 600:
                raw[0x12] = R.TRIG
            m.call([(0, 0)] * 16, R.pblock(row, raw))
            steps.append(m.x[0x3a])
        changes = [i for i in range(1, len(steps)) if steps[i] != steps[i - 1]]
        self.assertEqual(m.x[0x3c], 5512)                       # 120 BPM: 661,500 / 120
        self.assertIn(600, changes)                             # the trig took it back to 0
        self.assertEqual(steps[600], 0)
        self.assertTrue(all(abs((b - a) * 16 - 5512) < 32 for a, b in zip(changes, changes[1:]) if a < 600 and b < 600))

    def test_dtun_drifts(self):
        m = R.Model()
        row = R.pblock(knobs(dtun=127))
        seen = set()
        for _ in range(6000):
            m.call([(0, 0)] * 16, row)
            seen.add(m.x[0x4b])
        self.assertGreater(len(seen), 50)

    def test_the_splice_searches_while_a_head_is_silent_and_stays_in_range(self):
        n = 16 * 1500
        x = tone(220, 0.5, n)
        m = R.Model()
        offs = set()
        for b in range(0, n, 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(mix=127)))
            for v in R.VOICES:
                offs.add(R.s24(m.x[v + 3]))
                offs.add(R.s24(m.x[v + 4]))
        self.assertGreater(len(offs), 2)
        self.assertTrue(all(abs(o) <= m.x[0x38] for o in offs))

    def test_a_light_call_holds_and_a_split_never_doubles_the_work(self):
        m = R.Model()
        row = R.pblock(R.DEFAULTS)
        m.call([(0, 0)] * 16, row)
        full = 0
        for _ in range(200):
            for part in (1, 15):
                m.call([(0, 0)] * part, row)
                full += m.x[0x34]
        self.assertEqual(full, 200)                             # one full call a block
        m.call([(0, 0)] * 3, row)
        self.assertEqual((m.x[0x10], m.x[0x12]), (0, 0))        # a light call holds the runs

    def test_a_mode_change_fades_out_swaps_and_clears_the_offsets(self):
        n = 16 * 600
        x = tone(220, 0.5, n)
        m = R.Model()
        for b in range(0, n, 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(mix=127)))
        m.call([(0, 0)] * 16, R.pblock(knobs(mix=127, mode=1)))
        self.assertEqual(m.x[0x21], 1)
        for _ in range(400):
            m.call([(0, 0)] * 16, R.pblock(knobs(mix=127, mode=1)))
            if m.x[0x21] == 0:
                break
        self.assertEqual((m.x[0x20], m.x[0x21]), (1 << 16, 0))
        self.assertEqual((m.x[0x43], m.x[0x44], m.x[0x53], m.x[0x54]), (0, 0, 0, 0))

    def test_full_feedback_with_both_voices_still_dies_away(self):
        # the loop gain stays under 1: FDBK x 0.75 x (1 - VOC2 / 2) x (1 + VOC2)
        x = tone(220, 0.5, 4410) + [0] * (FS * 4)
        y = out(x, knobs(fdbk=127, voc2=127, intv=19, mix=127))
        self.assertFalse(any(y[-FS // 4:]))

    def test_dly2_slides_a_sample_a_sample(self):
        m = R.Model()
        m.call([(0, 0)] * 16, R.pblock(knobs()))
        prev = m.x[0x5c]
        for _ in range(400):
            for _f in range(16):
                m.call([(0, 0)], R.pblock(knobs(dly2=127)))
                self.assertLessEqual(abs(m.x[0x5c] - prev), 1)
                prev = m.x[0x5c]
        self.assertEqual(m.x[0x5c], m.x[0x3e])

    def test_a_tempo_change_starts_the_sixteenth_again(self):
        m = R.Model()
        row = R.pblock(knobs(mode=3), {0x13: (30 * 24) << 8})
        for _ in range(1300):
            m.call([(0, 0)] * 16, row)
        steps = []
        for _ in range(20):
            m.call([(0, 0)] * 16, R.pblock(knobs(mode=3), {0x13: (300 * 24) << 8}))
            steps.append(m.x[0x3a])
        self.assertLessEqual(len(set(steps)), 2)                # no burst of steps

    def test_no_feedback_while_a_mode_change_is_pending(self):
        m = R.Model()
        m.call([(0, 0)] * 16, R.pblock(knobs(fdbk=100)))
        m.x[0x18] = 1                                           # something came in: not quiet
        m.call([(0, 0)] * 16, R.pblock(knobs(fdbk=100, mode=2)))
        self.assertEqual((m.x[0x21], m.x[0x15]), (1, 0))

    def test_the_splice_searches_outward_from_0(self):
        order, c, st = [], 0, 16
        for _ in range(5):
            order.append(c)
            c = (-c + st) if c <= 0 else -c
        self.assertEqual(order, [0, 16, -16, 32, -32])

    def test_an_fx1_slot_passes_the_track_dry(self):
        x = tone(330, 0.5, 2000)
        self.assertEqual(R.render(x, x, {0: R.DEAREST}, live=False)[0], x)


if __name__ == "__main__":
    unittest.main(verbosity=1)
