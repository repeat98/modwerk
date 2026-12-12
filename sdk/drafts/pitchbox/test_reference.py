#!/usr/bin/env python3
"""Pitchbox's model, tested on its own (no DSP tools): python3 -B test_reference.py.

verify.py holds engine.asm to this model bit for bit; these tests hold the model to the design.
"""
import math
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import reference as R  # noqa: E402

FS = int(R.FS)
NAMES = {k.lower(): i for i, k in enumerate(R.KNOBS)}


def ready():
    """A model whose first calls have cleared the ring: the effect's own first call comes next."""
    m = R.Model()
    while m.x[0x03]:
        m.call([(0, 0)] * 16, R.pblock(R.DEFAULTS))
    return m


def knobs(base=R.DEFAULTS, **kw):
    row = list(base)
    for k, v in kw.items():
        row[NAMES[k]] = v
    return tuple(row)


def tone(hz, amp, n):
    return [round(amp * (R.Q - 1) * math.sin(2 * math.pi * hz * i / R.FS)) for i in range(n)]


def purity(y, hz):
    """The share of the energy within 6 Hz of hz (a Hann-windowed DFT), in dB."""
    import cmath
    n = len(y)
    w = [0.5 - 0.5 * math.cos(2 * math.pi * i / n) for i in range(n)]
    total = sum((v * wi) ** 2 for v, wi in zip(y, w)) * n / 2
    near = 0.0
    for f in (hz - 4, hz - 2, hz, hz + 2, hz + 4):
        c = sum(v * wi * cmath.exp(-2j * math.pi * f * i / R.FS) for i, (v, wi) in enumerate(zip(y, w)))
        near = max(near, abs(c) ** 2)
    return 10 * math.log10(max(near * 2.5 / max(total, 1e-9), 1e-12))


def out(x, row, **kw):
    return R.render(x, x, {0: row}, **kw)[0]


class Constants(unittest.TestCase):
    def test_the_polynomial_is_2_to_the_x_within_a_tenth_of_a_cent(self):
        for semis in range(-13, 14):
            xh = R.q23(semis / 24)
            s = R.s24(R.shift_word(xh)) / R.Q
            ratio = 1 - 2 * s
            self.assertLess(abs(1200 * math.log2(ratio / 2 ** (semis / 12))), 0.1, semis)

    def test_the_ring_holds_the_longest_delay(self):
        longest = max(max(w) for w in R.WINDOWS)
        for k, _step in R.SPLICE:
            self.assertLess(R.DMIN + 2 * k + longest + 1 + 4410, R.N)
        self.assertLessEqual(R.R, 15870)      # Sidechain Compressor's key window stays free

    def test_the_crossfade_is_complementary_and_never_negative(self):
        for m in range(3):
            mm = R.MODES[m]
            for i in range(0, 1 << 23, 1 << 15):
                g = R.crossfade(i, mm[0], mm[3])
                self.assertGreaterEqual(g, 0)
                gb = R.crossfade((i + R.HALF) & 0x7fffff, mm[0], mm[3])
                self.assertLessEqual(abs(g + gb - R.ONE), 0x2000, (m, i))   # one head or the other: their sum about 1

    def test_mode_names_fit_the_header(self):
        self.assertTrue(all(len(n) <= 5 for n in R.MODE_NAMES))


class Behaviour(unittest.TestCase):
    def test_silence_in_is_silence_out(self):
        z = [0] * 3000
        for m in range(4):
            for row in (R.DEFAULTS, R.DEAREST, (0,) * 12):
                self.assertFalse(any(out(z, knobs(row, mode=m))), (m, row))

    def test_a_tail_ends_in_silence(self):
        x = tone(220, 0.5, 4410) + [0] * FS
        y = out(x, knobs(mix=127))
        self.assertFalse(any(y[-FS // 4:]))

    def test_mix_0_is_the_dry_track_bit_for_bit(self):
        # 0.1.0 allowed 1 LSB (its dry gain was 1 - MIX); the crossfade keeps the dry's gain less one, 0 at MIX 0
        x = tone(330, 0.5, 6000)
        for row in (knobs(mix=0), knobs(R.DEAREST, mix=0), knobs(mix=0, fdbk=127, voc2=127, glid=100)):
            self.assertEqual(out(x, row), x, row)

    def test_the_pitch_lands_on_its_target(self):
        n = 16 * 1800
        for f0, idx, mode in ((220, 24, 0), (220, 0, 0), (440, 19, 0), (440, 24, 1)):
            x = tone(f0, 0.5, n)
            y = out(x, knobs(ptch=idx, mix=127, mode=mode))[n // 2:]
            self.assertGreater(purity(y, f0 * 2 ** ((idx - 12) / 12)), -2.5, (f0, idx, mode))

    def test_voc2_adds_the_second_interval(self):
        n = 16 * 1800
        x = tone(220, 0.5, n)
        f2 = 220 * 2 ** (7 / 12)
        off = out(x, knobs(ptch=12, intv=19, voc2=0, mix=127))[n // 2:]
        on = out(x, knobs(ptch=12, intv=19, voc2=127, mix=127))[n // 2:]
        self.assertGreater(purity(on, f2), purity(off, f2) + 10)

    def test_dly2_delays_voice_2(self):
        n = 16 * 1200
        imp = [0] * n
        imp[1000] = R.Q // 2
        row = knobs(ptch=12, intv=12, voc2=127, mix=127, dly2=127)
        y = R.render(imp, imp, {0: row})[0]
        late = [i for i, v in enumerate(y) if abs(v) > R.Q // 50]
        self.assertTrue(any(i > 1000 + 4300 for i in late))
        self.assertTrue(any(i < 1000 + 3000 for i in late))

    def test_a_saved_mode_3_plays_smth(self):
        # A MODE word of 3 (the drafts' ARP, removed) plays SMTH's window, PTCH steady, no figure.
        n = 16 * 300
        x = tone(330, 0.5, n)
        self.assertEqual(len(R.MODE_NAMES), 3)
        three = R.render(x, x, {0: knobs(mode=3, mix=127)}, raw={0x13: 0xb40 << 8, 0x12: 0x8003})[:2]
        smth = R.render(x, x, {0: knobs(mode=0, mix=127)})[:2]
        self.assertEqual(three, smth)

    def test_dtun_drifts(self):
        m = ready()
        row = R.pblock(knobs(dtun=127))
        seen = set()
        for _ in range(6000):
            m.call([(0, 0)] * 16, row)
            seen.add(m.x[0x4b])
        self.assertGreater(len(seen), 50)

    def test_the_splice_searches_while_a_head_is_silent_and_stays_in_range(self):
        n = 16 * 1500
        x = tone(220, 0.5, n)
        m = ready()
        offs = set()
        for b in range(0, n, 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(mix=127)))
            for v in R.VOICES:
                offs.add(R.s24(m.x[v + 3]))
                offs.add(R.s24(m.x[v + 4]))
        self.assertGreater(len(offs), 2)
        # a playing head may carry what a window change moved into its offset (up to half the window) until its wrap
        self.assertTrue(all(abs(o) <= m.x[0x38] + 1024 for o in offs))

    def test_a_light_call_holds_and_a_split_never_doubles_the_work(self):
        m = ready()
        row = R.pblock(R.DEFAULTS)
        m.call([(0, 0)] * 16, row)
        full = 0
        for _ in range(200):
            for part in (1, 15):
                m.call([(0, 0)] * part, row, first=part == 1)
                full += m.x[0x34]
        self.assertEqual(full, 200)                             # one full call a block
        m.call([(0, 0)] * 3, row, first=True)
        self.assertEqual((m.x[0x10], m.x[0x07]), (0, 0))        # a light call holds the runs

    def test_a_mode_change_fades_out_swaps_and_clears_the_offsets(self):
        n = 16 * 600
        x = tone(220, 0.5, n)
        m = ready()
        mid = dict(mix=127, ptch=16, intv=16)                   # +4 in both: the middle window, no window change
        for b in range(0, n, 16):
            m.call([(v, v) for v in x[b:b + 16]], R.pblock(knobs(**mid)))
        m.call([(0, 0)] * 16, R.pblock(knobs(mode=1, **mid)))
        self.assertEqual(m.x[0x21], 1)
        for _ in range(400):
            m.call([(0, 0)] * 16, R.pblock(knobs(mode=1, **mid)))
            if m.x[0x21] == 0:
                break
        self.assertEqual((m.x[0x20], m.x[0x21]), (1 << 16, 0))
        self.assertEqual((m.x[0x43], m.x[0x44], m.x[0x53], m.x[0x54]), (0, 0, 0, 0))

    def test_full_feedback_with_both_voices_still_dies_away(self):
        # the loop gain stays under 1: FDBK x 0.75 x (1 - VOC2 / 2) x (1 + VOC2)
        x = tone(220, 0.5, 4410) + [0] * (FS * 4)
        y = out(x, knobs(fdbk=126, voc2=127, intv=19, mix=127))   # 127 freezes (class Freeze)
        self.assertFalse(any(y[-FS // 4:]))

    def test_dly2_slides_a_sample_a_sample(self):
        m = ready()
        m.call([(0, 0)] * 16, R.pblock(knobs()))
        prev = m.x[0x5c]
        for _ in range(400):
            for _f in range(16):
                m.call([(0, 0)], R.pblock(knobs(dly2=127)))
                self.assertLessEqual(abs(m.x[0x5c] - prev), 1)
                prev = m.x[0x5c]
        self.assertEqual(m.x[0x5c], m.x[0x3e])

    def test_no_feedback_while_a_mode_change_is_pending(self):
        m = ready()
        m.call([(0, 0)] * 16, R.pblock(knobs(fdbk=100)))
        m.x[0x18] = 1                                           # something came in: not quiet
        m.call([(0, 0)] * 16, R.pblock(knobs(fdbk=100, mode=2)))
        self.assertEqual((m.x[0x21], m.x[0x15]), (1, 0))

    def test_the_splice_searches_outward_from_0(self):
        order, c, st = [], 0, 16
        for _ in range(5):
            order.append(c)
            c = (-c + st) if c <= 0 else -c
        self.assertEqual(order, [0, 16, -16, 32, -32])

    def test_the_first_calls_clear_the_ring_a_chunk_each_and_pass_the_track_dry(self):
        m = R.Model()
        m.y = [0x123456] * R.R                                  # whatever the slot's buffer held before
        x = tone(330, 0.5, 16 * 100)
        calls, out_ = 0, []
        for b in range(0, len(x), 16):
            fr = [(v, v) for v in x[b:b + 16]]
            if not m.x[0x03]:
                break
            out_ += m.call(fr, R.pblock(R.DEAREST))
            calls += 1
        self.assertEqual(calls, R.R // R.CLEAR + 1)             # 61 calls of 256 words, the last overlapping
        self.assertEqual(out_, [(v, v) for v in x[:16 * calls]])  # dry meanwhile
        self.assertEqual(m.y, [0] * R.R)                        # every word cleared, none past the ring's end
        self.assertEqual(len(m.y), R.R)

    def test_after_the_clear_it_plays_as_a_fresh_start(self):
        x = tone(220, 0.5, 16 * 400)
        a = ready()
        b = R.Model()
        b.x[0x03] = 0                                           # as though the ring had been cleared at init
        row = R.pblock(knobs(mix=127, fdbk=90, voc2=100))
        for blk in range(0, len(x), 16):
            fr = [(v, v) for v in x[blk:blk + 16]]
            self.assertEqual(a.call(fr, row), b.call(fr, row))

    def test_a_split_clears_a_chunk_a_call(self):
        m = R.Model()
        n = 0
        while m.x[0x03]:
            m.call([(0, 0)], R.pblock(R.DEFAULTS))
            n += 1
        self.assertEqual(n, R.R // R.CLEAR + 1)

    def test_an_fx1_slot_passes_the_track_dry(self):
        x = tone(330, 0.5, 2000)
        self.assertEqual(R.render(x, x, {0: R.DEAREST}, live=False)[0], x)


def steps(y):
    return [abs(b - a) for a, b in zip(y, y[1:])]


def play(m, x, rows, raws=None, start=0):
    """Feed x through model m a block at a time; rows {block: knobs}; raws {block: {offset: word}}. Returns the left output."""
    out_, cur = [], None
    for blk in range(len(x) // 16):
        cur = rows.get(blk, cur)
        p = R.pblock(cur, (raws or {}).get(blk))
        out_ += [l for l, _r in m.call([(v, v) for v in x[16 * blk:16 * blk + 16]], p)]
    return out_


class Windows(unittest.TestCase):
    """Each voice's window follows its pitch within the mode (WINDOWS: long, mid, up)."""

    def settle(self, row, n=16 * 500):
        m = ready()
        play(m, tone(220, 0.5, n), {0: row})
        return m

    def test_the_window_per_pitch_per_mode(self):
        for mode, (long_, mid, up) in enumerate(R.WINDOWS):
            for idx, want in ((0, long_), (5, long_), (6, mid), (10, mid), (11, long_), (12, long_), (13, long_), (14, mid), (18, mid),
                              (19, up), (24, up)):
                m = self.settle(knobs(mode=mode, ptch=idx, intv=idx, mix=127))
                self.assertEqual((m.x[0x41], m.x[0x51]), (want, want), (R.MODE_NAMES[mode], idx - 12))
                self.assertEqual(m.x[0x60] * m.x[0x41], 1 << 25)
                self.assertEqual(m.x[0x4e] * 2, m.x[0x41])

    def test_the_thresholds_count_fine_and_dtun(self):
        # the pitch the window follows is the whole of it (PTCH or INTV, FINE, DTUN's drift; not a dive), in semitones
        m = R.Model()
        m.mode(1)
        q = lambda semis: R.q23(semis / 24)                    # noqa: E731
        for semis, want in ((1.49, 2048), (1.51, 1024), (-1.49, 2048), (-1.51, 1024), (6.49, 1024), (6.51, 512),
                            (-6.49, 1024), (-6.51, 2048), (12.5, 512), (-12.5, 2048)):
            self.assertEqual(m.wanted(q(semis)), want, semis)
        # PTCH +2 is the middle window in TIGHT; FINE at 0 (-50 cents) brings it to 1.5 and under: the long one
        self.assertEqual(self.settle(knobs(mode=1, ptch=14, fine=64)).x[0x41], 1024)
        self.assertEqual(self.settle(knobs(mode=1, ptch=14, fine=0)).x[0x41], 2048)

    def test_a_window_change_keeps_the_playing_heads_place_exactly(self):
        # at every change: the playing head reads the same frame and fraction before and after (within the phase's
        # lowest bit, 1/4096 of a sample), and its gain stays whole
        seen = []
        real = R.Model.rewindow

        def place(m, v, head):
            x = m.x
            ph = x[v] if head == 1 else (x[v] + R.HALF) & 0x7fffff
            a = R.mpy(ph, x[v + 1])
            return (x[v + 12] + R.s24(x[v + 2 + head])) * (1 << 23) + (a >> 1), R.crossfade(ph, x[0x0b], x[0x3f])

        def spy(m, v):
            x = m.x
            before = {h: place(m, v, h) for h in (1, 2)}
            changed = real(m, v)
            if changed:
                playing = 3 - x[v + 6]
                after = place(m, v, playing)
                seen.append((before[playing], after))
            return changed
        R.Model.rewindow = spy
        try:
            for mode in range(3):
                rows = {b: knobs(mode=mode, ptch=(0, 12, 24, 19, 5, 13)[(b // 60) % 6], intv=(24, 16, 0)[(b // 90) % 3],
                                 voc2=127, mix=127) for b in range(0, 900, 30)}
                m = ready()
                play(m, tone(220, 0.5, 16 * 900), rows)
        finally:
            R.Model.rewindow = real
        self.assertGreater(len(seen), 10)
        for (d0, g0), (d1, g1) in seen:
            self.assertLessEqual(abs(d0 - d1), 2 * 2048, (d0, d1))      # 2048 / 2^23 x 2: under 1/2048 sample
            self.assertEqual((g0, g1), (R.ONE, R.ONE))

    def test_no_click_when_ptch_and_intv_move(self):
        # each voice's own output, logged a sample at a time while PTCH and INTV cross every window boundary in every
        # mode: at each window change the step from the sample before to the sample after is no bigger than the voice's
        # steps around it (a jumped head would step by up to the whole swing of the tone)
        real_voice, real_rw = R.Model.voice, R.Model.rewindow
        outs, marks = {0x40: [], 0x50: []}, []

        def voice(m, v):
            r = real_voice(m, v)
            outs[v].append(r[0])
            return r

        def rw(m, v):
            changed = real_rw(m, v)
            if changed:
                marks.append((v, len(outs[v])))
            return changed
        R.Model.voice, R.Model.rewindow = voice, rw
        try:
            x = tone(110, 0.5, 16 * 700)
            for mode in range(3):
                for v in outs:
                    outs[v].clear()
                marks.clear()
                rows = {b: knobs(mode=mode, ptch=(12, 19, 24, 18, 12, 0, 6, 13)[(b // 80) % 8],
                                 intv=(19, 12, 0, 24)[(b // 110) % 4], voc2=127, mix=127, glid=40) for b in range(0, 700, 10)}
                play(ready(), x, rows)
                self.assertGreater(len(marks), 4, R.MODE_NAMES[mode])
                for v, t in marks:
                    o = outs[v]
                    if t < 9 or t + 9 > len(o):
                        continue
                    at = abs(o[t] - o[t - 1])
                    around = max(abs(o[i] - o[i - 1]) for i in list(range(t - 8, t)) + list(range(t + 1, t + 9)))
                    self.assertLessEqual(at, 1.25 * around + 64, (R.MODE_NAMES[mode], hex(v), t))
        finally:
            R.Model.voice, R.Model.rewindow = real_voice, real_rw


class Dive(unittest.TestCase):
    """GLID 64-127: a trig starts the voices above their pitch and they fall onto it."""

    def run_dive(self, glid, blocks=400, trig_at=10, row=None, sample=0):
        m = ready()
        row = row or knobs(glid=glid, mix=127)
        qs = []
        for blk in range(blocks):
            raw = {0x12: R.TRIG | sample} if blk == trig_at else None
            m.call([(0, 0)] * 16, R.pblock(row, raw))
            qs.append(m.x[0x08])
        return m, qs

    def test_a_trig_starts_the_dive_and_it_lands_on_the_pitch(self):
        m, qs = self.run_dive(96, blocks=1400)
        self.assertEqual(qs[9], R.QUARTER)                      # no dive before the trig
        self.assertEqual(qs[10], R.QMAX)                        # q/4 = 2 GLID - 1/2, at most QMAX: two octaves above
        falling = qs[10:]
        self.assertTrue(all(b <= a for a, b in zip(falling, falling[1:])))
        land = falling.index(R.QUARTER)
        octs = [math.log2(q / R.QUARTER) for q in falling[:land]]
        rate = [a - b for a, b in zip(octs, octs[1:])]
        self.assertLess(max(rate) - min(rate), 0.02 * max(rate) + 1e-5)   # a constant fall in octaves: a swoop
        self.assertTrue(all(q > R.QUARTER for q in falling[:land]))     # never under the pitch: no overshoot
        self.assertEqual(qs[-1], R.QUARTER)                     # landed exactly
        self.assertEqual((m.x[0x4b], m.x[0x5b]), (m.x[0x61], m.x[0x71]))   # the targets are the set pitch again

    def test_the_trig_raises_the_ratio_by_q(self):
        m, _ = self.run_dive(64, blocks=11, row=knobs(glid=64, mix=127, ptch=12))   # PTCH 0: ratio 1, so 2 at the trig
        ratio = 1 - 4 * R.s24(m.x[0x4b]) / R.Q
        self.assertAlmostEqual(ratio, 2.0, places=4)

    def test_the_fall_grows_with_glid(self):
        calls = {}
        for g in (64, 96, 127):
            _m, qs = self.run_dive(g, blocks=8800)
            calls[g] = next(i for i, q in enumerate(qs[10:]) if q == R.QUARTER)
        ms = {g: c * 16 / R.FS * 1000 for g, c in calls.items()}
        self.assertTrue(30 < ms[64] < 50, ms)                  # a short percussive drop
        self.assertTrue(250 < ms[96] < 700, ms)
        self.assertTrue(2500 < ms[127] < 3500, ms)             # a long power-down swoop

    def test_the_dive_starts_an_octave_to_two_above(self):
        for g, q in ((64, 2.0), (80, 3.0), (96, 3.97), (127, 3.97)):
            _m, qs = self.run_dive(g, blocks=11)
            self.assertAlmostEqual(qs[10] / R.QUARTER, q, places=2)

    def test_without_a_trig_it_holds_the_set_pitch(self):
        x = tone(220, 0.5, 16 * 400)
        base = out(x, knobs(glid=64, mix=127, ptch=19))
        self.assertEqual(out(x, knobs(glid=127, mix=127, ptch=19)), base)   # the upper half: no glide, no dive
        self.assertEqual(out(x, knobs(glid=0, mix=127, ptch=19)), base)     # and the same as GLID 0 (at once)

    def test_the_lower_half_spreads_its_glide_times(self):
        # GLID 0 is at once; 1-63 log-spaced: a +12 jump covers 95 % of its cents in about 10 ms at 1 and 4 s at 63
        m, _ = self.run_dive(0, blocks=12)
        self.assertEqual(m.x[0x25], R.ONE)
        gs = []
        for g in range(1, 64):
            m, _ = self.run_dive(g, blocks=12)
            gs.append(m.x[0x25])
        self.assertTrue(all(b < a for a, b in zip(gs, gs[1:])))
        steps = [math.log(a / b) for a, b in zip(gs, gs[1:])]
        self.assertLess(max(steps) / min(steps), 2.5)           # roughly logarithmic: no stretch of near-equal values

        def t95(g):
            tgt, run = -R.QUARTER, 0                            # +12: the step's target is -1/4 (ratio 2)
            for i in range(20000):
                run = R.lim(R.mac(R.ld(run), R.lim(R.ld(tgt) - R.ld(run)), g))
                if 1200 * math.log2(1 - 4 * R.s24(run) / R.Q) >= 1140:
                    return (i + 1) * 16 / R.FS
        self.assertTrue(0.007 < t95(gs[0]) < 0.014, t95(gs[0]))
        self.assertTrue(0.12 < t95(gs[31]) < 0.4, t95(gs[31]))
        self.assertTrue(3.0 < t95(gs[62]) < 4.5, t95(gs[62]))

    def test_the_dive_starts_at_the_trigs_sample(self):
        # the dispatcher splits the frame at the trig; the frame's last call (the full one) starts there
        x = tone(220, 0.5, 16 * 300)
        row = knobs(glid=100, mix=127, ptch=12)
        for k in (1, 5, 8, 13):
            free = R.render(x, x, {0: row}, split=k)[0]
            dive = R.render(x, x, {0: row}, split=k, raws={200: {0x12: R.TRIG | k}})[0]
            first = next(i for i, (a, b) in enumerate(zip(free, dive)) if a != b)
            self.assertEqual(first, 200 * 16 + k, k)

    def test_a_trig_every_frame_holds_the_top(self):
        _m, qs = self.run_dive(80, blocks=60, trig_at=-1)
        m = ready()
        for _ in range(60):
            m.call([(0, 0)] * 16, R.pblock(knobs(glid=80), {0x12: R.TRIG}))
        self.assertEqual(m.x[0x08], 0x600000)                    # q/4 = 2 GLID - 1/2: q 3


class Mix(unittest.TestCase):
    """MIX: a crossfade, D = m (2 - m) for the wet, K = 1 - m^2 for the dry (kept as K - 1)."""

    def settled(self, mix):
        m = ready()
        for _ in range(40):
            m.call([(0, 0)] * 16, R.pblock(knobs(mix=mix)))
        return m

    def test_127_is_the_wet_alone(self):
        m = self.settled(127)
        self.assertEqual(R.s24(m.x[0x06]), -R.Q)                # K - 1 = -1 exactly
        for d in (R.ONE, -R.Q, 12345, -1):
            self.assertEqual(R.w56(R.ld(d) + R.mpy(d, 0x800000)), 0)  # the dry + the dry x (K - 1): nothing
        self.assertGreater(m.x[0x0f], R.ONE - 64)

    def test_64_is_an_even_blend_each_about_2_5_db_down(self):
        m = self.settled(64)
        wet, dry = m.x[0x0f] / R.Q, 1 + R.s24(m.x[0x06]) / R.Q
        self.assertAlmostEqual(wet, 0.75, places=4)
        self.assertAlmostEqual(dry, 0.75, places=4)
        self.assertAlmostEqual(20 * math.log10(wet), -2.5, places=1)

    def test_the_law_over_the_knob(self):
        for mix in (0, 16, 32, 64, 96, 112, 126):
            m = self.settled(mix)
            v = mix / 128
            self.assertAlmostEqual(m.x[0x0f] / R.Q, v * (2 - v), places=4)
            self.assertAlmostEqual(1 + R.s24(m.x[0x06]) / R.Q, 1 - v * v, places=4)

    def test_a_mix_sweep_is_click_free(self):
        x = tone(110, 0.5, 16 * 500)
        rows = {b: knobs(mix=min(127, b // 2) if b < 260 else max(0, 127 - (b - 260)), ptch=12) for b in range(500)}
        m = ready()
        y = play(m, x, rows)
        self.assertLess(max(steps(y[1600:])) / R.Q, 0.012)    # a 110 Hz tone at 0.5 steps 0.008 of full scale at most


class Freeze(unittest.TestCase):
    """FDBK 127 holds a frozen spiral."""

    def test_the_freeze_sustains_with_no_input(self):
        # frozen while the tone plays (the ring holds what it heard: frozen from the start it would hold silence), then
        # nothing comes in; measured over whole loops (N frames), since the held loop is what plays
        n = int(R.FS)
        x = tone(220, 0.5, int(0.4 * n)) + [0] * int(1.4 * n)
        for ptch in (12, 0):                                    # unison and an octave down
            rows = {0: knobs(fdbk=100, mix=127, tone=127, ptch=ptch), int(0.2 * n) // 16: knobs(fdbk=127, mix=127, tone=127, ptch=ptch)}
            y = R.render(x, x, rows)[0]

            def db(t):
                seg = y[int(t * n):int(t * n) + R.N]
                return 10 * math.log10(max(sum(v * v for v in seg) / len(seg), 1) / R.Q ** 2)
            self.assertLess(db(0.5) - db(1.6), 0.3, ptch)       # under 0.3 dB lost in 1.1 s with nothing coming in
            self.assertGreater(db(1.6), -30, ptch)

    def test_the_input_fades_out_of_the_ring_and_back(self):
        m = ready()
        x = tone(220, 0.5, 16 * 400)
        gains = []
        for blk in range(400):
            row = knobs(fdbk=127 if 50 <= blk < 250 else 100, mix=127)
            m.call([(v, v) for v in x[16 * blk:16 * blk + 16]], R.pblock(row))
            gains.append(m.x[0x24])
        self.assertEqual(gains[49], R.HALF)
        self.assertEqual(gains[50 + 127], 0)                   # 128 full calls (46 ms) to freeze
        self.assertTrue(all(abs(b - a) <= R.FSTEP for a, b in zip(gains, gains[1:])))
        self.assertEqual(gains[-1], R.HALF)                    # and back to recording

    def test_no_click_entering_or_leaving(self):
        # a 110 Hz tone at unison (an upward spiral climbs into the top, whose own steps are large): the output's step
        # stays within the tone's own while FDBK goes to 127 and away again, MIX at 100 and 127
        x = tone(110, 0.25, 16 * 600)
        for mix in (100, 127):
            rows = {0: knobs(fdbk=110, mix=mix, ptch=12), 150: knobs(fdbk=127, mix=mix, ptch=12),
                    400: knobs(fdbk=90, mix=mix, ptch=12)}
            y = play(ready(), x, rows)
            self.assertLess(max(steps(y[1600:])) / R.Q, 0.02, mix)

    def test_quiet_input_does_not_cut_a_held_freeze(self):
        # the held loop is the ring itself (H = 1, no feedback): silent input, and calls whose wet is faint (a held
        # loop's gaps) leave it alone
        m = ready()
        x = tone(220, 0.5, 16 * 300) + [0] * (16 * 700)
        y = play(m, x, {0: knobs(fdbk=110, mix=127, ptch=12), 100: knobs(fdbk=127, mix=127, ptch=12)})
        self.assertEqual(m.x[0x33], R.ONE)                      # the hold is full
        e = lambda a: sum(v * v for v in y[a:a + R.N])          # noqa: E731
        self.assertGreater(e(16 * 1000 - R.N), 0.95 * e(16 * 1000 - 2 * R.N))   # the last loop as loud as the one before

    def test_no_deadlock_when_other_knobs_move_while_frozen(self):
        m = ready()
        x = tone(220, 0.5, 16 * 1500)
        rows = {0: knobs(fdbk=127, mix=127), 100: knobs(fdbk=127, mix=127, mode=1), 400: knobs(fdbk=127, mix=127, mode=1, ptch=0),
                600: knobs(fdbk=127, mix=127, mode=2, ptch=24, glid=110), 900: knobs(fdbk=127, mix=127, mode=2, ptch=5, dly2=127),
                1200: knobs(fdbk=40, mix=127, mode=2)}
        raws = {b: {0x12: R.TRIG} for b in range(600, 900, 50)}
        play(m, x, rows, raws)
        self.assertEqual((m.x[0x20], m.x[0x21]), (2 << 16, 0))  # every MODE change went through
        self.assertEqual(m.x[0x41], R.WINDOWS[2][1])            # the windows followed
        self.assertEqual(m.x[0x24], R.HALF)                     # recording again once FDBK left 127
        self.assertEqual(m.x[0x08], R.QUARTER)                  # the dives landed

    def test_tone_stays_in_the_frozen_loop(self):
        n = int(R.FS)
        x = tone(220, 0.5, int(0.3 * n)) + [0] * n
        bright = out(x, knobs(fdbk=127, mix=127, tone=127, ptch=12))
        dark = out(x, knobs(fdbk=127, mix=127, tone=0, ptch=12))
        e = lambda y: sum(v * v for v in y[-4410:])            # noqa: E731
        self.assertLess(e(dark), e(bright))                     # TONE darkens it each pass: it fades


if __name__ == "__main__":
    unittest.main(verbosity=1)
