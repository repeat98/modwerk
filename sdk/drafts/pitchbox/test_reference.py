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
        for row in (knobs(mix=0), knobs(R.DEAREST, mix=0), knobs(mix=0, fdbk=127, voc2=127, jump=100)):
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
                                 intv=(19, 12, 0, 24)[(b // 110) % 4], voc2=127, mix=127, jump=40) for b in range(0, 700, 10)}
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


class Jump(unittest.TestCase):
    """JUMP: on each trig taken (a rising edge, at least MINI full calls after the last one taken) voice 1 jumps by an
    interval of the zone's set with the zone's chance, else returns to PTCH; the unit's 8-frame calls and splits."""

    def calls8(self, m, n, row, word=0, start=0):
        """n 8-frame calls as the unit makes them (every other one ends a 16-frame block), the trig word on each; returns
        how many trigs were taken."""
        taken = 0
        for k in range(start, start + n):
            m.call([(0, 0)] * 8, R.pblock(row, {0x12: word} if word else None), ends=k % 2 == 1)
            taken += m.x[0x34] and m.x[0x3c] == R.MINI
        return taken

    def chance(self, z, v):
        return (R.w56(R.mpy((v - R.JUMP_LO[z]) << 16, R.K4[z]) << 2) + R.ld(R.C0)) / (1 << 47)

    def test_a_held_trig_bit_jumps_once_never_every_call(self):
        m = ready()
        row = knobs(jump=127, mix=127)
        self.assertEqual(self.calls8(m, 2000, row, R.TRIG), 1)         # 1000 full calls, the bit held: one jump
        self.assertEqual(self.calls8(m, 400, row, 0, 2000), 0)
        self.assertEqual(self.calls8(m, 400, row, R.TRIG | 7, 2400), 1)  # a new rising edge: one more

    def test_each_rising_edge_jumps_with_a_minimum_interval(self):
        m = ready()
        row = knobs(jump=127, mix=127)
        n = 0
        for k in range(5):                                             # an edge every 100 full calls: each taken
            n += self.calls8(m, 1, row, R.TRIG, 200 * k) + self.calls8(m, 199, row, 0, 200 * k + 1)
        self.assertEqual(n, 5)
        # a bit toggling every full call (a wrong bit): an edge every other full call, at most one taken in MINI of them
        takes, full = [], 0
        for k in range(4000):
            m.call([(0, 0)] * 8, R.pblock(row, {0x12: R.TRIG} if (k // 2) % 2 else None), ends=k % 2 == 1)
            full += m.x[0x34]
            if m.x[0x34] and m.x[0x3c] == R.MINI:
                takes.append(full)
        self.assertGreater(len(takes), 20)
        self.assertTrue(all(b - a >= R.MINI for a, b in zip(takes, takes[1:])), takes[:6])

    def test_a_trig_seen_only_by_a_light_call_is_taken_by_the_next_full_call(self):
        m = ready()
        row = knobs(jump=127, mix=127)
        m.call([(0, 0)] * 16, R.pblock(row))
        m.call([(0, 0)] * 3, R.pblock(row, {0x12: R.TRIG | 3}), first=True)
        self.assertEqual((m.x[0x34], m.x[0x64]), (0, R.TRIG))          # light: kept, not yet taken
        m.call([(0, 0)] * 13, R.pblock(row))                            # the frame word clear again: still an edge
        self.assertEqual((m.x[0x34], m.x[0x64], m.x[0x3c]), (1, 0, R.MINI))
        self.assertNotEqual(m.x[0x08], R.QUARTER)                       # JUMP 127: the pentatonic set, never 0

    def test_without_trigs_it_plays_ptch(self):
        x = tone(220, 0.5, 16 * 300)
        base = out(x, knobs(jump=0, mix=127, ptch=19))
        for v in (1, 42, 64, 127):
            self.assertEqual(out(x, knobs(jump=v, mix=127, ptch=19)), base, v)
        self.assertEqual(R.render(x, x, {0: knobs(jump=127, mix=127, ptch=19)}, raw={0x12: 0x7f05})[0], base)  # no bit 15

    def test_jump_0_returns_voice_1_to_ptch(self):
        m = ready()
        self.calls8(m, 1, knobs(jump=127), R.TRIG)
        self.calls8(m, 3, knobs(jump=127), 0, 1)
        self.assertNotEqual(m.x[0x4b], m.x[0x61])
        self.calls8(m, 4, knobs(jump=0), 0, 4)
        self.assertEqual((m.x[0x08], m.x[0x4b]), (R.QUARTER, m.x[0x61]))

    def test_the_chance_rises_evenly_per_click_in_each_zone(self):
        for z, (lo, hi) in enumerate(zip(R.JUMP_LO, R.JUMP_HI)):
            cs = [self.chance(z, v) for v in range(lo, hi + 1)]
            self.assertEqual(cs[0], 1 / 8)
            self.assertGreaterEqual(cs[-1], 1.0)
            self.assertLess(cs[-1], 1 + 1e-6)
            d = [b - a for a, b in zip(cs, cs[1:])]
            self.assertLess(max(d) - min(d), 1e-6, z)                   # even steps
            self.assertAlmostEqual(d[0], 7 / 8 / (hi - lo), places=6)

    def draws(self, v, n=3000):
        m = R.Model()
        seen = {}
        for _ in range(n):
            m.x[0x33], m.x[0x3c] = 0, 0
            m.jump(v << 16, R.TRIG)
            seen[m.x[0x08]] = seen.get(m.x[0x08], 0) + 1
        return seen

    def test_each_zone_draws_from_its_own_set_at_its_chance(self):
        n = 3000
        for z, (lo, hi) in enumerate(zip(R.JUMP_LO, R.JUMP_HI)):
            on_ptch = R.JUMP_SETS[z].count(0) / 8                        # the fifths' 0 stays on PTCH
            for v in (lo, (lo + hi) // 2, hi):
                seen = self.draws(v, n)
                self.assertLessEqual(set(seen) - {R.QUARTER}, set(R.JQ[z]), (z, v))
                moved = (n - seen.get(R.QUARTER, 0)) / n
                self.assertAlmostEqual(moved, self.chance(z, v) * (1 - on_ptch), delta=0.035, msg=(z, v))
            top = self.draws(hi, n)
            self.assertEqual(set(top) | {R.QUARTER}, set(R.JQ[z]) | {R.QUARTER})   # every interval comes up
            if 0 not in R.JUMP_SETS[z]:
                self.assertNotIn(R.QUARTER, top)                         # at the top every trig jumps
        # the zones' edges
        self.assertLessEqual(set(self.draws(42, 400)) - {R.QUARTER}, set(R.JQ[0]))
        self.assertLessEqual(set(self.draws(43, 400)) - {R.QUARTER}, set(R.JQ[1]))
        self.assertLessEqual(set(self.draws(85, 400)) - {R.QUARTER}, set(R.JQ[1]))
        self.assertLessEqual(set(self.draws(86, 400)) - {R.QUARTER}, set(R.JQ[2]))
        self.assertEqual(self.draws(0, 400), {R.QUARTER: 400})

    def test_the_interval_lands_on_voice_1_mirrored_within_25_semitones(self):
        ratio = lambda w: 1 - 4 * R.s24(w) / R.Q                        # noqa: E731
        for ptch in (0, 6, 12, 19, 24):
            for v in (42, 85, 127):
                z = 0 if v < 43 else (1 if v < 86 else 2)
                m = ready()
                row = knobs(jump=v, ptch=ptch, voc2=127)
                found = set()
                for k in range(30):
                    self.calls8(m, 1, row, R.TRIG, 160 * k)
                    self.calls8(m, 159, row, 0, 160 * k + 1)
                    self.assertEqual(m.x[0x5b], m.x[0x71])                # voice 2 never jumps
                    base, got = ratio(m.x[0x61]), ratio(m.x[0x4b])
                    semis = 12 * math.log2(got / base)
                    net = 12 * math.log2(got)
                    allowed = set()
                    for i, n in enumerate(R.JUMP_SETS[z]):
                        t = 12 * math.log2(base) + n
                        allowed.add(R.JUMP_SETS[z][i ^ 4] if abs(t) > 25 else n)   # past the range: its mirror
                    near = min(allowed, key=lambda a: abs(a - semis))
                    self.assertLess(abs(near - semis), 0.01, (ptch, v, semis))
                    self.assertLess(abs(net), 25.01)
                    found.add(near)
                self.assertGreater(len(found), 2, (ptch, v))
        # the safety fold for a PTCH change after a jump: PTCH +12 at q 4 plays +24 (from +36), PTCH -12 at 1/4 plays -24
        for ptch, n, want in ((24, 24, 4.0), (0, -24, 0.25)):
            m = ready()
            self.calls8(m, 40, knobs(ptch=ptch, jump=5))
            m.x[0x08] = R.JQ[0][R.JUMP_SETS[0].index(n)]
            self.calls8(m, 2, knobs(ptch=ptch, jump=5), 0, 40)
            self.assertAlmostEqual(ratio(m.x[0x4b]), want, places=3)

    def test_octaves_from_a_high_ptch_still_give_three_notes(self):
        # the unit, 10 December 2026 (pb7, PTCH +9, JUMP 42): folding +24 onto +12 made most trigs the same note
        m = ready()
        row = knobs(jump=42, ptch=21, mix=127)
        notes = []
        for k in range(40):
            self.calls8(m, 1, row, R.TRIG, 160 * k)
            self.calls8(m, 159, row, 0, 160 * k + 1)
            notes.append(round(12 * math.log2(1 - 4 * R.s24(m.x[0x4b]) / R.Q)))
        self.assertEqual(set(notes), {21, -3, -15})
        self.assertGreater(notes.count(-3) + notes.count(-15), 10)

    def test_the_old_seed_gives_what_the_unit_played_and_the_new_one_varies(self):
        # pb8 on the unit (PTCH +12, JUMP 42, one trig taken at JUMP 0 first): +24, +24, +24, -12, then 0 five times
        def notes(seed, before=1, n=9):
            m = R.Model()
            m.x[0x25] = seed
            out = []
            for k in range(before + n):
                m.x[0x33], m.x[0x3c] = 0, 0
                m.jump((42 if k >= before else 0) << 16, R.TRIG)
                i = R.JQ[0].index(m.x[0x08]) if m.x[0x08] != R.QUARTER else None
                if k >= before:
                    n_ = R.JUMP_SETS[0][i]
                    out.append(12 + (R.JUMP_SETS[0][i ^ 4] if 12 + n_ > 25 else n_))
            return out
        self.assertEqual(notes(0x9e3779), [24, 24, 24, -12, 0, 0, 0, 0, 0])
        for before in range(4):
            got = notes(R.SEED, before, 24)
            self.assertLessEqual(max(len(list(g)) for _k, g in __import__("itertools").groupby(got)), 2, (before, got))

    def test_the_jump_starts_at_the_trigs_sample(self):
        # under a split the dispatcher's second call starts at the trig: the full call that takes the edge
        x = tone(220, 0.5, 16 * 260)
        row = knobs(jump=127, mix=127, ptch=12)
        for k in (1, 5, 8, 13):
            free = R.render(x, x, {0: row}, split=k)[0]
            moved = R.render(x, x, {0: row}, split=k, raws={200: {0x12: R.TRIG | k}})[0]
            first = next(i for i, (a, b) in enumerate(zip(free, moved)) if a != b)
            self.assertEqual(first, 200 * 16 + k, k)
        # 8-frame calls: within the next full call (16 frames at most), unsplit and split
        for split in (0, 3):
            free = R.render(x, x, {0: row}, frames=8, split=split)[0]
            moved = R.render(x, x, {0: row}, frames=8, split=split, raws={401: {0x12: R.TRIG | 3}})[0]
            first = next(i for i, (a, b) in enumerate(zip(free, moved)) if a != b)
            self.assertTrue(401 * 8 <= first < 401 * 8 + 16, (split, first))

    def test_no_click_at_a_jump(self):
        # voice 1's own output a sample at a time, 8-frame calls split at 3, a trig every 75 full calls: at each jump the
        # steps over the next 6 ms (the slew and after) are no bigger than the voice's own steps over the trig's spacing
        # before and after it (a jumped head would step by up to the whole swing of the tone)
        real_voice, real_jump = R.Model.voice, R.Model.jump
        o, g, marks = [], [], []

        def voice(m, v):
            r = real_voice(m, v)
            if v == 0x40:
                o.append(r[0])
                g.append(R.crossfade(m.x[0x40], m.x[0x0b], m.x[0x3f]))
            return r

        def jump(m, jv, b):
            before = m.x[0x08]
            real_jump(m, jv, b)
            if m.x[0x3c] == R.MINI and m.x[0x08] != before:
                marks.append(len(o))
        R.Model.voice, R.Model.jump = voice, jump
        try:
            x = tone(110, 0.5, 8 * 3000)
            for mode in range(3):
                for v, ptch in ((42, 12), (85, 19), (127, 5), (100, 24)):
                    o.clear()
                    g.clear()
                    marks.clear()
                    raws = {b: {0x12: R.TRIG | 2} for b in range(150, 3000, 150)}
                    R.render(x, x, {0: knobs(mode=mode, jump=v, ptch=ptch, mix=127)}, frames=8, split=3, raws=raws)
                    self.assertGreater(len(marks), 4, (mode, v))
                    for t in marks:
                        if t < 1200 or t + 1460 > len(o):
                            continue
                        # GRIT's hard switch between heads (over 1/64 of the window) steps on its own whatever the
                        # pitch does: its samples are left out there
                        at = max(abs(o[i] - o[i - 1]) for i in range(t, t + 260)
                                 if mode != 2 or g[i] in (0, R.ONE) and g[i - 1] in (0, R.ONE))
                        around = max(abs(o[i] - o[i - 1]) for i in list(range(t - 1200, t)) + list(range(t + 260, t + 1460)))
                        self.assertLessEqual(at, 1.25 * around + 64, (R.MODE_NAMES[mode], v, ptch, t))
        finally:
            R.Model.voice, R.Model.jump = real_voice, real_jump

    def test_jumps_with_every_knob_moving_keep_every_head_in_the_ring(self):
        # the model asserts that an audible head reads at DMIN or more and inside the ring: random PTCH, INTV, MODE,
        # JUMP and DLY2 with trigs every 30-80 full calls, 8-frame calls split at 5
        import random
        rnd = random.Random(7)
        x = tone(180, 0.5, 8 * 6000)
        rows, raws, b = {}, {}, 0
        while b < 6000:
            rows[b] = knobs(ptch=rnd.randrange(25), intv=rnd.randrange(25), mode=rnd.randrange(4), jump=rnd.randrange(128),
                            voc2=127, mix=127, dly2=rnd.randrange(128), fine=rnd.randrange(128), dtun=rnd.randrange(128))
            b += rnd.randrange(60, 400)
        b = 10
        while b < 6000:
            raws[b] = {0x12: R.TRIG}
            b += rnd.randrange(60, 160)
        y = R.render(x, x, rows, frames=8, split=5, raws=raws)[0]
        self.assertEqual(len(y), len(x))

    def test_the_lfsr_is_seeded_and_never_sticks(self):
        v, seen = R.SEED, set()
        for _ in range(20000):
            v = (v >> 1) ^ (R.TAPS if v & 1 else 0)
            self.assertNotEqual(v, 0)
            seen.add(v)
        self.assertEqual(len(seen), 20000)
        self.assertEqual(R.Model().x[0x25], R.SEED)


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
        n = int(R.FS)
        x = tone(220, 0.5, int(0.3 * n)) + [0] * int(1.5 * n)
        for ptch in (12, 0):                                    # unison and an octave down
            y = out(x, knobs(fdbk=127, mix=127, tone=127, ptch=ptch))

            def db(t):
                seg = y[int(t * n):int(t * n) + 4410]
                return 10 * math.log10(max(sum(v * v for v in seg) / len(seg), 1) / R.Q ** 2)
            self.assertLess(db(0.5) - db(1.7), 1.5, ptch)       # under 1.5 dB lost in 1.2 s with nothing coming in
            self.assertGreater(db(1.7), -30, ptch)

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
        m = ready()
        x = tone(220, 0.5, 16 * 200) + [0] * (16 * 300)
        play(m, x, {0: knobs(fdbk=127, mix=127, ptch=12)})
        self.assertEqual(m.x[0x26], 0)                          # not quiet: the wet is still loud
        self.assertGreater(R.s24(m.x[0x15]), R.q23(0.99))       # the freeze's feedback holds

    def test_no_deadlock_when_other_knobs_move_while_frozen(self):
        m = ready()
        x = tone(220, 0.5, 16 * 1500)
        rows = {0: knobs(fdbk=127, mix=127), 100: knobs(fdbk=127, mix=127, mode=1), 400: knobs(fdbk=127, mix=127, mode=1, ptch=0),
                600: knobs(fdbk=127, mix=127, mode=2, ptch=24, jump=110), 900: knobs(fdbk=127, mix=127, mode=2, ptch=5, dly2=127),
                1200: knobs(fdbk=40, mix=127, mode=2)}
        raws = {b: {0x12: R.TRIG} for b in range(600, 900, 50)}
        play(m, x, rows, raws)
        self.assertEqual((m.x[0x20], m.x[0x21]), (2 << 16, 0))  # every MODE change went through
        self.assertEqual(m.x[0x41], R.WINDOWS[2][1])            # the windows followed
        self.assertEqual(m.x[0x24], R.HALF)                     # recording again once FDBK left 127
        self.assertEqual(m.x[0x08], R.QUARTER)                  # JUMP 0 again: voice 1 back on PTCH

    def test_tone_stays_in_the_frozen_loop(self):
        n = int(R.FS)
        x = tone(220, 0.5, int(0.3 * n)) + [0] * n
        bright = out(x, knobs(fdbk=127, mix=127, tone=127, ptch=12))
        dark = out(x, knobs(fdbk=127, mix=127, tone=0, ptch=12))
        e = lambda y: sum(v * v for v in y[-4410:])            # noqa: E731
        self.assertLess(e(dark), e(bright))                     # TONE darkens it each pass: it fades


if __name__ == "__main__":
    unittest.main(verbosity=1)
