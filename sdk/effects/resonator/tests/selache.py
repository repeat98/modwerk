#!/usr/bin/env python3
"""The repository's pinned Selache tools, flags and C runtime for the port's selsim tests (sel_vectors.py,
sel_review.py, bench.py): the same selcc, -proc ADSP-21569, SELCC_NO=simd_edges and libsel runtime that
sdk/tests/test_effects.py uses, so what these tests run is the compile that ships.

The repository is the one this folder sits in (sdk/effects/resonator/tests), or $MODWERK_APP. The tools come from
`node scripts/selache.mjs` (cached by pin under node_modules/.cache/selache or $MODWERK_SELACHE_CACHE).

Two links: libsel's link.ldf as test_effects.py uses it, and `l2data`, the same with the placed-nowhere data
(seg_auto_data.*: the constant tables) in L2 as scripts/dt2-effects.mjs places it in the base. Costs are measured
with `l2data`."""
import os
import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent


def app():
    env = os.environ.get("MODWERK_APP")
    if env:
        return pathlib.Path(env).resolve()
    for p in HERE.parents:
        if (p / "vendor/selache/libsel/link.ldf").is_file() and (p / "sdk/tests/test_effects.py").is_file():
            return p
    sys.exit("selache.py: no repository above %s; set MODWERK_APP to a checkout with vendor/selache" % HERE)


APP = app()
sys.path.insert(0, str(APP / "sdk/tests"))
import test_effects as T  # noqa: E402  (the repository's own effect test: PROC, the tools, the runtime)

LIBSEL = APP / "vendor/selache/libsel"
PUTCHAR = APP / "sdk/effects/tests/selsim_putchar.c"


class Tools:
    """The tools and the runtime objects, built once into a temporary folder (close() removes it)."""

    def __init__(self):
        T.HostAgainstSelsim.setUpClass()
        self.bin = T.HostAgainstSelsim.bin
        if not self.bin:
            sys.exit("selache.py: the pinned Selache tools are not built (npm run selache:build) and cargo is not on PATH")
        self.runtime = [str(p) for p in T.HostAgainstSelsim.runtime]
        self.work = T.HostAgainstSelsim.work
        ldf = (LIBSEL / "link.ldf").read_text()
        l2, n = re.subn(r"(block1_auto_data BW\s*\{[^}]*\})\s*> mem_l1_block1", r"\1 > mem_l2", ldf)
        if n != 1:
            sys.exit("selache.py: libsel's link.ldf no longer has block1_auto_data in mem_l1_block1")
        self.ldf = {"link": str(LIBSEL / "link.ldf"), "l2data": str(self.work / "l2data.ldf")}
        pathlib.Path(self.ldf["l2data"]).write_text(l2)

    def close(self):
        T.HostAgainstSelsim.tearDownClass()

    def env(self, no=""):
        return dict(os.environ, SELCC_NO="simd_edges" + ("," + no if no else ""))

    def cc(self, out, source, *flags, no="", asm=False):
        """selcc as test_effects.py and scripts/dt2-effects.mjs run it; asm: -S (assembly) instead of -c."""
        cmd = [str(self.bin / "selcc"), *T.PROC, "-I" + str(LIBSEL / "include"), *flags, "-S" if asm else "-c",
               "-o", str(out), str(source)]
        r = subprocess.run(cmd, capture_output=True, text=True, env=self.env(no))
        if r.returncode:
            sys.exit("selcc %s:\n%s" % (source, r.stderr))
        return out

    def link(self, out, objects, ldf="l2data"):
        r = subprocess.run([str(self.bin / "seld"), *T.PROC, "-T", self.ldf[ldf], "-o", str(out), *map(str, objects),
                            *self.runtime], capture_output=True, text=True)
        if r.returncode:
            sys.exit("seld %s:\n%s%s" % (out, r.stderr, r.stdout))
        return out

    def run(self, dxe, *opts, timeout=3000):
        """selsim: (exit code, stdout, stderr)."""
        r = subprocess.run(["nice", str(self.bin / "selsim"), *opts, str(dxe)], capture_output=True, text=True,
                           timeout=timeout)
        return r.returncode, r.stdout, r.stderr

    def simd_and_calls(self, source, *flags, no=""):
        """The port's assembly: (PEYEN switches on, CALLs)."""
        s = self.cc(self.work / (pathlib.Path(source).stem + ".s"), source, *flags, no=no, asm=True)
        text = pathlib.Path(s).read_text()
        return text.count("BIT SET MODE1 0x200000"), len(re.findall(r"\bCALL\b", text))
