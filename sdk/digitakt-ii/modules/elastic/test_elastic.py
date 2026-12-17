# SPDX-License-Identifier: GPL-3.0-or-later
"""Host regressions. All inputs are generated here."""
from array import array
import math
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest

from reference.check_tone import measure
from reference.render import library, read, render, write, MODES


@unittest.skipUnless(shutil.which('cc'), 'needs a C compiler')
class Elastic(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = tempfile.TemporaryDirectory()
        cls.engine = library(cls.work.name)

    @classmethod
    def tearDownClass(cls):
        cls.work.cleanup()

    def test_native_mode_labels_in_each_rate_bank(self):
        module = Path(__file__).resolve().parent
        include = module.parents[2] / 'machines/digitakt-ii/include'
        if not (include / 'mk2/machines.h').is_file():
            self.skipTest('Needs the shared Digitakt II headers')
        check = Path(self.work.name) / 'labels'
        source = """
#include <stdio.h>
#include <mk2/machines.h>
extern const struct dt2_machine elastic_machine;
int main(void) {
    const struct dt2_machine_knob *knob = &elastic_machine.knobs[1];
    puts(knob->label);
    for (int i = 0; i < 128; ++i) {
        if (!knob->values[i]) return 1;
        puts(knob->values[i]);
    }
    return knob->values[128] != NULL;
}
"""
        subprocess.run(['cc', '-std=c11', '-I', str(include), str(module / 'src/main.c'),
                        '-x', 'c', '-', '-o', str(check)], input=source, text=True, check=True)
        labels = subprocess.check_output([str(check)], text=True).splitlines()
        self.assertEqual(labels[0], 'MODE')
        for c, label in enumerate(labels[1:]):
            slot = (c % 32) // 4
            if c < 32:
                expected = ('BEAT', 'BEAT', 'FLOW', 'FLOW', 'GRAIN', 'G24', 'G64', 'G112')[slot]
            else:
                expected = 'BBFFGSML'[slot] + ('1/2', '2x', '1/4')[c//32 - 1]
            self.assertEqual(label, expected)

    def test_hold_labels(self):
        module = Path(__file__).resolve().parent
        include = module.parents[2] / 'machines/digitakt-ii/include'
        if not (include / 'mk2/machines.h').is_file():
            self.skipTest('Needs the shared Digitakt II headers')
        check = Path(self.work.name) / 'hold'
        source = """
#include <stdio.h>
#include <mk2/machines.h>
extern const struct dt2_machine elastic_machine;
int main(void) {
    const struct dt2_machine_knob *knob = &elastic_machine.knobs[2];
    puts(knob->label);
    for (int i = 0; knob->values[i]; ++i) puts(knob->values[i]);
}
"""
        subprocess.run(['cc', '-std=c11', '-I', str(include), str(module / 'src/main.c'),
                        '-x', 'c', '-', '-o', str(check)], input=source, text=True, check=True)
        labels = subprocess.check_output([str(check)], text=True).splitlines()
        times = ('2.7ms', '5.3ms', '11ms', '16ms', '21ms', '32ms', '43ms', '64ms')
        self.assertEqual(labels, ['HOLD', 'OFF'] + [times[e//16] for e in range(1, 121)])

    def test_benchmark_known_pitch_and_timing(self):
        try:
            import numpy as np
        except ImportError:
            self.skipTest('The optional benchmark needs NumPy')
        from reference import benchmark
        src = np.array(benchmark.probe()).reshape(-1, 2)
        stats = benchmark.measure(src, 6000, np.full(3000, 1000))
        self.assertEqual((stats['peak_hz'], stats['hits'], stats['mean_busy']), (1000, 8, 1000))
        self.assertLess(stats['worst_ms'], 2)
        self.assertGreater(stats['tone_percent'], 99)
        src[:, 1] = np.sin(math.tau * np.arange(len(src)) * 850 / 48000)
        src[24000:36000, 0] = 0
        changed = benchmark.measure(src, 6000)
        self.assertEqual((changed['peak_hz'], changed['hits']), (850, 7))
        self.assertLess(changed['tone_percent'], 1)
        with self.assertRaises(ValueError):
            benchmark.measure(src, 6000, np.zeros(2))
        with self.assertRaises(ValueError):
            benchmark.measure(src[:4096], 6000)

    def test_compare_keeps_single_channel_changes_and_timing(self):
        try:
            import numpy as np
        except ImportError:
            self.skipTest('The optional benchmark needs NumPy')
        from reference.benchmark import compare
        src = np.zeros((64, 2), dtype='<f4')
        src[32, 0] = 1
        self.assertIsNone(compare(src, src)['first'])
        changed = src.copy()
        changed[-1, 1] = -.125
        stats = compare(src, changed)
        self.assertEqual((stats['first'], stats['changed'], stats['peak']), (63, 1, .125))
        self.assertEqual(compare(src, np.roll(src, 1, axis=0))['changed'], 2)
        with self.assertRaises(ValueError):
            compare(src, src[:-1])
        changed[0, 0] = np.nan
        with self.assertRaises(ValueError):
            compare(src, changed)

    def test_exact_unity_and_partial_block(self):
        audio = array('f', (math.sin(i * .37) for i in range(1994)))
        for mode in MODES:
            out, _ = render(self.engine, audio, 1994, 997, mode=mode)
            self.assertEqual(out, audio * 2)

    def test_off_grid_and_one_sided_attacks(self):
        audio = array('f', [0]) * 192000
        marks = [0, 9472, 24000, 41747, 60000, 84493]
        for k, pos in enumerate(marks):
            audio[2 * pos + k % 2] = 1
        for bpm in (75, 95, 123, 170):
            period = 48000 * 240 / bpm
            frames = round(3 * period)
            out, hits = render(self.engine, audio, frames, period)
            self.assertEqual(hits, len(marks))
            actual = [(i//2, i%2) for i, v in enumerate(out) if v > .5]
            expected = [((k + p/96000) * period, j%2) for k in range(3) for j,p in enumerate(marks)]
            self.assertEqual(len(actual), len(expected))
            for (p, side), (q, channel) in zip(actual, expected):
                self.assertEqual(side, channel)
                self.assertLess(abs(p - q), 32)

    def test_beat_joins_do_not_click(self):
        # A soft kick returns to zero before every onset. A jump back into
        # its louder sustain or a hard reset shows up as an isolated step.
        kick = array('f')
        for i in range(6000):
            env = (1 - math.exp(-i / 25)) * math.exp(-i / 1850)
            env *= 1 - math.exp(-(6000 - i) / 60)
            v = .72 * math.sin(math.tau * 63 * i / 48000) * env
            kick.extend((v, -.7 * v))
        for bpm, tune in ((95, 0), (95, -7), (75, 7), (170, 0)):
            with self.subTest(bpm=bpm, tune=tune):
                period = 48000 * 240 / bpm
                out, hits = render(self.engine, kick * 16, round(2 * period), period, tune)
                self.assertEqual(hits, 16)
                for side in range(2):
                    signal = out[side::2]
                    src = kick[side::2]
                    slope = max(abs(a - b) for a, b in zip(src, src[1:]))
                    worst = max(abs(a - b) for a, b in zip(signal, signal[1:]))
                    self.assertLess(worst, 1.5 * slope * 2 ** (tune / 12))
                    self.assertGreater(max(map(abs, signal)), .95 * max(map(abs, src)))

    def test_timing_and_pitch_are_independent(self):
        src = array('f')
        for i in range(96000):
            v = .6 * math.sin(2 * math.pi * 220 * i / 48000)
            src.extend((v, -v))
        for tune in (-7, 0, 7):
            for bpm in (95, 155):
                period = 48000 * 240 / bpm
                out, _ = render(self.engine, src, round(period), period, tune, 'flow')
                self.assertEqual(out[::2], array('f', (-v for v in out[1::2])))
                mono = out[::2]
                edges = [i for i in range(1,len(mono)) if mono[i-1] <= 0 < mono[i]]
                f = 48000 * (len(edges)-1)/(edges[-1]-edges[0])
                self.assertAlmostEqual(f, 220 * 2 ** (tune / 12), delta=1)
                self.assertGreater(sum(x*x for x in mono)/len(mono), .13)

    def test_tone_at_the_native_step_duration(self):
        src = array('f', (math.sin(math.tau * (i // 2) / 48) for i in range(96000)))
        out, _ = render(self.engine, src, 48000, 7058 * 16, mode='flow')
        freq, residual = measure(out[-49600::2], 1000)
        self.assertAlmostEqual(freq, 1000, delta=1)
        self.assertLess(residual, .05)
        # Regression sensitivity to the unaligned player's 987.5 Hz result.
        wrong = [math.sin(math.tau * 987.5 * i / 48000) for i in range(24800)]
        self.assertGreater(measure(wrong, 1000)[1], .95)
        with self.assertRaises(ValueError):
            measure([0.] * 128, 1000)

    def test_sinc_retains_brightness_and_rejects_aliases(self):
        src = array('f')
        for i in range(9600):
            v = .6 * math.sin(math.tau * 18000 * i / 48000)
            src.extend((v, -v))
        # Match transport to pitch to measure the interpolation in isolation.
        down, _ = render(self.engine, src, 19200, 19200, -12, 'grain', sinc=True)
        error = [x - .6 * math.sin(math.tau * 9000 * i / 48000)
                 for i, x in enumerate(down[::2])]
        self.assertLess(max(map(abs, error)), .001)
        self.assertEqual(down[::2], array('f', (-v for v in down[1::2])))
        # At double rate a source above 12 kHz would fold back into the mix.
        up, _ = render(self.engine, src, 4800, 4800, 12, 'grain', sinc=True)
        self.assertLess(max(map(abs, up)), .001)

    def test_sinc_keeps_the_next_hit_out_of_the_tail(self):
        src = array('f', [0., 0.]) * 12000
        src[2 * 6000] = 1
        out, hits = render(self.engine, src, 16000, 16000, -7, sensitivity=.8, sinc=True)
        self.assertEqual(hits, 2)
        self.assertFalse(any(out[:2 * 8000]))
        self.assertAlmostEqual(out[2 * 8000], 1)
        self.assertFalse(any(out[1::2]))
        for mode in MODES:
            short, _ = render(self.engine, array('f', [.25, -.5]), 2049, 1.5, -7,
                              mode, sinc=True)
            self.assertLess(max(abs(v - .25) for v in short[::2]), 1e-6)
            self.assertLess(max(abs(v + .5) for v in short[1::2]), 1e-6)

    def test_grain_controls_belong_to_one_mode(self):
        self.assertEqual(MODES, ('beat', 'flow', 'grain'))
        audio = array('f', [.5, -.5]) * 64
        for mode in ('beat', 'flow'):
            for options in ({'grn': 0}, {'xfade': 'full'}, {'xfade': 'half'}):
                with self.assertRaises(ValueError):
                    render(self.engine, audio, 128, 128, mode=mode, **options)
        with self.assertRaises(ValueError):
            render(self.engine, audio, 128, 128, mode='grain', xfade='invalid')

    def test_grain_cycle_and_fade_are_independent(self):
        # The original 256-frame interval lies between two GRN settings.
        n = 4096
        src = array('f', (i // 2 / n for i in range(2 * n)))
        for grn, cycle in ((None, 256), (64, 1219)):
            for xfade in (None, 'full', 'half'):
                with self.subTest(grn=grn, xfade=xfade):
                    out, _ = render(self.engine, src, 2 * cycle, 2 * n, mode='grain',
                                    grn=grn, xfade=xfade)
                    self.assertEqual(out[:2 * cycle], src[:2 * cycle])
                    for age in range(cycle):
                        t = age / cycle
                        blend = min(1, age / (cycle // 2)) if xfade == 'half' else t*t*(3 - 2*t)
                        pos = cycle + age - blend * cycle / 2
                        self.assertAlmostEqual(out[2 * (cycle + age)], pos / n, delta=1e-7)

    def test_grain_restarts_and_half_cycle_fades(self):
        # A ramp makes the read position measurable in both channels.
        n = 16384
        src = array('f', (x for i in range(n) for x in (i / n, -i / n)))
        for grn, cycle in ((0, 104), (64, 1219), (127, 4493)):
            for tune, step in ((0, 1), (12, 2)):
                with self.subTest(grn=grn, tune=tune):
                    out, hits = render(self.engine, src, 3 * cycle, 2 * n, tune, 'grain',
                                       grn=grn, xfade='half')
                    self.assertEqual(hits, 0)
                    self.assertEqual(out[::2], array('f', (-v for v in out[1::2])))
                    for i in range(3 * cycle):
                        start, age = i - i % cycle, i % cycle
                        # At each restart the old read continues at TUNE.
                        # The new one starts at the half-speed target.
                        old = max(0, start - cycle)
                        tail = old / 2 + (i - old) * step
                        head = start / 2 + age * step
                        blend = min(1, age / (cycle // 2))
                        expected = (tail + (head - tail) * blend) / n
                        self.assertAlmostEqual(out[2 * i], expected, delta=1e-7)

    def test_grain_small_drift_and_wrapped_targets(self):
        n, cycle = 8192, 1219
        src = array('f', (i // 2 / n for i in range(2 * n)))
        # A ~12 frame error at the first restart is left alone. At the
        # next cycle it has doubled and the reader must catch up.
        out, _ = render(self.engine, src, 25 * cycle, n / .99, mode='grain', grn=64, xfade='half')
        self.assertEqual(out[:4 * cycle], src[:4 * cycle])
        for k in range(2, 25, 2):
            i = k * cycle + cycle // 2
            target = (k * cycle * .99 + cycle // 2) % n
            self.assertAlmostEqual(out[2 * i], target / n, delta=1e-7)

    def test_grain_freeze_and_grn_limits(self):
        root = Path(self.work.name)
        src, dest = root / 'ramp.wav', root / 'freeze.wav'
        audio = array('f', (x for i in range(4096) for x in (i / 8192, -i / 8192)))
        write(src, audio)
        cmd = [sys.executable, '-B', str(Path(__file__).parent / 'reference/render.py'),
               str(src), str(dest), '--start', '.25', '--length', '.5', '--bpm', '120',
               '--bars', '.125', '--mode', 'grain', '--xfade', 'half', '--rate', '0', '--grn']
        for grn in (-1, 128, 2 ** 32):
            with self.assertRaises(ValueError):
                render(self.engine, audio, 100, 200, mode='grain', grn=grn, xfade='half')
            rejected = subprocess.run(cmd + [str(grn)], capture_output=True)
            self.assertIn(b'--grn needs', rejected.stderr)
            self.assertFalse(dest.exists())
        subprocess.run(cmd + ['0'], check=True, capture_output=True)
        frozen = read(dest)
        self.assertEqual(len(frozen), 24000)
        self.assertEqual(frozen[:208], audio[2048:2048 + 208])
        self.assertEqual(frozen[208:-208], frozen[416:])
        # At minimum pitch a short cycle moves less than the usual
        # drift tolerance. Freeze still restarts on every cycle.
        low, _ = render(self.engine, audio, 1040, math.inf, -60, 'grain', grn=0, xfade='half')
        self.assertEqual(low[208:-208], low[416:])

    def test_freeze_holds_the_initial_region(self):
        src = array('f', [.5, -.5]) * 4096 + array('f', [0., 0.]) * 4096
        out, _ = render(self.engine, src, 24000, math.inf, mode='flow')
        self.assertEqual(out, array('f', [.5, -.5]) * 24000)

    def test_reverse_region_double_rate_and_output_safety(self):
        root = Path(self.work.name)
        src, dest = root / 'in.wav', root / 'out.wav'
        audio = array('f', [0., 0.]) * 96000
        audio[48000:48004] = array('f', [.5, -.25, -.5, .25])
        write(src, audio)
        cmd = [sys.executable, '-B', str(Path(__file__).parent / 'reference/render.py'),
               str(src), str(dest), '--start', '.25', '--length', '.5', '--bpm', '120',
               '--bars', '1', '--rate', '-2']
        subprocess.run(cmd, check=True, capture_output=True)
        expected = array('f', [0., 0.]) * 47998 + array('f', [-.5, .25, .5, -.25])
        self.assertEqual(read(dest), expected * 2)
        rejected = subprocess.run(cmd, capture_output=True)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertIn(b'unused output path', rejected.stderr)

    def test_short_regions_and_extremes(self):
        for mode in MODES:
            for n in (1, 2, 31, 32, 513, 1951):
                audio = array('f', [0.25, -0.5]) * n
                for pitch in (-60, 60):
                    out, _ = render(self.engine, audio, 4097, n * 1.24, pitch, mode)
                    self.assertEqual(out, array('f', [.25, -.5]) * 4097)
        with self.assertRaises(ValueError):
            render(self.engine, audio, 32, 0)


if __name__ == '__main__':
    unittest.main()
