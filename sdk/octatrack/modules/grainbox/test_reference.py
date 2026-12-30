#!/usr/bin/env python3
"""Grainbox's host test: no DSP tools, no firmware. reference.py's constants against their formulas, and the
model's behaviour: textures happen as often as ACT asks, every TYPE and VAR changes the sound, grains come from
somewhere new each time, silence stays silent, ACT 0 and MIX 0 leave the track alone. verify.py holds engine.asm to the same model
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
    names = {"time": 0, "act": 1, "shap": 2, "rpt": 3, "mix": 4, "tail": 5, "type": 6, "tone": 7, "var": 8,
             "wide": 9, "blur": 10, "fdbk": 11}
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
        self.assertEqual(list(R.SPARK_A), n["SPARK_A"])
        self.assertEqual(list(R.ORBITS), n["ORBITS"])

    def test_engine_carries_the_same_hex(self):
        text = (HERE / "engine.asm").read_text().lower()
        # TIME's dividends: the first in the engine, each next one twice the last (asl by TIME).
        first = R.TIME_DIVIDENDS[0][1]
        self.assertEqual([(h << 24) | l for h, l in R.TIME_DIVIDENDS], [first << k for k in range(6)])
        for w in [first] + list(R.T0) + list(R.ORBITS) + list(R.SPARK_A) + list(R.SPARK_B) + list(R.SPARK_C) + [
                R.REVERSE, R.DETUNE, R.FEED, R.SEED, R.LFSR_TAPS, R.ACT_SCALE, R.TAIL_MIN,
                R.TAIL_RANGE, R.TAIL_END, R.THIRD]:
            self.assertRegex(text, rf"#>\${w:06x},|#\$0?{w >> 16:x}," if w & 0xffff == 0 else rf"#>\${w:06x},")   # or its short immediate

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

    def test_a_head_past_a_shrunk_window_lands_on_its_start(self):
        # The newest window shrank under a head (RPT or TIME turned): after the wrap it is still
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
        for kind, var in ((R.SPARK, 1), (R.CLOUD, 0)):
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

    def test_a_head_fades_out_before_a_forced_changeover(self):
        # A slow head the writer is about to reach: its gain falls toward nothing inside the zone, and at the last
        # moment it takes the newest window at its start.
        m = R.Model()
        m.x[0x1d] = R.CLOUD
        m.x[0x06] = 1                                 # a loop playing, with no event due during the test
        m.x[0x19], m.x[0x2c] = 0x100000, 1
        m.x[0x64] = R.QUARTER
        m.x[0x02] = 1000
        m.x[0x78] = m.x[0x00] + 1000 + 500          # 500 samples ahead of the writer: inside the zone
        m.x[R.PS] = m.x[0x00] + 100
        m.x[0x60] = 300
        p = R.pblock(knobs(act=0, type=R.CLOUD))
        gains = []
        for _ in range(28):
            m.call([(0, 0)] * 16, p)
            gains.append(m.x[0x64])
        self.assertTrue(all(b <= a for a, b in zip(gains, gains[1:])))
        self.assertLess(gains[-1], R.QUARTER // 20)
        m.call([(0, 0)] * 16, p)                      # within NEAR of the writer now
        self.assertEqual((m.x[0x78], m.x[0x60]), (m.x[R.PS], 0))

    def test_the_grain_follows_shap(self):
        # The first call after init has every rate 0, the slowest class: SHAP 127 is capped at CAP_QUARTER there.
        for shap, want in ((0, 441), (127, R.CAP_QUARTER)):
            m = R.Model()
            m.call([(0, 0)], R.pblock(knobs(shap=shap)))
            self.assertEqual(m.x[0x16], want, shap)
            self.assertEqual(m.x[R.PW], want - 1)

    def test_grains_come_from_somewhere_new(self):
        # Every call a new piece of recent audio is the newest window, behind the writer by a grain and 64 samples at
        # least and the reach at most; the heads change over to it at their own wraps, so their windows differ.
        m = R.Model()
        x = noise(20, 16 * 1500)
        row = R.pblock(knobs(act=127, time=1, rpt=3, shap=40, type=R.CLOUD))
        starts, behind, mixed = set(), [], False
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            starts.add(m.x[R.PS])
            d = (m.x[0x02] - m.x[0x6e]) % R.R
            behind.append(d)
            if m.x[0x06] and len({m.x[st] for st, *_ in R.HEADS}) > 1:
                mixed = True
        g = m.x[0x16]
        self.assertGreater(len(starts), 1000)
        top = R.R - m.x[0x5b] - R.MARGIN
        self.assertTrue(all(g + 64 - 16 <= d <= g + 64 + min(4 * R.SPRAY, top) + 16 for d in behind), (min(behind), max(behind)))
        self.assertTrue(mixed)

    def test_orbit_sweeps_back_and_forth(self):
        m = R.Model()
        x = noise(21, 16 * 4000)
        row = R.pblock(knobs(act=127, time=1, rpt=7, shap=40, type=R.ORBIT, var=1))
        phases = []
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            phases.append(m.x[R.PHASE])
        self.assertGreater(m.x[R.SWEEP], 0)
        self.assertTrue(any(b < a for a, b in zip(phases, phases[1:])))   # it wrapped: a whole sweep went by
        self.assertGreater(max(phases), 0x600000)

    def test_spark_onsets_set_every_head_and_pluck(self):
        # Each onset: every head on the newest window at its start (as late as the event), at the onset's step (the
        # second reversed, the third an octave down), the level whole and falling at TAIL's rate.
        m = R.Model()
        x = noise(22, 16 * 800)
        row = R.pblock(knobs(act=127, time=2, rpt=3, type=R.SPARK, var=0))
        seen, setrep = [], m.setrep
        def watched():
            setrep()
            seen.append((m.x[0x15], m.x[0x20], [m.x[st] for st, *_ in R.HEADS], m.x[R.PS],
                         [m.x[rt] for *_a, rt, _g, _o in R.HEADS], m.x[0x0a]))
        m.setrep = watched
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
        self.assertTrue(seen)
        for level, target, starts, ps, rates, k in seen:
            self.assertEqual((level, target), (0x7fffff, 0))
            self.assertEqual(set(starts), {ps})
            self.assertEqual(rates, [R.SPARK_A[k & 3], -R.SPARK_A[k & 3], R.SPARK_A[k & 3] >> 1])

    def test_cloud_d_is_deep_and_clean(self):
        m = R.Model()
        x = noise(23, 16 * 600)
        row = R.pblock(knobs(act=127, time=1, type=R.CLOUD, var=3))
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            if m.x[0x06]:
                break
        self.assertEqual((m.x[0x12], m.x[0x2d], m.x[0x3e]), R.DEEP)

    def test_act_127_plays_every_slice(self):
        m = R.Model()
        m.call([(0, 0)], R.pblock(knobs(act=127)))
        self.assertEqual(m.x[0x1f], 0x7fffff)

    def test_grains_detune_a_little(self):
        # One head a call wanders around its rate before detune, never more than 15 cents.
        m = R.Model()
        x = noise(24, 16 * 900)
        row = R.pblock(knobs(act=127, time=1, type=R.CLOUD, var=0))
        ratios = set()
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            if m.x[0x06]:
                for base, (_st, _ph, _pl, rt, _g, _o) in zip(R.BASES, R.HEADS):
                    ratios.add(m.x[rt] / m.x[base])
        self.assertGreater(len(ratios), 10)
        self.assertTrue(all(abs(r - 1) <= 2 ** (15 / 1200) - 1 + 1e-6 for r in ratios))

    def test_feedback_feeds_the_ring_but_not_the_silence_watch(self):
        # FDBK writes a share of the last sample's grains into the ring; the silence watch still hears only the input.
        m = R.Model()
        m.x[0x31], m.x[0x50] = 0x400000, R.FEED
        m.x[0x2c] = m.x[0x47] = 1
        before = m.x[0x02]
        m.sample(0, 0)
        self.assertEqual(m.writes, [(before, R.lim(R.mpy(0x400000, R.FEED)))])
        self.assertEqual(m.x[0x54], 0)

    def test_tone_darkens_the_grains(self):
        # TONE 127 is (nearly) open; TONE 0 keeps far less of a bright texture's energy.
        x = noise(26, 16 * 1500)
        energy = {}
        for t in (0, 127):
            l, r, _m = R.render(x, x, {0: knobs(act=127, time=1, mix=127, type=R.CLOUD, tone=t)})
            energy[t] = sum(v * v for v in l)
        self.assertGreater(energy[127], 0)
        self.assertLess(energy[0], energy[127] / 4)

    def test_fdbk_127_freezes_the_ring(self):
        # At 127 the writer stops: the ring holds the moment and the grains keep playing from it.
        m = R.Model()
        x = noise(27, 16 * 1200)
        frozen = None
        for b in range(0, len(x), 16):
            k = 127 if b >= 16 * 800 else 90
            out = m.call([(x[b + i], x[b + i]) for i in range(16)], R.pblock(knobs(act=127, time=1, mix=127, fdbk=k)))
            if b == 16 * 800:
                frozen = (m.x[0x02], list(m.ring))
        # Not one word changes, the one the stopped writer rests on included.
        self.assertEqual(m.x[0x02], frozen[0])
        changed = [i for i, (a, b) in enumerate(zip(m.ring, frozen[1])) if a != b]
        self.assertEqual(changed, [])
        self.assertTrue(any(l for l, _r in out))

    def test_a_texture_swells_in_at_tails_rate(self):
        # CLOUD and ORBIT rise as slowly as they fade: at TAIL 127 the level is still low 50 ms in.
        levels = {}
        for tail in (0, 127):
            m = R.Model()
            x = noise(28, 16 * 2000)
            row = R.pblock(knobs(act=127, time=1, type=R.CLOUD, tail=tail))
            started = None
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
                if m.x[0x06] and started is None:
                    started = b
                if started is not None and b - started >= 2205:
                    break
            levels[tail] = m.x[0x15]
        self.assertGreater(levels[0], 0x780000)
        self.assertLess(levels[127], 0x200000)

    def test_grains_reach_130_ms_unless_a_head_is_slow(self):
        # SHAP 127: 130 ms when every head runs at full speed or faster; a half-speed head (CLOUD D) caps it so the
        # spray keeps an eighth of the ring.
        for var, want in ((0, R.GRAIN_MIN + R.hi(R.mpy(0x7f0000, R.GRAIN_RANGE))), (3, R.CAP_SLOW)):
            m = R.Model()
            x = noise(29, 16 * 900)
            row = R.pblock(knobs(act=127, time=1, shap=127, type=R.CLOUD, var=var))
            for b in range(0, len(x), 16):
                m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            self.assertAlmostEqual(m.x[0x16], want, delta=1)
            self.assertGreaterEqual(R.R - m.x[0x5b] - R.MARGIN, R.R // 8)

    def test_quarter_speed_heads_get_five_grains_of_ring(self):
        # ORBIT D's random speeds include a quarter: the grain is capped so five grains and an eighth of the ring fit,
        # and no sounding head is forced out by the writer at SHAP 127, RPT 8.
        m = R.Model()
        x = noise(31, 16 * 4000)
        row = R.pblock(knobs(act=127, time=2, shap=127, rpt=7, type=R.ORBIT, var=3))
        cut = 0
        for b in range(0, len(x), 16):
            rmin = min(abs(m.x[rt]) for rt in (0x0f, 0x62, 0x67))   # the cap reads the rates the call starts with
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            if rmin < R.QSPEED:
                self.assertLessEqual(m.x[0x16], R.CAP_QUARTER)
            if m.x[0x06]:
                for st, *_r in R.HEADS:
                    if m.distance(m.x[st]) <= R.NEAR:
                        cut += 1
        self.assertGreaterEqual(R.R - 5 * R.CAP_QUARTER - R.MARGIN, R.R // 8)
        self.assertLess(cut, 20)

    def test_shap_glides(self):
        # A jump in SHAP moves the grain 16 samples a call at most (a lock or a turn never clicks).
        m = R.Model()
        x = noise(32, 16 * 400)
        for b in range(0, len(x), 16):
            shap = 0 if b < 16 * 200 else 127
            before = m.x[0x16]
            m.call([(x[b + i], x[b + i]) for i in range(16)], R.pblock(knobs(act=127, time=1, shap=shap)))
            if b > 16 * 2:
                self.assertLessEqual(abs(m.x[0x16] - before), R.GLIDE)

    def test_shap_glides_as_fast_with_trig_splits(self):
        # A block a trig splits moves the grain by its 16 samples too, never faster than the writer runs.
        x, ends = noise(32, 16 * 200), []
        for split in (0, 1, 5, 15):
            m, path = R.Model(), []
            for b in range(200):
                fr = [(x[16 * b + i], x[16 * b + i]) for i in range(16)]
                p = R.pblock(knobs(act=127, time=0, shap=0 if b < 100 else 127))
                for part in ([fr[:split], fr[split:]] if split else [fr]):
                    before = m.x[0x16]
                    m.call(part, p)
                    if before:
                        self.assertLessEqual(m.x[0x16] - before, len(part))
                path.append(m.x[0x16])
            ends.append(path[110])
        self.assertEqual(len(set(ends)), 1, ends)

    def test_the_freeze_is_endless(self):
        # FDBK 127 at ACT 64: after the input stops, the frozen texture still plays every slice, well past 4 s.
        m = R.Model()
        x = noise(33, 16 * 1500) + [0] * (16 * 16000)
        row = lambda f: R.pblock(knobs(act=64, time=1, mix=127, fdbk=f))
        playing = 0
        for b in range(0, len(x), 16):
            f = 90 if b < 16 * 1200 else 127
            out = m.call([(x[b + i], x[b + i]) for i in range(16)], row(f))
            if b > 16 * 14000 and any(l for l, _r in out):
                playing += 1
        self.assertGreater(playing, 1500)

    def test_tone_darkens_the_side_too(self):
        # With WIDE up, TONE 0 leaves far less of the side's energy than TONE 127.
        x = noise(34, 16 * 1500)
        side = {}
        for t in (0, 127):
            l, r, _m = R.render(x, x, {0: knobs(act=127, time=1, mix=127, wide=127, type=R.CLOUD, tone=t)})
            side[t] = sum((a - b) ** 2 for a, b in zip(l, r))
        self.assertGreater(side[127], 0)
        self.assertLess(side[0], side[127] / 4)

    def test_blur_diffuses_without_gain(self):
        # BLUR 127 changes the grains (the all-passes smear them) but keeps their energy within a few dB.
        x = noise(30, 16 * 1500)
        out = {}
        for b in (0, 127):
            l, r, _m = R.render(x, x, {0: knobs(act=127, time=1, mix=127, type=R.CLOUD, blur=b)})
            out[b] = l
        e0, e1 = sum(v * v for v in out[0]), sum(v * v for v in out[127])
        self.assertNotEqual(out[0], out[127])
        self.assertTrue(0.5 < e1 / e0 < 2, e1 / e0)

    def test_each_grain_gets_its_own_place(self):
        m = R.Model()
        x = noise(25, 16 * 1500)
        row = R.pblock(knobs(act=127, time=1, type=R.CLOUD, wide=127))
        pans = set()
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            pans.add(tuple(m.x[h] for h in R.PANS))
        self.assertGreater(len(pans), 20)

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
        row = R.pblock(knobs(act=40, tail=127, time=4, rpt=0, type=R.CLOUD), tempo(95))
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            froze = froze or (m.x[0x03] == 0)
        # Grainbox's newest window moves with the writer and its heads keep taking it, so it seldom needs to freeze;
        # when it does, no texture starts on the frozen ring.
        self.assertTrue(seen and all(seen))

    def test_silence_stays_silent(self):
        z = [0] * N
        for t in range(3):
            out = R.render(z, z, {0: R.DEAREST[:6] + (t,) + R.DEAREST[7:]})
            self.assertFalse(any(out[0]) or any(out[1]), t)


if __name__ == "__main__":
    unittest.main()
