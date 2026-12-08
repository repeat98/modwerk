#!/usr/bin/env python3
"""Retimer's host test: no firmware, no unit, no emulator. The cycle scheduler in retimer_model.py
against what the plan promises: neutral settings restart nothing, TIME sets the length whatever the
pitch, AMT 0 plays as FLEX, ZERO splices on zero crossings with a bounded scan, and the work stays
once a cycle. TUNE's cycle follows the pitch, with an exact mean.

    python3 -B test_retimer.py
"""
import math
import pathlib
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import retimer_model as R  # noqa: E402

FS = R.SAMPLE_RATE
# An odd length, so no point falls on a whole number of 16-sample calls (docs/module-guides/playback.md).
SINE = [round(12000 * math.sin(2 * math.pi * 110.3 * n / FS)) for n in range(FS * 4 + 37)]


class Ranges(unittest.TestCase):
    def test_time_ends(self):
        self.assertEqual(R.length_factor(0), 1.0)
        self.assertAlmostEqual(R.length_factor(32), 2.0)
        self.assertAlmostEqual(R.length_factor(-32), 0.5)
        self.assertAlmostEqual(R.length_factor(-64), 0.25)
        self.assertRaises(ValueError, R.length_factor, 64)

    def test_cycle_ends(self):
        self.assertEqual(R.cycle_samples(0), 44)
        self.assertAlmostEqual(R.cycle_samples(127) / FS * 1000, 245, delta=1)
        self.assertEqual(R.cycle_samples(0, R.ALGO_ZERO), R.ZERO_MIN_CYCLE)
        self.assertAlmostEqual(R.cycle_samples(78) / FS * 1000, 29.4, delta=0.2)  # the default

    def test_modes(self):
        self.assertEqual(R.ALGO_NAMES, ("HARD", "ZERO", "TUNE", "NORM", "BEAT"))


class Scheduler(unittest.TestCase):
    def test_neutral_is_plain_flex(self):
        voice = R.play(SINE, FS, time=0, ptch_semitones=0)
        self.assertEqual(voice.restarts, [])

    def test_amt_zero_is_plain_flex_at_any_time_and_pitch(self):
        for ptch, time in ((12, 0), (-7, 32), (5, -40)):
            voice = R.play(SINE, FS // 2, ptch_semitones=ptch, time=time, amt=0)
            self.assertEqual(voice.restarts, [], (ptch, time))

    def test_time_sets_length_whatever_the_pitch(self):
        n = FS  # one second of output
        for ptch in (-12, -5, 0, 7, 12):
            for time in (-32, 0, 32):
                voice = R.play(SINE, n, ptch_semitones=ptch, time=time, cycl=78)
                want = n / R.length_factor(time)
                cycle = R.cycle_samples(78)
                # The reader is at most one cycle's reading away from the place.
                self.assertLess(abs(voice.reader - want), cycle * 2 ** (ptch / 12) + R.TOLERANCE + 1, (ptch, time))

    def test_transpose_restarts_once_a_cycle(self):
        n = FS
        voice = R.play(SINE, n, ptch_semitones=12, time=0, cycl=78)
        cycles = n // R.cycle_samples(78)
        self.assertGreaterEqual(len(voice.restarts), cycles - 1)
        self.assertLessEqual(len(voice.restarts), cycles)

    def test_restarts_only_at_cycle_ends(self):
        # The shortest cycle with 16-sample calls: at most one restart every ceil(44/16) calls.
        voice = R.play(SINE, FS // 4, ptch_semitones=7, time=20, cycl=0)
        self.assertLessEqual(len(voice.restarts), (FS // 4) // 48 + 1)

    def test_stock_grains_restart_nothing(self):
        for algo in (R.ALGO_NORM, R.ALGO_BEAT):
            voice = R.play(SINE, FS // 2, ptch_semitones=12, time=32, algo=algo)
            self.assertEqual(voice.restarts, [])

    def test_unlooped_note_ends(self):
        short = SINE[:4001]
        voice = R.play(short, FS, time=-64)  # four times as fast: the place runs off the end
        self.assertLess(voice.place, len(short) + R.cycle_samples(78))

    def test_looped_note_wraps(self):
        short = SINE[:4001]
        voice = R.play(short, FS, time=-32, loop=True)
        self.assertTrue(all(0 <= r < len(short) for r in voice.restarts))


class Tune(unittest.TestCase):
    def test_tune_cycle_follows_pitch_with_exact_mean(self):
        n = FS * 2
        for ptch in (0, 7, 12):
            voice = R.play(SINE, n, ptch_semitones=ptch, time=16, cycl=78, algo=R.ALGO_TUNE)
            want = R.cycle_samples(78) / 2 ** (ptch / 12)
            self.assertLessEqual(len(voice.restarts), n / want + 1, ptch)
            self.assertGreaterEqual(len(voice.restarts), n / want - 2, ptch)

    def test_tune_keeps_the_length(self):
        n = FS
        voice = R.play(SINE, n, ptch_semitones=12, time=0, algo=R.ALGO_TUNE)
        self.assertLess(abs(voice.place - n), 1)


class Zero(unittest.TestCase):
    def test_zero_lands_on_rising_crossings(self):
        # 1.5 kHz: a period of 29 frames, so a rising crossing always lies within the 32-frame window.
        tone = [round(12000 * math.sin(2 * math.pi * 1500.7 * n / FS)) for n in range(FS * 2 + 37)]
        voice = R.play(tone, FS, ptch_semitones=12, algo=R.ALGO_ZERO, cycl=78)
        self.assertTrue(voice.restarts)
        for frame in voice.restarts:
            self.assertLess(tone[frame - 1], 0)
            self.assertGreaterEqual(tone[frame], 0)

    def test_zero_scan_is_bounded(self):
        voice = R.play(SINE, FS, ptch_semitones=12, algo=R.ALGO_ZERO, cycl=0)
        self.assertLessEqual(voice.scan_reads, len(voice.restarts) * (2 * R.ZERO_WINDOW + 1))
        # Work a cycle, spread over the cycle's output samples: under one read a sample.
        self.assertLess(voice.scan_reads / FS, 1.0)

    def test_zero_without_crossing_keeps_the_place(self):
        dc = [1000] * 20000
        voice = R.play(dc, FS // 4, ptch_semitones=12, algo=R.ALGO_ZERO)
        cycle = R.cycle_samples(78, R.ALGO_ZERO)
        speed = R.place_speed(2.0, 0, 127)
        for i, frame in enumerate(voice.restarts, start=1):
            self.assertLessEqual(abs(frame - i * cycle * speed), 16 + 1)

    def test_zero_does_not_drift(self):
        n = FS * 2
        voice = R.play(SINE, n, ptch_semitones=-7, time=16, algo=R.ALGO_ZERO)
        self.assertLess(abs(voice.place - n / R.length_factor(16)), 1)


if __name__ == "__main__":
    unittest.main()
