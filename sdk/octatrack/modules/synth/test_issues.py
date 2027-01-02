"""The reports 0.1.8 answers, on the engine's ColdFire code with the frame builder's LFO pass around it: the first
chord on a scale (#590), the first trig after PLAY (#710), a muted track (#777), LFOs and scenes (#883), the metronome
(#3213).

The stock pass is modelled: tracks 8 to 1, LFO 3 to 1 on each, one depth read (po_lfo3b) a call, then the sum into
the destination's halfword. Base 0.8.11 leaves out the call of an LFO at rest, but never track 1's LFO 3, so every
test runs with all 24 calls and again without those of the resting ones. Run directly with Unicorn and
m68k-elf-binutils.
"""
import ast
import importlib.util
import json
import struct
import unittest

from test_envelope import SOURCE, TOOLS, TRANSPORT, Voice, adapted
from test_silence import BANK, BUF, REC, T, build

OTHER, MUTED, SCALE = 0x80008200, 0x8000a000, 0x8000a010  # another track's record; what the stubs answer
PTCH, HOLD_SLOT, REL_SLOT = 0, 13, 14
LYDIAN, MI72 = 0x0AD5, 5 << 2 | 2
# Stock's tempo (BPM x 24), its table of ticks a step, and pattern A01's scale; +1 of the last: PER TRACK, -2: the master's
TEMPO24, SCALE_TICKS, PATTERN = 0x80001814, 0x400aba50, 0x400eb034
TICKS = {2: 6, 4: 12}  # 1X and 1/2X
NOTES = "C C# D D# E F F# G G# A A# B".split()


class Track(Voice):
    rests = False  # base 0.8.11: an LFO with no depth is not delivered to the depth site, track 1's LFO 3 excepted

    def __init__(self, compiled, voices=1, chord=0, **knobs):
        super().__init__(compiled, voices, **knobs)
        self.u.mem_write(self.lane + self.sym["CV_CHRD"], bytes([chord]))
        self.pmtr, self.wave = [0, 0, 0], [0.0, 0.0, 0.0]  # LFO 1, 2, 3; DEP 1-3 are slots 9-11, so CHRD's byte is DEP3
        for scale, ticks in TICKS.items():
            self.u.mem_write(SCALE_TICKS + 4 * scale, struct.pack(">I", ticks))
        self.step_length(64)
        # The scale accessor and the base's ev_trig_muted: `move.l <answer>,%d0; rts`.
        for at, answer in ((0x40001000, SCALE), (0x40001010, MUTED)):
            self.u.mem_write(at, bytes.fromhex("2039") + struct.pack(">I", answer) + bytes.fromhex("4e75"))
        self.u.mem_write(self.sym["SCALE_AT"], bytes.fromhex("4ef9") + struct.pack(">I", 0x40001000))
        if "raise_ev_trig_muted" in self.sym:
            self.u.mem_write(self.sym["raise_ev_trig_muted"], struct.pack(">I", 0x40001010))

    def answer(self, at, value):
        self.u.mem_write(at, struct.pack(">I", value))

    def step_length(self, frames, scale=2, per_track=False):
        """The tempo at which a step at this scale is `frames` audio frames long."""
        self.answer(TEMPO24, TICKS[scale] * 165375 // frames)
        self.u.mem_write(PATTERN - 2, bytes([scale if per_track else 4, 16, 4 if per_track else scale, per_track]))

    def depth_read(self, track, lfo, pmtr, depth=None, entry="po_lfo3b"):
        """One depth read: d0 as the stock code that follows gets it. depth None: as the record holds it."""
        record = REC if track == T else OTHER
        if depth is not None:
            self.u.mem_write(record + 0x12 + 2 * lfo, struct.pack(">H", depth))
        got = self.call(entry, d2=lfo, d4=pmtr, a0=record, a2=record, a4=self.sym["LFO_STATE"] + 8 * track)
        return struct.unpack(">h", struct.pack(">H", got & 0xffff))[0] if got & 0xffff0000 in (0, 0xffff0000) else got

    def call(self, name, *args, **regs):
        if name != "fm_frame":
            return super().call(name, *args, **regs)
        # frame() stands at the masks: run the pass that works them out instead.
        self.u.mem_write(REC, struct.pack(">6H", *(v << 8 for v in self.params)))
        for track in range(7, -1, -1):
            for lfo in (2, 1, 0):
                if self.rests and (track, lfo) != (0, 2) and not self.read((REC if track == T else OTHER) + 0x12 + 2 * lfo, 2):
                    continue
                depth = self.depth_read(track, lfo, self.pmtr[lfo] if track == T else 0)
                if track != T or not depth:
                    continue
                depth += 256 if depth == 0x7f00 else 0
                slot = self.pmtr[lfo]
                at = REC + 2 * slot if slot < 12 else self.sym["DSP_REC"] + (self.ping << 9) + 64 * T + 2 * (slot - 12)
                word = self.read(at, 2) + int(depth * self.wave[lfo])
                self.u.mem_write(at, struct.pack(">H", max(0, min(0x7fff, word))))

    def play(self, step=None, start=None):
        if step is not None:
            self.u.mem_write(self.sym["SEQ_STEP"], struct.pack(">H", step))
        return self.render(start)

    def late_start(self, *meanwhile):
        """A START whose render base 0.8.11's CPU guard has no time for. What `meanwhile` holds happens in frames of their own,
        with no time either; then the base calls the render with the START's event put back for that call."""
        def begin(event):
            self.ping ^= 1
            self.u.mem_write(self.sym["PING_AT"], struct.pack(">I", self.ping))
            self.copier(self.ping)
            post(event)
            self.call("fm_frame")

        def post(event):
            self.u.mem_write(self.sym["NIBBLE"], bytes(0x10 if event and t == T else 0 for t in range(8)))
        begin(True)
        self.call("fm_start", T)
        for happens in meanwhile:
            happens()
            begin(False)
        begin(False)
        for first, event in ((0, False), (16, True)):
            self.u.mem_write(self.sym["CURSOR"], struct.pack(">I", BUF))
            post(event)
            self.call("sy_render", T, self.ping, 0, first)
        post(False)
        self.slot = False

    def notes(self):
        """The sounding voices' target notes, semitones from C4, lowest first."""
        track = self.sym["sy_state"] + 128 * T
        word = lambda at: struct.unpack(">i", self.u.mem_read(at, 4))[0]
        moved = word(track + self.sym["T_W"]) - word(track + self.sym["T_REF"])
        voices = (self.sym["po_voices"] + 256 * T + 64 * i for i in range(4))
        return sorted((word(v + self.sym["V_ROOT"]) + moved - 0x4000) / 1280 for v in voices if self.read(v + self.sym["V_STATE"], 1) == 1)

    def sounding(self, most):
        """Frames until the voice ends; most + 1 when it does not."""
        for frame in range(most + 1):
            if not self.on():
                return frame
            self.render()
        return most + 1


@unittest.skipUnless(TOOLS and importlib.util.find_spec("unicorn"), "needs Unicorn and ColdFire binutils")
class Issues(unittest.TestCase):
    rests = False

    @classmethod
    def setUpClass(cls):
        cls.engine = build([])

    def setUp(self):
        Track.rests = self.rests

    def test_the_clock_and_the_masks_run_once_in_every_frame(self):
        """They run on the pass's first call that needs them, whichever that is: track 8's LFO 3 may rest from one frame to
        the next, and the calls of track 1's LFO 2 and 1 come after the one that never does."""
        everything = {(track, lfo) for track in range(8) for lfo in range(3)}
        in_use = [set(), {(7, 2)}, set(), {(0, 0)}, {(0, 0)}, {(0, 1)}, {(7, 1)}, {(4, 0)}, {(4, 2), (0, 0)}, {(4, 2)}, {(3, 2)}, {(0, 2)},
                  {(7, 0), (0, 1), (0, 0)}, {(T, 2)}, {(T, 0)}, everything, everything, set(), {(5, 1), (2, 2)}, set()]
        for pmtr in (PTCH, 14):
            m = Track(self.engine, 4, MI72)
            m.render(0)
            ran = []
            m.u.hook_add(4, lambda *_: ran.append(1), begin=m.sym["fm_frame"], end=m.sym["fm_frame"])  # 4: UC_HOOK_CODE
            clock = m.sym["po_clock"] + m.sym["CK_FRAMES"]
            for lfos in in_use:
                frames = m.read(clock, 4)
                ran.clear()
                for track in range(7, -1, -1):
                    for lfo in (2, 1, 0):
                        if (track, lfo) in lfos or not self.rests or (track, lfo) == (0, 2):
                            got = m.depth_read(track, lfo, pmtr, 0x500 if (track, lfo) in lfos else 0)
                            wanted = 0x500 if (track, lfo) in lfos else 0
                            if track == T:  # the FM track: LFO 3 muted, a fifth on PTCH; the masks are this frame's by then
                                wanted = 0 if lfo == 2 else wanted // 5 if pmtr == PTCH else wanted
                            self.assertEqual(got, wanted, (track, lfo, pmtr, lfos))
                self.assertEqual((m.read(clock, 4) - frames, len(ran)), (1, 1), (pmtr, lfos))

    def test_a_start_that_comes_late_plays_unless_its_note_is_over(self):
        """Base 0.8.11's CPU guard no longer loses a START it has no time for: it comes with the track's next render. A STOP
        or a pause in between ends the note before it began, and so does the key let go."""
        for voices, chord in ((1, 0), (4, 0), (4, MI72)):
            def track():
                m = Track(self.engine, voices, chord, attack=0, hold=127, release=20)
                m.transport(1)
                m.slot = False
                m.render()
                return m
            nothing = lambda: None
            m, plain = track(), track()
            m.late_start(nothing, nothing)
            plain.render(0)
            for frame in range(60):
                self.assertEqual(m.render(), plain.render(), (voices, chord, frame))
            self.assertTrue(m.on())
            for state in (0, 2):  # STOP; a pause or a MIDI STOP
                m = track()
                m.late_start(nothing, lambda: m.transport(state))
                for _ in range(30):
                    self.assertFalse(any(m.render()))
                self.assertFalse(m.on())
                m.late_start(nothing)  # a key pressed while stopped, late too: it plays
                for _ in range(30):
                    self.assertTrue(any(m.render()))
                m.render(0)
                self.assertEqual(m.sounding(60), 61)
            if voices > 1:
                continue  # a voice of a chord knows its own key (po_start1)
            m = track()
            m.late_start(nothing, lambda: m.event("po_rel", 0x40))
            self.assertLess(m.sounding(60), 60)
            m.late_start(lambda: m.event("po_rel", 0x40), lambda: m.render(0))  # a second key, in time
            self.assertEqual(m.sounding(60), 61)
            m.event("po_rel", 0x40)
            self.assertLess(m.sounding(300), 300)

    def test_590_the_first_chord_after_a_load_is_the_later_ones(self):
        """CHRD's byte is LFO 3's depth to stock, and an unused LFO 3 points at PTCH, so it must be muted from the first
        note on. The report: SCALE C LYDIAN, a G chord MI72, F# A# C D# on the first pass and G A C D on the later ones.
        Those are the notes an LFO 3 six semitones off at the first START gives."""
        for semitones in (6, -6, 3.4, 0):
            m = Track(self.engine, 4, MI72, pitch=64 + 7)
            m.answer(SCALE, LYDIAN)
            m.wave[2] = semitones / MI72
            passes = []
            for _ in range(3):
                m.render(0)
                for _ in range(20):
                    m.render()
                passes.append(sorted(NOTES[round(n) % 12] for n in m.notes()))
            self.assertEqual(passes, [sorted(["G", "A", "C", "D"])] * 3)

    def test_710_the_first_trig_after_play_keeps_its_hold(self):
        """HOLD counts in steps, and a step's length is measured between step changes: not across the time stopped."""
        steps = self.steps
        for voices in (1, 4):
            m = Track(self.engine, voices, attack=0, hold=20, release=0)
            m.transport(1)
            m.play(0, 0)
            steps(m, 4)
            m.play(4, 0)
            length = m.sounding(300)
            self.assertLess(length, 130)  # 1.375 steps of 64 frames and a short fade
            for state in (0, 2):  # STOP; pause or a MIDI stop
                m.transport(state)
                for _ in range(300):
                    m.play(0)
                m.transport(1)
                m.play(1, 0)
                self.assertEqual(m.sounding(300), length)
                steps(m, 4, 2)

    @staticmethod
    def steps(m, count, first=0, frames=64):
        for step in range(first, first + count):
            for _ in range(frames):
                m.play(step)

    def test_710_the_first_note_follows_a_tempo_or_scale_changed_while_stopped(self):
        """Until a step has been measured its length comes from stock's tempo and the pattern's scale: at once after a
        power-on, and after either changed between STOP and PLAY. Keys while stopped take it too."""
        for voices in (1, 4):
            m = Track(self.engine, voices, attack=0, hold=20, release=0)
            changes = ((64, 2, False), (96, 2, False), (40, 2, False), (80, 4, False), (56, 4, True), (32, 2, True))
            for change, (frames, scale, per_track) in enumerate(changes):  # the first: a power-on
                m.transport(0)
                m.step_length(frames, scale, per_track)
                for _ in range(40 if change else 0):
                    m.play(0)
                lengths = []
                m.play(0, 0)  # a key while stopped
                lengths.append(m.sounding(500))
                m.transport(1)
                m.play(1, 0)
                lengths.append(m.sounding(500))
                self.steps(m, 4, 2, frames)
                m.play(6, 0)
                lengths.append(m.sounding(500))
                self.assertLessEqual(max(lengths) - min(lengths), 2, (voices, frames, scale, per_track, lengths))
                self.assertTrue(1.375 * frames <= min(lengths) <= max(lengths) <= 1.375 * frames + 30, (voices, frames, lengths))
            # a tempo word stock never writes and a scale byte it can leave behind: 120 BPM, 1X, no division by 0
            m.transport(0)
            m.answer(TEMPO24, 0)
            m.u.mem_write(PATTERN, b"\xff")
            m.render()
            self.assertEqual(m.call("po_fps"), 344)

    def test_777_a_dropped_trig_starts_nothing_and_leaves_what_sounds(self):
        for voices, chord in ((1, 0), (4, 0), (4, MI72)):
            m, other = Track(self.engine, voices, chord), Track(self.engine, voices, chord)
            m.answer(MUTED, 1 << T)
            for start in (0, 7, None, 3):
                self.assertFalse(any(m.render(start)))
                self.assertFalse(m.on())
            m.answer(MUTED, 0xff & ~(1 << T))  # the other tracks: this one plays
            self.assertEqual(m.render(0), other.render(0))
            for frame in range(60):
                m.answer(MUTED, 1 << T)
                # po_retrig sends a trig on a sounding voice at the frame's first sample
                self.assertEqual(m.render(0 if frame % 9 == 3 else None), other.render())
            self.assertTrue(m.on())
            # STOP ends it, muted or not
            m.transport(1); m.render(); m.transport(0)
            self.assertLess(m.sounding(40), 40)

    def test_777_a_muted_track_whose_note_has_ended_leaves_the_render_loop(self):
        """A mute module drops the voice kill of a muted track (ev_voice_bind), the one a finished note asks for."""
        for voices in (1, 4):
            m = Track(self.engine, voices, hold=2, release=0)
            m.render(0)
            m.answer(MUTED, 1 << T)
            m.u.mem_write(m.sym["VOICE_KILL"], bytes.fromhex("4e75"))
            self.assertLess(m.sounding(200), 200)
            self.assertFalse(any(m.render()))
            self.assertFalse(m.read(m.sym["fm_fr"] + m.sym["FR_ROUTE"], 1) & 1 << T)

    def test_777_a_key_pressed_while_muted_does_not_sound_later(self):
        m = Track(self.engine, 4)
        m.answer(MUTED, 1 << T)
        m.u.mem_write(m.sym["KEYS_AT"] + T, b"\x0d")                      # key 13, held
        m.u.mem_write(m.sym["KEYS_AT"] + 8 + 4 * T, struct.pack(">I", 1 << 12))
        m.render(0)
        self.assertEqual(m.read(m.sym["KEYS_AT"] + T, 1), 0)
        self.assertFalse(m.on())

    def test_777_notes_posted_while_muted_are_not_played_later(self):
        """A key and MIDI notes come with a START of their own. Dropped, they must not wait: the first trig after the unmute
        plays its own pitch, and the next MIDI note plays alone, as on a track nobody played on."""
        def post(m, key):  # as po_mon and the key handler leave it for the START
            if key & 0x80:
                m.call("po_mring_push", d1=key, d0=(key & 0x7f) - 20, d2=T)
            m.u.mem_write(m.sym["KEYS_AT"] + T, bytes([key]))

        for voices, chord in ((1, 0), (4, 0), (4, MI72)):
            m, plain = Track(self.engine, voices, chord), Track(self.engine, voices, chord)
            m.answer(MUTED, 1 << T)
            for keys in ((13,), (0x80 | 60,), (0x80 | 60, 0x80 | 64, 0x80 | 67), (13, 0x80 | 72)):
                for key in keys:
                    post(m, key)
                self.assertFalse(any(m.render(0)))
            m.answer(MUTED, 0)
            for key in (0, 0x80 | 74):  # a trig, then a MIDI note
                for machine in (m, plain):
                    if key:
                        post(machine, key)
                for frame in range(20):
                    start = None if frame else 0
                    self.assertEqual(m.render(start), plain.render(start), (voices, chord, key, frame))
                self.assertEqual(m.notes(), plain.notes())

    def test_777_a_legato_key_played_while_muted_does_not_take_over_a_later_note(self):
        """LEG POLY: a key or MIDI note pressed while another is held posts no START, only a hand-over for the sounding chord.
        With no chord sounding (the first note was dropped, or its HOLD has ended) nothing takes it, and the next note
        must not be handed to a key let go long ago: it lost its HOLD, or ended at once."""
        for chord in (0, MI72):
            for muted in (True, False):
                for key in (17, 0x80 | 67):
                    m, plain = (Track(self.engine, 4, chord, attack=0, hold=20, release=0) for _ in range(2))
                    for machine in (m, plain):
                        machine.render(0)
                        self.assertLess(machine.sounding(300), 300)
                    if muted:
                        m.answer(MUTED, 1 << T)
                    m.render(0)
                    m.sounding(300)
                    m.call("po_legkey", d0=key, d2=T)
                    for _ in range(40):
                        self.assertFalse(any(m.render()))
                    m.answer(MUTED, 0)
                    self.assertEqual(m.render(0), plain.render(0))  # a trig; no key is down any more
                    for frame in range(200):
                        self.assertEqual(m.render(), plain.render(), (chord, muted, key, frame))
                    self.assertFalse(m.on())

    def test_a_legato_key_takes_over_the_sounding_chord_while_it_is_held(self):
        """LEG POLY itself: a second key or MIDI note over a held one gets the sounding chord. Its PTCH lock alone moves the
        notes, so look at whose they are: the chord outlives the first key and ends with the second."""
        for chord in (0, MI72):
            for first, second in ((5, 17), (0x80 | 60, 0x80 | 67)):
                for semitones in (5, 0):  # 0: the same pitch, handed over without a lock to wait for
                    m, case = Track(self.engine, 4, chord, attack=0, hold=127, release=0), (chord, first, semitones)

                    def held(*keys):
                        m.u.mem_write(m.sym["KEYS_AT"] + 8 + 4 * T, struct.pack(">I", sum(1 << k - 1 for k in keys if k < 0x80)))
                        for key in (first, second):
                            if key & 0x80:
                                m.call("po_mheld_add" if key in keys else "po_mheld_del", d1=key, d2=T)

                    def owners():
                        voices = [m.sym["po_voices"] + 256 * T + 64 * i for i in range(4)]
                        return {m.read(v + m.sym["V_KEY"], 1) for v in voices if m.read(v + m.sym["V_STATE"], 1) == 1}

                    held(first)
                    if first & 0x80:
                        m.call("po_mring_push", d1=first, d0=m.params[0], d2=T)
                    m.u.mem_write(m.sym["KEYS_AT"] + T, bytes([first]))
                    m.render(0)
                    for _ in range(30):
                        m.render()
                    before = m.notes()
                    self.assertEqual((len(before), owners()), (4 if chord else 1, {first}), case)
                    held(first, second)
                    m.call("po_legkey", d0=second, d2=T)
                    m.params[0] += semitones
                    for keys in ((first, second), (second,)):
                        held(*keys)
                        for _ in range(40):
                            m.render()
                        self.assertEqual((m.notes(), owners()), ([n + semitones for n in before], {second}), case)
                    held()
                    self.assertLess(m.sounding(40), 40, case)

    def test_3213_the_metronome_leaves_the_notes_alone(self):
        """0x46c80350 is the metronome's click word: with the metronome on stock writes it on every beat (3 on a bar's first,
        1 on the others), and the frame builder clears it at 0x4000b2c8. Nothing of this module may run there: not
        through the base's event (the USB package), not through a patch (the card version)."""
        CLICK = 0x4000b2c8
        port = json.loads((SOURCE.parents[5] / "machines/octatrack/module-adapters/machine-ports.json").read_text())["ports"]["synth"]
        at_the_click = [port["callbacks"][s["fn"]] for s in port["subscribe"] if s["event"] == "ev_fm_transport_stop"]
        usb = adapted(SOURCE)
        for voices, chord in ((1, 0), (4, MI72)):
            for hold, release in ((127, 100), (127, 127), (40, 90)):
                clicks, none = (Track(usb, voices, chord, attack=0, hold=hold, release=release) for _ in range(2))
                for m in (clicks, none):
                    m.transport(1)
                for frame in range(400):
                    if frame % 100 == 90:
                        for handler in at_the_click:
                            clicks.call(handler)
                    start = None if frame else 0
                    self.assertEqual(clicks.render(start), none.render(start), (voices, hold, release, frame))
                self.assertTrue(none.on())
        for manifest in (SOURCE.parent / "manifest.py", SOURCE.parents[2] / "manifest.py"):
            sites = {n.value for n in ast.walk(ast.parse(manifest.read_text())) if isinstance(n, ast.Constant)}
            self.assertNotIn(CLICK, sites, manifest)

    def test_2958_a_start_over_a_sounding_note_asks_for_no_cold_start(self):
        """At a cold start (0x100) the DSP holds the last sample it played and fades it out under the new sound. The engine's
        stream goes on through a START, so over a note that still sounds the held sample was a click on top of it. With
        nothing of ours sounding the cold start stays: a sample may have played there until now."""
        cold, goes_on = 0x100, 0
        for voices, chord in ((1, 0), (4, 0), (4, MI72)):
            m = Track(self.engine, voices, chord, hold=127, release=20)

            def start():
                answer = m.call("fm_start", T)
                m.render(0)
                return answer
            m.transport(1)
            m.slot = False
            m.render()
            self.assertEqual(start(), cold, voices)
            for _ in range(3):
                for _ in range(20):
                    m.render()
                self.assertEqual(start(), goes_on, voices)
            m.transport(0)
            self.assertLess(m.sounding(60), 60)
            self.assertEqual(start(), cold, voices)

    def test_883_scenes_and_lfos_reach_the_envelope(self):
        """The frame builder puts them into the DSP voice record only; the lane keeps the knob or the lock."""
        for voices in (1, 4):
            def length(effective=(), wave=0.0, pmtr=0, depth=0, most=1500):
                m = Track(self.engine, voices, attack=0, hold=8, release=20)
                m.effective.update(effective)
                m.pmtr[0], m.effective[9], m.wave[0] = pmtr, depth, wave
                m.render(0)
                return m.sounding(most)
            plain = length()
            self.assertGreater(length({REL_SLOT: 60}), 3 * plain)
            self.assertGreater(length({HOLD_SLOT: 40}), 3 * plain)
            self.assertGreater(length(pmtr=REL_SLOT, depth=40, wave=0.999), 3 * plain)
            self.assertGreater(length(pmtr=HOLD_SLOT, depth=40, wave=0.999), 3 * plain)
            self.assertEqual(length({HOLD_SLOT: 127}, most=400), 401)
        gains = []
        for attack in (0, 60):
            m = Track(self.engine)
            m.effective[12] = attack
            for frame in range(20):
                m.render(None if frame else 0)
            gains.append(m.gain())
        self.assertEqual(gains[0], 32768)
        self.assertLess(gains[1], 2000)

    def test_883_scenes_reach_voic_and_chrd(self):
        """Between two scenes both pass through every value, rounded; each applies at the next note."""
        MAJ = 2 << 2
        for voic, chrd, expected in ((4, MAJ, [0, 4, 7, 12]), (2.4, MAJ, [0, 4]), (2.6, MAJ, [0, 4, 7]),
                                     (4, MAJ + 0.6, [0, 3, 8, 12]), (4, 0, [0])):
            m = Track(self.engine)  # the knobs: VOIC 1, CHRD ----
            m.effective.update({8: voic, 11: chrd})
            m.render(0)
            self.assertEqual(m.notes(), expected, (voic, chrd))
        m = Track(self.engine, 4, MAJ)
        m.effective[8] = 1
        m.render(0)
        self.assertEqual(m.notes(), [])  # the mono voice
        self.assertTrue(m.on())
        for word in (0x7fff, 0x7f80, 0x7f00):  # an LFO at its ceiling: still the last value
            self.assertEqual(m.call("fm_value", d0=word), 127)

    def test_883_an_lfo_on_ptch_moves_as_far_as_on_flex(self):
        FLEX_DEPTH, FULL = 10 << 8, 0x7f00
        for entry in ("po_lfo3b", "po_lfo3"):
            m = Track(self.engine)
            m.u.mem_write(0x40003cac, bytes.fromhex("4e75"))
            m.render(0)  # an FM voice on T
            for lfo in (0, 1):
                self.assertEqual(m.depth_read(T, lfo, PTCH, FLEX_DEPTH, entry), FLEX_DEPTH // 5)
                self.assertEqual(m.depth_read(T, lfo, PTCH, FULL, entry), 0x8000 // 5)
                self.assertEqual(m.depth_read(T, lfo, PTCH, 0, entry), 0)
                for pmtr in (1, 3, 5, 14):  # any other destination
                    self.assertEqual(m.depth_read(T, lfo, pmtr, FLEX_DEPTH, entry), FLEX_DEPTH)
                self.assertEqual(m.depth_read(T + 1, lfo, PTCH, FLEX_DEPTH, entry), FLEX_DEPTH)  # any other track
            self.assertEqual(m.depth_read(T, 2, PTCH, FLEX_DEPTH, entry), 0)  # LFO 3 is VOIC and CHRD there
        # and on its very first note, before a frame knew the track
        m = Track(self.engine, 4, 2 << 2)
        m.effective[9], m.wave[0] = 10, 0.5
        m.render(0)
        self.assertEqual(m.notes(), [1, 5, 8, 13])  # 10 x 0.2 semitones x 0.5


class IssuesOnBase0811(Issues):
    """Every case again with the calls base 0.8.11 delivers."""
    rests = True


if __name__ == "__main__":
    unittest.main()
