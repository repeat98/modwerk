"""Host checks of the SEQ port: no firmware, unit or emulator.

seq.s assembles for the chip with nothing left undefined, defines every
symbol runtime.json and manifest.py name, and lays out the seq.work payload
exactly as the pinned octabam source does, so a seq.work moves between the
two unchanged.
"""

import hashlib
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


if __name__ == "__main__":
    unittest.main()
