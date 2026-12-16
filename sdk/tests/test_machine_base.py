"""Machine bases built from source (scripts/machine-base.py): what holds without firmware, a toolchain or a device."""
import hashlib
import importlib.util
import json
import pathlib
import re
import tempfile
import unittest

APP = pathlib.Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("machine_base", APP / "scripts/machine-base.py")
machine_base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(machine_base)


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def bases():
    for path in sorted((APP / "sdk/machines").glob("*/elekloader/base.json")):
        yield path.parts[-3], json.loads(path.read_text())


def imported_recipe(machine, config):
    """The core's mod.json as imported: in the machine's own folder, or in the one its base names as source."""
    return APP / "sdk/machines" / config.get("source", machine) / "elekloader" / config["core"] / "mod.json"


def binding_of(machine, config):
    """The machine's base-binding.json, or None while its base.json says why it cannot be built yet."""
    path = APP / "sdk/machines" / machine / "base-binding.json"
    if not path.exists() and config.get("pending"):
        return None
    return json.loads(path.read_text())


# Modwerk's own hook bus (28 November 2026) took the place of these imported files, at the same paths: the import
# records stay as history, and the source tests below pin every other imported file.
HOOK_BUS = {
    "sdk/machines/digitakt-ii/elekloader/core/core.s",
    "sdk/machines/digitakt-ii/elekloader/core/settings.s",
    "sdk/machines/digitakt-ii/elekloader/core/fast.s",
    "sdk/machines/analog-rytm-mkii/elekloader/core/core.s",
    "sdk/machines/analog-rytm-mkii/elekloader/core/settings.s",
    "sdk/machines/analog-rytm-mkii/elekloader/core/render.s",
    "sdk/machines/model-cycles/elekloader/core/core.s",
    "sdk/machines/analog-four-mkii/elekloader/core/core.s",
    "sdk/machines/analog-four-mkii/elekloader/core/settings.s",
    "sdk/machines/analog-four-mkii/elekloader/core/render.s",
}
# Modwerk's own Digitakt II core (28 November 2026) took the place of the rest of the imported core-dt2, at the same
# paths, written from a behavioural specification of core-dt2 1.1's interface and saved formats.
DT2_CORE = {
    "sdk/machines/digitakt-ii/elekloader/core-dt2/" + name
    for name in ("mod.json", "fw.s", "personalize.s", "frame.s", "leds.s", "rows.s", "rows.c", "store.s", "store.c")
} | {"sdk/machines/digitakt-ii/include/digitakt-mk2/core.h"}

# Modwerk's own Model:Cycles core (28 November 2026), written from a behavioural spec, at the paths of the core-mc 0.3
# files it replaced: its recipe, firmware locations, ev_boot and headers. Their import record stays as history.
MC_CORE = {
    "sdk/machines/model-cycles/elekloader/core-mc/mod.json",
    "sdk/machines/model-cycles/elekloader/core-mc/fw.s",
    "sdk/machines/model-cycles/elekloader/core-mc/boot.s",
    "sdk/machines/model-cycles/include/model-cycles/core.h",
    "sdk/machines/model-cycles/include/model-cycles/core.inc",
}
OWN_CORE = DT2_CORE | MC_CORE


# Modwerk's own Rytm core (28 November 2026) took the place of the rest of core-ar2 and its four headers, at the
# same paths; their import records stay as history. This changes the premise of the source test, which pinned them.
RYTM_CORE = {"sdk/machines/analog-rytm-mkii/elekloader/core-ar2/" + name for name in (
    "mod.json", "store.c", "store.s", "route.s", "pages.s", "load.s", "machines.c", "finish.s")} | {
    "sdk/machines/analog-rytm-mkii/include/analog-rytm-mk2/" + name for name in ("load.h", "machines.h", "pages.h", "store.h")}

# The Analog Four MKII base's own files (6 December 2026, base/analog-four-mkii-next) beside the hook bus, at the paths
# of the core-a4 files they took the place of: load, finish, the storage and MIDI entry stubs and the two headers.
A4_OWN = {"sdk/machines/analog-four-mkii/elekloader/" + name for name in (
    "core-ar2/load.s", "core-ar2/finish.s", "core-a4/store.s", "core-a4/midi.s")} | {
    "sdk/machines/analog-four-mkii/include/analog-four-mk2/" + name for name in ("store.h", "pages.h")}


def still_imported(record):
    return [item for item in record["files"] if item["to"] not in HOOK_BUS | OWN_CORE]


def release_sources(release, record):
    """The release's build record without the hook bus files Modwerk replaced."""
    replaced = {pathlib.Path(item["from"]).name for item in record["files"] if item["to"] in HOOK_BUS}
    return {name: value for name, value in release["build"]["sources"].items() if name not in replaced}


class MachineBases(unittest.TestCase):
    def test_hook_bus_is_modwerk_s_one_source(self):
        # One bus: the same core.s on every machine (switches come from each recipe's defsyms), one settings.s.
        for name in ("core.s", "settings.s"):
            copies = {sha(APP / path) for path in HOOK_BUS if path.endswith("/" + name)}
            self.assertEqual(len(copies), 1, name)
        for path in HOOK_BUS:
            self.assertTrue((APP / path).read_text().startswith("| SPDX-License-Identifier: GPL-2.0-or-later\n"), path)

    def test_rytm_core_is_modwerk_s_own(self):
        # Modwerk's own Rytm core took the place of every imported core-ar2 file: what mod.json builds and the four
        # headers are Modwerk's, at the same paths, and none still holds the imported bytes its record names.
        folder = APP / "sdk/machines/analog-rytm-mkii/elekloader/core-ar2"
        mod = json.loads((folder / "mod.json").read_text())
        self.assertEqual((mod["id"], mod["version"], mod["license"]), ("core", "0.7", "GPL-2.0-or-later"))
        for source in mod["sources"]:
            path = (folder / source).resolve().relative_to(APP).as_posix()
            self.assertIn(path, RYTM_CORE | HOOK_BUS, source)
        for path in RYTM_CORE - {"sdk/machines/analog-rytm-mkii/elekloader/core-ar2/mod.json"}:
            self.assertRegex((APP / path).read_text().splitlines()[0], r"^(\||//|/\*) SPDX-License-Identifier: GPL-2\.0-or-later\b", path)
        for name in ("core-ar2-source-fb58292", "core-ar2-headers-fb58292", "core-ar2-store-header-769d9aa"):
            for item in json.loads((APP / "sdk/imports" / (name + ".json")).read_text())["files"]:
                self.assertIn(item["to"], RYTM_CORE | HOOK_BUS, item["to"])
                self.assertNotEqual(sha(APP / item["to"]), item["sha256"], item["to"])

    def test_rytm_core_stored_data_on_the_host(self):
        """The Rytm core's stored-data format (store.c) on the host: the tagged store's header and formula, the
        stored sound's, kit's and global slot's core bytes, which data loads as zeros, and save/load both ways."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/analog-rytm-mkii/elekloader/core-ar2"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c99", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST", "-I",
                            APP / "sdk/machines/analog-rytm-mkii/include", here / "test_store.c", "-o", temp + "/t"],
                           check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_analog_four_protects_lock_and_route_stores(self):
        # GCC 16.2 otherwise folds the base register but keeps the old offset in rows.c and dests.c (#2608).
        config = json.loads((APP / "sdk/machines/analog-four-mkii/elekloader/base.json").read_text())
        self.assertIn("-fno-fold-mem-offsets", machine_base.parts(config)["cflags"])

    def test_analog_four_core_files_are_modwerk_s_own_or_their_import(self):
        # Each file the two core-a4 imports brought is either Modwerk's own (GPL-2.0-or-later, no longer the recorded
        # bytes) or still exactly what its record names, and mod.json builds nothing else.
        own = A4_OWN | {path for path in HOOK_BUS if "/analog-four-mkii/" in path}
        recorded = set()
        for name in ("core-a4-source-0f990f2", "core-a4-headers-f02be99"):
            for item in json.loads((APP / "sdk/imports" / (name + ".json")).read_text())["files"]:
                recorded.add(item["to"])
                if item["to"] in own:
                    self.assertNotEqual(sha(APP / item["to"]), item["sha256"], item["to"])
                    self.assertRegex((APP / item["to"]).read_text().splitlines()[0],
                                     r"^(\||/\*) SPDX-License-Identifier: GPL-2\.0-or-later\b", item["to"])
                else:
                    self.assertEqual(sha(APP / item["to"]), item["sha256"], item["to"])
        self.assertLessEqual(own, recorded)
        folder = APP / "sdk/machines/analog-four-mkii/elekloader/core-a4"
        for source in json.loads((folder / "mod.json").read_text())["sources"]:
            self.assertIn((folder / source).resolve().relative_to(APP).as_posix(), recorded, source)

    def test_digitakt_ii_core_is_modwerk_s_own_source(self):
        # Nothing of the imported core-dt2 is left: every source mod.json builds, and its header, is Modwerk's.
        record = json.loads((APP / "sdk/imports/core-dt2-source-0df8409.json").read_text())
        self.assertRegex(record["revision"], r"^[0-9a-f]{40}$")
        self.assertEqual(still_imported(record), [])
        folder = APP / "sdk/machines/digitakt-ii/elekloader/core-dt2"
        mod = json.loads((folder / "mod.json").read_text())
        for source in mod["sources"]:
            self.assertIn((folder / source).resolve().relative_to(APP).as_posix(), HOOK_BUS | DT2_CORE, source)
        self.assertEqual((mod["author"], mod["license"]), ("Modwerk", "GPL-2.0-or-later"))
        for path in DT2_CORE - {"sdk/machines/digitakt-ii/elekloader/core-dt2/mod.json"}:
            first = (APP / path).read_text().splitlines()[0]
            self.assertIn(first, ("| SPDX-License-Identifier: GPL-2.0-or-later",
                                  "/* SPDX-License-Identifier: GPL-2.0-or-later */"), path)

    def test_digitakt_ii_kit_and_project_data_on_the_host(self):
        """The store's saved format with its byte vectors (layout 0xA2BD for {EUS2, 64}, CRC check 0x29B1, kit area
        4B A2 BD + 64 + 79 zeros) and its kit copies, foreign bytes and ELKP records, compiled for the host."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/digitakt-ii/elekloader/core-dt2"
        for table in (0, 1, 2):
            with tempfile.TemporaryDirectory() as temp:
                subprocess.run([cc, "-std=c99", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST",
                                "-DTABLE=%d" % table, "-I", APP / "sdk/machines/digitakt-ii/include",
                                here / "tests/store-test.c", "-o", temp + "/t"], check=True, capture_output=True)
                result = subprocess.run([temp + "/t"], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, "table %d: %s" % (table, result.stderr))

    def test_model_cycles_core_is_modwerk_s_own_source(self):
        # Every file the core-mc 0.3 import brought is now Modwerk's own: the hook bus and the own core. The import
        # record stays as history, so the replaced files' hashes must differ from it.
        record = json.loads((APP / "sdk/imports/core-mc-source-f20ffda.json").read_text())
        self.assertRegex(record["revision"], r"^[0-9a-f]{40}$")
        self.assertEqual(still_imported(record), [])
        for item in record["files"]:
            self.assertNotEqual(sha(APP / item["to"]), item["sha256"], item["to"])
        for path in MC_CORE:
            first = (APP / path).read_text().splitlines()[0]
            if path.endswith(".json"):
                self.assertEqual(json.loads((APP / path).read_text())["license"], "GPL-2.0-or-later", path)
            else:
                self.assertIn("SPDX-License-Identifier: GPL-2.0-or-later", first, path)
        folder = APP / "sdk/machines/model-cycles/elekloader/core-mc"
        mod = json.loads((folder / "mod.json").read_text())
        own = HOOK_BUS | MC_CORE
        for source in mod["sources"]:
            self.assertIn((folder / source).resolve().relative_to(APP).as_posix(), own, source)
        # The identity the package file name, catalogue records and digi-build.test.ts rely on; no stock bytes.
        self.assertEqual((mod["id"], mod["version"], mod["device"], mod["os"]), ("core", "0.3", "model-cycles", "1.13"))
        self.assertNotIn("sites", mod)

    def test_model_cycles_bound_base_keeps_every_fw_value_of_core_mc_0_3(self):
        # keeps compares export names only; every firmware location must also keep its address.
        release = json.loads((APP / "vendor/elekloader/catalog/core-mc-0.3.elemod").read_text())
        binding = json.loads((APP / "sdk/machines/model-cycles/base-binding.json").read_text())
        package = APP / ("vendor/elekloader/catalog/modwerk-base-model-cycles-%s.elemod" % binding["identity"][:8])
        self.assertEqual(sha(package), binding["identity"])
        built = json.loads(package.read_text())
        fw = [name for name in release["exports"] if name.startswith("fw_")]
        self.assertEqual(len(fw), 25)
        for name in fw:
            self.assertEqual(built["symbols"].get(name), release["symbols"][name], name)

    def test_model_cycles_hooks_are_the_sites_the_base_builds(self):
        # events.json is the registry: hooks 0-4 are the core's sites (base.json common), and every later one is a site
        # base.json adds. Each hook's guard is the SHA-256 of the stock bytes its site replaces, and the base declares
        # its collection; the core contract lists the same hooks.
        events = json.loads((APP / "sdk/machines/model-cycles/events.json").read_text())["events"]
        mod = json.loads((APP / "sdk/machines/model-cycles/elekloader/core-mc/mod.json").read_text())
        config = json.loads((APP / "sdk/machines/model-cycles/elekloader/base.json").read_text())
        add = config["add"]
        guards = {site["addr"]: (site["len"], site["stockSha256"]) for site in config["common"]["sites"]}
        self.assertEqual([site["target"] for site in config["common"]["sites"]],
                         ["boot", "core_tick", "core_draw", "core_key", "core_enc"])
        added = {site["addr"]: (site["len"], site["stockSha256"]) for site in add["sites"]}
        self.assertEqual([event["index"] for event in events], list(range(len(events))))
        self.assertEqual([event["event"] for event in events[:5]], list(mod["collections"]))
        collections = dict(mod["collections"], **add["collections"])
        calls = [event for event in events if event["kind"] == "call"]
        tables = [event for event in events if event["kind"] == "table"]
        for event in calls:
            site = guards if event["index"] < 5 else added
            self.assertIn(event["site"], site, event["event"])
            self.assertEqual((event["length"], event["guard"]), site[event["site"]], event["event"])
            self.assertIn(event["event"], collections)
            self.assertNotIn("room", event, "a call hook's table takes every subscriber")
        # A table has no site. A module reaches it both ways (elekloader/base/tables.h): linked into the build, through
        # the collection base.json declares, and loaded over USB, through the runtime loader's rows (room). Each stock
        # site its reader owns is a site base.json adds, with the same length and guard.
        for event in tables:
            self.assertIsNone(event["site"], event["event"])
            self.assertIn(event["event"], add["collections"], event["event"])
            self.assertGreater(event["room"], 0, event["event"])
            for owned in event["sites"]:
                self.assertEqual((owned["length"], owned["guard"]), added[owned["site"]], owned["site"])
        # A collection's number is the entry size in bytes (a handler's address), as in the release.
        self.assertEqual(set(collections.values()), {4})
        interface = json.loads((APP / "sdk/model-cycles/core-profile/interface.json").read_text())
        self.assertEqual([entry["name"] for entry in interface["events"]], [event["event"] for event in calls])
        self.assertEqual([entry["name"] for entry in interface["tables"]], [event["event"] for event in tables])

    def test_model_cycles_diagnostics_log_is_the_octatrack_layout(self):
        """The site reads the Model:Cycles log with the Octatrack's parser, so its numbers and structs are the
        Octatrack's word for word (base/diag.h)."""
        def layout(path):
            text = path.read_text()
            parts = [re.search(r"#define %s .*" % name, text).group(0) for name in ("DIAG_MAGIC", "DIAG_VERSION", "DIAG_LOADS", "DIAG_INCIDENTS")]
            parts.append(re.search(r"enum diag_kind \{[^}]*\};", text).group(0))
            parts += [re.search(r"struct %s \{.*?\n\};" % name, text, re.S).group(0) for name in ("diag_load", "diag_incident", "diag_log")]
            return [re.sub(r"\s*/\*.*?\*/", "", part) for part in parts]
        cycles = layout(APP / "sdk/machines/model-cycles/elekloader/base/diag.h")
        self.assertEqual(cycles, layout(APP / "sdk/machines/octatrack/elekloader/diag.h"))

    def test_model_cycles_diagnostics_log_on_the_host(self):
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c99", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST", "-I", here,
                            here / "diag.c", here / "test_diag.c", "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_a_model_cycles_runtime_module_never_patches_over_the_base(self):
        """machine:base writes the base's own sites beside runtime.c (held-sites.h), from the core's and base.json's:
        they are exactly the pinned package's sites, and the glue's patchable refuses any module site that touches one,
        while stock bytes away from them stay patchable (as on the Analog Rytm MKII, owner's review of #1934)."""
        import shutil, subprocess
        config = json.loads((APP / "sdk/machines/model-cycles/elekloader/base.json").read_text())
        identity = json.loads((APP / "sdk/machines/model-cycles/base-binding.json").read_text())["identity"]
        package = APP / "sdk/imports/packages/modwerk-base-model-cycles" / ("modwerk-base-model-cycles-%s.elemod" % identity[:8])
        with tempfile.TemporaryDirectory() as work:
            core = machine_base.stage("model-cycles", config, pathlib.Path(work))
            header = (core / "../base/held-sites.h").resolve()
            ranges = [(int(a, 16), int(b, 16)) for a, b in re.findall(r"\{0x([0-9a-f]+)u, 0x([0-9a-f]+)u\}", header.read_text())]
            sites = json.loads(package.read_text())["sites"]
            self.assertEqual(machine_base.held_ranges(sites), ranges)
            cc = shutil.which("cc")
            if not cc:
                self.skipTest("no host C compiler: the ranges were checked, patchable was not run")
            probes = [(int(site["addr"], 16), site["len"]) for site in sites]
            probes = [(a, n, 0) for a, n in probes] + [(a + n - 1, 4, 0) for a, n in probes] + [(a - 2, 4, 0) for a, n in probes]
            free = [(end + 0x10, 6) for end, start in zip([r[1] for r in ranges], [r[0] for r in ranges[1:]]) if start - end >= 0x20]
            probes += [(a, n, 1) for a, n in free[:20]] + [(0x400003fc, 6, 0)]
            rows = "".join("    {0x%08xu, %du, %d},\n" % p for p in probes)
            main = pathlib.Path(work) / "main.c"
            main.write_text("#include <stdint.h>\n#include <stdio.h>\nint modwerk_machine_patchable(uint32_t, uint32_t);\n"
                            "static const struct { uint32_t at, n; int ok; } p[] = {\n" + rows + "};\nint main(void) {\n"
                            "    int bad = 0;\n    for (unsigned i = 0; i < sizeof p / sizeof p[0]; ++i)\n"
                            "        if (!modwerk_machine_patchable(p[i].at, p[i].n) != !p[i].ok) { printf(\"%x %u\\n\", (unsigned)p[i].at, (unsigned)p[i].n); bad = 1; }\n"
                            "    return bad;\n}\n")
            base, rt = header.parent, APP / "sdk/runtime"
            built = subprocess.run([cc, "-std=c11", "-DMODWERK_HOST", "-DRUNTIME_MODULES=16u", "-DRUNTIME_POOL_BYTES=65536u",
                                    "-I", base, "-I", rt / "loader", "-I", rt / "upload", main, base / "runtime.c", base / "modules.c",
                                    rt / "loader/loader.c", rt / "upload/upload.c", rt / "upload/wire.c", rt / "upload/sha256.c",
                                    "-o", pathlib.Path(work) / "t"], capture_output=True, text=True)
            self.assertEqual(built.returncode, 0, built.stderr)
            ran = subprocess.run([pathlib.Path(work) / "t"], capture_output=True, text=True)
            self.assertEqual(ran.returncode, 0, "wrongly judged " + ran.stdout)
            self.assertGreater(len(free), 2)

    def test_model_cycles_link_on_the_host(self):
        """A development base's link on the host: RAMBOOT keeps an accepted request's numbers for the copy, and a reply
        goes out whole under stock's USB lock, never while another sender's SysEx is open."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        stock = ["-D%s=0" % name for name in ("UI_QUEUE_PTR_AT", "QUEUE_POST_AT", "KEY_INDEX_AT", "KEY_BITS_AT")]
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c99", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST",
                            "-DMODWERK_DEV", *stock, "-I", here, here / "link.c", here / "test_link.c", "-o",
                            temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_model_cycles_machine_table_on_the_host(self):
        """machines.c: the moved descriptors at boot, records coming into and leaving the loader's row, the MACHINES
        wheel (stock's without a record) and marks, and an empty slot's silence."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST",
                            "-DMODWERK_RUNTIME_EVENTS", "-DRUNTIME_MODULES=16u", "-DRUNTIME_POOL_BYTES=65536u",
                            "-I", here, "-I", APP / "sdk/runtime/loader", "-I", APP / "sdk/runtime/upload",
                            "-I", APP / "sdk/machines/model-cycles/include", here / "machines.c",
                            here / "test_machines.c", "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_model_cycles_machine_records_build_by_the_cycles_registry(self):
        """build_sites.py --contribute: a record goes to a table of the Model:Cycles' registry, by its hook index."""
        import importlib.util
        spec = importlib.util.spec_from_file_location("mc_build_sites", APP / "sdk/machines/model-cycles/tools/build_sites.py")
        sites = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(sites)
        self.assertEqual(sites.contributions(["mw_machines=sine_machine:50"]),
                         [{"event": "mw_machines", "fn": "sine_machine", "order": 50}])
        for bad in ("ot_machines=x:50", "mw_machines=x:255", "mw_machines=:5", "mw_machines=x"):
            with self.assertRaises(ValueError):
                sites.contributions([bad])
        registry = sites.events.load()
        self.assertEqual([(e["event"], e["index"], e["room"]) for e in registry["events"]],
                         [("ev_boot", 4, 0), ("ev_key_leds", 5, 0), ("mw_machines", 6, 8), ("mw_machine_switches", 7, 8),
                          ("mw_voice_hooks", 8, 8), ("mw_sound_word", 9, 1)])
        words = sites.build.subscribe([0xffffffff] * 4, sites.contributions(["mw_machines=rec:50"]), {"rec": 0x22e},
                                      registry=registry)
        self.assertEqual(words, [0xffffffff] * 6 + [50 << 24 | 0x22e])
        words = sites.build.subscribe([0xffffffff] * 4, sites.contributions(["mw_machine_switches=sw:40"]), {"sw": 0x240},
                                      registry=registry)
        self.assertEqual(words, [0xffffffff] * 7 + [40 << 24 | 0x240])
        words = sites.build.subscribe([0xffffffff] * 4, sites.contributions(["mw_voice_hooks=h:30", "mw_sound_word=w:30"]),
                                      {"h": 0x250, "w": 0x258}, registry=registry)
        self.assertEqual(words, [0xffffffff] * 8 + [30 << 24 | 0x250, 30 << 24 | 0x258])

    def test_model_cycles_machine_switches_on_the_host(self):
        """switches.c: MACHINES held + PUNCH or GATE on a switch machine's track, its LEDs and MACHINES' release; stock's
        everywhere else."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST",
                            "-DMODWERK_RUNTIME_EVENTS", "-DRUNTIME_MODULES=16u", "-DRUNTIME_POOL_BYTES=65536u",
                            "-I", here, "-I", APP / "sdk/runtime/loader", "-I", APP / "sdk/runtime/upload",
                            "-I", APP / "sdk/machines/model-cycles/include", here / "machines.c", here / "switches.c",
                            here / "params.c", here / "voice.c", here / "test_switches.c", "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_model_cycles_machine_params_on_the_host(self):
        """params.c: P1 .. P4's descriptors at boot, MACHINES + a knob and LFO + MACHINES + a knob on the selected
        track's machine, the formatters, a machine change, the record with the destinations in slot 4's low byte, and
        MACHINES' release on a track with params."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST",
                            "-DMODWERK_RUNTIME_EVENTS", "-DRUNTIME_MODULES=16u", "-DRUNTIME_POOL_BYTES=65536u",
                            "-I", here, "-I", APP / "sdk/runtime/loader", "-I", APP / "sdk/runtime/upload",
                            "-I", APP / "sdk/machines/model-cycles/include", here / "machines.c", here / "switches.c",
                            here / "params.c", here / "voice.c", here / "test_params.c", "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_model_cycles_voice_on_the_host(self):
        """voice.c: k 31's descriptor at boot, MACHINES + DECAY and LFO + MACHINES + DECAY with and without an owner in
        mw_sound_word, MACHINES as a modifier, k 31 and its destinations in the record, and the voice loop's updates
        switching to mw_voice_update while a mw_voice_hooks record is in the row, and back."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST",
                            "-DMODWERK_RUNTIME_EVENTS", "-DRUNTIME_MODULES=16u", "-DRUNTIME_POOL_BYTES=65536u",
                            "-I", here, "-I", APP / "sdk/runtime/loader", "-I", APP / "sdk/runtime/upload",
                            "-I", APP / "sdk/machines/model-cycles/include", here / "machines.c", here / "switches.c",
                            here / "params.c", here / "voice.c", here / "test_voice.c", "-o", temp + "/t"],
                           check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_model_cycles_machine_fallback_on_the_host(self):
        """fallback.c: an added machine saved as CHORD where stock reads it (a sound record's slot 9, a pattern's
        p-lock row of k 9), the real one kept where stock does not read (slot 0, a row of index 33), both put back on
        a load; the p-lock file stays packed."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/model-cycles/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-pedantic",
                            "-I", APP / "sdk/machines/model-cycles/include", here / "fallback.c",
                            here / "test_fallback.c", "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_digitakt_ii_events_generated(self):
        """events.py: the loader's header and dispatch range match events.json."""
        import subprocess, sys
        result = subprocess.run([sys.executable, "-B", APP / "sdk/machines/digitakt-ii/events.py", "--check"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_digitakt_ii_runtime_rows_on_the_host(self):
        """base/runtime-rows.c with the loader stubbed: generation copies, arrivals once per install and only from a
        saved project, SETTINGS proxies that fall back to the base's stand-ins once their package is gone."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        dt2 = APP / "sdk/machines/digitakt-ii"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-DMODWERK_HOST", "-DMODWERK_RUNTIME_EVENTS",
                            "-I", APP / "sdk/runtime/loader", "-I", APP / "sdk/runtime/upload", "-I", dt2 / "elekloader/base",
                            "-I", dt2 / "include", APP / "sdk/tests/dt2_runtime_rows_host.c", "-o", temp + "/t"],
                           check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_digitakt_ii_stored_set_on_a_fake_plus_drive(self):
        """base/setstore.c on a +Drive that behaves like stock's: writes and deletes only under /MODWERK and our names,
        never a folder or file we did not make, the 64 MB reserve, SETTINGS at start touches nothing, a damaged index restores
        nothing, and a power cut before any file call of a save leaves the old set or the new one whole."""
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c11", "-Wall", "-Wextra", "-Werror", "-DMODWERK_HOST", "-DMODWERK_DEV",
                            "-DMODWERK_RUNTIME_EVENTS", "-I", APP / "sdk/runtime/loader", "-I", APP / "sdk/runtime/upload",
                            "-I", APP / "sdk/machines/digitakt-ii/elekloader/base", APP / "sdk/tests/dt2_setstore_host.c",
                            "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_model_cycles_events_generated(self):
        """events.py: the loader's header and dispatch match events.json, and base.json carries every table site."""
        import subprocess, sys
        result = subprocess.run([sys.executable, "-B", APP / "sdk/machines/model-cycles/events.py", "--check"],
                                capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_model_cycles_loader_transport_on_the_host(self):
        """mc_link.py's framing through modules.c's parts into the upload controller and the loader: a module goes on
        trial, and ten quiet seconds of UI ticks put the previous set back."""
        import importlib.util, shutil, struct, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        spec = importlib.util.spec_from_file_location("mc_link", APP / "sdk/machines/model-cycles/tools/mc_link.py")
        mc = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mc)
        here, loader, upload = (APP / "sdk/machines/model-cycles/elekloader/base", APP / "sdk/runtime/loader",
                                APP / "sdk/runtime/upload")
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c99", "-Wall", "-Wextra", "-Werror", "-DMODWERK_HOST", "-DRUNTIME_MODULES=16u",
                            "-DRUNTIME_POOL_BYTES=65536u", "-I", loader, "-I", upload, here / "test_modules.c",
                            here / "modules.c", here / "runtime.c", loader / "loader.c", upload / "upload.c",
                            upload / "wire.c", upload / "sha256.c", "-o", temp + "/t"], check=True, capture_output=True)
            unit = subprocess.Popen([temp + "/t"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

            def ask(line):
                unit.stdin.write(line + "\n")
                unit.stdin.flush()
                return unit.stdout.readline().strip()

            class Host(mc.Link):
                def __init__(self):
                    pass

                def call(self, cmd, body, timeout=5):
                    if cmd == mc.UP_PART:
                        return (0 if int(ask("P %d %s" % (mc.get32(body[:5]), bytes(body[5:]).hex()))) else 4), []
                    answer = ask("R %d" % mc.get32(body[:5]))
                    return (0, mc.pack(bytes.fromhex(answer))) if answer else (4, [])
            try:
                host = Host()
                r = host.frame("hello", 0, bytes(32))
                self.assertEqual(r["base"], hashlib.sha256(bytes.fromhex("12345678")).digest())
                session, t = r["session"], r["last"] + 1
                # ABI 4: a tick hook that returns at once, 4 bytes of image, a 3,000-byte tail of zero bss
                pkg = b"MWRM" + struct.pack(">HHIIIIII", 4, 0, 4, 3000, 0, 1, 0, 0x2CF24DBA) + struct.pack(">I", 0)
                pkg += bytes.fromhex("4e754e71")
                host.must("enter", 0, session)
                host.must("begin", t, session, r["base"] + hashlib.sha256(pkg).digest() + struct.pack(">II", r["generation"], len(pkg)))
                host.must("chunk", t, session, struct.pack(">I", 0) + pkg)
                self.assertEqual(host.must("verify", t, session)["received"], len(pkg))
                host.must("commit", t, session)
                self.assertEqual(mc.PHASES[host.must("leave", t, session)["phase"]], "trial")
                self.assertEqual(ask("T %d" % 299), "0")
                self.assertEqual(ask("T 1"), "1")              # the host fell quiet: the set goes back
                self.assertEqual(mc.PHASES[host.frame("hello", 0, bytes(32))["phase"]], "normal")
                # a frame of several parts with bytes over 0x7f arrives whole: the hash checks out, the loader refuses
                junk = bytes((i * 37 + (i >> 8)) & 0xFF for i in range(5000))
                r = host.frame("hello", 0, bytes(32))
                t = r["last"] + 1
                host.must("enter", 0, session)
                host.must("begin", t, session, r["base"] + hashlib.sha256(junk).digest() + struct.pack(">II", r["generation"], len(junk)))
                for at in range(0, len(junk), mc.CHUNK):
                    host.must("chunk", t, session, struct.pack(">I", at) + junk[at:at + mc.CHUNK])
                self.assertEqual(mc.RESULTS[host.frame("verify", t, session)["result"]], "rejected")
            finally:
                unit.stdin.close()
                unit.wait()

    def test_digitakt_ii_proposed_hooks_name_the_sites_the_source_patches(self):
        interface = json.loads((APP / "sdk/digitakt-ii/core-profile/interface.json").read_text())
        mod = json.loads((APP / "sdk/machines/digitakt-ii/elekloader/core-dt2/mod.json").read_text())
        stock = {site["addr"]: bytes.fromhex(site["stock"]) for site in mod["sites"]}
        proposed = [entry for key in ("events", "tables") for entry in interface[key] if entry.get("since")]
        self.assertTrue(proposed)
        for entry in proposed:
            for site in [entry["site"]] if "site" in entry else entry.get("sites", []):
                self.assertIn(site["address"], stock, entry["name"])
                self.assertEqual(site["sha256"], hashlib.sha256(stock[site["address"]]).hexdigest(), entry["name"])
                self.assertIn(site["os"], mod["os"], entry["name"])
        for name in ("ev_frame_params", "ev_key_leds", "core_projdata", "core_kitdata"):
            self.assertIn(name, mod["collections"])
            self.assertIn(name, {entry["name"] for entry in proposed})

    def test_bases_use_the_reviewed_toolchain(self):
        dockerfile = (APP / "sdk/build/Dockerfile").read_text()
        reviewed = {key: re.search(r"^ARG %s_VERSION=(\S+)$" % key.upper(), dockerfile, re.M).group(1) for key in ("gcc", "binutils")}
        for machine, config in bases():
            self.assertEqual(config["toolchain"]["cross"], "m68k-elf-", machine)
            self.assertEqual({key: config["toolchain"][key] for key in reviewed}, reviewed, machine)

    def test_bindings_name_what_they_were_built_from(self):
        for machine, config in bases():
            binding = binding_of(machine, config)
            self.assertEqual(sha(APP / config["reference"]["file"]), config["reference"]["sha256"], machine)
            if binding is None:
                continue
            self.assertRegex(binding["identity"], r"^[0-9a-f]{64}$")
            self.assertEqual(binding["built"]["toolchain"], config["toolchain"], machine)
            self.assertEqual(binding["built"]["stock"], machine_base.stock_sha(machine, config["os"]), machine)

    def test_profiles_budget_the_bound_base_footprint(self):
        # The machine page shows machine.json's budgets; one of them is the bound package's .run plus .bss.
        for machine, config in bases():
            binding = binding_of(machine, config)
            if binding is None:
                continue
            footprint = binding["sections"][".run"] + binding["sections"][".bss"]
            budgets = json.loads((APP / "sdk/machines" / machine / "machine.json").read_text())["sdk"]["budgets"]
            self.assertIn(footprint, [budget["value"] for budget in budgets if budget["unit"] == "bytes"], machine)

    def test_staging_lays_out_every_source_and_header_mod_json_names(self):
        for machine, config in bases():
            with tempfile.TemporaryDirectory() as work:
                core = machine_base.stage(machine, config, pathlib.Path(work))
                mod = json.loads((core / "mod.json").read_text())
                for source in mod["sources"]:
                    self.assertTrue((core / source).is_file(), source)
                for header in (APP / config["include"]).rglob("*.h"):
                    self.assertTrue((core / header.relative_to(APP / config["include"])).is_file(), header.name)

    def test_staging_adds_modwerk_sources_and_leaves_the_imported_recipe_exact(self):
        for machine, config in bases():
            imported = imported_recipe(machine, config).read_bytes()
            with tempfile.TemporaryDirectory() as work:
                core = machine_base.stage(machine, config, pathlib.Path(work))
                mod = json.loads((core / "mod.json").read_text())
                for source in config.get("add", {}).get("sources", []) + config.get("recipe", {}).get("sources", []):
                    self.assertIn(source, mod["sources"])
            self.assertEqual(imported_recipe(machine, config).read_bytes(), imported)

    def test_variants_stage_with_or_without_add_and_bindings_record_each(self):
        for machine, config in bases():
            names = [name for name, _, _ in machine_base.variants(config)]
            binding = binding_of(machine, config)
            if "variants" in config and binding is not None:
                self.assertEqual(list(binding["variants"]), names, machine)
                self.assertEqual(binding["identity"], binding["variants"][names[0]], machine)
            for name, add, leave in machine_base.variants(config):
                with tempfile.TemporaryDirectory() as work:
                    core = machine_base.stage(machine, config, pathlib.Path(work), add=add, leave=leave)
                    staged = (core / "mod.json").read_bytes()
                imported = imported_recipe(machine, config).read_bytes()
                if "recipe" in config:
                    mod = json.loads(staged)
                    self.assertEqual(mod["device"], config["recipe"]["device"], name)
                    self.assertEqual(mod["defsym"], config["recipe"]["defsym"], name)
                elif add:
                    self.assertNotEqual(staged, imported, name)
                elif config.get("common"):
                    # common alone: the imported recipe with common's parts, and none of add's
                    mod = json.loads(staged)
                    for source in config["common"].get("sources", []):
                        self.assertIn(source, mod["sources"], name)
                    for source in config.get("add", {}).get("sources", []):
                        self.assertNotIn(source, mod["sources"], name)
                else:
                    self.assertEqual(staged, imported, name)

    def test_every_added_site_is_guarded_by_a_hash_not_stock_bytes(self):
        for machine, config in bases():
            sites = [site for part in ("common", "add", "dev") for site in config.get(part, {}).get("sites", [])]
            for site in sites + config.get("recipe", {}).get("sites", []):
                self.assertNotIn("stock", site, site["addr"])
                self.assertRegex(site["stockSha256"], r"^[0-9a-f]{64}$")
                if site["op"] == "bytes":
                    self.assertEqual(len(site["new"]), 2 * site["len"], site["addr"])
                else:
                    self.assertTrue(site["len"] >= 6 and site["len"] % 2 == 0, site["addr"])

    def test_copies_name_an_unchanged_original_and_refuse_a_changed_one(self):
        for machine, config in bases():
            source = APP / "sdk/machines" / config.get("source", machine) / "elekloader"
            for copy in config.get("copies", []):
                self.assertEqual(sha(source / copy["from"]), copy["sha256"], copy["path"])
                self.assertTrue((APP / "sdk/machines" / machine / "elekloader/copies" / copy["path"]).is_file(), copy["path"])
            if config.get("copies"):
                stale = dict(config, copies=[dict(config["copies"][0], sha256="0" * 64)])
                with tempfile.TemporaryDirectory() as work, self.assertRaisesRegex(ValueError, "redo the copy"):
                    machine_base.stage(machine, stale, pathlib.Path(work))

    def test_digitakt_ii_kit_data_ends_where_the_project_archive_starts(self):
        # Core's kit data (KIT_PAD, KIT_ROOM) and the base's project archive (the last CHUNK_BYTES + 4 bytes of each
        # kit record) share each serialized kit record. Overlapping, core's save zeroed the archive: with a kit-data
        # module and an archive module together, the archive module's settings came back off after a power cycle.
        config = json.loads((APP / "sdk/machines/digitakt-ii/elekloader/base.json").read_text())
        with tempfile.TemporaryDirectory() as work:
            core = machine_base.stage("digitakt-ii", config, pathlib.Path(work))
            defsym = json.loads((core / "mod.json").read_text())["defsym"]
            store = (core / "store.c").read_text()
            assembly = (core / "store.s").read_text()
        archive = (APP / "sdk/machines/digitakt-ii/elekloader/modwerk/project-archive.c").read_text()
        constant = lambda name: int(re.search(r"\b%s = (0x[0-9a-fA-F]+|\d+)" % name, archive).group(1), 0)
        stride = int(defsym["FW_STARTUP_KIT_STRIDE"], 0)
        self.assertEqual(constant("KIT_RECORD_SIZE"), stride)
        self.assertEqual(constant("KIT_RECORDS"), int(defsym["FW_STARTUP_KITS_OFFSET"], 0))
        kit_end = int(defsym["KIT_PAD"], 0) + int(defsym["KIT_ROOM"], 0)
        archive_start = stride - (constant("CHUNK_BYTES") + 4)
        self.assertLessEqual(kit_end, archive_start, "core's kit data runs into the project archive")
        # The room is 146 bytes, the size of store.c's area, its shadows and its scratch; store.s refuses another.
        self.assertEqual(int(defsym["KIT_ROOM"], 0), 146)
        self.assertEqual(int(re.search(r"#define AREA (\d+)", store).group(1)), 146)
        self.assertIn(".ifne KIT_ROOM - 146", assembly)

    def test_retarget_replaces_the_recipe_and_refuses_anything_else(self):
        mod = {"device": "a", "defsym": {"X": "1"}, "sites": [{"a": 1}], "sources": ["a.s"]}
        out = machine_base.retarget(dict(mod), {"device": "b", "defsym": {"Y": "2"}, "sites": [], "sources": ["b.s"]}, [{"b": 2}])
        self.assertEqual(out, {"device": "b", "defsym": {"Y": "2"}, "sites": [{"b": 2}], "sources": ["a.s", "b.s"]})
        with self.assertRaises(ValueError):
            machine_base.retarget(dict(mod), {"exports": []}, [])

    def test_merge_extends_lists_and_refuses_a_redefined_name(self):
        mod = {"sources": ["a.s"], "defsym": {"X": "1"}}
        merged = machine_base.merge(dict(mod), {"sources": ["../base/b.c"], "cflags": ["-DY_AT=0x1"], "defsym": {"Y": "2"},
                                                "sites": [{"a": 1}]}, [{"b": 2}])
        self.assertEqual(merged["sources"], ["a.s", "../base/b.c"])
        self.assertEqual(merged["cflags"], ["-DY_AT=0x1"])
        self.assertEqual(merged["defsym"], {"X": "1", "Y": "2"})
        self.assertEqual(merged["sites"], [{"b": 2}])
        with self.assertRaises(ValueError):
            machine_base.merge(dict(mod), {"defsym": {"X": "3"}}, [])
        with self.assertRaises(ValueError):
            machine_base.merge(dict(mod), {"description": "no"}, [])

    def test_parts_put_common_before_add_and_refuse_a_name_in_both(self):
        config = {"common": {"sources": ["c.c"], "collections": {"t": 4}}, "add": {"sources": ["a.c"], "collections": {"u": 4}}}
        self.assertEqual(machine_base.parts(config), {"sources": ["c.c", "a.c"], "collections": {"t": 4, "u": 4}})
        self.assertEqual(machine_base.parts(config, add=False), {"sources": ["c.c"], "collections": {"t": 4}})
        self.assertEqual(machine_base.parts({"add": {"sources": ["a.c"]}}, add=False), {})
        with self.assertRaises(ValueError):
            machine_base.parts({"common": {"collections": {"t": 4}}, "add": {"collections": {"t": 4}}})

    def test_parts_put_dev_last_and_only_for_a_development_base(self):
        config = {"common": {"sources": ["c.c"]}, "add": {"sources": ["a.c"]},
                  "dev": {"about": "text", "sources": ["d.c"], "defsym": {"D": "1"}}}
        self.assertEqual(machine_base.parts(config), {"sources": ["c.c", "a.c"]})
        self.assertEqual(machine_base.parts(config, dev=True), {"sources": ["c.c", "a.c", "d.c"], "defsym": {"D": "1"}})
        self.assertEqual(machine_base.parts(config, add=False, dev=True), {"sources": ["c.c", "d.c"], "defsym": {"D": "1"}})
        with self.assertRaises(ValueError):
            machine_base.parts({"add": {"defsym": {"D": "1"}}, "dev": {"defsym": {"D": "1"}}}, dev=True)

    def test_a_variant_leaves_out_of_add_what_its_patterns_name_and_keeps_the_rest_in_order(self):
        add = {"sources": ["a.c", "bus.c", "v.c"], "cflags": ["-DX=1"],
               "sites": [{"addr": "0x10", "target": "bus_gate"}, {"addr": "0x20", "op": "bytes"}, {"addr": "0x30", "target": "v_gate"}],
               "subscribe": [{"event": "ev_tick", "fn": "bus_tick"}, {"event": "ev_tick", "fn": "v_tick"}],
               "contribute": [{"to": "pages", "relocs": [[0, "abs32", "sym:bus_page", 0]]}, {"to": "params", "relocs": [[0, "abs32", "sym:v_params", 0]]}],
               "defsym": {"bus_resume": "0x40"}, "collections": {"bus_fx": 4, "v_list": 4},
               "storage": [{"sym": "bus_send", "scope": "sound", "bits": 7}, {"sym": "v_type", "scope": "sound", "bits": 3}]}
        self.assertEqual(machine_base.leave_out(add, ["bus.c", "bus_*", "0x20"]), {
            "sources": ["a.c", "v.c"], "cflags": ["-DX=1"], "sites": [{"addr": "0x30", "target": "v_gate"}],
            "subscribe": [{"event": "ev_tick", "fn": "v_tick"}], "contribute": [add["contribute"][1]],
            "collections": {"v_list": 4}, "storage": [add["storage"][1]]})
        with self.assertRaises(ValueError):
            machine_base.leave_out(add, ["bus_*", "no_such_*"])
        with self.assertRaises(ValueError):
            machine_base.variants({"variants": {"bad": {"add": False, "leave": ["bus_*"]}}})

    def test_the_rytm_base_stages_its_own_version_over_the_imported_recipe_in_every_variant(self):
        # The builder picks a base's mod area by its version (the device's coreDdr, src/engine/elektron/devices.ts), so base.json names it and the
        # imported mod.json stays exact. reference.keeps cannot hold the version then.
        config = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/base.json").read_text())
        imported = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/core-ar2/mod.json").read_text())
        self.assertEqual(imported["version"], "0.7")
        self.assertEqual(config["version"], "0.7.1")
        self.assertNotIn("version", config["reference"]["keeps"])
        for name, add, leave in machine_base.variants(config):
            with tempfile.TemporaryDirectory() as work:
                core = machine_base.stage("analog-rytm-mkii", config, pathlib.Path(work), add=add, leave=leave)
                self.assertEqual(json.loads((core / "mod.json").read_text())["version"], "0.7.1", name)
        # a base that names no version keeps its recipe's, and one with nothing to merge stays the imported file
        plain = {key: value for key, value in config.items() if key not in ("version", "common", "add", "dev")}
        with tempfile.TemporaryDirectory() as work:
            core = machine_base.stage("analog-rytm-mkii", plain, pathlib.Path(work), add=False)
            self.assertEqual((core / "mod.json").read_text(), (APP / "sdk/machines/analog-rytm-mkii/elekloader/core-ar2/mod.json").read_text())
        with tempfile.TemporaryDirectory() as work:
            core = machine_base.stage("analog-rytm-mkii", dict(plain, version="9.9"), pathlib.Path(work), add=False)
            self.assertEqual(json.loads((core / "mod.json").read_text())["version"], "9.9")

    def test_every_rytm_base_carries_the_read_only_link_and_only_a_development_base_the_rest(self):
        """The router, the boot gate (the set identity), LOAD and the log are in every variant, release or not, as on
        the Octatrack and the Model:Cycles; keys, turns, the remote YES and the RAM boot need MODWERK_DEV."""
        config = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/base.json").read_text())
        dev_only = {"mw_link_held", "mw_link_program"}
        for name, add, leave in machine_base.variants(config):
            for dev in (False, True):
                parts = machine_base.parts(config, add=add, dev=dev, leave=leave)
                targets = {site.get("target") for site in parts["sites"]}
                fns = {sub["fn"] for sub in parts["subscribe"]}
                self.assertLessEqual({"mw_link_router", "mw_boot_site"}, targets, name)
                self.assertLessEqual({"mw_link_tick", "mw_diag_tick", "mw_diag_key"}, fns, name)
                # An idle unit pays nothing in the audio interrupt for the link, its load or its log: none of them
                # subscribes to the render events (load.c reads the CPU mark's sums on the UI side).
                audio = {sub["fn"] for sub in parts["subscribe"] if sub["event"] in ("ev_render_in", "ev_render_out")}
                self.assertFalse({fn for fn in audio if fn.startswith(("mw_link", "mw_diag", "mw_load"))}, name)
                for source in ("../base/link.c", "../base/link.s", "../base/load.c", "../base/diag.c"):
                    self.assertIn(source, parts["sources"], name)
                self.assertIn("-fno-late-combine-instructions", parts["cflags"], name)
                self.assertEqual(dev, "-DMODWERK_DEV" in parts["cflags"], name)
                self.assertEqual(dev, dev_only <= targets, name)
                self.assertEqual(dev, not targets.isdisjoint(dev_only), name)
                self.assertEqual(dev, "../base/link-dev.s" in parts["sources"], name)
                self.assertEqual(dev, {"mw_link_key", "mw_link_enc", "mw_link_settings"} <= fns, name)
                self.assertEqual(dev, "mw_link_carry" in [field["sym"] for field in parts.get("storage", [])], name)

    def test_only_a_rytm_development_base_carries_the_runtime_loader_and_nothing_of_it_in_the_audio_interrupt(self):
        """The Octatrack's runtime loader and upload controller (sdk/runtime, shared as on the Model:Cycles), the Rytm's
        glue (runtime.c, from OS 1.74's code) and the Model:Cycles' link transport (modules.c) in every variant's
        development base (MODWERK_RUNTIME), its hooks on the UI task only; no release base carries any of it while
        sdk/runtime is GPL-3.0-or-later, as a release set may hold GPL-2.0-only modules."""
        config = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/base.json").read_text())
        loader = ("../base/runtime.c", "../base/modules.c", "../base/loader.c", "../base/upload.c", "../base/wire.c", "../base/sha256.c")
        hooks = {("ev_tick", "mw_runtime_tick"), ("ev_draw", "mw_runtime_draw"), ("ev_key", "mw_runtime_key"), ("ev_enc", "mw_runtime_enc")}
        for name, add, leave in machine_base.variants(config):
            for dev in (False, True):
                parts = machine_base.parts(config, add=add, dev=dev, leave=leave)
                subs = {(sub["event"], sub["fn"]) for sub in parts["subscribe"]}
                for source in loader:
                    self.assertEqual(dev, source in parts["sources"], name)
                self.assertEqual(dev, "sdk/runtime/loader/loader.c" in parts.get("shared", {}).get("base", []), name)
                self.assertEqual(dev, "-DMODWERK_RUNTIME" in parts["cflags"], name)
                self.assertEqual(dev, hooks <= subs, name)
                self.assertTrue(dev or not {fn for event, fn in subs if fn.startswith(("mw_runtime", "mw_modules"))}, name)
                self.assertFalse([fn for event, fn in subs if fn.startswith(("mw_runtime", "mw_modules")) and event.startswith("ev_render")], name)
        # The transport is the Model:Cycles' file but for its header note and the lapse, counted in the Rytm's slower
        # UI ticks: ten seconds either way.
        body = lambda path: re.sub(r"#define LAPSE_TICKS \d+u.*", "", (APP / path).read_text().split("#include <stdint.h>", 1)[1])
        self.assertEqual(body("sdk/machines/analog-rytm-mkii/elekloader/base/modules.c"), body("sdk/machines/model-cycles/elekloader/base/modules.c"))
        self.assertIn("#define LAPSE_TICKS 200u", (APP / "sdk/machines/analog-rytm-mkii/elekloader/base/modules.c").read_text())

    def test_a_rytm_release_base_compiles_only_gpl_2_compatible_code(self):
        """Every source a release variant compiles, and every header it includes, is GPL-2.0-or-later or GPL-2.0-only,
        so a release set may hold GPL-2.0-only modules; GPL-3.0-or-later code (sdk/runtime) stays in dev."""
        config = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/base.json").read_text())
        folder = APP / "sdk/machines/analog-rytm-mkii/elekloader/core-ar2"
        includes = [folder, folder / "../base", APP / "sdk/machines/analog-rytm-mkii/include"]
        spdx = re.compile(r"SPDX-License-Identifier:\s*GPL-2\.0-(or-later|only)\b")
        for name, add, leave in machine_base.variants(config):
            parts = machine_base.parts(config, add=add, leave=leave)
            self.assertFalse(parts.get("shared"), name)
            mod = json.loads((folder / "mod.json").read_text())
            todo = [(folder / source).resolve() for source in mod["sources"] + parts["sources"]]
            seen = set()
            while todo:
                path = todo.pop()
                if path in seen:
                    continue
                seen.add(path)
                text = path.read_text()
                self.assertRegex("\n".join(text.splitlines()[:2]), spdx, "%s: %s" % (name, path.relative_to(APP)))
                for header in re.findall(r'#include\s+"([^"]+)"', text):
                    found = [base / header for base in [path.parent] + includes if (base / header).is_file()]
                    if found:
                        todo.append(found[0].resolve())
            self.assertGreater(len(seen), 20, name)

    def test_a_rytm_runtime_module_never_patches_over_the_base(self):
        """machine:base writes the base's own sites beside runtime.c (held-sites.h), from the core's and base.json's:
        in every variant's development base (the one with the loader) they are exactly the pinned package's sites and
        dev's, and the glue's patchable refuses any module site
        that touches one, while stock bytes away from them stay patchable (owner's review of #1934)."""
        import shutil, subprocess
        config = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/base.json").read_text())
        record = json.loads((APP / "sdk/imports/elekloader-modwerk-base-analog-rytm-mkii-2026-11-06.json").read_text())
        binding = json.loads((APP / "sdk/machines/analog-rytm-mkii/base-binding.json").read_text())["variants"]
        packages = {name: APP / "sdk/imports/packages/modwerk-base-analog-rytm-mkii" / ("modwerk-base-analog-rytm-mkii-%s.elemod" % identity[:8])
                    for name, identity in binding.items()}
        self.assertTrue(all(p.name in json.dumps(record) for p in packages.values()))
        cc = shutil.which("cc")
        for name, add, leave in machine_base.variants(config):
            with tempfile.TemporaryDirectory() as work:
                core = machine_base.stage("analog-rytm-mkii", config, pathlib.Path(work), add=add, leave=leave, dev=True)
                header = (core / "../base/held-sites.h").resolve()
                ranges = [(int(a, 16), int(b, 16)) for a, b in re.findall(r"\{0x([0-9a-f]+)u, 0x([0-9a-f]+)u\}", header.read_text())]
                sites = json.loads(packages[name].read_text())["sites"] + config["dev"]["sites"]
                self.assertEqual(machine_base.held_ranges(sites), ranges, name)
                if not cc:
                    continue
                main = pathlib.Path(work) / "main.c"
                probes = [(int(site["addr"], 16), site["len"]) for site in sites]
                probes = [(a, n, 0) for a, n in probes] + [(a + n - 1, 4, 0) for a, n in probes] + [(a - 2, 4, 0) for a, n in probes]
                free = [(a + 0x10, 6) for a, b in zip([r[1] for r in ranges], [r[0] for r in ranges[1:]]) if b - a >= 0x20 for a in [a]]
                probes += [(a, n, 1) for a, n in free[:20]] + [(0x400003fc, 6, 0), (0x402cdffc, 8, 0)]
                rows = "".join("    {0x%08xu, %du, %d},\n" % p for p in probes)
                main.write_text("#include <stdint.h>\n#include <stdio.h>\nint modwerk_machine_patchable(uint32_t, uint32_t);\n"
                                "static const struct { uint32_t at, n; int ok; } p[] = {\n" + rows + "};\nint main(void) {\n"
                                "    int bad = 0;\n    for (unsigned i = 0; i < sizeof p / sizeof p[0]; ++i)\n"
                                "        if (!modwerk_machine_patchable(p[i].at, p[i].n) != !p[i].ok) { printf(\"%x %u\\n\", (unsigned)p[i].at, (unsigned)p[i].n); bad = 1; }\n"
                                "    return bad;\n}\n")
                base, rt = header.parent, APP / "sdk/runtime"
                built = subprocess.run([cc, "-std=c11", "-DMODWERK_HOST", "-DRUNTIME_MODULES=16u", "-DRUNTIME_POOL_BYTES=65536u",
                                        "-I", base, "-I", rt / "loader", "-I", rt / "upload", main, base / "runtime.c", base / "modules.c",
                                        rt / "loader/loader.c", rt / "upload/upload.c", rt / "upload/wire.c", rt / "upload/sha256.c",
                                        "-o", pathlib.Path(work) / "t"], capture_output=True, text=True)
                self.assertEqual(built.returncode, 0, built.stderr)
                ran = subprocess.run([pathlib.Path(work) / "t"], capture_output=True, text=True)
                self.assertEqual(ran.returncode, 0, name + ": wrongly judged " + ran.stdout)
                self.assertGreater(len(free), 5, name)

    def test_the_rytm_diagnostics_log_is_the_octatrack_layout(self):
        """The site reads the Rytm's log with the Octatrack's parser, so its numbers and structs are the Octatrack's
        word for word (base/diag.h), and every kind it names is the Octatrack's."""
        def layout(path):
            text = path.read_text()
            parts = [re.search(r"#define %s .*" % name, text).group(0) for name in ("DIAG_MAGIC", "DIAG_VERSION", "DIAG_LOADS", "DIAG_INCIDENTS")]
            parts += [re.search(r"struct %s \{.*?\n\};" % name, text, re.S).group(0) for name in ("diag_load", "diag_incident", "diag_log")]
            return [re.sub(r"\s*/\*.*?\*/", "", part) for part in parts]
        def kinds(path):
            return dict(re.findall(r"(DIAG_[A-Z]+) = (\d+)", re.search(r"enum diag_kind \{[^}]*\};", path.read_text()).group(0)))
        rytm = APP / "sdk/machines/analog-rytm-mkii/elekloader/base/diag.h"
        octatrack = APP / "sdk/machines/octatrack/elekloader/diag.h"
        self.assertEqual(layout(rytm), layout(octatrack))
        self.assertLessEqual(kinds(rytm).items(), kinds(octatrack).items())

    def test_the_rytm_diagnostics_log_and_load_on_the_host(self):
        import shutil, subprocess
        cc = shutil.which("cc")
        if not cc:
            self.skipTest("no host C compiler")
        here = APP / "sdk/machines/analog-rytm-mkii/elekloader/base"
        with tempfile.TemporaryDirectory() as temp:
            subprocess.run([cc, "-std=c99", "-Wall", "-Wextra", "-Werror", "-pedantic", "-DMODWERK_HOST", "-I", here,
                            "-I", APP / "sdk/machines/analog-rytm-mkii/include", here / "diag.c", here / "load.c",
                            here / "test_diag.c", "-o", temp + "/t"], check=True, capture_output=True)
            result = subprocess.run([temp + "/t"], capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_the_rytm_voices_variant_stages_add_without_the_send_bus_and_every_variant_keeps_the_lock_words(self):
        config = json.loads((APP / "sdk/machines/analog-rytm-mkii/elekloader/base.json").read_text())
        variants = {name: (add, leave) for name, add, leave in machine_base.variants(config)}
        staged = {}
        for name in ("send-bus", "voices"):
            with tempfile.TemporaryDirectory() as work:
                add, leave = variants[name]
                core = machine_base.stage("analog-rytm-mkii", config, pathlib.Path(work), add=add, leave=leave)
                staged[name] = json.loads((core / "mod.json").read_text())
        bus, voices = staged["send-bus"], staged["voices"]
        for source in ("../base/clock.c", "../base/sendbus.c", "../base/sendbus.s"):
            self.assertIn(source, bus["sources"])
            self.assertNotIn(source, voices["sources"])
        # the FX track's lock words (words 38-41, the kit's mod storage) are common: every variant keeps their locks
        for source in ("../base/locks.c", "../base/locks.s"):
            self.assertIn(source, bus["sources"])
            self.assertIn(source, voices["sources"])
        for source in ("../base/voice.c", "../base/voice.s"):
            self.assertIn(source, voices["sources"])
        names = json.dumps(voices)
        self.assertNotIn("mw_send_", names)
        # the lock words' three sites are in both, with the kit lock lists' guard (four map loads)
        targets = {name: [site["target"] for site in machine_base.parts(config, add=variants[name][0], leave=variants[name][1])["sites"] if "target" in site]
                   for name in ("send-bus", "voices")}
        self.assertEqual([t for t in targets["send-bus"] if t.startswith("core_lk_")],
                         ["core_lk_save_one", "core_lk_save_all", "core_lk_load"])
        self.assertEqual([t for t in targets["voices"] if t.startswith("core_lk_")],
                         ["core_lk_save_one", "core_lk_save_all", "core_lk_load"])
        for name in ("send-bus", "voices"):
            self.assertEqual(sorted(t for t in targets[name] if t.startswith("mw_lk_")),
                             ["mw_lk_load_map0", "mw_lk_load_map0", "mw_lk_save_map48", "mw_lk_save_map48"])
        self.assertIn("mw_voice_applied_gate", targets["voices"])
        self.assertNotIn("mw_fx", voices["collections"])
        for name in ("mw_voices", "ev_sound_applied"):
            self.assertIn(name, voices["collections"])
        self.assertEqual([field["sym"] for field in voices["storage"]], ["mw_voice_type"])
        # what remains is send-bus's, in send-bus's order
        self.assertEqual([s for s in bus["sources"] if s in voices["sources"]], voices["sources"])
        self.assertEqual([s for s in bus["subscribe"] if s in voices["subscribe"]], voices["subscribe"])

    def test_shared_sources_are_staged_with_the_part_that_names_them(self):
        # sdk/runtime/ sources: common's and add's in every base that takes them (the Model:Cycles' release base
        # needs loader.c, upload.c, wire.c and sha256.c), dev's in development bases only
        checked = 0
        for machine, config in bases():
            for name, add, leave in machine_base.variants(config):
                for dev in ((False, True) if "dev" in config else (False,)):
                    staged = {"common": True, "add": add, "dev": dev}
                    shared = [(pathlib.Path(f).name, folder, staged[part]) for part in staged
                              for folder, files in config.get(part, {}).get("shared", {}).items() for f in files]
                    if not shared:
                        continue
                    with tempfile.TemporaryDirectory() as work:
                        core = machine_base.stage(machine, config, pathlib.Path(work), add=add, dev=dev, leave=leave)
                        self.assertNotIn("shared", json.loads((core / "mod.json").read_text()))
                        for file, folder, expected in shared:
                            self.assertEqual((pathlib.Path(work) / "mods" / folder / file).is_file(), expected,
                                             (machine, name, dev, file))
                            checked += expected
        self.assertGreater(checked, 0)

    def test_development_bases_stage_dev_on_every_variant_and_releases_never_carry_it(self):
        for machine, config in bases():
            if "dev" not in config:
                continue
            for name, add, leave in machine_base.variants(config):
                for dev in (False, True):
                    shared = {pathlib.Path(f).name for part in ("common", "add", "dev")
                              for files in config.get(part, {}).get("shared", {}).values() for f in files}
                    with tempfile.TemporaryDirectory() as work:
                        core = machine_base.stage(machine, config, pathlib.Path(work), add=add, dev=dev, leave=leave)
                        mod = json.loads((core / "mod.json").read_text())
                    for source in config["dev"]["sources"]:
                        (self.assertIn if dev else self.assertNotIn)(source, mod["sources"], (name, dev))
                        self.assertTrue(pathlib.Path(source).name in shared or
                                        (APP / "sdk/machines" / machine / "elekloader/base" / pathlib.Path(source).name).is_file())

    def test_dev_sites_take_no_bytes_a_release_site_or_the_core_takes(self):
        for machine, config in bases():
            spans = lambda part: [(int(s["addr"], 16), int(s["addr"], 16) + s["len"], s["addr"])
                                  for s in config.get(part, {}).get("sites", [])]
            core = json.loads(imported_recipe(machine, config).read_text()).get("sites", [])
            release = spans("common") + spans("add") + spans("recipe") + [
                (int(s["addr"], 16), int(s["addr"], 16) + len(s["stock"]) // 2, s["addr"]) for s in core]
            for start, end, addr in spans("dev"):
                for other_start, other_end, other in release:
                    self.assertFalse(start < other_end and other_start < end, (machine, addr, other))

    def test_dev_cflags_that_repeat_a_release_define_give_it_the_same_value(self):
        for machine, config in bases():
            defined = lambda part: dict(f[2:].split("=", 1) for f in config.get(part, {}).get("cflags", [])
                                        if f.startswith("-D") and "=" in f)
            release = dict(defined("common"), **defined("add"))
            for name, value in defined("dev").items():
                if name in release:
                    self.assertEqual(value, release[name], (machine, name))

    def test_keeps_wants_every_item_of_the_release_and_allows_additions(self):
        reference = {"id": "core", "sites": [1, 2], "build": {"sources": {"x": "1"}}}
        built = {"id": "core", "sites": [1, 2, 3], "build": {"sources": {"x": "1", "y": "2"}}}
        self.assertEqual(machine_base.keeps(built, reference, ["id", "sites", "build"]), [])
        self.assertEqual(machine_base.keeps({"id": "core", "sites": [1], "build": {"sources": {"x": "9"}}}, reference,
                                            ["id", "sites", "build"]), ["sites", "build"])

    def test_rytm_send_effect_ids_are_unique_and_in_range(self):
        ids = json.loads((APP / "sdk/machines/analog-rytm-mkii/fx-ids.json").read_text())["ids"]
        self.assertTrue(all(1 <= int(n) <= 63 for n in ids), ids)
        self.assertEqual(len(set(ids.values())), len(ids), ids)


    def test_carried_devices_match_their_machine_profile(self):
        # A device Modwerk's builder carries names the stock files its machine.json lists, by the same hash.
        carried = machine_base.carried_devices()
        self.assertIn("digitone-mk2", carried)
        for path in sorted((APP / "sdk/machines").glob("*/elekloader/device.json")):
            machine = path.parts[-3]
            facts = json.loads(path.read_text())["device"]
            profile = json.loads((APP / "sdk/machines" / machine / "machine.json").read_text())
            listed = {release["version"]: release["files"][0]["sha256"] for release in profile["firmware"]["releases"] if release["files"]}
            for release in facts["releases"]:
                self.assertEqual(listed.get(release["version"]), release["syx_sha256"], machine)

    def test_carry_device_registers_a_device_the_kit_lacks_once(self):
        class Kit:
            def __init__(self):
                self.known = []
            def devices(self):
                return self.known
            Release = staticmethod(lambda **kw: kw)
            class Device:
                def __init__(self, **kw):
                    self.__dict__.update(kw)
        kit = Kit()
        self.assertFalse(machine_base.carry_device(kit, "no-such-device"))
        self.assertTrue(machine_base.carry_device(kit, "digitone-mk2"))
        self.assertTrue(machine_base.carry_device(kit, "digitone-mk2"))
        self.assertEqual(len(kit.known), 1)
        device = kit.known[0]
        self.assertEqual((device.sysex_id, device.main_load, device.stage), (0x15, 0x40000400, 0x40400000))
        self.assertEqual(device.ddr, (0x47F00000, 0x47F40000))
        self.assertEqual(device.hmac_key_from, (2, b"Multiplier"))
        self.assertEqual(device.releases["1.12"]["main_len"], 3196288)

if __name__ == "__main__":
    unittest.main()
