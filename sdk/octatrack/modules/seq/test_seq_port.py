"""Host checks of the SEQ port: no firmware, unit or emulator.

seq.s assembles for the chip with nothing left undefined, defines every
symbol runtime.json and manifest.py name, and lays out the seq.work payload
exactly as the pinned octabam source does, so a seq.work moves between the
two unchanged.
"""

import hashlib
import importlib.util
import json
import re
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
AS = shutil.which("m68k-elf-as")
NM = shutil.which("m68k-elf-nm")
UPSTREAM_SHA256 = "625f0fdad291b3f80052b9c776f31773b12ca9f8ff304780b6532b8a7b120b63"
PAYLOAD = ("ef_bank", "ef_dep_mem", "ef_plk_mem", "ef_lane_mem", "ef_midi_bank", "ef_midi_dep_mem",
           "ef_midi_plk_mem", "ef_midi_lane_mem", "ef_tone_mem", "ef_p2_dep_mem", "ef_p2_plk_mem", "ef_dirty")


def assemble(source, tmp, prelude=""):
    src = Path(tmp) / "unit.s"
    src.write_text(prelude + source.read_text())
    obj = Path(tmp) / "unit.o"
    subprocess.run([AS, "-mcpu=54455", "--defsym", "MODWERK_EVENTS=1", "-I", tmp, str(src), "-o", str(obj)],
                   check=True, capture_output=True, text=True)
    out = subprocess.run([NM, str(obj)], check=True, capture_output=True, text=True).stdout
    symbols, undefined = {}, set()
    for line in out.splitlines():
        parts = line.split()
        if len(parts) == 2 and parts[0] == "U":
            undefined.add(parts[1])
        elif len(parts) == 3:
            symbols[parts[2]] = (int(parts[0], 16), parts[1])
    return symbols, undefined


class SeqPort(unittest.TestCase):
    def test_upstream_is_the_pinned_source(self):
        self.assertEqual(hashlib.sha256((HERE / "upstream/seq.s").read_bytes()).hexdigest(), UPSTREAM_SHA256)

    def test_no_octabam_module_is_named(self):
        code = "\n".join(line.split("|")[0] for line in (HERE / "seq.s").read_text().splitlines())
        for pattern in (r"\bstore_\w+", r"\bplk_\w+", r"\bSTORE\b", r"remix\.inc", r"\bEF_CLIENT\b"):
            self.assertIsNone(re.search(pattern, code), pattern)

    def test_fx_dest_follows_base_lea_sites(self):
        """Stock FX*_IDS leave free ids dry; the base patches the FX editor leas."""
        code = "\n".join(line.split("|")[0] for line in (HERE / "seq.s").read_text().splitlines())
        self.assertIsNotNone(re.search(r"\.set\s+FX1_LEA,\s*0x4003ac28\b", code))
        self.assertIsNotNone(re.search(r"\.set\s+FX2_LEA,\s*0x4003aa20\b", code))
        self.assertIsNone(re.search(r"0x400d5f58", code))
        self.assertIsNone(re.search(r"0x400d5fdc", code))

    def test_plock_trig_fx_dests_use_lea_validity_and_lock_store(self):
        """YES/PLCK for FX page-1 dests must resolve through ef_fx_dest and store into LOCK0.

        Knob D only offers controls ef_audio_dest_valid accepts. For FX flats
        18-29 that means ef_fx_dest (lea → modwerk_fx*_ids). TRIG/PLCK YES
        then writes that flat into the step lock byte (LOCK0 + ef_dest).
        """
        code = "\n".join(line.split("|")[0] for line in (HERE / "seq.s").read_text().splitlines())
        # Display order still walks FX1 then FX2 page-1 flats (issue #2490).
        self.assertIsNotNone(re.search(
            r"ef_dest_order:.*?\.byte\s+18,19,20,21,22,23.*?\.byte\s+24,25,26,27,28,29",
            code, re.S))
        # Seek refuses empty FX descriptors via the lea helper, not stock tables.
        self.assertIsNotNone(re.search(
            r"ef_audio_dest_valid:.*?adv_descriptor:.*?bsr\.w\s+ef_fx_dest",
            code, re.S))
        self.assertIsNotNone(re.search(
            r"ef_fx_dest:.*?moveal\s+#FX2_LEA,%a0.*?moveal\s+\(%a0\),%a1",
            code, re.S))
        self.assertIsNotNone(re.search(
            r"ef_fx_dest:.*?moveal\s+#FX1_LEA,%a0.*?moveal\s+\(%a0\),%a1",
            code, re.S))
        # YES fill commits plock rhythm for the selected DEST, then step locks.
        self.assertIsNotNone(re.search(r"ef_fill:.*?bsr\.w\s+ef_plk_save", code, re.S))
        self.assertIsNotNone(re.search(r"ef_yes:.*?bsr\.w\s+ef_fill", code, re.S))
        # Page-1 store (SRC..FX2 flats through DEST_LAST 29) writes LOCK0 + ef_dest.
        self.assertIsNotNone(re.search(
            r"ed_store:.*?cmpi\.l\s+#DEST_P2FIRST,%d1.*?addil\s+#LOCK0,%d1.*?addl\s+ef_dest,%d1.*?moveb\s+%d0,",
            code, re.S))
        self.assertIsNotNone(re.search(r"\.set\s+DEST_LAST,\s*29\b", code))

    @unittest.skipUnless(AS and NM, "m68k-elf binutils not installed")
    def test_assembles_and_defines_what_the_base_calls(self):
        with tempfile.TemporaryDirectory() as tmp:
            symbols, undefined = assemble(HERE / "seq.s", tmp)
        self.assertEqual(undefined, set())
        runtime = json.loads((HERE / "runtime.json").read_text())
        wanted = {entry["fn"] for entry in runtime["subscribe"]}
        wanted |= set(re.findall(r'"seq", "(\w+)"', (HERE / "manifest.py").read_text()))
        self.assertTrue(wanted)
        for name in sorted(wanted):
            self.assertIn(name, symbols, name)
            self.assertEqual(symbols[name][1], "T", name + " is not a global text symbol")

    @unittest.skipUnless(AS and NM, "m68k-elf binutils not installed")
    def test_seq_work_layout_matches_octabam(self):
        inc = ".set EF_CLIENT, 1\n.set FX2_TBL, 0x400d5fdc\n.set FX2_ID_MAX, 31\n"
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / "remix.inc").write_text(inc)
            ours, _ = assemble(HERE / "seq.s", tmp)
            theirs, _ = assemble(HERE / "upstream/seq.s", tmp)
        base_ours, base_theirs = ours["ef_bank"][0], theirs["ef_bank"][0]
        for name in PAYLOAD:
            self.assertEqual(ours[name][0] - base_ours, theirs[name][0] - base_theirs, name)


BANK0, CODE, STACK, RETURN, TRAC = 0x400e21e0, 0x100000, 0x200000, 0x20f000, 0x300000
LINKER = shutil.which("m68k-elf-ld")
OBJCOPY = shutil.which("m68k-elf-objcopy")


@unittest.skipUnless(AS and NM and LINKER and OBJCOPY and importlib.util.find_spec("unicorn"),
                     "needs Unicorn and the ColdFire toolchain")
class PitchLocks(unittest.TestCase):
    """DEST=PTCH on a ColdFire core: the slot-0 lock follows each machine's pitch law."""

    TRACK = 2

    @classmethod
    def setUpClass(cls):
        import unicorn
        from unicorn import m68k_const as regs
        cls.unicorn, cls.regs = unicorn, regs
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / "unit.s"
            src.write_text((HERE / "seq.s").read_text())
            run = lambda *a: subprocess.run(a, cwd=tmp, check=True, capture_output=True)
            run(AS, "-mcpu=54455", "--defsym", "MODWERK_EVENTS=1", "unit.s", "-o", "unit.o")
            run(LINKER, "-Ttext", hex(CODE), "-e", "0", "unit.o", "-o", "unit.elf")
            run(OBJCOPY, "-O", "binary", "unit.elf", "unit.bin")
            cls.sym = {f[2]: int(f[0], 16) for f in (row.split() for row in subprocess.check_output(
                [NM, "unit.elf"], cwd=tmp, text=True).splitlines()) if len(f) == 3}
            cls.image = (Path(tmp) / "unit.bin").read_bytes()

    def setUp(self):
        cpu = self.cpu = self.unicorn.Uc(self.unicorn.UC_ARCH_M68K, self.unicorn.UC_MODE_BIG_ENDIAN)
        cpu.ctl_set_cpu_model(self.regs.UC_CPU_M68K_CFV4E)
        size = (len(self.image) + 0xffff) & ~0xffff
        for start, length in ((CODE, size + 0x10000), (STACK, 0x10000), (TRAC, 0x1000), (0x100b1000, 0x1000),
                              (0x46c82000, 0x1000), (0x400e2000, 0xa0000)):
            cpu.mem_map(start, length)
        cpu.mem_write(CODE, self.image)
        cpu.mem_write(0x46c82456, BANK0.to_bytes(4, "big"))  # DBPTR -> bank 0, Part 0 selected
        for name, value in (("ef_trk", self.TRACK), ("ef_dest", 0), ("ef_tone_scale", 7),  # chromatic
                            ("ef_tone_phrase", 1), ("ef_rng_state", 1)):
            self.long(name, value)  # UP, second note: one semitone above the Part pitch

    def long(self, name, value):
        self.cpu.mem_write(self.sym[name], (value & 0xffffffff).to_bytes(4, "big"))

    def lock(self, machine, sig, ptch, depth=127):
        part = BANK0 + 0x8ed80
        self.cpu.mem_write(part + 0x22 + self.TRACK, bytes([machine]))
        self.cpu.mem_write(part + 0x3c + 30 * self.TRACK, sig)
        self.cpu.mem_write(part + 0x2a + 6 * machine + 30 * self.TRACK, bytes([ptch]))
        self.long("ef_depth", depth)
        self.long("ef_jump_index", 1)
        self.cpu.mem_write(STACK + 0x8000, RETURN.to_bytes(4, "big"))
        self.cpu.reg_write(self.regs.UC_M68K_REG_A7, STACK + 0x8000)
        self.cpu.reg_write(self.regs.UC_M68K_REG_A2, TRAC)
        self.cpu.reg_write(self.regs.UC_M68K_REG_D2, 0)
        self.cpu.emu_start(self.sym["ef_write_dest"], RETURN, count=100000)
        return self.cpu.mem_read(TRAC + 0x59, 1)[0]  # LOCK0 + PTCH of step 0

    def test_flex_units(self):
        self.assertEqual(self.lock(1, b"\0\0\0", 64), 69)  # 5 raw a semitone

    def test_fm_sy_cx(self):
        for sig in (b"FM\x01", b"SY\x01", b"CX\x01"):
            self.assertEqual(self.lock(1, sig, 64), 65, sig)

    def test_ungemach(self):
        self.assertEqual(self.lock(1, b"UG\x01", 34), 36)  # C2 -> C#2, 2 raw a semitone
        self.assertEqual(self.lock(1, b"UG\x01", 124), 124)  # top of UNGEMACH's range

    def test_no_pitch_law_gets_the_generic_lock(self):
        for machine, sig in ((1, b"AB\x01"), (2, b"\0\0\0")):  # Analog BD, THRU
            self.assertIn(self.lock(machine, sig, 64, depth=1), (63, 64, 65), (machine, sig))

    def test_harmony_stays_closed_without_a_pitch_law(self):
        code = "\n".join(line.split("|")[0] for line in (HERE / "seq.s").read_text().splitlines())
        self.assertIsNotNone(re.search(r"ef_pitch_selected:.*?bsr\.w\s+ef_pitch_kind.*?eps_yes:", code, re.S))


if __name__ == "__main__":
    unittest.main()
