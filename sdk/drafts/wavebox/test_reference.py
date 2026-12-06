# SPDX-License-Identifier: MIT
"""Tests of Wavebox's reference model: tables, pitch, scan, modes, GRAB."""
import math
import unittest

from reference import (Voice, all_tables, grab, pitch_inc, window, evol_step, DEFAULTS, COUNTS, KNOBS, INC_C3,
                       GRIT, SMTH, LOFI, FWD, PING, RAND, PHASE)
from tables import build, WAVES, POINTS, NAMES

TABLES = all_tables()


def k_of(**kw):
    k = list(DEFAULTS)
    for name, v in kw.items():
        k[KNOBS.index(name.upper())] = v
    return k


def period(samples):
    """Samples between upward zero crossings, averaged."""
    ups = [i for i in range(1, len(samples)) if samples[i - 1] < 0 <= samples[i]]
    return (ups[-1] - ups[0]) / (len(ups) - 1)


class Tables(unittest.TestCase):
    def test_shape_and_range(self):
        t = build()
        self.assertEqual(len(t), 8)
        for tab in t:
            self.assertEqual(len(tab), WAVES)
            for w in tab:
                self.assertEqual(len(w), POINTS)
                self.assertTrue(all(-128 <= v <= 127 for v in w))
                self.assertEqual(max(abs(v) for v in w), 127)      # every built-in wave normalised
                self.assertLess(abs(sum(w)), POINTS * 2)           # DC removed

    def test_tables_move(self):
        # the first and last waves of every table differ: each table is a sweep
        for name, tab in zip(NAMES, build()):
            self.assertNotEqual(tab[0], tab[-1], name)

    def test_names_fit(self):
        for n in NAMES:
            self.assertLessEqual(len(n), 4)


class Pitch(unittest.TestCase):
    def test_c3(self):
        self.assertEqual(pitch_inc(64 << 8, 64, 3), INC_C3)

    def test_semitone_and_octave(self):
        up = pitch_inc((64 << 8) + 1280, 64, 3)
        self.assertAlmostEqual(up / INC_C3, 2 ** (1 / 12), places=3)
        self.assertAlmostEqual(pitch_inc(64 << 8, 64, 4) / INC_C3, 2.0, places=3)
        self.assertAlmostEqual(pitch_inc(64 << 8, 64, 0) / INC_C3, 1 / 8, places=3)
        self.assertAlmostEqual(pitch_inc(64 << 8, 128 - 14, 3) / INC_C3, 2 ** (50 / 1200), places=3)

    def test_heard_pitch(self):
        v = Voice(TABLES)
        k = k_of(tabl=0, wave=0)               # HARM wave 0: a sine
        v.trig(k)
        s = v.render(k, 44100)
        self.assertAlmostEqual(44100 / period(s), 130.81, delta=0.3)

    def test_extremes_stay_in_range(self):
        hi = pitch_inc(127 << 8 | 255, 127, 6)
        lo = pitch_inc(0, 0, 0)
        self.assertLess(hi, PHASE)
        self.assertGreater(lo, 0)


class Scan(unittest.TestCase):
    def test_window(self):
        self.assertEqual(window(0, 0), (0, 0))
        self.assertEqual(window(127, 127), (63 << 16, 63 << 16))
        lo, hi = window(64, 127)
        self.assertEqual(hi, 63 << 16)

    def test_evol_zero_holds_wave(self):
        v = Voice(TABLES)
        k = k_of(wave=64, evol=0)
        v.trig(k)
        v.render(k, 20000)
        self.assertEqual(v.pos, window(64, 32)[0])

    def test_fwd_stays_in_window_and_moves(self):
        v = Voice(TABLES)
        k = k_of(wave=20, span=40, evol=100, edir=FWD)
        lo, hi = window(20, 40)
        v.trig(k)
        seen = set()
        for _ in range(200):
            v.render(k, 256)
            self.assertTrue(lo <= v.pos <= hi)
            seen.add(v.pos >> 16)
        self.assertGreater(len(seen), 5)

    def test_ping_turns(self):
        v = Voice(TABLES)
        k = k_of(wave=0, span=20, evol=127, edir=PING)
        v.trig(k)
        dirs = set()
        for _ in range(400):
            v.render(k, 64)
            dirs.add(v.dir)
        self.assertEqual(dirs, {1, -1})

    def test_rand_in_window(self):
        v = Voice(TABLES)
        k = k_of(wave=30, span=30, evol=127, edir=RAND)
        lo, hi = window(30, 30)
        v.trig(k)
        for _ in range(300):
            v.render(k, 64)
            self.assertTrue(lo <= v.pos <= hi and v.pos & 0xffff == 0)

    def test_knob_moves_window_while_evolving(self):
        v = Voice(TABLES)
        k = k_of(wave=0, span=10, evol=80)
        v.trig(k)
        v.render(k, 4000)
        k[2] = 120
        v.render(k, 4000)
        lo, hi = window(120, 10)
        self.assertTrue(lo <= v.pos <= hi)

    def test_faster_note_evolves_faster(self):
        # the step comes once a cycle: an octave up moves twice as far in the same time
        def moved(octv):
            v = Voice(TABLES)
            k = k_of(wave=0, span=127, evol=20, oct=octv)
            v.trig(k)
            v.render(k, 8000)
            return v.pos
        self.assertAlmostEqual(moved(4) / moved(3), 2.0, delta=0.15)

    def test_rtrg(self):
        v = Voice(TABLES)
        k = k_of(evol=100, span=127)
        v.trig(k)
        v.render(k, 3000)
        self.assertNotEqual(v.pos, 0)
        v.trig(k)
        self.assertEqual((v.ph, v.pos), (0, 0))
        k[11] = 0
        v.render(k, 3000)
        p = (v.ph, v.pos)
        v.trig(k)
        self.assertEqual((v.ph, v.pos), p)


class Modes(unittest.TestCase):
    def render(self, mode, n=4410, **kw):
        v = Voice(TABLES)
        k = k_of(mode=mode, **kw)
        v.trig(k)
        return v.render(k, n)

    def test_levels(self):
        for m in (GRIT, SMTH, LOFI):
            s = self.render(m, tabl=1, wave=0)
            self.assertLessEqual(max(abs(x) for x in s), 128 << 15)       # LOFI's six bits floor -127 to -128
            self.assertGreater(max(abs(x) for x in s), 120 << 15)

    def test_grit_is_eight_bit(self):
        s = self.render(GRIT, tabl=6, wave=40)
        self.assertTrue(all(x % (1 << 15) == 0 for x in s))

    def test_lofi_holds_pairs_six_bit(self):
        s = self.render(LOFI, tabl=6, wave=40)
        self.assertTrue(all(s[i] == s[i + 1] for i in range(0, len(s) - 1, 2)))
        self.assertTrue(all(x % (1 << 17) == 0 for x in s))

    def test_smth_smoother_than_grit(self):
        def rough(s):
            return sum(abs(s[i + 1] - 2 * s[i] + s[i - 1]) for i in range(1, len(s) - 1))
        self.assertLess(rough(self.render(SMTH, tabl=1, wave=60)), rough(self.render(GRIT, tabl=1, wave=60)))

    def test_grit_wave_changes_only_at_cycle_start(self):
        v = Voice(TABLES)
        k = k_of(mode=GRIT, evol=127, span=127, tabl=6)
        v.trig(k)
        for _ in range(500):
            before = v.latched
            ph = v.ph
            v.render(k, 1)
            if v.latched != before:
                self.assertLess(v.ph, ph)          # it wrapped

    def test_sub(self):
        s = self.render(GRIT, 44100, sub=127, wave=0)
        dry = self.render(GRIT, 44100, sub=0, wave=0)
        d = [a - b for a, b in zip(s, dry)]
        self.assertEqual(set(abs(x) for x in d), {(1 << 23) // 4})
        flips = sum(1 for i in range(1, len(d)) if (d[i] > 0) != (d[i - 1] > 0))
        self.assertAlmostEqual(flips / 2, 130.81 / 2, delta=2)

    def test_no_clip_at_full_sub(self):
        s = self.render(SMTH, 8000, sub=127, tabl=4, wave=127)
        self.assertLessEqual(max(abs(x) for x in s), (1 << 23) - 1)


class Grab(unittest.TestCase):
    def test_shape(self):
        smp = [int(20000 * math.sin(2 * math.pi * 220 * i / 44100) * (1 - i / 88200)) for i in range(88200)]
        t = grab(smp)
        self.assertEqual(len(t), WAVES)
        self.assertTrue(all(len(w) == POINTS for w in t))

    def test_follows_the_sample(self):
        # a sample that changes from a sine to noise-like buzz: early and late waves differ in brightness
        smp = []
        for i in range(64 * 1024):
            x = math.sin(2 * math.pi * i / 1024)
            if i > 32 * 1024:
                x = 1.0 if (i // 37) % 2 else -1.0
            smp.append(int(16000 * x))
        t = grab(smp)

        def bright(w):
            return sum(abs(w[i] - w[i - 1]) for i in range(1, POINTS))
        self.assertLess(bright(t[5]), bright(t[60]))

    def test_silence_repeats_previous(self):
        smp = [int(16000 * math.sin(2 * math.pi * i / 512)) for i in range(32 * 512)] + [0] * (32 * 512)
        t = grab(smp)
        self.assertEqual(t[40], t[31])

    def test_all_silent(self):
        t = grab([0] * 10000)
        self.assertTrue(all(v == 0 for w in t for v in w))

    def test_short_sample(self):
        t = grab([1000, -1000, 3000])
        self.assertEqual(len(t), WAVES)

    def test_ends_join(self):
        smp = [i * 3 for i in range(64 * 300)]     # a ramp: every slice's ends differ
        for w in grab(smp):
            self.assertLessEqual(abs(w[-1] - w[0]), 8)

    def test_user_table_plays(self):
        smp = [int(16000 * math.sin(2 * math.pi * i / 300)) for i in range(64 * 300)]
        v = Voice(all_tables(grab(smp)))
        k = k_of(tabl=8)
        v.trig(k)
        self.assertGreater(max(v.render(k, 2000)), 100 << 15)


class Controls(unittest.TestCase):
    def test_defaults_in_range(self):
        self.assertEqual(len(KNOBS), 12)
        for d, c in zip(DEFAULTS, COUNTS):
            self.assertLess(d, c)

    def test_labels_fit(self):
        for n in KNOBS:
            self.assertLessEqual(len(n), 4)


if __name__ == "__main__":
    unittest.main()
