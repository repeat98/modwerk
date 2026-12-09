#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Firmware-free tests of the authored velocity arithmetic (not hardware evidence)."""
import ctypes
from fractions import Fraction
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent


def expected(destination, velocity, offset):
    if not 1 <= velocity <= 127 or destination not in (41, 42):
        return velocity
    excursion = Fraction(max(-16384, min(16384, offset)), 256)
    value = velocity * (1 + excursion / 64) if destination == 41 else 64 + excursion
    rounded = (2 * value.numerator + value.denominator) // (2 * value.denominator)
    return max(1, min(127, rounded))


@unittest.skipUnless(shutil.which('cc'), 'A host C compiler is required')
class Velocity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory(prefix='modwerk-mvl-test-')
        cls.addClassCleanup(cls.temp.cleanup)
        library = Path(cls.temp.name) / 'velocity.so'
        subprocess.run(['cc', '-shared', '-fPIC', '-std=c99', '-Wall', '-Wextra',
                        '-Werror', '-O2', str(ROOT / 'src/velocity.c'), '-o', str(library)],
                       check=True, capture_output=True)
        cls.library = ctypes.CDLL(str(library))
        cls.apply = cls.library.mvl_velocity
        cls.apply.argtypes = [ctypes.c_int32] * 3
        cls.apply.restype = ctypes.c_int32

    def test_bypass_and_note_off_are_exact(self):
        for destination in [-1, 0, 1, 21, 32, 40, 43, 52, 127, 2**31 - 1]:
            for velocity in range(128):
                for offset in [-2**31, -16384, 0, 16384, 2**31 - 1]:
                    self.assertEqual(self.apply(destination, velocity, offset), velocity)
        for destination in (41, 42):
            for velocity in (-2**31, -1, 0, 128, 255, 2**31 - 1):
                for offset in (-2**31, 0, 2**31 - 1):
                    self.assertEqual(self.apply(destination, velocity, offset), velocity)

    def test_relative_all_trig_velocities(self):
        offsets = sorted(set(range(-16384, 16385, 128)) |
                         {-16383, -8193, -8191, -257, -129, -1, 1, 127, 255, 8191, 16383})
        for velocity in range(1, 128):
            previous = 1
            for offset in offsets:
                value = self.apply(41, velocity, offset)
                self.assertEqual(value, expected(41, velocity, offset))
                self.assertGreaterEqual(value, previous)
                previous = value
            self.assertEqual(self.apply(41, velocity, 0), velocity)

    def test_every_fractional_offset(self):
        for destination in (41, 42):
            for velocity in (1, 32, 64, 100, 127):
                for offset in range(-16384, 16385):
                    self.assertEqual(self.apply(destination, velocity, offset),
                                     expected(destination, velocity, offset))

    def test_absolute_ignores_trig_velocity(self):
        for offset in range(-16384, 16385, 17):
            value = self.apply(42, 1, offset)
            for velocity in range(2, 128):
                self.assertEqual(self.apply(42, velocity, offset), value)
        self.assertEqual(self.apply(42, 100, 0), 64)

    def test_corrupt_offset_is_bounded(self):
        for destination in (41, 42):
            for velocity in range(1, 128):
                for offset in (-2**31, -65536, -16385, 16385, 65536, 2**31 - 1):
                    self.assertEqual(self.apply(destination, velocity, offset),
                                     expected(destination, velocity, offset))


if __name__ == '__main__':
    unittest.main()
