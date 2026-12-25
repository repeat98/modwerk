# SPDX-License-Identifier: MIT
"""The message box names PROG and BANK from the base's ev_knob_turned (#3198), run on a ColdFire core with stock's page
resolver and message box as stubs. That event comes after any module that takes the knob's store, so none can hide it."""
import importlib.util
import pathlib
import shutil
import struct
import subprocess
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
CODE, STACK, DONE, PAGE, BANK = 0x47000000, 0x47200000, 0x4720f000, 0x47210000, 0x400e21e0
SHOWN = 0x47211000  # the stub message box: calls, text, duration
PART = 0x8ed80 + 6322 * 2  # Part 3


@unittest.skipUnless(importlib.util.find_spec("unicorn") and all(
    shutil.which("m68k-elf-" + name) for name in ("as", "ld", "nm", "objcopy")), "needs Unicorn and the ColdFire toolchain")
class KnobNames(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with tempfile.TemporaryDirectory() as work:
            for command in (["as", "-mcpu=5475", HERE / "stream.s", "-o", "s.o"],
                            ["ld", "--defsym", "__image_start=%#x" % CODE, "-Ttext", hex(CODE), "-e", "mv_knob_turned", "s.o", "-o", "s.elf"],
                            ["objcopy", "-O", "binary", "s.elf", "s.bin"]):
                subprocess.run(["m68k-elf-" + command[0], *command[1:]], cwd=work, check=True)
            rows = subprocess.check_output(["m68k-elf-nm", "s.elf"], cwd=work, text=True).splitlines()
            cls.entry = next(int(r.split()[0], 16) for r in rows if r.endswith(" mv_knob_turned"))
            cls.image = (pathlib.Path(work) / "s.bin").read_bytes()

    def setUp(self):
        import unicorn
        from unicorn import m68k_const as regs
        self.regs, self.u = regs, unicorn.Uc(unicorn.UC_ARCH_M68K, unicorn.UC_MODE_BIG_ENDIAN)
        self.u.ctl_set_cpu_model(regs.UC_CPU_M68K_CFV4E)
        for start, length in ((0x40000000, 0x200000), (CODE, 0x100000), (STACK, 0x20000), (0x100b0000, 0x10000),
                              (0x460d0000, 0x10000), (0x46c80000, 0x10000)):
            self.u.mem_map(start, length)
        w = self.u.mem_write
        w(CODE, self.image)
        w(0x40031da4, bytes.fromhex("203c") + struct.pack(">I", PAGE) + bytes.fromhex("4e75"))  # move.l #PAGE,%d0; rts
        w(0x4005a2b8, bytes.fromhex("52b9") + struct.pack(">I", SHOWN)                          # addq.l #1,calls
          + bytes.fromhex("23ef0004") + struct.pack(">I", SHOWN + 4)                            # move.l 4(%sp),text
          + bytes.fromhex("23ef0008") + struct.pack(">I", SHOWN + 8) + bytes.fromhex("4e75"))   # move.l 8(%sp),duration; rts
        w(SHOWN, bytes(12))
        w(PAGE + 0x16, b"PROG")
        w(0x46c82456, struct.pack(">I", BANK))
        w(0x100b14cf, b"\2")
        w(0x460d165c, bytes(4))  # no input layer: nothing to stage

    def bank(self, track, value):
        self.u.mem_write(BANK + PART + 0x12c + 24 * track + 3, bytes([value]))

    def turn(self, track, slot, value):
        """The text shown, or None. The event's track has other bits above its low byte."""
        self.u.mem_write(SHOWN, bytes(12))
        self.u.mem_write(STACK + 0x8000, struct.pack(">4I", DONE, 0xabcd00 | track, slot, value))
        self.u.reg_write(self.regs.UC_M68K_REG_A7, STACK + 0x8000)
        self.u.emu_start(self.entry, DONE, count=100000)
        calls, text, duration = struct.unpack(">3I", self.u.mem_read(SHOWN, 12))
        if not calls:
            return None
        self.assertEqual((calls, duration), (1, 72))
        return bytes(self.u.mem_read(text, 32)).split(b"\0")[0].decode()

    def test_prog_names_the_program_in_that_tracks_bank(self):
        self.bank(0, 0), self.bank(7, 1)
        self.assertEqual(self.turn(0, 24, 0), "1 .2S SMALL BRIGHT")
        self.assertNotEqual(self.turn(7, 24, 0), "1 .2S SMALL BRIGHT")

    def test_bank_names_itself(self):
        self.assertEqual([self.turn(3, 27, v) for v in range(3)], ["MIDIVERB", "MIDIVERB II", "MIDIFEX"])

    def test_other_knobs_pages_and_effects_show_nothing(self):
        for slot in (0, 18, 23, 25, 26, 28, 29, 30):
            self.assertIsNone(self.turn(0, slot, 1), slot)
        self.u.mem_write(PAGE + 0x16, b"TIME")
        self.assertIsNone(self.turn(0, 24, 1))


if __name__ == "__main__":
    unittest.main()
