#!/usr/bin/env python3
"""Host and ColdFire-ISA verification for PICKUP FREE LOOP."""

from __future__ import annotations

import importlib.util
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = pathlib.Path(__file__).resolve().parent
REPO = next(p for p in HERE.parents if (p / "sdk" / "octabam" / "tools").is_dir())
OCTABAM_TOOLS = REPO / "sdk" / "octabam" / "tools"
ASM_FILE = HERE / "pickup_free_loop.s"
MANIFEST_FILE = HERE / "manifest.py"
ISA_SCRIPT = REPO / "sdk" / "runtime" / "coldfire_isa.py"


def load_manifest():
    if str(OCTABAM_TOOLS) not in sys.path:
        sys.path.insert(0, str(OCTABAM_TOOLS))
    spec = importlib.util.spec_from_file_location("pickup_free_loop_manifest", MANIFEST_FILE)
    mod = importlib.util.module_from_spec(spec)
    assert spec.loader is not None
    spec.loader.exec_module(mod)
    return mod


class PickupFreeLoopTests(unittest.TestCase):
    def test_manifest_structure_and_sites(self):
        mod = load_manifest()
        module = mod.MODULE

        self.assertEqual(module.name, "pickup-free-loop")
        self.assertEqual(module.key, "PICKUP FREE LOOP")
        self.assertEqual(module.author, "bgeorge77")
        self.assertEqual(len(module.linked), 1)
        self.assertEqual(len(module.detours), 4)
        self.assertEqual(len(module.symbol_refs), 1)
        self.assertEqual(len(module.pokes), 6)

        spans: list[tuple[int, int, str]] = []
        for d in module.detours:
            self.assertEqual(d.site % 2, 0, f"unaligned detour {d.site:#x}")
            self.assertEqual(d.pad_to, len(d.expect), f"unexpected pad_to at {d.site:#x}")
            spans.append((d.site, d.site + len(d.expect), f"detour:{d.symbol}"))

        for s in module.symbol_refs:
            self.assertEqual(s.addr % 2, 0, f"unaligned symbol_ref {s.addr:#x}")
            spans.append((s.addr, s.addr + 4, f"symref:{s.symbol}"))

        for p in module.pokes:
            self.assertEqual(p.addr % 2, 0, f"unaligned poke {p.addr:#x}")
            self.assertEqual(len(p.write) % 2, 0, f"odd poke length at {p.addr:#x}")
            spans.append((p.addr, p.addr + len(p.write), f"poke:{p.addr:#x}"))

        spans.sort()
        for (a_start, a_end, a_name), (b_start, b_end, b_name) in zip(spans, spans[1:]):
            self.assertLessEqual(
                a_end,
                b_start,
                f"overlapping patch sites: {a_name} ({a_start:#x}..{a_end:#x}) and {b_name} ({b_start:#x}..{b_end:#x})",
            )

    def test_assembly_exports_all_manifest_symbols(self):
        mod = load_manifest()
        module = mod.MODULE
        asm = ASM_FILE.read_text(encoding="utf-8")
        globals_found = set(re.findall(r"^\s*\.global\s+([A-Za-z_][A-Za-z0-9_]*)", asm, re.MULTILINE))
        expected = {d.symbol for d in module.detours} | {s.symbol for s in module.symbol_refs}
        self.assertTrue(expected.issubset(globals_found), f"missing .global symbols: {expected - globals_found}")

    @unittest.skipUnless(shutil.which("m68k-elf-as"), "m68k-elf-as not on PATH")
    def test_coldfire_isa_and_assembly(self):
        with tempfile.TemporaryDirectory() as tmp:
            obj = pathlib.Path(tmp) / "pickup_free_loop.o"
            assembled = subprocess.run(
                ["m68k-elf-as", "-mcpu=54455", str(ASM_FILE), "-o", str(obj)],
                capture_output=True,
                text=True,
            )
            self.assertEqual(assembled.returncode, 0, assembled.stderr)

        isa = subprocess.run(
            [sys.executable, "-B", str(ISA_SCRIPT), "--strict", str(ASM_FILE)],
            capture_output=True,
            text=True,
        )
        self.assertEqual(isa.returncode, 0, isa.stdout + isa.stderr)


if __name__ == "__main__":
    unittest.main(verbosity=2)
