#!/usr/bin/env python3
"""Glitchbox's host test: no DSP tools, no firmware. reference.py's constants against their formulas, and the
model's behaviour: glitches happen as often as ACT asks, every TYPE and VAR changes the sound, silence stays
silent, ACT 0 and MIX 0 leave the track alone. verify.py holds engine.asm to the same model in dsp_host.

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


def noise(seed, amp=0.5):
    rnd = random.Random(seed)
    return [round(amp * (rnd.random() * 2 - 1) * (R.Q - 1)) for _ in range(N)]


def knobs(**kw):
    row = list(R.DEFAULTS)
    names = {"time": 0, "act": 1, "shap": 2, "rpt": 3, "mix": 4, "tail": 5, "type": 6, "dirt": 7, "var": 8,
             "wide": 9, "rand": 10, "dgrd": 11}
    for name, value in kw.items():
        row[names[name]] = value
    return tuple(row)


def glitching(row, seed=1):
    """The share of samples where the output is not the dry track."""
    x = noise(seed)
    out = R.render(x, x, {0: row})[0]
    return sum(1 for a, b in zip(x, out) if a != b) / N, out


class Constants(unittest.TestCase):
    def test_constants_round_their_formulas(self):
        n = R.notes()
        self.assertEqual([(h << 24) | l for h, l in R.TIME_DIVIDENDS], n["dividends"])
        self.assertEqual(list(R.T0), n["T0"])
        self.assertEqual(list(R.T1), n["T1"])
        self.assertEqual(list(R.T2), n["T2"])
        self.assertEqual(list(R.T3), n["T3"])
        self.assertEqual(R.DECAY, n["DECAY"])

    def test_engine_carries_the_same_hex(self):
        text = (HERE / "engine.asm").read_text().lower()
        for w in [l for _, l in R.TIME_DIVIDENDS] + list(R.T0) + list(R.T1) + list(R.T2) + list(R.T3) + [R.DECAY, R.REVERSE, R.SEED, R.LFSR_TAPS, R.MAKEUP, R.ACT_SCALE, R.CRUSH, R.TAIL_MIN, R.TAIL_RANGE, R.TAIL_END, R.REVERSE_SLOW, R.THIRD, R.DRIVE] + list(R.MASKS):
            self.assertIn(f"#>${w:06x}", text)

    def test_the_longest_slice_and_four_back_fit_the_ring(self):
        self.assertLessEqual(2 * R.LMAX, R.FRESH_MAX)

    def test_labels(self):
        labels = [l.lower() for l in re.findall(r"^([A-Za-z_][A-Za-z0-9_]*):", (HERE / "engine.asm").read_text(), re.M)]
        self.assertFalse([(a, b) for a in labels for b in labels if a != b and b.startswith(a)])
        self.assertEqual(len(labels), len(set(labels)))


class Behaviour(unittest.TestCase):
    def test_slice_lengths_follow_the_tempo(self):
        for bpm, time, want in ((120, 2, 5512), (120, 0, 1378), (90, 2, 7350), (60, 3, 5512)):
            m = R.Model()
            m.call([(0, 0)], R.pblock(knobs(time=time), {0x13: (bpm * 24) << 8}))
            self.assertEqual(m.x[0x08], want, (bpm, time))

    def test_the_slowest_half_note_fits_the_ring(self):
        # TIME 1/2 at 30 BPM, the Octatrack's slowest tempo: 4 s, played as 32 chunks within the ring's reach.
        m = R.Model()
        m.call([(0, 0)], R.pblock(knobs(time=5), {0x13: (30 * 24) << 8}))
        self.assertLessEqual(m.x[0x08], R.LMAX)
        self.assertEqual(m.x[0x40], 32)

    def test_a_glitch_never_starts_on_a_frozen_ring(self):
        # TAIL 127, TIME 1/4, RPT 1: the tail freezes the ring; a glitch due then ends the tail and records again,
        # so every glitch starts with the ring recording and a fresh chunk captured.
        fs = 44100
        rnd = random.Random(8)
        x = [round(0.5 * (rnd.random() * 2 - 1) * (R.Q - 1)) for _ in range(16 * (fs * 8 // 16))]
        m, seen = R.Model(), []
        start = m.start
        def watched():
            seen.append((m.x[0x03], m.x[0x04] >= m.x[0x08] or m.x[0x42] != m.x[0x40]))
            start()
        m.start = watched
        froze = False
        row = R.pblock(knobs(act=40, tail=127, time=4, rpt=0, type=1), {0x13: (95 * 24) << 8})
        for b in range(0, len(x), 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            froze = froze or (m.x[0x03] == 0)
        self.assertTrue(froze)
        self.assertTrue(seen)
        self.assertTrue(all(cap and fresh for cap, fresh in seen), seen)

    def test_mix_zero_and_act_zero_leave_the_track(self):
        # MIX 0 leaves the track within 1 LSB even while glitching; between glitches the track plays dry up to
        # MIX 96, so ACT 0 at MIX 96 leaves it too. From 96 the dry fades out: at 127 ACT 0 is silence.
        x = noise(1)
        # (At MIX 96 exactly the dry's ceiling K is 4 (1 - 0.75) = 0x7ffffc, 4 LSB short of whole: 2 LSB here, -132 dB.)
        for row, lsb in ((knobs(act=127, time=0, mix=0), 1), (knobs(act=0, mix=96), 2), (knobs(act=0, mix=95), 1)):
            out = R.render(x, x, {0: row})[0]
            self.assertLessEqual(max(abs(a - b) for a, b in zip(x, out)), lsb)
        self.assertFalse(any(R.render(x, x, {0: knobs(act=0, mix=127)})[0]))
        half = R.render(x, x, {0: knobs(act=0, mix=112)})[0]
        ratio = sum(v * v for v in half) / sum(v * v for v in x)
        self.assertGreater(ratio, 0.15)
        self.assertLess(ratio, 0.4)

    def test_mix_127_cuts_the_dry_out_of_a_glitch(self):
        # The input stops after 20,000 samples while glitches still replay it: what follows is the glitch alone,
        # scaled by MIX (the dry is silence).
        fs = 20000
        x = noise(1)[:fs] + [0] * (N - fs)
        def energy(mix):
            out = R.render(x, x, {0: knobs(act=127, time=0, mix=mix, tail=0)})[0]
            return sum(v * v for v in out[fs:fs + 4000])
        self.assertEqual(energy(127), energy(96))                 # the glitch is whole from MIX 96
        self.assertGreater(energy(96), 3 * energy(48))
        self.assertGreater(energy(48), 3 * energy(20))

    def test_act_sets_how_often(self):
        # At MIX 96 a glitch replaces the track at its peaks: count the samples that differ from it.
        x = noise(1)
        sounding = lambda act: sum(1 for a, b in zip(x, R.render(x, x, {0: knobs(act=act, time=0, mix=96, tail=0)})[0]) if abs(a - b) > 2) / N  # noqa: E731
        low, high = sounding(20), sounding(127)
        self.assertGreater(high, 0.5)
        self.assertGreater(high, low)

    def test_every_type_and_variation_sounds_different(self):
        outs = {}
        for t in range(3):
            for v in range(4):
                outs[(t, v)] = glitching(knobs(act=127, time=0, type=t, var=v))[1]
        keys = list(outs)
        for i, a in enumerate(keys):
            for b in keys[i + 1:]:
                self.assertNotEqual(outs[a], outs[b], (a, b))

    def test_shap_changes_the_sound_evenly(self):
        # The fade grows evenly with SHAP: 0, 64 and 127 sound clearly apart, and 64 sits between them.
        x = noise(1)
        outs = [R.render(x, x, {0: knobs(act=127, time=0, mix=127, shap=s)})[0] for s in (0, 64, 127)]
        energy = [sum(v * v for v in o) / N for o in outs]
        self.assertGreater(energy[0], energy[1] * 1.1)
        self.assertGreater(energy[1], energy[2] * 1.1)
        m = R.Model()
        fades = []
        for s in (0, 64, 127):
            m.call([(0, 0)], R.pblock(knobs(shap=s)))
            fades.append(R.Q / m.x[0x20] / 64)
        self.assertAlmostEqual(fades[0], 1 / 64, delta=0.001)
        self.assertAlmostEqual(fades[1], 0.258, delta=0.01)
        self.assertAlmostEqual(fades[2], 0.5, delta=0.01)

    def test_tail_rings_on_after_a_glitch(self):
        # Glitches, then none: with TAIL 0 the track is dry after the last one; with TAIL 127 the echo keeps sounding
        # over it, and longer than with TAIL 40.
        x = noise(1)
        def ringing(tail):
            # glitches for 680 blocks (about four 1/32 slices), then none; listen from block 900, after the last
            rows = {0: knobs(act=127, time=1, mix=96, tail=tail), 680: knobs(act=0, time=1, mix=96, tail=tail)}
            out = R.render(x, x, rows)[0]
            return sum(1 for a, b in zip(x[16 * 900:], out[16 * 900:]) if abs(a - b) > 2)
        none, short, long_ = ringing(0), ringing(40), ringing(127)
        self.assertEqual(none, 0)
        self.assertGreater(short, 0)
        self.assertGreater(long_, short)

    def test_it_falls_silent_after_the_input_stops(self):
        # 1 s of noise, then the transport stops: every type, TAIL at its longest, must fall silent within 6 s.
        fs = 44100
        rnd = random.Random(3)
        x = [round(0.5 * (rnd.random() * 2 - 1) * (R.Q - 1)) if i < fs else 0 for i in range(fs * 8)]
        for t in range(3):
            for act in (40, 127):
                out = R.render(x, x, {0: knobs(act=act, tail=127, type=t, mix=127, time=2)})[0]
                self.assertFalse(any(out[fs * 7:]), (t, act))

    def test_everything_stops_within_four_seconds_of_silence(self):
        # Each TYPE at VAR C (STUT C is the case that looped on the unit) at TIME 1/4, and STUT C at 1/2,
        # TAIL 127, 95 BPM, the input stopping after 2 s: silent from 4.2 s after the stop (the silence watch), and
        # the watch cleared once the input comes back at 6.4 s. verify.py holds all twelve TYPE and VAR at 1/4 to
        # the same bit for bit in dsp_host.
        fs = 44100
        rnd = random.Random(5)
        n = 16 * (fs * 66 // 160)
        x = [round(0.5 * (rnd.random() * 2 - 1) * (R.Q - 1)) if (i < 2 * fs or i >= int(6.4 * fs)) else 0 for i in range(n)]
        cases = [(t, 2, 4) for t in range(3)] + [(1, 2, 5)]
        for t, v, time in cases:
            out = R.render(x, x, {0: knobs(act=64, tail=127, type=t, var=v, time=time, mix=127)},
                           raw={0x13: (95 * 24) << 8})[0]
            self.assertFalse(any(out[int(6.2 * fs):int(6.4 * fs)]), (t, v, time))
        m = R.Model()
        row = R.pblock(knobs(act=127, time=0, tail=0))
        for b in range(0, n - 16, 16):
            m.call([(x[b + i], x[b + i]) for i in range(16)], row)
            if b == 6 * fs // 16 * 16:
                self.assertGreaterEqual(m.x[0x53], R.SILENT)
        self.assertEqual(m.x[0x53], 0)

    def test_a_glitch_is_level_with_a_mono_track(self):
        # A steady mono tone, ACT 127 at MIX 127: the loudest glitch sample reaches the dry tone's peak. In a fade
        # the dry comes back as the repeat leaves, so the two can sum a little over the peak: allow 10 %.
        tone = [round(0.5 * (R.Q - 1) * math.sin(2 * math.pi * 220 * i / 44100)) for i in range(N)]
        out = R.render(tone, tone, {0: knobs(act=127, mix=127, tail=0, shap=0, time=1)})[0]
        self.assertGreater(max(abs(v) for v in out), 0.95 * max(abs(v) for v in tone))
        self.assertLessEqual(max(abs(v) for v in out), 1.10 * max(abs(v) for v in tone))

    def test_the_dry_fills_the_fades(self):
        # A steady tone at MIX 96, SHAP 64 (long fades): with the dry ducking under each repeat's envelope the
        # output never sinks near silence inside a glitch, where a fixed duck left holes at every repeat's ends.
        tone = [round(0.5 * (R.Q - 1) * math.sin(2 * math.pi * 220 * i / 44100)) for i in range(N)]
        out = R.render(tone, tone, {0: knobs(act=127, mix=96, tail=0, shap=64, time=1)})[0]
        win = 200  # 4.5 ms windows: the loudest sample in each, against the tone's peak
        peaks = [max(abs(v) for v in out[i:i + win]) for i in range(4000, N - win, win)]
        self.assertGreater(min(peaks), 0.5 * max(abs(v) for v in tone))

    def test_a_glitch_fills_its_slice_of_time(self):
        # At 120 BPM, 1/4 is 22,050 samples in 4 chunks and 1/2 is 44,100 in 8: every glitch starts on that grid
        # and plays through all of it, whatever the chunks.
        for time, chunks in ((4, 4), (5, 8)):
            m = R.Model()
            row = R.pblock(knobs(act=64, time=time, tail=0), {0x13: (120 * 24) << 8})
            x = noise(2)
            playing, starts, runs, run = [], [], [], 0
            for b in range(0, 16 * 25000, 16):
                f = [(x[(b + i) % N], x[(b + i) % N]) for i in range(16)]
                was = m.x[0x06]
                m.call(f, row)
                if m.x[0x06] and not was:
                    starts.append(b)
                if m.x[0x06]:
                    run += 16
                elif run:
                    runs.append(run)
                    run = 0
            self.assertEqual(m.x[0x40], chunks)
            self.assertTrue(runs)
            slice_ = chunks * m.x[0x08]
            for r_ in runs:
                self.assertLess(abs(r_ % slice_ - (slice_ if r_ % slice_ > slice_ // 2 else 0)), 64, (time, r_))
            for a, b in zip(starts, starts[1:]):
                self.assertLess(abs((b - a) % slice_ - (slice_ if (b - a) % slice_ > slice_ // 2 else 0)), 64, (time, a, b))

    def test_a_chunks_repeats_add_up_to_the_chunk(self):
        # The last repeat takes what is left, so a chunk's repeats add up to the chunk exactly (no drift off the grid),
        # in every type and at an RPT that does not divide the chunk.
        for kind in (0, 1, 2):
            for rpt in (3, 5, 7):
                m = R.Model()
                x = noise(13)
                lengths, setrep = [], m.setrep
                def watched():
                    setrep()
                    lengths.append((m.x[0x09], m.x[0x19], m.x[0x34]))
                m.setrep = watched
                row = R.pblock(knobs(act=127, time=2, rpt=rpt, type=kind, tail=0))
                for b in range(0, 16 * 4000, 16):
                    m.call([(x[(b + i) % N], x[(b + i) % N]) for i in range(16)], row)
                    if lengths and lengths[-1][0] == 1:
                        break
                self.assertTrue(lengths, (kind, rpt))
                self.assertEqual(sum(l for _, l, _c in lengths), lengths[0][2], (kind, rpt, lengths))

    def test_stut_b_gates_through_the_duck(self):
        # A steady tone at MIX 96: STUT B's gate must leave real dips in the output (the duck does not fill them),
        # where STUT A stays full. Measured as the quietest 4.5 ms window inside the glitching part.
        tone = [round(0.5 * (R.Q - 1) * math.sin(2 * math.pi * 220 * i / 44100)) for i in range(N)]
        def quietest(var):
            out = R.render(tone, tone, {0: knobs(act=127, mix=96, tail=0, shap=0, time=1, type=1, var=var)})[0]
            return min(max(abs(v) for v in out[i:i + 200]) for i in range(4000, N - 200, 200))
        peak = max(abs(v) for v in tone)
        self.assertLess(quietest(1), 0.6 * peak)
        self.assertGreater(quietest(0), 0.6 * peak)

    def test_dirt_holds_crushes_and_drives(self):
        # At MIX 127 the output is the glitch alone. DIRT 127 holds each sample for 16 (runs of equal samples),
        # and changes the sound; DIRT 0 holds none.
        x = noise(1)
        def runs(dirt):
            out = R.render(x, x, {0: knobs(act=127, time=0, mix=127, tail=0, dirt=dirt)})[0]
            longest, cur = 0, 0
            for a, b in zip(out, out[1:]):
                cur = cur + 1 if (a == b and a) else 0
                longest = max(longest, cur)
            return longest, out
        (clean, a), (dirty, b) = runs(0), runs(127)
        self.assertLess(clean, 3)
        self.assertGreaterEqual(dirty, 12)
        self.assertNotEqual(a, b)

    def test_wide_ping_pongs_the_repeats(self):
        # A mono track: with WIDE 0 left and right are the same; with WIDE 127 the repeats alternate sides.
        x = noise(1)
        l0, r0, _ = R.render(x, x, {0: knobs(act=127, time=0, mix=127, wide=0)})
        l1, r1, _ = R.render(x, x, {0: knobs(act=127, time=0, mix=127, wide=127)})
        self.assertEqual(l0, r0)
        only_left = sum(1 for a, b in zip(l1, r1) if a and abs(b) < abs(a) // 50)
        only_right = sum(1 for a, b in zip(l1, r1) if b and abs(a) < abs(b) // 50)
        self.assertGreater(only_left, N // 20)
        self.assertGreater(only_right, N // 20)

    def test_rand_varies_the_glitches(self):
        # RAND 127 changes the repeats (counts, pitches, directions); RAND 0 is the sound as it was.
        x = noise(1)
        a = R.render(x, x, {0: knobs(act=127, time=0, mix=127, rand=0)})[0]
        b = R.render(x, x, {0: knobs(act=127, time=0, mix=127, rand=127)})[0]
        self.assertNotEqual(a, b)
        m = R.Model()
        counts = set()
        row = R.pblock(knobs(act=127, time=0, rand=127))
        for blk in range(0, N, 16):
            f = [(x[blk + i], x[blk + i]) for i in range(16)]
            was = m.x[0x06]
            m.call(f, row)
            if m.x[0x06] and not was:
                counts.add(m.x[0x45])
        self.assertGreater(len(counts), 3)

    def test_dgrd_rots_only_the_tail(self):
        # Glitches, then none, TAIL 127: DGRD changes the tail and nothing before it.
        x = noise(1)
        def render(dgrd):
            rows = {0: knobs(act=127, time=1, mix=127, tail=127, dgrd=dgrd), 680: knobs(act=0, time=1, mix=127, tail=127, dgrd=dgrd)}
            return R.render(x, x, rows)[0]
        a, b = render(0), render(127)
        first = next(i for i, (u, v) in enumerate(zip(a, b)) if u != v)
        m = R.Model()
        self.assertNotEqual(a, b)
        self.assertGreater(first, 16 * 300)

    def test_silence_stays_silent(self):
        z = [0] * N
        for t in range(3):
            l, r, _ = R.render(z, z, {0: knobs(act=127, time=0, type=t, var=3, dirt=127, wide=127, rand=127, dgrd=127)})
            self.assertFalse(any(l + r))


if __name__ == "__main__":
    unittest.main()
