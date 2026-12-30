#!/usr/bin/env python3
"""Loopbox's host test: no DSP tools, no firmware. reference.py's constants against their formulas, and the
model's behaviour: loops happen as often as ACT asks, every TYPE and VAR changes the sound, the heads loop without
a click, silence stays silent, ACT 0 and MIX 0 leave the track alone. verify.py holds engine.asm to the same model
in dsp_host.

    python3 -B test_reference.py
"""
import math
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
        self.assertEqual(list(R.LN), n["LN"])
        self.assertEqual(R.ATTACK, n["ATTACK"])

    def test_engine_carries_the_same_hex(self):
        text = (HERE / "engine.asm").read_text().lower()
        for w in [l for _, l in R.TIME_DIVIDENDS] + list(R.T0) + list(R.LAYERS) + list(R.MASKS) + list(R.LN) + [
                R.REVERSE, R.ATTACK, R.SEED, R.LFSR_TAPS, R.ACT_SCALE, R.TAIL_MIN,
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

    def test_dub_records_the_track_into_the_loop(self):
        # A DUB loop stops the writer and records the live track into its window as head 0 plays it: after a few
        # passes the window holds the new input too. When the loop ends the writer records again, from nothing.
        m = R.Model()
        x = noise(5, 16 * 2000)
        tone = [round(0.5 * (R.Q - 1) * math.sin(2 * math.pi * 300 * i / R.FS)) for i in range(16 * 2000)]
        row = R.pblock(knobs(act=127, time=2, rpt=0, type=R.DUB, var=0))
        b = 0
        while not m.x[0x06]:
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            b += 16
        self.assertEqual(m.x[0x03], 0)
        s, w = m.x[R.PS] - m.x[0x00], m.x[R.PW] + 1
        before = [m.ring[(s + i) % R.R] for i in range(w)]
        for _ in range(3 * w // 16):
            m.call([(tone[b + i], tone[b + i]) for i in range(16)], row)
            b += 16
            if not m.x[0x06]:
                break
        after = [m.ring[(s + i) % R.R] for i in range(w)]
        self.assertNotEqual(before, after)
        drift = sum(abs(a_ - b_) for a_, b_ in zip(before, after)) / w
        self.assertGreater(drift, 0x10000)
        quiet = R.pblock(knobs(act=0, time=2, rpt=0, type=R.DUB, var=0))
        for _ in range(4000):
            m.call([(0, 0)] * 16, quiet)
            if not m.x[0x06]:
                break
        self.assertEqual(m.x[0x03], 1)

    def test_dub_records_once_the_other_heads_are_silent(self):
        # TYPE turned to DUB while LAYER loops: heads 1 and 2 still fade over the window head 0 is about to write.
        m, x, waited = R.Model(), noise(41, 16 * 345), 0
        for b in range(345):
            m.call([(x[16 * b + i], x[16 * b + i]) for i in range(16)],
                   R.pblock(knobs(act=127, time=1, rpt=1, type=R.LAYER if b < 200 else R.DUB)))
            if b >= 200 and m.x[0x06]:
                recording = m.x[0x35] != 0
                self.assertEqual(recording, m.x[0x64] + m.x[0x69] == 0)
                waited += not recording
        self.assertGreater(waited, 10)
        self.assertLess(waited, 130)
        self.assertTrue(recording)

    def test_a_chunk_at_a_time_reads_what_a_sample_at_a_time_did(self):
        # The ring takes up to 8 samples before the heads read: no head that sounds is that close to the writer.
        x = noise(42, 16 * 1500)
        for t in (R.LAYER, R.DUB, R.SLIDE):
            got = []
            for R.CHUNK in (1, 8):
                got.append(R.render(x, x, {0: knobs(act=127, time=1, type=t, var=3, rpt=3)}, split=5)[:2])
            self.assertEqual(got[0], got[1])

    def test_dub_keeps_its_window_through_the_slice(self):
        # TIME 1/2 at 120 BPM is several chunks: a DUB loop keeps one window for all of them (a LAYER loop takes the
        # newest at each chunk).
        def windows(kind):
            m = R.Model()
            x = noise(7, 16 * 9000)
            row = R.pblock(knobs(act=127, time=5, rpt=0, type=kind, tail=0), tempo(120))
            seen = set()
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                if m.x[0x06]:
                    seen.add(m.x[R.PS])
                elif seen:
                    break
            return seen
        self.assertEqual(len(windows(R.DUB)), 1)
        self.assertGreater(len(windows(R.LAYER)), 1)

    def test_var_sets_how_long_the_old_layers_last(self):
        # Fed silence after the loop starts, each pass keeps 1 - IN of the last: A fades fastest, D slowest.
        def left(var):
            m = R.Model()
            x = noise(8, 16 * 2000)
            row = R.pblock(knobs(act=127, time=3, rpt=0, type=R.DUB, var=var, tail=127), tempo(60))
            b = 0
            while not m.x[0x06]:
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                b += 16
            s, w = m.x[R.PS] - m.x[0x00], m.x[R.PW] + 1
            e0 = sum(abs(m.ring[(s + i) % R.R]) for i in range(w))
            for _ in range(4 * w // 16):
                m.call([(0, 0)] * 16, row)
            return sum(abs(m.ring[(s + i) % R.R]) for i in range(w)) / e0
        kept = [left(v) for v in range(4)]
        self.assertEqual(kept, sorted(kept))
        self.assertLess(kept[0], 0.2)
        self.assertGreater(kept[3], 0.6)

    def test_other_loops_leave_the_ring_as_it_was(self):
        # Head 0's write back is s0 itself unless a DUB loop plays: a LAYER loop reads the ring and never changes it.
        m = R.Model()
        x = noise(9, 16 * 1500)
        row = R.pblock(knobs(act=127, time=2, type=R.LAYER))
        for b in range(0, len(x), 16):
            before = list(m.ring)
            w0 = m.x[0x02]
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            written = {(w0 + i) % R.R for i in range(17)}
            self.assertTrue(all(before[i] == m.ring[i] for i in range(R.R) if i not in written))

    def test_slide_glides_its_heads_evenly(self):
        # A both up an octave, B both down, C one up and one down: the change a block is x (1 + c), c = ln(T) x 16 / chunk.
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
            self.assertEqual((sign(m.x[0x63]), sign(m.x[0x68])), (up, down), v)
            self.assertEqual(m.x[0x6b], 0)                  # head 0 rests in SLIDE
            # the second loop starts half a window on, plus how late the start was (under a block), then a block played
            self.assertTrue(12 <= m.x[0x65] - (m.x[0x11] >> 1) <= 34, m.x[0x65] - (m.x[0x11] >> 1))
        # over a chunk an octave up lands near a rate of 2, evenly: half way it is near the square root of 2
        m = R.Model()
        m.x[0x34] = 4096
        c = m.glide(R.UP)
        rate, rates = R.ONE, []
        for _ in range(4096 // 16):
            rate = R.hi(R.mpy(rate, c) + R.ld(rate))
            rates.append(rate)
        self.assertAlmostEqual(rates[-1] / R.ONE, 2.0, delta=0.02)
        self.assertAlmostEqual(rates[len(rates) // 2 - 1] / R.ONE, 2 ** 0.5, delta=0.02)

    def test_a_head_is_silent_at_the_window_ends(self):
        # The fade by position: at either end of the window a head gives almost nothing, so a wrap is silent.
        m = R.Model()
        m.x[0x11] = 1000
        m.x[0x33] = 0x100000
        m.fade(1000)
        m.ring[:] = [0x200000] * R.R
        for pos, most in ((0, 0), (999, 0x40000), (500, 0x7fffff)):
            m.x[0x0d], m.x[0x0e], m.x[0x0f] = pos, 0, 0
            m.head(*R.HEADS[0])
            self.assertLessEqual(abs(m.x[0x55]), most, pos)
        self.assertGreater(m.x[0x55], 0x100000)          # in the middle it is whole

    def test_heads_take_the_newest_window_at_their_own_wraps(self):
        # LAYER over a slice of several chunks: each head changes over to the next chunk's window as it wraps, not
        # all at once, so for a while old and new loops sound together.
        m = R.Model()
        x = noise(10, 16 * 3000)
        row = R.pblock(knobs(act=127, time=4, rpt=1, type=R.LAYER, var=0), tempo(120))
        mixed = False
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            starts = {m.x[st] for st, *_ in R.HEADS}
            if m.x[0x06] and len(starts) > 1:
                mixed = True
        self.assertTrue(mixed)

    def test_layer_spreads_its_heads_with_wide(self):
        x = noise(11)
        l0, r0, _ = R.render(x, x, {0: knobs(act=127, time=1, mix=127, type=R.LAYER)})
        l1, r1, _ = R.render(x, x, {0: knobs(act=127, time=1, mix=127, type=R.LAYER, wide=127)})
        self.assertEqual(l0, r0)
        self.assertNotEqual(l1, r1)

    def test_a_head_past_a_shrunk_window_lands_on_its_start(self):
        # The newest window shrank under a head (RAND's repeat count, RPT or TIME turned): after the wrap it is still
        # past the end, so it lands at the start, where the fade is nothing; never a negative, inverted fade.
        m = R.Model()
        m.x[R.PW] = 986
        m.x[0x33] = 0x100000
        m.fade(986)
        m.ring[:] = [0x200000] * R.R
        m.x[0x0d], m.x[0x0e], m.x[0x0f] = 5000, 0, R.ONE
        m.head(*R.HEADS[0])
        self.assertEqual(m.x[0x0d], 0)
        self.assertGreaterEqual(m.x[0x55], 0)

    def test_short_windows_reach_full_level(self):
        # A window shorter than two minimum fades fades over half of itself, so its middle is whole.
        m = R.Model()
        m.x[R.PW] = 20
        m.x[0x33] = 0x020000
        m.fade(20)
        m.ring[:] = [0x200000] * R.R
        m.x[0x0d], m.x[0x0e], m.x[0x0f] = 9, 0, 0
        m.head(*R.HEADS[0])
        self.assertGreater(m.x[0x55], 0x1c0000)

    def test_a_chunk_lasts_its_grid_while_looping(self):
        # The chunk's last event takes what is left, so a loop's events add up to the chunk exactly (no drift).
        for kind, var in ((R.DUB, 1), (R.LAYER, 0)):
            m = R.Model()
            x = noise(13, 16 * 400)
            lengths, setrep = [], m.setrep
            def watched():
                setrep()
                lengths.append((m.x[0x09], m.x[0x19], m.x[0x34]))
            m.setrep = watched
            row = R.pblock(knobs(act=127, time=0, rpt=7, type=kind, var=var))
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                if lengths and lengths[-1][0] == 1:
                    break
            self.assertEqual(sum(l for _, l, _c in lengths), lengths[0][2], kind)

    def test_slide_glides_the_same_with_trig_splits(self):
        def rate(split):
            x = noise(15, 16 * 900)
            return R.render(x, x, {0: knobs(act=127, time=3, rpt=0, type=R.SLIDE, var=0)}, split=split)[2].x[0x62]
        self.assertAlmostEqual(rate(5) / rate(0), 1.0, delta=0.03)

    def test_a_head_fades_out_before_a_forced_changeover(self):
        # A slow head the writer is about to reach: its gain falls toward nothing inside the zone, and at the last
        # moment it takes the newest window at its start.
        m = R.Model()
        m.x[0x1d] = R.LAYER
        m.x[0x06] = 1                                 # a loop playing, with no event due during the test
        m.x[0x19], m.x[0x2c] = 0x100000, 1
        m.x[0x64] = R.QUARTER
        m.x[0x02] = 1000
        m.x[0x78] = m.x[0x00] + 1000 + 500          # 500 samples ahead of the writer: inside the zone
        m.x[R.PS] = m.x[0x00] + 100
        m.x[0x60] = 300
        p = R.pblock(knobs(act=0, type=R.LAYER))
        gains = []
        for _ in range(28):
            m.call([(0, 0)] * 16, p)
            gains.append(m.x[0x64])
        self.assertTrue(all(b <= a for a, b in zip(gains, gains[1:])))
        self.assertLess(gains[-1], R.QUARTER // 20)
        m.call([(0, 0)] * 16, p)                      # within NEAR of the writer now
        self.assertEqual((m.x[0x78], m.x[0x60]), (m.x[R.PS], 0))

    def test_tail_rings_on_after_a_loop(self):
        # Loops, then none from block 680: the last loop ends within a slice; TAIL 0 is a short release (gone a few
        # blocks on), and longer TAILs ring on for longer.
        x = noise(7)
        def ringing(tail, frm):
            rows = {0: knobs(act=127, time=1, mix=96, tail=tail), 680: knobs(act=0, time=1, mix=96, tail=tail)}
            out = R.render(x, x, rows)[0]
            return sum(1 for a, b in zip(x[16 * frm:], out[16 * frm:]) if abs(a - b) > 2)
        self.assertEqual(ringing(0, 900), 0)
        self.assertGreater(ringing(40, 900), 0)
        self.assertGreater(ringing(127, 900), ringing(40, 900))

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
