"""Run FM's actual ColdFire render and transport entries, with stock calls stubbed.

Run directly with Unicorn and m68k-elf-binutils. The samples here are the
module's source stream before the Octatrack's DSP, mixer and effects.
"""
import importlib.util
from pathlib import Path
import shutil
import struct
import tempfile
import unittest

from test_silence import BUF, REC, STACK, T, Machine, build

SOURCE = Path(__file__).resolve().parent / "upstream/synth/poly.s"
TRANSPORT = 0x800065b8
TOOLS = all(shutil.which("m68k-elf-" + tool) for tool in ("as", "ld", "nm", "objcopy", "objdump"))


class Voice(Machine):
    def __init__(self, compiled, voices=1, attack=0, hold=127, release=127, pitch=64):
        super().__init__(*compiled)
        self.u.mem_map(0x460d1000, 0x1000)  # live record flag
        for tail in (0x4000c63c, 0x4000b522):
            self.u.mem_write(tail, bytes.fromhex("4e75"))
        self.lane = self.sym["CURVALS"] + 72 * T
        self.u.mem_write(self.lane + 8, bytes([voices, 0, 0, 8, attack, hold, release]))
        self.params = [pitch, 16, 40, 64, 0, 40]
        self.ping = 0

    def transport(self, state):
        self.u.mem_write(TRANSPORT, struct.pack(">I", state))

    def call(self, name, *args, **regs):
        if name == "fm_frame":
            self.u.mem_write(REC, struct.pack(">6H", *(v << 8 for v in self.params)))
        if name == "sy_render":
            self.u.mem_write(BUF, bytes([0xa5]) * 160)  # stale DMA data must never leak
        result = super().call(name, *args, **regs)
        if name == "sy_render":
            count = args[3] - args[2]
            end = 16 + 8 * count
            assert self.u.mem_read(BUF + end, 8) == bytes([0xa5]) * 8
            assert self.read(BUF, 4) == count
            assert self.read(self.sym["CURSOR"], 4) == BUF + end
        return result

    def read(self, addr, size):
        return int.from_bytes(self.u.mem_read(addr, size), "big")

    def gain(self):
        return self.read(self.sym["sy_state"] + 128 * T + self.sym["S_GAIN"], 4)

    def render(self, start=None, glide=0):
        self.ping ^= 1
        halves, self.cost = self.frame(self.ping, start, glide)
        samples = []
        for half, length in zip(halves, (start or 0, 16 - (start or 0))):
            if half is None:
                samples.extend([0] * length)
                continue
            block = half[1][32:32 + length * 8]  # 16 bytes of parameters, 16 of header
            for left, right in struct.iter_unpack(">ii", block):
                assert left == right and left & 0xffff == 0
                samples.append(left >> 16)
        return samples

    def event(self, name, byte, track=T):
        # The two detours find the track at 114(sp) when entered.
        self.u.mem_write(STACK + 0x8000 - 4 + 114, struct.pack(">I", track))
        if name == "po_retrig":
            self.u.mem_write(BUF + track, bytes([byte]))
            return self.call(name, a0=BUF) & 255
        self.u.mem_write(BUF + 4 * track, struct.pack(">I", byte))
        return self.call(name, a1=BUF)


def adapted(source):
    """The engine as the USB package has it: with the adapter's entries for the base's events, at the test rig's fixed addresses."""
    path = SOURCE.parents[5] / "machines/octatrack/module-adapters/fm_runtime.py"
    spec = importlib.util.spec_from_file_location("fm_runtime", path)
    adapter = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(adapter)
    with tempfile.TemporaryDirectory() as folder:
        file = Path(folder) / "poly.s"
        file.write_text(adapter.hook_callbacks(source.read_text()))
        return build([], file)


@unittest.skipUnless(TOOLS and importlib.util.find_spec("unicorn"), "needs Unicorn and ColdFire binutils")
class Envelope(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = build([])
        cls.usb = adapted(SOURCE)

    def assert_rests(self, m):
        for frame in range(32):
            block = m.render()
            if not m.on():
                self.assertFalse(any(block))
                break
        else:
            self.fail("voice still active after the stop fade")
        self.assertFalse(any(m.render()))
        self.assertFalse(m.slot)
        self.assertFalse(m.read(m.sym["fm_fr"] + m.sym["FR_ON"], 1) & (1 << T))

    def test_infinite_gate_stop_pause_and_stopped_audition(self):
        for voices in range(1, 5):
            for stopped in (0, 2):
                with self.subTest(voices=voices, stopped=stopped):
                    m = Voice(self.usb, voices, release=124)
                    m.transport(1)
                    onset = m.render(0)
                    for _ in range(25):
                        self.assertTrue(any(m.render()))
                    m.transport(stopped)
                    self.assertTrue(any(m.render()))  # no abrupt cut
                    self.assert_rests(m)
                    self.assertEqual(m.render(0), onset)
                    for _ in range(36):
                        self.assertTrue(any(m.render()))  # no repeated stop while the key plays
                    m.kill()  # STOP again: stock's voice kill
                    self.assert_rests(m)
                    m.transport(1)
                    self.assertEqual(m.render(0), onset)

    def test_a_start_in_the_frame_of_a_stop_plays_and_the_next_stop_ends_it(self):
        for voices in (1, 2, 4):
            for stopped in (0, 2):
                m = Voice(self.usb, voices)
                m.transport(1)
                m.render(0)
                for _ in range(24):
                    m.render()
                m.transport(stopped)
                m.render(0)
                self.assertEqual(m.on(), 1)
                for _ in range(36):
                    self.assertTrue(any(m.render()))
                m.transport(1)
                m.render()
                m.transport(stopped)
                self.assert_rests(m)

    def test_stop_is_bounded_even_during_attack_and_long_release(self):
        for voices in (1, 4):
            for rel in (0, 64, 126, 127):
                for stopped in (0, 2):
                    m = Voice(self.engine, voices, attack=24, release=rel)
                    m.transport(1)
                    m.render(11)
                    for _ in range(10):
                        m.render()
                    m.transport(stopped)
                    self.assert_rests(m)

    def test_hold_counts_from_start_and_rearms_on_retrig(self):
        for voices in (1, 4):
            m = Voice(self.usb, voices, hold=14, release=0)
            m.u.mem_write(m.sym["po_clock"] + m.sym["CK_FPS"], struct.pack(">I", 64))
            for _ in range(2):
                m.render(0)
                for _ in range(63):
                    self.assertTrue(any(m.render()))
                self.assertTrue(m.on())
            self.assert_rests(m)

    def test_regular_note_off_follows_rel_and_start_wins_over_release(self):
        m = Voice(self.usb)
        m.render(0)
        for _ in range(24):
            m.render()
        m.event("po_rel", 0x44)
        self.assertEqual(m.on(), 1)
        m.event("po_rel", 0x40)
        self.assertEqual(m.on(), 3)
        m.render()
        self.assertEqual(m.gain(), 32767)
        m.u.mem_write(m.lane + 14, bytes([0]))
        self.assert_rests(m)

    def test_attack_corners_pitch_and_slow_setting(self):
        for pitch, minimum, maximum in ((64, 15, 18), (40, 40, 45)):
            m = Voice(self.engine, pitch=pitch)
            gains = [0]
            for i in range(maximum):
                m.render(0 if i == 0 else None)
                gains.append(m.gain())
                if gains[-1] == 32768:
                    break
            self.assertEqual(gains[-1], 32768)
            self.assertGreaterEqual(len(gains) - 1, minimum)
            steps = [b - a for a, b in zip(gains, gains[1:])]
            self.assertGreater(min(steps), 0)
            self.assertLess(max(steps[0], steps[-1]), max(steps) // 3)
        m = Voice(self.engine, attack=64)
        m.render(0)
        self.assertEqual(m.gain(), 17)

    def test_bass_samples_and_phase_on_retrigger(self):
        # A plain carrier exposes a splice. A re-trigger at full level, with
        # no modulation or glide, must be sample-identical to holding the key.
        held, retrig = (Voice(self.usb, pitch=40) for _ in range(2))
        for m in (held, retrig):
            m.params[1:3] = [0, 0]
            m.transport(1)
            samples = m.render(0)
            for _ in range(99):
                samples.extend(m.render())
            self.assertEqual(samples[0], 0)
            self.assertGreater(max(map(abs, samples)), 1900)
            # Original 16-frame ramp gave a step of 14 in this first 256-sample window.
            self.assertLessEqual(max(abs(x - y) for x, y in zip(samples[:255], samples[1:256])), 6)
        for split in range(16):
            self.assertEqual(retrig.render(split), held.render())

    def test_split_frames_rapid_retriggers_and_voice_changes(self):
        m = Voice(self.usb, release=0)
        m.transport(1)
        self.assertEqual(m.event("po_retrig", 0x1f), 0x1f)
        for split in range(16):
            m.u.mem_write(m.lane + 8, bytes([1 + split % 4]))
            m.params[4] = 100 if split & 1 else 0
            self.assertEqual(len(m.render(split)), 16)
            self.assertEqual(m.event("po_retrig", 0x10 | split), 0x30)
            self.assertEqual(m.event("po_retrig", 0x10 | split, T + 1), 0x10 | split)
            self.assertEqual(m.event("po_retrig", 0x40), 0x40)
            self.assertTrue(any(m.render()))
        m.transport(0)
        self.assert_rests(m)

    def test_pitch_cache_uses_the_whole_word_and_survives_collisions(self):
        m = Voice(self.engine)
        for word in (0x4000, 0x4001, 0x40ff, 0x2000, 0x4000, -0x1200, 0, 0x8000):
            expected = Voice(self.engine).call("po_rate_fold", a4=REC, d6=word)
            for _ in range(2):
                self.assertEqual(m.call("po_rate_fold", a4=REC, d6=word), expected)


if __name__ == "__main__":
    unittest.main()
