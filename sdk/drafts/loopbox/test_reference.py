#!/usr/bin/env python3
"""Loopbox's host test: no DSP tools, no firmware. reference.py's constants against their formulas, and the
model's behaviour: loops happen as often as ACT asks, every TYPE and VAR changes the sound, the heads loop without
a click, silence stays silent, ACT 0 and MIX 0 leave the track alone. verify.py holds engine.asm to the same model
in dsp_host.

    python3 -B test_reference.py
"""
import pathlib
import random
import re
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402

N = 16 * 2500
FS = 44100


def noise(seed, n=N, amp=0.5):
    rnd = random.Random(seed)
    return [round(amp * (rnd.random() * 2 - 1) * (R.Q - 1)) for _ in range(n)]


def knobs(**kw):
    row = list(R.DEFAULTS)
    names = {"time": 0, "act": 1, "shap": 2, "rpt": 3, "mix": 4, "tail": 5, "type": 6, "dirt": 7, "var": 8,
             "wide": 9, "rand": 10, "dgrd": 11}
    for name, value in kw.items():
        row[names[name]] = value
    return tuple(row)


def tempo(bpm):
    return {0x13: (bpm * 24) << 8}


class Constants(unittest.TestCase):
    def test_constants_round_their_formulas(self):
        n = R.notes()
        self.assertEqual([(h << 24) | l for h, l in R.TIME_DIVIDENDS], n["dividends"])
        self.assertEqual(list(R.T0), n["T0"])
        self.assertEqual(list(R.LAYERS), n["LAYERS"])

    def test_engine_carries_the_same_hex(self):
        text = (HERE / "engine.asm").read_text().lower()
        for w in [l for _, l in R.TIME_DIVIDENDS] + list(R.T0) + list(R.LAYERS) + list(R.MASKS) + [
                R.REVERSE, R.SLIDE_UP, R.SLIDE_DOWN, R.SEED, R.LFSR_TAPS, R.MAKEUP, R.ACT_SCALE, R.TAIL_MIN,
                R.TAIL_RANGE, R.TAIL_END, R.THIRD, R.DRIVE]:
            self.assertIn(f"#>${w:06x}", text)

    def test_the_loop_and_a_chunk_fit_the_ring(self):
        self.assertLessEqual(2 * R.LMAX, R.FRESH_MAX)

    def test_labels(self):
        labels = [l.lower() for l in re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", (HERE / "engine.asm").read_text(), re.M)]
        self.assertFalse([(a, b) for a in labels for b in labels if a != b and b.startswith(a)])
        self.assertEqual(len(labels), len(set(labels)))


class Behaviour(unittest.TestCase):
    def test_slice_lengths_follow_the_tempo(self):
        for bpm, time, want in ((120, 2, 5512), (120, 0, 1378), (90, 2, 7350), (60, 3, 5512)):
            m = R.Model()
            m.call([(0, 0)], R.pblock(knobs(time=time), tempo(bpm)))
            self.assertEqual(m.x[0x08], want, (bpm, time))

    def test_the_slowest_half_note_fits_the_ring(self):
        m = R.Model()
        m.call([(0, 0)], R.pblock(knobs(time=5), tempo(30)))
        self.assertLessEqual(m.x[0x08], R.LMAX)
        self.assertEqual(m.x[0x40], 32)

    def test_mix_zero_and_act_zero_leave_the_track(self):
        x = noise(1)
        for row in (knobs(act=0), knobs(act=127, mix=0, tail=0)):
            out = R.render(x, x, {0: row})[0]
            self.assertLessEqual(max(abs(a - b) for a, b in zip(x, out)), 1, row)

    def test_act_sets_how_often(self):
        def starts(act):
            m, n = R.Model(), [0]
            start = m.start
            m.start = lambda: (n.__setitem__(0, n[0] + 1), start())
            x = noise(2)
            row = R.pblock(knobs(act=act, time=1))
            for b in range(0, N, 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            return n[0]
        self.assertEqual(starts(0), 0)
        self.assertGreater(starts(127), starts(40))

    def test_every_type_and_variation_sounds_different(self):
        x = noise(3)
        outs = {}
        for t in range(3):
            for v in range(4):
                outs[(t, v)] = R.render(x, x, {0: knobs(act=127, time=1, mix=127, type=t, var=v)})[0]
        keys = list(outs)
        for i, a in enumerate(keys):
            for b in keys[i + 1:]:
                self.assertNotEqual(outs[a], outs[b], (a, b))

    def test_layer_heads_play_at_their_speeds(self):
        for v, (r1, r2) in enumerate(zip(R.LAYERS[0::2], R.LAYERS[1::2])):
            m = R.Model()
            x = noise(4, 16 * 600)
            row = R.pblock(knobs(act=127, time=1, type=R.LAYER, var=v))
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                if m.x[0x06]:
                    break
            self.assertEqual((m.x[0x0f], m.x[0x62], m.x[0x67]), (R.ONE, R.s24(r1), R.s24(r2)), v)
            self.assertEqual((m.x[0x6b], m.x[0x64], m.x[0x69]), (R.HALF, R.QUARTER, R.QUARTER))

    def test_shufl_plays_every_slice_once_a_cycle(self):
        for v, n in ((0, 4), (1, 8)):
            m = R.Model()
            x = noise(5, 16 * 600)
            row = R.pblock(knobs(act=127, time=1, type=R.SHUFL, var=v))
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                if m.x[0x06]:
                    break
            self.assertEqual(m.x[0x6c], n)
            self.assertEqual(sorted(m.x[R.PERM:R.PERM + n]), list(range(n)))

    def test_slide_glides_its_heads(self):
        want = {0: (1, 1), 1: (-1, -1), 2: (1, -1)}
        for v, (up, down) in want.items():
            m = R.Model()
            x = noise(6, 16 * 600)
            row = R.pblock(knobs(act=127, time=2, type=R.SLIDE, var=v))
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                if m.x[0x06]:
                    break
            sign = lambda w: (w > 0) - (w < 0)  # noqa: E731
            self.assertEqual((sign(m.x[0x6a]), sign(m.x[0x63])), (up, down), v)
            # half a loop on at the start, then the block just played (16 samples, gliding from a rate of 1)
            self.assertLess(abs(m.x[0x60] - (m.x[0x0c] >> 1) - 16), 3)

    def test_a_head_is_silent_at_the_window_ends(self):
        # The fade by position: at either end of the window a head contributes almost nothing, so a wrap is silent.
        m = R.Model()
        m.x[0x0c] = 1000
        m.x[0x33] = 0x100000
        m.fade()
        for pos, most in ((0, 0), (999, 0x40000)):
            m.x[0x0d], m.x[0x0e], m.x[0x0f], m.x[0x6a], m.x[0x6b] = pos, 0, 0, 0, 0x7fffff
            m.ring[:] = [0x200000] * R.R
            acc = m.head(*R.HEADS[0], 0)
            self.assertLessEqual(abs(R.hi(acc)), most, pos)

    def test_tail_rings_on_after_a_loop(self):
        x = noise(7)
        def ringing(tail):
            rows = {0: knobs(act=127, time=1, mix=96, tail=tail), 680: knobs(act=0, time=1, mix=96, tail=tail)}
            out = R.render(x, x, rows)[0]
            return sum(1 for a, b in zip(x[16 * 900:], out[16 * 900:]) if abs(a - b) > 2)
        self.assertEqual(ringing(0), 0)
        self.assertGreater(ringing(127), ringing(40))

    def test_it_falls_silent_after_the_input_stops(self):
        x = noise(8, FS * 7)
        x = [v if i < FS else 0 for i, v in enumerate(x)]
        for t in range(3):
            out = R.render(x, x, {0: knobs(act=127, tail=127, type=t, mix=127, time=2)})[0]
            self.assertFalse(any(out[FS * 6:]), t)

    def test_a_loop_never_starts_on_a_frozen_ring(self):
        x = noise(9, 16 * (FS * 6 // 16))
        m, seen = R.Model(), []
        start = m.start
        def watched():
            seen.append(m.x[0x03] == 1)
            start()
        m.start = watched
        froze = False
        row = R.pblock(knobs(act=40, tail=127, time=4, rpt=0, type=R.LAYER), tempo(95))
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            froze = froze or (m.x[0x03] == 0)
        self.assertTrue(froze)
        self.assertTrue(seen and all(seen))

    def test_silence_stays_silent(self):
        z = [0] * N
        for t in range(3):
            out = R.render(z, z, {0: R.DEAREST[:6] + (t,) + R.DEAREST[7:]})
            self.assertFalse(any(out[0]) or any(out[1]), t)


if __name__ == "__main__":
    unittest.main()
