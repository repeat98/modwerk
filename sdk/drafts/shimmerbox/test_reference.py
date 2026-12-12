#!/usr/bin/env python3
"""Shimmerbox's model, tested on its own (no DSP tools): python3 -B test_reference.py (about a minute).

verify.py holds engine.asm to this model bit for bit; these tests hold the model to the design.
"""
import cmath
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


def noise(n, amp, seed):
    rnd = random.Random(seed)
    return [round(amp * (R.Q - 1) * (2 * rnd.random() - 1)) for _ in range(n)]


def sine(hz, amp, n):
    return [round(amp * (R.Q - 1) * math.sin(2 * math.pi * hz * i / R.FS)) for i in range(n)]


def rms(x):
    return math.sqrt(sum(v * v for v in x) / max(1, len(x)))


def db(v):
    return 20 * math.log10(max(v, 1e-9) / R.Q)


def fft(a):
    n = len(a)
    if n == 1:
        return a
    e, o = fft(a[0::2]), fft(a[1::2])
    t = [cmath.exp(-2j * math.pi * k / n) * o[k] for k in range(n // 2)]
    return [e[k] + t[k] for k in range(n // 2)] + [e[k] - t[k] for k in range(n // 2)]


def share(sig, fs, hz, width=0.05):
    """The share of sig's energy (40 Hz-8 kHz, Hann window) within width of hz."""
    n = len(sig)
    w = [0.5 - 0.5 * math.cos(2 * math.pi * i / n) for i in range(n)]
    sp = [abs(c) ** 2 for c in fft([v * wi for v, wi in zip(sig, w)])[:n // 2]]
    tot = sum(sp[int(40 * n / fs):int(8000 * n / fs)])
    return sum(sp[int(hz * (1 - width) * n / fs):int(hz * (1 + width) * n / fs) + 1]) / tot


class Taps(R.Model):
    """The model, keeping the shimmer word S after every phase B (a 22.05 kHz signal)."""

    def __init__(self, base=0x4000):
        super().__init__(base)
        self.s = []

    def sample(self, l, r):
        ph = self.x[R.X["PH"]]
        out = super().sample(l, r)
        if ph == 1:
            self.s.append(R.s24(self.x[R.X["S"]]))
        return out


class Layout(unittest.TestCase):
    def test_the_ring_fits_the_slot_short_of_sidechain_compressors_window(self):
        self.assertLessEqual(R.RING_USED, R.N)
        self.assertEqual(R.N, 0x3dfe)                      # +$0000..+$3DFD: the key window (+$3DFE..) stays free
        self.assertEqual(R.NCH * R.CLEAR - R.N < R.CLEAR, True)

    def test_every_access_stays_inside_its_own_segment_at_every_size(self):
        sizes = dict(R.SEGMENTS)
        for s_knob in (0, 1, 64, 126, 127):
            sz = R.lim(R.mpy(s_knob << 16, R.S1) + R.ld(R.S0))
            for name, seg, var, c in R.ACCESS:
                hi = c
                if var == "pd":
                    hi += R.PDMAX
                elif var in R.MODLINES:
                    hi += (R.hi(R.mpy(sz, R.MODLINES[var] << 12)) + R.MODC + (R.MODMAX << 12)) >> 12
                elif var:
                    hi += R.hi(R.mpy(sz, R.LENGTHS[var]))
                self.assertLess(hi, sizes[seg], (name, s_knob))
            for line, t in R.TAPS:
                self.assertLess(t, R.LENGTHS["l" + line])
        self.assertLess(R.DMIN + R.LMAX + 1, sizes["PIT"])

    def test_every_pointer_move_is_within_the_modulus(self):
        for k in (R.WRAP, R.KV1, R.KV2):
            self.assertLess(abs(k), R.N)

    def test_the_state_fits_the_block(self):
        self.assertLessEqual(R.NX, 0x70)


class Intervals(unittest.TestCase):
    def test_each_intervals_phase_step_gives_its_ratio_within_a_cent_at_every_window(self):
        for iv, (c1, c2, g1, g2) in enumerate(R.INTERVALS):
            for glit in (0, 30, 64, 100, 127):
                lt = R.LMAX - R.hi(R.mpy(glit << 16, R.LSTEP * 128))
                linv = (1 << 31) // lt
                for c, ratio in zip((c1, c2), R.RATIOS[iv] * 2):
                    inc = R.hi((R.mpy(c, linv) + (1 << 29)) >> 6)
                    got = 1 - inc * lt / (1 << 23)            # the heads' read speed
                    self.assertLess(abs(1200 * math.log2(got / ratio)), 1.0, (R.INTV_NAMES[iv], glit, got))

    def test_a_sine_through_the_shifter_comes_out_at_each_intervals_ratio(self):
        f0 = 330.0
        for iv, name in enumerate(R.INTV_NAMES):
            m = Taps()
            x = sine(f0, 0.4, FS * 2 // 3)
            R.render(x, x, {0: knobs(shim=0, intv=iv, glit=127, mod=0, tone=127, low=0)}, model=m)
            sig = m.s[-4096:]
            for ratio in R.RATIOS[iv]:
                want = 0.8 if len(R.RATIOS[iv]) == 1 else 0.35
                self.assertGreater(share(sig, R.FS2, f0 * ratio), want, (name, ratio))
            self.assertLess(share(sig, R.FS2, f0), 0.01, name)   # nothing left at the input's pitch

    def test_the_long_grain_shifts_too(self):
        f0 = 22050 / 768 * 12                                     # heads half a long window apart in phase
        m = Taps()
        x = sine(f0, 0.4, FS)
        R.render(x, x, {0: knobs(shim=0, intv=0, glit=0, mod=0, tone=127, low=0)}, model=m)
        self.assertGreater(share(m.s[-8192:], R.FS2, 2 * f0), 0.8)

    def test_each_pass_climbs_another_interval(self):
        """SHIM full, OCT: the tail of a tone carries its octave, then two octaves up, then three. (A tone whose
        octaves sit in phase half the short window apart: a two-head shifter warbles a pure tone elsewhere.)"""
        f0 = 2 * R.FS2 / 133
        x = sine(f0, 0.4, FS // 2) + [0] * FS
        l, r, m = R.render(x, x, {0: knobs(shim=127, intv=0, glit=127, mod=0, tone=127, low=0, dcy=110, mix=127)})
        mono = [(a + b) // 2 for a, b in zip(l, r)]
        early, late = mono[FS * 78 // 100:][:8192], mono[FS * 112 // 100:][:8192]
        self.assertGreater(share(early, R.FS, 2 * f0, 0.03), 0.5)     # 0.3 s after the tone: its octave
        self.assertGreater(share(late, R.FS, 4 * f0, 0.03), 0.7)      # 0.6 s after: two octaves up
        self.assertLess(share(late, R.FS, f0, 0.03), 0.01)            # the tone itself has gone


class Stability(unittest.TestCase):
    def test_the_loop_gain_is_under_one_by_design(self):
        self.assertLess(R.GMAX, R.Q)
        self.assertLess(R.GFRZ, R.ONE)
        for c1, c2, g1, g2 in R.INTERVALS:
            self.assertLessEqual(R.s24(g1) + R.s24(g2), R.Q)     # the voices are a convex blend
        self.assertLess(R.SHMAX, R.ONE)                          # the crossfade end + SHIM (shimmer - end)

    def test_dcy_shim_tone_at_127_decay_once_the_input_stops(self):
        x = noise(FS, 0.9, 1) + [0] * (3 * FS)
        for iv in (0, 4, 7):
            l, r, m = R.render(x, x, {0: knobs(R.DEAREST, intv=iv, low=0, mix=127)})
            playing, later = rms(l[FS // 2:FS]), rms(l[-FS // 2:])
            self.assertLess(later, playing / 10, R.INTV_NAMES[iv])
            self.assertLess(max(map(abs, l + r)), R.ONE, R.INTV_NAMES[iv])

    def test_frze_holds_the_tail(self):
        x = noise(FS // 2, 0.8, 2) + [0] * (FS * 4)
        rows = {0: knobs(mix=127), FS // 16: knobs(mix=127, frze=127)}
        l, r, m = R.render(x, x, rows)
        a, b = rms(l[FS + FS // 2:2 * FS]), rms(l[-FS // 2:])
        self.assertLess(abs(db(a) - db(b)), 1.0)
        self.assertGreater(b, R.Q * 1e-3)                         # held, not decayed
        self.assertEqual(m.x[R.X["QUIET"]], 0)                    # never quiet while held

    def test_frze_off_lets_it_decay(self):
        x = noise(FS // 2, 0.8, 2) + [0] * (FS * 3)
        rows = {0: knobs(mix=127), FS // 32: knobs(mix=127, frze=127), FS // 16: knobs(mix=127, frze=0)}
        l, r, m = R.render(x, x, rows)
        self.assertLess(rms(l[-FS // 2:]), rms(l[FS // 2:FS]) / 10)


class Silence(unittest.TestCase):
    def test_silence_in_silence_out(self):
        z = [0] * (FS // 2)
        for row in (R.DEFAULTS, R.DEAREST, (127,) * 12, (0,) * 12):
            l, r, m = R.render(z, z, {0: row})
            self.assertFalse(any(l + r), row)

    def test_a_tail_ends_in_exact_silence_and_goes_quiet(self):
        x = noise(FS // 4, 0.5, 3) + [0] * (FS * 4)
        l, r, m = R.render(x, x, {0: knobs(dcy=30)})
        self.assertFalse(any(l[-FS:] + r[-FS:]))
        self.assertEqual(m.x[R.X["QUIET"]], 1)
        self.assertFalse(any(m.y), "quiet clears the ring")
        # the input comes back: the first frame of it plays through the reverb again
        more = noise(FS // 4, 0.5, 4)
        l2, r2, m = R.render(more, more, {0: knobs(dcy=30, mix=127)}, model=m)
        self.assertEqual(m.x[R.X["QUIET"]], 0)
        self.assertTrue(any(l2[:FS // 8]))


class Slots(unittest.TestCase):
    def test_an_fx1_sized_slot_passes_the_track_dry(self):
        x, y = noise(FS // 4, 0.7, 5), noise(FS // 4, 0.7, 6)
        for base in (0x1c00, 0x3400):
            l, r, m = R.render(x, y, {0: R.DEAREST}, base=base)
            self.assertEqual((l, r), (x, y))

    def test_the_first_calls_clear_the_ring_and_pass_dry_whatever_it_held(self):
        m = R.Model()
        rnd = random.Random(7)
        m.y = [rnd.randrange(-R.Q, R.Q) for _ in range(R.N)]
        x = noise(16 * (R.NCH + 4), 0.5, 8)
        frames = list(zip(x, x))
        out = []
        for b in range(R.NCH):
            self.assertFalse(m.x[R.X["DONE"]])
            out += m.call(frames[16 * b:16 * b + 16], R.pblock(R.DEFAULTS))
        self.assertEqual(out, frames[:16 * R.NCH])
        self.assertTrue(m.x[R.X["DONE"]])
        self.assertFalse(any(m.y))

    def test_an_out_of_range_intv_word_plays_the_last_word(self):
        x = noise(FS // 3, 0.5, 9)
        a = R.render(x, x, {0: R.DEFAULTS}, raw={0xc: (127 << 16) | (40 << 8)})[:2]
        b = R.render(x, x, {0: knobs(intv=7)})[:2]
        self.assertEqual(a, b)


class Knobs(unittest.TestCase):
    def test_size_glides_and_mix_runs_a_sample_at_a_time(self):
        x = noise(16 * 400, 0.5, 10)
        rows = {0: knobs(size=0, mix=0), 100: knobs(size=127, mix=127)}
        m = R.Model()
        last = None
        for blk in range(400):
            p = R.pblock(rows[100] if blk >= 100 else rows[0])
            m.call(list(zip(x[16 * blk:16 * blk + 16], x[16 * blk:16 * blk + 16])), p)
            if last is not None:
                self.assertLessEqual(abs(m.x[R.X["SZ"]] - last), R.SSTEP)
            last = m.x[R.X["SZ"]] if m.x[R.X["SEED"]] else None
        self.assertLess(m.x[R.X["SZ"]], R.lim(R.mpy(127 << 16, R.S1) + R.ld(R.S0)))   # still on its way

    def test_every_knob_changes_the_sound(self):
        x = noise(FS // 2, 0.5, 11) + [0] * (FS // 2)
        base = R.render(x, x, {0: knobs(mix=127)})[0]
        for name in R.KNOBS:
            if name == "MIX":
                continue
            k = NAMES[name.lower()]
            v = 0 if R.DEFAULTS[k] > 63 else 127
            other = R.render(x, x, {0: knobs(mix=127, **{name.lower(): v})})[0]
            self.assertNotEqual(base, other, name)


if __name__ == "__main__":
    unittest.main(verbosity=2)
