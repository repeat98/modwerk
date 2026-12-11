"""The Digitakt II's insert and send effects (sdk/effects): the core_fx records match the effect.json files, and every
effect with sound code gives the same output bits built for the host and built with the vendored selcc for the sound
chip, run under selsim, through the dispatcher's calls (sdk/effects/tests/insert_vectors.c), and an init that gives
the same output whatever the state block held before (effects share blocks). Each effect's own tests
against its reference model live in its folder's tests/.

The selsim half needs the vendored Selache tools (node scripts/selache.mjs builds them with cargo once per pin); it is
skipped when they are not built and cargo is not on PATH."""
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import unittest

APP = pathlib.Path(__file__).resolve().parents[2]
EFFECTS = APP / "sdk/effects"
INCLUDE = EFFECTS / "include"
TESTS = EFFECTS / "tests"
PROC = ["-proc", "ADSP-21569"]
NODE = shutil.which("node")
CC = shutil.which("cc") or shutil.which("gcc")
HOST_FLAGS = ["-std=c11", "-O2", "-ffp-contract=off", "-fno-strict-aliasing", "-w"]


def effects():
    """Every folder with an effect.json and sound code: (folder, doc)."""
    found = []
    for path in sorted(EFFECTS.iterdir()):
        if (path / "effect.json").is_file():
            doc = json.loads((path / "effect.json").read_text(encoding="utf-8"))
            if doc.get("sound"):
                found.append((path.name, doc))
    return found


def buffer_flags(doc):
    """What scripts/dt2-effects.mjs compiles an effect with buffers with: their count and each one's index."""
    buffers = (doc.get("sound") or {}).get("buffers") or []
    return (["-DFX_BUFFERS=%d" % len(buffers)] + ["-DFX_BUF_%s=%d" % (b["name"].upper(), k) for k, b in enumerate(buffers)]
            if buffers else [])


def unit(folder, doc):
    """The per-effect C unit insert_vectors.c is included from: the same glue scripts/dt2-effects.mjs links."""
    symbol = folder.replace("-", "_")
    sound = doc["sound"]
    lines = ['#include "fx_%s.h"' % symbol, '#include "fx_insert.h"']
    if sound["api"] == "set":
        lines.append("FX_INSERT(%s)" % symbol)
        entry, init = "fx_%s_insert" % symbol, "fx_%s_insert_init" % symbol
        state = "sizeof(struct fx_%s_insert)" % symbol
    else:
        entry, init = sound.get("entry", "fx_" + symbol), sound.get("init", "fx_%s_init" % symbol)
        state = "sizeof(struct fx_%s)" % symbol
    knobs = [(value or {}).get("initial", 0) for value in doc["main"] + doc["setup"]]
    buffers = sound.get("buffers") or []
    if buffers:
        lines += ["#define FX_BUFFER_BYTES { %s }" % ", ".join("%du" % b["bytes"] for b in buffers),
                  "#define FX_BUFFER_POOL %du" % sum(b["bytes"] for b in buffers)]
    lines += ["#define FX_ENTRY %s" % entry, "#define FX_INIT %s" % init, "#define FX_STATE_BYTES (%s)" % state,
              "#define FX_INITIALS { %s }" % ", ".join(str(k) for k in knobs), '#include "insert_vectors.c"']
    return "\n".join(lines) + "\n"


def selache_bin():
    """The built tools' folder, building them when cargo is there; None when neither."""
    if not NODE:
        return None
    built = subprocess.run([NODE, "scripts/selache.mjs", "--check"], cwd=APP, capture_output=True, text=True)
    if built.returncode == 0:
        return pathlib.Path(built.stdout.strip())
    if not shutil.which("cargo"):
        return None
    made = subprocess.run([NODE, "scripts/selache.mjs"], cwd=APP, capture_output=True, text=True)
    if made.returncode:
        raise RuntimeError("node scripts/selache.mjs failed:\n" + made.stderr)
    return pathlib.Path(made.stdout.strip().splitlines()[-1])


class Records(unittest.TestCase):
    @unittest.skipUnless(NODE, "node is not on PATH")
    def test_the_core_fx_records_match_sdk_effects(self):
        check = subprocess.run([NODE, "scripts/dt2-effects.mjs", "records", "--check"], cwd=APP, capture_output=True, text=True)
        self.assertEqual(check.returncode, 0, check.stderr + check.stdout)


class HostAgainstSelsim(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.work = pathlib.Path(tempfile.mkdtemp(prefix="dt2-effects-"))
        cls.bin = selache_bin()
        cls.runtime = []
        if cls.bin:
            # The C runtime: libsel's start-up and the compiler's helpers. The driver uses no printf.
            libsel = APP / "vendor/selache/libsel"
            env = dict(os.environ, SELCC_NO="simd_edges")
            for source in sorted((libsel / "src/support").glob("*.s")):
                out = cls.work / ("rt_%s_s.doj" % source.stem)
                subprocess.run([str(cls.bin / "selas"), *PROC, "-o", str(out), str(source)], check=True, capture_output=True)
                cls.runtime.append(out)
            for folder in ("support", "runtime", "builtin"):
                for source in sorted((libsel / "src" / folder).glob("*.c")):
                    out = cls.work / ("rt_%s_%s.doj" % (folder, source.stem))
                    subprocess.run([str(cls.bin / "selcc"), *PROC, "-I" + str(libsel / "include"), "-c", "-o", str(out), str(source)],
                                   check=True, capture_output=True, env=env)
                    cls.runtime.append(out)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.work, ignore_errors=True)

    def host(self, folder, doc, main):
        exe = self.work / (folder + "-host")
        sources = [str(EFFECTS / folder / s) for s in doc["sound"]["sources"]]
        build = subprocess.run([CC, *HOST_FLAGS, *buffer_flags(doc), "-I" + str(EFFECTS / folder / "src"), "-I" + str(INCLUDE), "-I" + str(TESTS),
                                "-o", str(exe), str(main), *sources, "-lm"], capture_output=True, text=True)
        self.assertEqual(build.returncode, 0, build.stderr)
        run = subprocess.run([str(exe)], capture_output=True, text=True, timeout=60)
        self.assertEqual(run.returncode, 0, run.stderr)
        return run.stdout

    def selsim(self, folder, doc, main):
        env = dict(os.environ, SELCC_NO="simd_edges")
        libsel = APP / "vendor/selache/libsel"
        flags = [*PROC, *buffer_flags(doc), "-I" + str(EFFECTS / folder / "src"), "-I" + str(INCLUDE), "-I" + str(TESTS), "-I" + str(libsel / "include")]
        objects = []
        for k, source in enumerate([main, TESTS / "selsim_putchar.c", *(EFFECTS / folder / s for s in doc["sound"]["sources"])]):
            out = self.work / ("%s-%d.doj" % (folder, k))
            build = subprocess.run([str(self.bin / "selcc"), *flags, "-c", "-o", str(out), str(source)], capture_output=True, text=True, env=env)
            self.assertEqual(build.returncode, 0, "selcc %s:\n%s" % (source, build.stderr))
            objects.append(str(out))
        dxe = self.work / (folder + ".dxe")
        link = subprocess.run([str(self.bin / "seld"), *PROC, "-T", str(libsel / "link.ldf"), "-o", str(dxe), *objects, *map(str, self.runtime)],
                              capture_output=True, text=True)
        self.assertEqual(link.returncode, 0, link.stderr + link.stdout)
        run = subprocess.run([str(self.bin / "selsim"), str(dxe)], capture_output=True, text=True, timeout=600)
        self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
        return run.stdout

    @unittest.skipUnless(CC, "no C compiler on PATH")
    def test_each_effect_gives_the_same_bits_on_the_host_and_under_selsim(self):
        found = effects()
        self.assertTrue(found, "no effect in sdk/effects has sound code")
        if not self.bin:
            self.skipTest("the vendored Selache tools are not built and cargo is not on PATH")
        for folder, doc in found:
            with self.subTest(effect=folder):
                main = self.work / (folder + "_vectors.c")
                main.write_text(unit(folder, doc), encoding="utf-8")
                host = self.host(folder, doc, main)
                self.assertTrue(host.endswith("done\n"), host)
                for line in host.splitlines()[:-1]:
                    self.assertIn(" nonfinite=00000000 ", line, folder + ": " + line)
                # Effects share state blocks: an init that read what the block held would make these two differ.
                runs = dict(line.split(" ", 1) for line in host.splitlines()[:-1])
                self.assertEqual(runs["refilled"], runs["initials"], folder + ": its init reads the state it is given")
                self.assertEqual(self.selsim(folder, doc, main), host)

    @unittest.skipUnless(CC, "no C compiler on PATH")
    def test_an_effect_with_buffers_through_the_dispatchers_calls(self):
        """insert_vectors.c with an effect that declares buffers (the demo's echo: a 16 KiB line and a spare): their
        addresses in front of the state, the buffers full of rubbish before every init, the same output bits on the
        host and under selsim, and the rubbish never heard (refilled as initials)."""
        buffers = [{"name": "line", "bytes": 16384, "per": "track", "memory": "ddr"}, {"name": "spare", "bytes": 64, "per": "single", "memory": "l1"}]
        doc = {"sound": {"sources": [], "api": "params", "buffers": buffers}}
        main = self.work / "fx_buffer_demo_vectors.c"
        main.write_text("\n".join(["#define FX_BUFFER_DEMO_EFFECT_ONLY", '#include "fx_buffers_demo.c"', "#define FX_ENTRY fx_buffer_demo",
                                   "#define FX_INIT fx_buffer_demo_init", "#define FX_STATE_BYTES (sizeof(struct fx_buffer_demo))",
                                   "#define FX_INITIALS { %s }" % ", ".join(["0"] * 12), "#define FX_BUFFER_BYTES { 16384u, 64u }",
                                   "#define FX_BUFFER_POOL 16448u", '#include "insert_vectors.c"']) + "\n", encoding="utf-8")
        self.assertEqual(buffer_flags(doc), ["-DFX_BUFFERS=2", "-DFX_BUF_LINE=0", "-DFX_BUF_SPARE=1"])
        host = self.host("buffer-demo", doc, main)
        self.assertTrue(host.endswith("done\n"), host)
        for line in host.splitlines()[:-1]:
            self.assertIn(" nonfinite=00000000 ", line, line)
        runs = dict(line.split(" ", 1) for line in host.splitlines()[:-1])
        self.assertEqual(runs["refilled"], runs["initials"], "the demo heard what its buffer held before it wrote it")
        if not self.bin:
            self.skipTest("the vendored Selache tools are not built and cargo is not on PATH")
        self.assertEqual(self.selsim("buffer-demo", doc, main), host)

    @unittest.skipUnless(CC, "no C compiler on PATH")
    def test_the_buffer_helpers_on_the_host_and_under_selsim(self):
        """fx_buffers.h (sdk/effects/README.md, "Large buffers") with sdk/effects/tests/fx_buffers_demo.c: the header
        below the state, write before read, clearing in slices and a missing buffer, on the host with a 1 MiB line
        and on the sound chip's compiler under selsim with a smaller one."""
        demo = TESTS / "fx_buffers_demo.c"
        exe = self.work / "fx-buffers-host"
        build = subprocess.run([CC, *HOST_FLAGS, "-DDEMO_BYTES=1048576u", "-I" + str(INCLUDE), "-o", str(exe), str(demo)],
                               capture_output=True, text=True)
        self.assertEqual(build.returncode, 0, build.stderr)
        run = subprocess.run([str(exe)], capture_output=True, text=True, timeout=60)
        self.assertEqual((run.returncode, run.stdout), (0, "ok\n"), run.stdout + run.stderr)
        if not self.bin:
            self.skipTest("the vendored Selache tools are not built and cargo is not on PATH")
        env = dict(os.environ, SELCC_NO="simd_edges")
        libsel = APP / "vendor/selache/libsel"
        objects = []
        for k, source in enumerate([demo, TESTS / "selsim_putchar.c"]):
            out = self.work / ("fx-buffers-%d.doj" % k)
            built = subprocess.run([str(self.bin / "selcc"), *PROC, "-I" + str(INCLUDE), "-I" + str(libsel / "include"), "-c", "-o", str(out),
                                    str(source)], capture_output=True, text=True, env=env)
            self.assertEqual(built.returncode, 0, "selcc %s:\n%s" % (source, built.stderr))
            objects.append(str(out))
        dxe = self.work / "fx-buffers.dxe"
        linked = subprocess.run([str(self.bin / "seld"), *PROC, "-T", str(libsel / "link.ldf"), "-o", str(dxe), *objects, *map(str, self.runtime)],
                                capture_output=True, text=True)
        self.assertEqual(linked.returncode, 0, linked.stderr + linked.stdout)
        sim = subprocess.run([str(self.bin / "selsim"), str(dxe)], capture_output=True, text=True, timeout=600)
        self.assertEqual((sim.returncode, sim.stdout), (0, "ok\n"), sim.stderr + sim.stdout)


if __name__ == "__main__":
    unittest.main()
