# SPDX-License-Identifier: MIT
"""Tests of Tapekeys' reference model."""
import math
import unittest

import reference as R

FS = 44100


def tone(hz, n, amp=0.5):
    return [int(amp * R.Q * math.sin(2 * math.pi * hz * i / FS)) for i in range(n)]


def knobs(**kw):
    k = list(R.DEFAULTS)
    for name, v in kw.items():
        k[R.KNOBS.index(name.upper())] = v
    return tuple(k)


def run(sig, k, tr=None, split=0, base=0x4000, sig_r=None):
    return R.render(sig, sig_r or sig, {0: k}, split=split, raws=tr, base=base)


def zc_freq(s, a, b):
    seg = s[a:b]
    ups = [i for i in range(1, len(seg)) if seg[i - 1] < 0 <= seg[i]]
    return FS * (len(ups) - 1) / (ups[-1] - ups[0])


def rms(s):
    return math.sqrt(sum(v * v for v in s) / max(1, len(s))) / R.Q


class Basics(unittest.TestCase):
    def test_dry_before_first_trig(self):
        x = tone(330, 16 * 200)
        l, r, _ = run(x, knobs(mech=127, sprd=127, gtup=127))
        self.assertEqual(l, x)

    def test_ring_fits_fx1(self):
        self.assertLessEqual(R.R, 3072)

    def test_caps_keep_head_in_ring(self):
        for t in range(12):
            total = R.CAPS[t] * (t + 1) * 44100 + R.GT
            self.assertLessEqual(total, R.DMAXQ)

    def test_counts(self):
        for d, c in zip(R.DEFAULTS, R.COUNTS):
            self.assertLess(d, c)
        for name in R.KNOBS + R.END_NAMES + R.TAPE_LABELS:
            self.assertLessEqual(len(name), 4)


class Notes(unittest.TestCase):
    def test_trig_at_its_sample(self):
        # SWEL 0, nothing else: the note's envelope starts at the trig's sample, not the block's start
        x = [R.Q // 2] * (16 * 40)
        k = knobs(swel=0, gtup=0, sprd=0, mech=0, tone=127)
        for sample in (9, 10):
            l, _, _ = run(x, k, R.trigs(10 ** 6, sample=sample, count=1, start=5))
            first = next(i for i, (a, b) in enumerate(zip(l, x)) if a != b)
            self.assertEqual(first, 5 * 16 + sample)     # dry up to the sample before, the note from its sample

    def test_trig_split_same_as_unsplit(self):
        x = tone(220, 16 * 300)
        tr = R.trigs(40, sample=6)
        k = knobs(mech=80)
        a = run(x, k, tr)[0]
        b = run(x, k, tr, split=6)[0]
        self.assertEqual(a, b)

    def test_trig_found_without_the_first_call(self):
        # a block whose a = 0 call never came: the a = 1 call alone still places its trig, and later trigs too
        x = tone(220, 16 * 400)
        k = knobs(swel=0, gtup=0, sprd=0, mech=0, clik=0, tape=0)
        m = R.Model()
        out = []
        for blk in range(400):
            fr = list(zip(x[blk * 16:blk * 16 + 16], x[blk * 16:blk * 16 + 16]))
            raw = {0x12: R.TRIG | 6} if blk % 100 == 3 else {}
            p = R.pblock(k, raw)
            if blk == 3:
                out += [None] * 6
                out += m.call(fr[6:], p, False)      # the a = 0 call is missing
            else:
                out += m.call(fr[:6], p, True) + m.call(fr[6:], p, False)
        self.assertEqual(m.x[R.STARTED], 1)
        self.assertGreater(rms([v[0] for v in out[303 * 16 + 400:303 * 16 + 4000]]), 0.1)   # the trig at block 303 heard

    def test_trig_bit_in_one_call_only(self):
        # the bit only in the block's first call, its sample in the second: the trig still fires, at the second's start
        for first_only in (True, False):
            m = R.Model()
            x = tone(220, 16 * 300)
            k = knobs(swel=0, gtup=0, sprd=0, mech=0, clik=0, tape=0)
            for blk in range(300):
                fr = list(zip(x[blk * 16:blk * 16 + 16], x[blk * 16:blk * 16 + 16]))
                trig = blk == 7
                pa = R.pblock(k, {0x12: R.TRIG | 9} if trig and first_only else {})
                pb = R.pblock(k, {0x12: R.TRIG | 9} if trig and not first_only else {})
                m.call(fr[:9], pa, True)
                m.call(fr[9:], pb, False)
                if blk == 7:
                    self.assertEqual(m.x[R.STARTED], 1)

    def test_trig_fires_once_while_its_bit_stays(self):
        m = R.Model()
        x = tone(220, 16)
        p = R.pblock(knobs(sprd=127), {0x12: R.TRIG})
        m.call(list(zip(x, x)), p)
        m.call(list(zip(x, x)), p)
        self.assertEqual(m.x[R.CNT], 32)                  # not restarted by the second call

    def test_empty_call(self):
        m = R.Model()
        self.assertEqual(m.call([], R.pblock(R.DEFAULTS, {0x12: R.TRIG})), [])

    def test_tape_runs_out_back_to_the_dry(self):
        # MIX 127 (the tape alone): the note, its mechanics and the clunk end; then the track's own sound is back,
        # within 1 LSB (the whole dry is FULL = 1 - 2^-23), so a trig that never fires leaves no silence
        x = tone(220, FS * 4)
        for end in (0, 1):
            k = knobs(tape=0, end=end, mech=127, mix=127)
            l, _, _ = run(x, k, R.trigs(10 ** 6, count=1))
            self.assertGreater(rms([a - b for a, b in zip(l[FS // 2:FS - 2000], x[FS // 2:FS - 2000])]), 0.1)
            back = int(3.2 * FS)                         # FADE's 250 ms and the dry's return beside it, to their snap
            self.assertLessEqual(max(abs(a - b) for a, b in zip(l[back:], x[back:])), 1, R.END_NAMES[end])

    def test_one_trig_never_leaves_the_track_silent(self):
        x = tone(220, FS * 4)
        l, _, _ = run(x, knobs(tape=0, mix=127), R.trigs(10 ** 6, count=1))
        for a in range(FS, 4 * FS - 4410, 4410):         # every 100 ms after the tape ran out
            self.assertGreater(rms(l[a:a + 4410]), 0.5 * rms(x[a:a + 4410]))

    def test_fade_slower_than_cut(self):
        # both bring the dry back alike, so their difference is the note alone: FADE still sounds where CUT ended
        x = tone(220, FS * 3)
        cut = run(x, knobs(tape=0, end=0, mech=0), R.trigs(10 ** 6, count=1))[0]
        fade = run(x, knobs(tape=0, end=1, mech=0), R.trigs(10 ** 6, count=1))[0]
        diff = [a - b for a, b in zip(fade, cut)]
        self.assertGreater(rms(diff[FS + 2000:FS + 6000]), 0.05)
        self.assertLess(rms(diff[int(2.8 * FS):]), 1e-5)

    def test_retrig_restarts_the_tape(self):
        x = tone(220, FS * 4)
        l, _, _ = run(x, knobs(tape=0, mech=0), R.trigs(FS * 2 // 16, count=2))
        self.assertGreater(rms(l[FS * 2 + 8000:FS * 3 - 2000]), 0.1)

    def test_swell(self):
        x = tone(220, FS)
        fast = run(x, knobs(swel=0, mech=0, gtup=0), R.trigs(10 ** 6, count=1))[0]
        slow = run(x, knobs(swel=127, mech=0, gtup=0), R.trigs(10 ** 6, count=1))[0]
        self.assertGreater(rms(fast[200:2000]), 3 * rms(slow[200:2000]))
        self.assertGreater(rms(slow[30000:40000]), 0.25)


class Pitch(unittest.TestCase):
    def test_getup_starts_flat(self):
        x = tone(440, FS)
        l, _, _ = run(x, knobs(gtup=127, sprd=0, mech=0, swel=0, tone=127), R.trigs(10 ** 6, count=1))
        early, late = zc_freq(l, 50, 1500), zc_freq(l, 20000, 40000)
        self.assertLess(early, 435)
        self.assertAlmostEqual(late, 440, delta=0.5)

    def test_spread_flat_and_varies(self):
        x = tone(440, FS * 6)
        k = knobs(tape=11, sprd=127, gtup=0, mech=0, swel=0, tone=127)
        tr = R.trigs(FS // 16, count=6)
        l, _, _ = run(x, k, tr)
        f = [zc_freq(l, i * FS + 8000, i * FS + 40000) for i in range(6)]
        self.assertTrue(all(v <= 440.05 for v in f))
        self.assertGreater(max(f) - min(f), 0.2)

    def test_offset_respects_ring(self):
        m = R.Model()
        x = tone(440, 16)
        for t in range(12):
            for _ in range(20):
                m.call(list(zip(x, x)), R.pblock(knobs(tape=t, sprd=127), {0x12: R.TRIG}))
                self.assertLessEqual(m.x[R.O], R.CAPS[t])


class Mechanics(unittest.TestCase):
    def test_mech_zero_is_silent_with_silence_in(self):
        z = [0] * (FS * 2)
        l, r, _ = run(z, knobs(mech=0, clik=0), R.trigs(400))
        self.assertFalse(any(l + r))

    def test_mech_noise_under_note_and_thump(self):
        z = [0] * FS
        l, _, _ = run(z, knobs(mech=127, clik=127, swel=0, tape=11), R.trigs(10 ** 6, count=1))
        self.assertGreater(rms(l[100:1500]), rms(l[20000:30000]))     # the thunk, then the running tape
        self.assertGreater(rms(l[20000:30000]), 0)

    def test_clik_apart_from_mech(self):
        z = [0] * FS
        tr = R.trigs(10 ** 6, count=1)
        none = run(z, knobs(mech=127, clik=0, swel=0, tape=11), tr)[0]
        full = run(z, knobs(mech=127, clik=127, swel=0, tape=11), tr)[0]
        only = run(z, knobs(mech=0, clik=127, swel=0, tape=11), tr)[0]
        self.assertGreater(rms(full[0:2000]), 2 * rms(none[0:2000]))     # CLIK makes the onset (6 dB over MECH full)
        self.assertGreater(rms(none[8000:16000]), 0)                       # MECH still runs under the note
        self.assertFalse(any(only[FS * 7 // 10:]))                         # the thunk is exactly 0 by 0.7 s

    def test_thunk_rises_without_a_click(self):
        z = [0] * 4000
        s = run(z, knobs(mech=0, clik=127, tape=11), R.trigs(10 ** 6, count=1))[0]
        peak = max(abs(v) for v in s)
        self.assertLess(max(abs(v) for v in s[:12]), peak / 8)            # it starts near 0, not at its peak

    def test_no_noise_before_trig(self):
        z = [0] * FS
        l, _, _ = run(z, knobs(mech=127, clik=127))
        self.assertFalse(any(l))


class Mix(unittest.TestCase):
    def test_mix_zero_is_nearly_dry(self):
        x = tone(220, FS)
        l, _, _ = run(x, knobs(mix=0, mech=0), R.trigs(10 ** 6, count=1))
        self.assertLess(max(abs(a - b) for a, b in zip(l[100:], x[100:])), 300)

    def test_fx1_reads_its_word(self):
        x = tone(220, 16 * 200)
        l, _, _ = run(x, knobs(), R.trigs(10 ** 6, count=1, start=3, word=0x18), base=0x1000)
        self.assertNotEqual(l, x)
        l2, _, _ = run(x, knobs(), R.trigs(10 ** 6, count=1, start=3, word=0x12), base=0x1000)
        self.assertEqual(l2, x)                           # FX1 ignores the FX2 word


if __name__ == "__main__":
    unittest.main()
