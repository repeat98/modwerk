#!/usr/bin/env python3
"""Cassettebox's model, tested on the host (no DSP tools): the constants follow their formulas, the tape behaves
as the README says (the dry 256 late, silence stays silent, each knob and deck changes the sound, AGE wears and
resets, the events happen), and nothing sticks off zero after the input stops. verify.py holds engine.asm to the
same model bit for bit."""
import math
import pathlib
import random
import sys
import unittest

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import reference as R  # noqa: E402

N = 16 * 1500


def noise(seed, n=N, amp=0.5):
    rnd = random.Random(seed)
    return [round(rnd.uniform(-amp, amp) * R.Q) for _ in range(n)]


def tone(hz=440, n=N, amp=0.4):
    return [round(amp * R.Q * math.sin(2 * math.pi * hz * i / R.FS)) for i in range(n)]


def knobs(base=R.DEFAULTS, **kw):
    row = list(base)
    for name, value in kw.items():
        row[R.KNOBS.index(name.upper())] = value
    return tuple(row)


QUIET = (0, 0, 0, 0, 0, 127, 0, 0, 0, 0, 0, 0)


def energy(v):
    return sum(a * a for a in v)


class Constants(unittest.TestCase):
    def test_formulas(self):
        self.assertEqual(R.CBUMP, round((1 - math.exp(-2 * math.pi * 110 / R.FS)) * R.Q))
        self.assertEqual(R.HFC[1], round((1 - math.exp(-2 * math.pi * 10000 / R.FS)) * R.Q))
        self.assertEqual(R.WOWR[0], round(0.55 * 16 / R.FS * R.Q))
        self.assertEqual(R.HISSB[2], round(10 ** (-16 / 20) * R.Q))

    def test_words_fit(self):
        for w in (R.THIRD, R.TONE_K, R.WEAR_HF, R.WEAR_DRV, R.DRVR, R.CLICK, R.CDECAY, R.GL_DECAY, R.CONTACT, R.GAP_DEPTH,
                  R.CBUMP, R.LCG_C, R.LFSR_TAPS, *R.WOWD, *R.FLTD, *R.WOWR, *R.FLTR, *R.DRVB, *R.HISSB, *R.HFC, *R.BUMP):
            self.assertTrue(-0x800000 <= w <= 0xffffff, hex(w))
        self.assertLess(R.LCG_A, 0x800000)

    def test_ring_and_delays(self):
        self.assertEqual(R.RING, 1024)
        self.assertLessEqual(R.DMAX >> 12, 511 - 16)   # a call writes left's 16 frames before right reads
        self.assertGreaterEqual(R.DMIN >> 12, 2)
        # the largest swing never reaches the clamp: full wear doubles drift and flutter; the sine swings the drift, the
        # wander half of it, then flutter, the largest hiccup and WIDE's azimuth
        for d in range(len(R.DECKS)):
            swing = (2 * R.WOWD[d] + R.WOWD[d] + 2 * R.FLTD[d] + R.HICCUP + R.AZ) >> 12
            self.assertLessEqual(swing, R.D0 - (R.DMIN >> 12), R.DECKS[d])
            self.assertLessEqual(R.D0 + swing, R.DMAX >> 12, R.DECKS[d])

    def test_the_random_source_is_maximal(self):
        # a short cycle would make some events impossible: the LFSR must not repeat within a million steps
        m = R.Model()
        start = m.x[0x05]
        for _ in range(1 << 20):
            m.rand()
            self.assertNotEqual(m.x[0x05], start)

    def test_sine(self):
        for k in range(16):
            ph = k / 16
            self.assertAlmostEqual(R.sine(int(ph * R.Q)) / R.Q, -math.cos(2 * math.pi * ph), delta=0.03)


class Behaviour(unittest.TestCase):
    def test_mix_0_is_the_dry_256_late(self):
        x = noise(1)
        l, r, _m = R.render(x, x, {0: knobs(mix=0)})
        self.assertEqual(l, ([0] * R.D0 + x)[:N])

    def test_silence_stays_silent(self):
        z = [0] * N
        l, r, _m = R.render(z, z, {0: knobs((127,) * 12, hiss=0, dust=0, age=0, deck=2)})
        self.assertFalse(any(l + r))

    def test_hiss_and_dust_sound_on_silence(self):
        z = [0] * N
        for name in ("hiss", "dust"):
            l, r, _m = R.render(z, z, {0: knobs(QUIET, **{name: 127})})
            self.assertTrue(any(l), name)

    def test_the_tail_ends_in_exact_silence(self):
        x = noise(2, 4410) + [0] * (16 * 6000)
        for d in range(4):
            l, r, _m = R.render(x, x, {0: knobs((127,) * 12, hiss=0, dust=0, age=0, deck=d)})
            self.assertFalse(any(l[-22050:] + r[-22050:]), R.DECKS[d])

    def test_every_knob_changes_the_sound(self):
        x = tone(n=16 * 1500)   # long enough for the rarer events (GAPS, GLCH and DUST go by the knob squared)
        base = R.render(x, x, {0: knobs(QUIET, deck=1)})[:2]
        for name in R.KNOBS:
            if name in ("MIX", "DECK"):
                continue
            out = R.render(x, x, {0: knobs(QUIET, deck=1, **{name.lower(): 127})})[:2]
            self.assertNotEqual(out, base, name)

    def test_decks_differ(self):
        x = noise(3)
        outs = [R.render(x, x, {0: knobs(deck=d)})[0] for d in range(4)]
        self.assertEqual(len({tuple(o) for o in outs}), 4)
        # POCKT is the darkest: least energy in the sample-to-sample differences
        hf = [energy([b - a for a, b in zip(o, o[1:])]) / energy(o) for o in outs]
        self.assertGreater(hf[0], hf[1])
        self.assertGreater(hf[1], hf[2])
        # VHS is thin: the least energy below 150 Hz for its level
        # (a two-pole 150 Hz low-pass in plain Python: CI's host tests have no numpy)
        k = 1 - math.exp(-2 * math.pi * 150 / R.FS)
        lows = []
        for o in outs:
            s1 = s2 = 0.0
            low = []
            for v in o:
                s1 += k * (v - s1)
                s2 += k * (s1 - s2)
                low.append(s2)
            lows.append(energy(low) / energy(o))
        self.assertEqual(min(range(4), key=lambda d: lows[d]), 3)

    def test_wide_parts_the_channels(self):
        x = tone()
        l, r, _m = R.render(x, x, {0: knobs(QUIET, drft=80, flut=80)})
        self.assertEqual(l, r)
        l, r, _m = R.render(x, x, {0: knobs(QUIET, drft=80, flut=80, wide=127)})
        self.assertNotEqual(l, r)

    def test_age_wears_and_resets(self):
        m = R.Model()
        row = R.pblock(knobs(age=127))
        for _ in range(1000):
            m.call([(0, 0)] * 16, row)
        self.assertGreater(m.x[0x04], 0)
        # full wear in about 95 s at 127: 1000 calls is 0.36 s
        self.assertAlmostEqual(m.x[0x04] / 0x7fffff, 1000 / (95 * R.FS / 16), delta=0.002)
        m.call([(0, 0)] * 16, R.pblock(knobs(age=0)))
        self.assertEqual(m.x[0x04], 0)

    def test_a_worn_tape_degrades_from_zero(self):
        # every artifact knob at 0: once worn, the tape still hisses, crackles, drops out and glitches
        m = R.Model()
        m.x[0x04] = 0x7fffff
        z = [(0, 0)] * 16
        row = R.pblock(knobs(QUIET, age=127))
        sound = dips = 0
        for _ in range(10000):
            out = m.call(z, row)
            sound += any(l for l, _r in out)
            dips += m.x[0x1e] < 0x7fffff
        self.assertGreater(sound, 1000)
        self.assertGreater(dips, 100)

    def test_the_knobs_are_the_destination(self):
        # AGE above 0: a fresh tape starts clean, reaches the knobs at half wear and twice them worn out
        def hiss_at(wear, age):
            m = R.Model()
            m.x[0x04] = wear
            m.call([(0, 0)] * 16, R.pblock(knobs(QUIET, hiss=64, age=age)))
            return m.x[0x1c]
        at_once = hiss_at(0, 0)
        self.assertEqual(hiss_at(0, 1), 0)
        # plus the worn tape's own hiss (16 at full wear): (64 + 8) / 64 at half, (64 + 16) x 2 / 64 worn out
        self.assertAlmostEqual(hiss_at(0x400000, 1) / at_once, 72 / 64, delta=0.05)
        self.assertAlmostEqual(hiss_at(0x7fffff, 1) / at_once, 160 / 64, delta=0.08)

    def test_loud_highs_dull_and_the_hiss_breathes(self):
        # a loud input closes the top (more with DRIV) and lifts the hiss a little; in silence the hiss stays (0.7)
        def figures(level, driv):
            m = R.Model()
            amp = int(level * R.Q)
            row = R.pblock(knobs(QUIET, hiss=64, driv=driv))
            for _ in range(200):
                m.call([(amp, amp)] * 16, row)
            return m.x[0x1a], m.x[0x1c]
        quiet_top, quiet_hiss = figures(0.0, 127)
        loud_top, loud_hiss = figures(0.9, 127)
        loud_top_clean, _ = figures(0.9, 0)
        self.assertLess(loud_top, quiet_top * 0.5)
        self.assertEqual(loud_top_clean, quiet_top)
        self.assertGreater(loud_hiss, quiet_hiss * 1.3)
        self.assertGreater(quiet_hiss, loud_hiss * 0.65)

    def test_the_hiss_is_heard_and_bright(self):
        # HISS 127 on HOME, nothing in: plainly audible (over -45 dBFS RMS), and brighter than white noise through the
        # deck's top: more energy in the sample-to-sample difference than in the samples themselves
        z = [0] * N
        l, _r, _m = R.render(z, z, {0: knobs(QUIET, hiss=127, deck=1)})
        tail = l[N // 2:]
        rms = math.sqrt(energy(tail) / len(tail)) / R.Q
        self.assertGreater(20 * math.log10(rms), -45)
        diff = [b - a for a, b in zip(tail, tail[1:])]
        self.assertGreater(energy(diff), energy(tail))

    def test_the_hiss_is_even_left_and_right(self):
        z = [0] * N
        l, r, _m = R.render(z, z, {0: knobs(QUIET, hiss=127)})
        self.assertAlmostEqual(energy(l) / energy(r), 1, delta=0.15)

    def test_each_instance_its_own_randomness(self):
        z = [0] * N
        a = R.render(z, z, {0: knobs(QUIET, hiss=64)}, base=0x4000)[0]
        b = R.render(z, z, {0: knobs(QUIET, hiss=64)}, base=0x1c00)[0]
        self.assertNotEqual(a, b)

    def test_a_sudden_knob_never_lurches_the_head(self):
        # DRFT 0 to 127 on POCKT in one call: the head moves at most STEPMAX a sample
        m = R.Model()
        for blk in range(600):
            row = R.pblock(knobs(QUIET, deck=2, drft=0 if blk < 300 else 127, flut=0 if blk < 300 else 127))
            before = (m.x[0x06], m.x[0x07])
            m.call([(0, 0)] * 16, row)
            for ch in (0, 1):
                self.assertLessEqual(abs(m.x[0x06 + ch] - before[ch]), 16 * R.STEPMAX)

    def test_splits_do_not_speed_the_drift(self):
        m1, m2 = R.Model(), R.Model()
        row = R.pblock(knobs(QUIET, drft=64))
        for _ in range(200):
            m1.call([(0, 0)] * 16, row)
            m2.call([(0, 0)] * 5, row)
            m2.call([(0, 0)] * 11, row)
        self.assertLess(abs(m1.x[0x0a] - m2.x[0x0a]), 200 * 2)

    def test_the_level_follower_hears_both_channels(self):
        m = R.Model()
        row = R.pblock(knobs(QUIET, hiss=64, driv=127))
        amp = int(0.9 * R.Q)
        for _ in range(200):
            m.call([(0, amp)] * 16, row)
        self.assertGreater(m.x[0x61], 0x600000)

    def test_wear_darkens_and_raises_hiss(self):  # noqa: the wear's darkening and hiss's growth
        m = R.Model()
        fresh = (m.x[0x1a], m.x[0x1c])
        row = R.pblock(knobs(age=127, hiss=64))
        m.call([(0, 0)] * 16, row)
        fresh = (m.x[0x1a], m.x[0x1c])
        m.x[0x04] = 0x7fffff
        m.call([(0, 0)] * 16, row)
        self.assertLess(m.x[0x1a], fresh[0])
        self.assertGreater(m.x[0x1c], fresh[1])

    def test_dropouts_and_glitches_happen(self):
        m = R.Model()
        dips = hiccups = 0
        row = R.pblock(knobs(QUIET, gaps=127, glch=127))
        for _ in range(20000):
            m.call([(0, 0)] * 16, row)
            dips += m.x[0x1e] < 0x7fffff
            hiccups += abs(m.x[0x1f]) > 4096   # the head more than a sample off its course
        self.assertGreater(dips, 1000)
        self.assertGreater(hiccups, 20)

    def test_events_are_rare_at_low_settings(self):
        # by the knob squared: at 16 a dropout starts about 64 times less often than at 127
        def starts(gaps):
            m, n, prev = R.Model(), 0, 0
            row = R.pblock(knobs(QUIET, gaps=gaps))
            for _ in range(10000):
                m.call([(0, 0)] * 16, row)
                n += m.x[0x1d] > prev
                prev = m.x[0x1d]
            return n
        hi, lo = starts(127), starts(16)
        # at 127 a running dropout holds off the next, so the ratio stays under the squared 64
        self.assertGreater(hi, 15 * max(lo, 1))

    def test_dropouts_glide(self):
        # a dropout moves the gain at most about a 512th of the way a sample (no click); a lost head contact glides
        # eight times faster, at most a 64th, and so reaches near its 0.1
        def worst_step(**kw):
            m = R.Model()
            row = R.pblock(knobs(QUIET, **kw))
            worst, low = 0, 0x7fffff
            for _ in range(5000):
                before = m.x[0x14]
                m.call([(0, 0)] * 16, row)
                worst = max(worst, abs(m.x[0x14] - before))
                low = min(low, m.x[0x14])
            return worst, low
        gap, _ = worst_step(gaps=127)
        self.assertLess(gap, 0x7fffff * 16 // 512 + 64)
        contact, low = worst_step(glch=127)
        self.assertLess(contact, 0x7fffff * 16 // 64 + 64)
        self.assertGreater(contact, 0x7fffff * 16 // 512 + 64)
        self.assertLess(low, 0x1c0000)     # a lost contact dips below 0.22 (it reached 0.3 to 0.5 at the slow glide)

    def test_low_age_still_wears(self):
        # wear's speed is AGE + 16: AGE 11 (the slowest; 1-10 hold) wears 27/143 as fast as 127, half wear in about 3.8 minutes
        def wear(age, calls=2000):
            m = R.Model()
            row = R.pblock(knobs(QUIET, age=age))
            for _ in range(calls):
                m.call([(0, 0)] * 16, row)
            return m.x[0x04]
        self.assertAlmostEqual(wear(11) / wear(127), 27 / 143, places=2)
        half = 0x400000 / (wear(11) / 2000) * 16 / R.FS
        self.assertTrue(200 < half < 260, half)

    def test_age_1_to_10_hold_the_wear(self):
        # wear at 127 for a while; AGE 1 to 10 hold it exactly (and the knobs' share with it); 11 and 127 wear on; 0 resets
        m = R.Model()
        worn = R.pblock(knobs(QUIET, gaps=64, age=127))
        for _ in range(5000):
            m.call([(0, 0)] * 16, worn)
        w = m.x[0x04]
        self.assertGreater(w, 0)
        for age in range(1, 11):
            for _ in range(500):
                m.call([(0, 0)] * 16, R.pblock(knobs(QUIET, gaps=64, age=age)))
                self.assertEqual(m.x[0x04], w)
                self.assertEqual(m.x[0x01], w)
        m.call([(0, 0)] * 16, R.pblock(knobs(QUIET, gaps=64, age=11)))
        self.assertGreater(m.x[0x04], w)
        w = m.x[0x04]
        m.call([(0, 0)] * 16, worn)
        self.assertGreater(m.x[0x04], w)
        m.call([(0, 0)] * 16, R.pblock(knobs(QUIET, gaps=64)))
        self.assertEqual(m.x[0x04], 0)

    def test_pinch_roller_thumps(self):
        # FLUT 127 on a fresh tape: the level dips about 6 % once a turn (about 0.9 Hz), and rests at 1 between
        m = R.Model()
        row = R.pblock(knobs(QUIET, flut=127))
        levels = []
        for _ in range(int(R.FS / 16 * 3)):
            m.call([(0, 0)] * 16, row)
            levels.append(m.x[0x63])
        lo = min(levels)
        self.assertTrue(0x7fffff * 0.93 < lo < 0x7fffff * 0.96, lo / 0x7fffff)
        self.assertEqual(max(levels), 0x7fffff)
        dips = sum(1 for a, b in zip(levels, levels[1:]) if a == 0x7fffff and b < a)
        self.assertIn(dips, (2, 3))

    def test_a_worn_tape_is_quieter_and_thinner(self):
        # full wear: the level at most 0.7 plus the roller's dip, and the bump 0.3 lower
        m = R.Model()
        m.x[0x04] = 0x7fffff
        m.x[0x2d] = 0xffffff
        row = R.pblock(knobs(QUIET, age=127, deck=1))
        m.call([(0, 0)] * 16, row)
        self.assertLessEqual(m.x[0x63], 0x7fffff * 0.7 + 2)
        self.assertLess(m.x[0x1b], R.BUMP[1] - 0x260000)

    def test_uneven_heads(self):
        # a fresh tape: both heads alike; worn out: the right head's top and level lower than the left's
        m = R.Model()
        m.call([(0, 0)] * 16, R.pblock(knobs(QUIET)))          # AGE 0: no wear
        self.assertEqual(m.x[0x66], m.x[0x1a])
        self.assertEqual(m.x[0x6f], 0)
        row = R.pblock(knobs(QUIET, age=127))
        m.x[0x04], m.x[0x2d] = 0x7fffff, 0xffffff
        for _ in range(int(R.FS / 16 * 5)):
            m.call([(0, 0)] * 16, row)
            self.assertLess(m.x[0x66], m.x[0x1a])
            self.assertGreater(m.x[0x6f], 0)

    def test_creases_pass_with_gaps(self):
        # GAPS 127 on a fresh tape: creases come by now and then, each 70 to 130 ms; GAPS 0, none
        def creases(gaps):
            m = R.Model()
            row = R.pblock(knobs(QUIET, gaps=gaps))
            n, prev, longest = 0, 0, 0
            for _ in range(int(R.FS / 16 * 3)):   # 3 s: about 11 creases at GAPS 127
                m.call([(0, 0)] * 16, row)
                n += m.x[0x6a] > prev
                longest = max(longest, m.x[0x6a])
                prev = m.x[0x6a]
            return n, longest
        n, longest = creases(127)
        self.assertGreater(n, 3)
        self.assertLessEqual(longest, R.CR_LEN + R.CR_RANGE)
        self.assertEqual(creases(0)[0], 0)

    def test_the_head_stays_in_its_line(self):
        x = noise(4, 16 * 3000)
        m = R.Model()
        row = R.pblock(knobs((127,) * 12, deck=2))
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            for d in (0x06, 0x07):
                self.assertTrue(R.DMIN - (1 << 12) <= m.x[d] <= R.DMAX + (1 << 12), hex(m.x[d]))


if __name__ == "__main__":
    unittest.main(verbosity=1)
