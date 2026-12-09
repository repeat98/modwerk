# SPDX-License-Identifier: GPL-3.0-or-later
"""sdk/machines/digitakt-ii/tools/build_package.py: a module folder's own source as a runtime package."""
import importlib.util
import json
import pathlib
import shutil
import tempfile
import unittest

APP = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("dt2_build_package", APP / "sdk/machines/digitakt-ii/tools/build_package.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


def module(tmp, **fields):
    folder = pathlib.Path(tmp) / "m"
    (folder / "src").mkdir(parents=True)
    (folder / "src/m.c").write_text("void m_draw(void *bmp, void *ctrl) { (void)bmp; (void)ctrl; }\n")
    doc = {"sources": ["src/m.c"], "cflags": ["-DA=1"], "defsym": {}, "subscribe": [{"event": "ev_draw", "fn": "m_draw", "order": 50}],
           "contribute": [], "releases": {"1.17": {"defsym": {"X": "0x40000000"}, "cflags": ["-DB=0x44f370a0u"], "sites": []}}}
    doc.update(fields)
    (folder / "build.json").write_text(json.dumps(doc))
    return folder


class BuildPackage(unittest.TestCase):
    def test_the_recipe_is_the_flashed_builds(self):
        with tempfile.TemporaryDirectory() as tmp:
            sources, defines, symbols, subscribe = tool.recipe(module(tmp), "1.17")
            self.assertEqual([s.name for s in sources], ["m.c"])
            self.assertEqual(defines, [("A", "1"), ("B", "0x44f370a0u")])
            self.assertEqual(symbols, {"X": "0x40000000"})

    def test_a_contribution_is_its_record_in_the_base_s_table(self):
        with tempfile.TemporaryDirectory() as tmp:
            contribute = [{"to": "core_kitdata", "order": 50, "data": "00000000", "relocs": [[0, "abs32", "sym:m_kits", 0]]}]
            subscribe = tool.recipe(module(tmp, contribute=contribute, cflags=["-Wextra", "-Werror"]), "1.17")[3]
            self.assertEqual(subscribe[-1], {"event": "core_kitdata", "fn": "m_kits", "order": 50})

    def test_what_needs_the_flashed_base_is_refused(self):
        record = lambda to: [{"to": to, "order": 1, "data": "00000000", "relocs": [[0, "abs32", "sym:x", 0]]}]
        with tempfile.TemporaryDirectory() as tmp:
            for fields, word in (({"contribute": record("mw_machines")}, "contributes"),
                                 ({"contribute": record("core_kitdata") + record("core_kitdata")}, "twice"),
                                 ({"contribute": [{"to": "core_kitdata", "order": 1, "data": "01000000"}]}, "contributes"),
                                 ({"subscribe": [{"event": "ev_trig", "fn": "x", "order": 1}]}, "ev_trig"),
                                 ({"releases": {"1.17": {"sites": [{"addr": "0x40000000"}]}}}, "stock sites"),
                                 ({"releases": {}}, "no build for OS 1.17")):
                shutil.rmtree(pathlib.Path(tmp) / "m", ignore_errors=True)
                with self.assertRaisesRegex(ValueError, word):
                    tool.recipe(module(tmp, **fields), "1.17")

    @unittest.skipUnless(shutil.which("m68k-elf-gcc"), "no m68k-elf toolchain")
    def test_the_library_s_modules_build(self):
        # Track Names: core events alone. Euclidean Scale and Chord Arp: the base's tables, a kit-data or project
        # record, SETTINGS through the raised entry and the generation the base keeps current.
        for name in ("track-names", "euclidean-scale", "chord-arp"):
            data = tool.build_package(APP / "sdk/digitakt-ii/modules" / name, "1.17")
            self.assertEqual(data[:4], b"MWRM", name)


if __name__ == "__main__":
    unittest.main()
