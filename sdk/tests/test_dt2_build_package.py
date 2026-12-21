# SPDX-License-Identifier: GPL-3.0-or-later
"""sdk/machines/digitakt-ii/tools/build_package.py: a module folder's own source as a runtime package."""
import importlib.util
import json
import pathlib
import shutil
import subprocess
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
    @unittest.skipUnless(shutil.which("cc") or shutil.which("gcc"), "no host C compiler")
    def test_tick_reads_the_live_view_controller(self):
        # The loader passes its API word. A SETTINGS panel needs the current view controller
        # on the very next tick, even if the package has not seen a draw yet.
        with tempfile.TemporaryDirectory() as tmp:
            src = pathlib.Path(tmp) / "tick.c"
            program = pathlib.Path(tmp) / "tick"
            src.write_text('#include <assert.h>\n#include <stdint.h>\n' + tool.ADAPTERS["ev_tick"][1].replace("FN", "panel_tick") + """
static unsigned char brains[2][128], *active;
static unsigned calls;
uintptr_t fw_brain(void) { return (uintptr_t)active; }
void panel_tick(void *ctrl) {
    assert(active && ctrl == active + 0x40);
    ((unsigned char *)ctrl)[0x20] = 1;
    ++calls;
}
int main(void) {
    unsigned api = 0;
    module_tick(&api);
    assert(calls == 0);
    for (unsigned i = 0; i < 2; ++i) {
        active = brains[i];
        module_tick(&api);
        assert(calls == i + 1 && active[0x40 + 0x20] == 1);
    }
    return 0;
}
""")
            build = subprocess.run([shutil.which("cc") or shutil.which("gcc"), "-std=c99", "-Wall", "-Wextra",
                                    "-Werror", "-I", str(tool.DT2 / "include"), str(src), "-o", str(program)],
                                   capture_output=True, text=True)
            self.assertEqual(build.returncode, 0, build.stderr)
            subprocess.run([program], check=True)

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
    def test_the_site_s_packages_are_what_their_sources_build(self):
        # The site syncs these (scripts/digitakt-ii-module-packages.py): a module change without a new package, or a
        # package by hand, fails here.
        import sys
        result = subprocess.run([sys.executable, "-B", str(APP / "scripts/digitakt-ii-module-packages.py"), "--check"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    @unittest.skipUnless(shutil.which("m68k-elf-gcc"), "no m68k-elf toolchain")
    def test_the_library_s_modules_build(self):
        # Track Names: core events alone. Euclidean Scale and Chord Arp: the base's tables, a kit-data or project
        # record, SETTINGS through the raised entry and the generation the base keeps current.
        # Each hook word as the loader admits it (loader.c prepare_context): a handler or record inside the image
        # (a .bss record is refused as malformed), a raise on its zero word, and room for it in its row.
        import re, struct
        header = (APP / "sdk/machines/digitakt-ii/elekloader/base/runtime_events.h").read_text()
        room = re.search(r"RUNTIME_SITE_EVENT_ROOM \{ (.*) \}", header).group(1).split(", ")
        for name in ("track-names", "euclidean-scale", "chord-arp"):
            data = tool.build_package(APP / "sdk/digitakt-ii/modules" / name, "1.17")
            self.assertEqual(data[:4], b"MWRM", name)
            abi, image, hooks = struct.unpack_from(">H", data, 4)[0], *struct.unpack_from(">I", data, 8), \
                struct.unpack_from(">I", data, 20)[0]
            head = {4: 32, 5: 50, 6: 68, 7: 72, 8: 76}[abi]
            at = head + 4 * hooks
            for i in range(hooks):
                word = struct.unpack_from(">I", data, head + 4 * i)[0]
                if word == tool.build.NONE:
                    continue
                offset = word & 0xffffff if i >= 4 else word
                self.assertTrue(offset < image and not offset & 1, (name, i, hex(word)))
                if i >= 4:
                    self.assertNotEqual(room[i - 4], "0u", (name, i))
                    if word >> 24 == tool.build.RAISE:
                        self.assertEqual(data[at + offset:at + offset + 4], bytes(4), (name, i))


if __name__ == "__main__":
    unittest.main()
