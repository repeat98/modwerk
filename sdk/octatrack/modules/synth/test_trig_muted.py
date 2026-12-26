"""A muted trig starts no FM note (Modwerk #777), on a ColdFire core: the base's ev_trig_muted answer as a stub."""
import importlib.util
import shutil
import struct
import unittest

from test_silence import CODE, T, Machine, Silence, build

ASK = CODE + 0x1f000  # the base's modwerk_raise_ev_trig_muted


@unittest.skipUnless(importlib.util.find_spec("unicorn") and all(
    shutil.which("m68k-elf-" + name) for name in ("as", "ld", "nm", "objcopy")
), "needs Unicorn and the ColdFire toolchain")
class Muted(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.built = build([])

    def machine(self, voices=1):
        m = Machine(*self.built)
        m.u.mem_write(m.sym["CURVALS"] + 72 * T + m.sym["CV_VOIC"], bytes([voices]))
        m.u.mem_write(m.sym["raise_ev_trig_muted"], struct.pack(">I", ASK))
        self.mute(m, 0)
        return m

    @staticmethod
    def mute(m, tracks):  # move.l #0x..,%d1; move.l %d1,%a0; movea.l %d1,%a1; moveq #tracks,%d0; rts: C scratch is not kept
        m.u.mem_write(ASK, bytes.fromhex("223cdeadbeef" "2041" "2241" "203c") + struct.pack(">I", tracks) + bytes.fromhex("4e75"))

    @staticmethod
    def sounds(out):
        return any(call and any(call[1][32:16 + 0x400]) for call in out)

    def play(self, m, start=None, frames=12):
        first = self.sounds(m.frame(0, start)[0])
        return any([first] + [self.sounds(m.frame(p & 1)[0]) for p in range(frames)])

    def test_a_muted_trig_is_silent_and_the_next_one_plays(self):
        for voices in (1, 4):
            for start in (0, 5):
                with self.subTest(voices=voices, start=start):
                    m = self.machine(voices)
                    self.play(m)
                    self.mute(m, 1 << T)
                    self.assertFalse(self.play(m, start))
                    self.assertEqual(m.on(), 0)
                    self.mute(m, 0xff & ~(1 << T))  # every other track muted
                    self.assertTrue(self.play(m, start))

    def test_a_sounding_note_goes_on_through_a_muted_trig(self):
        for voices in (1, 4):
            with self.subTest(voices=voices):
                kept, plain = self.machine(voices), self.machine(voices)
                for m in (kept, plain):
                    self.assertTrue(self.play(m, 5))
                self.mute(kept, 1 << T)
                a, b = kept.frame(0, 0)[0], plain.frame(0)[0]
                self.assertEqual(a[1], b[1])
                self.assertEqual(kept.state(), plain.state())

    def test_a_muted_key_is_spent(self):
        m = self.machine(4)
        self.play(m)
        key = m.sym["KEYS_AT"] + T
        m.u.mem_write(key, b"\x05")
        self.mute(m, 1 << T)
        self.play(m, 0)
        self.assertEqual(m.u.mem_read(key, 1), b"\0")

    def test_without_the_base_entry_every_trig_plays(self):
        m = self.machine()
        self.mute(m, 0xff)
        m.u.mem_write(m.sym["raise_ev_trig_muted"], bytes(4))
        self.assertTrue(self.play(m, 5))


del Silence  # imported for its tools; its own tests run in test_silence.py
if __name__ == "__main__":
    unittest.main()
