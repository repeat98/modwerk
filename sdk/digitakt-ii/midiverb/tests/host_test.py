#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""fx_midiverb.c built for the host (gcc, the repository's host flags) against the model, bit for bit: every line
tests/sim_vectors.c prints must equal the line tests/ref.py computes with tests/mv48.py, which runs the Octatrack
module's own verify.py (run, half, mixed, lfo_update). Hashes are FNV-1a over every output float's bits.

  set 0  every program (225), LEVL 127, MIX 127, BLOCKS calls (1,024: the ring wraps once)
  set 1  every program, LEVL and MIX moving every call with fraction bits, MIX through 0
  set 2  program switches across the banks with fades, tail kills and MIX changes (SWITCHES switches of 60 calls)
  set 3  the packed table: every program unpacked equals the module's words (handlers decoded)
Also the same sources under ASan and UBSan (sets 2 and 3, set 0 at 600 calls, set 1 at 300 calls a program).

usage: host_test.py [--quick] [--wide] [--jobs N]   (quick: 256 calls a program, 60 switches; wide: the ring in
32-bit cells, FX_MIDIVERB_WIDE_RING)"""
import argparse
import multiprocessing as mp
import pathlib
import subprocess
import sys
import tempfile

from gen_tables import generate

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "src"
BUILD = None
HOST_FLAGS = ["-std=c11", "-O2", "-ffp-contract=off", "-fno-strict-aliasing", "-Wall", "-Wextra", "-Wno-unknown-pragmas"]
SAN = ["-g", "-O1", "-fsanitize=address,undefined", "-fno-sanitize-recover=all"]


EXTRA = []


def build(name, defs, san=False, driver="sim_vectors.c"):
    exe = BUILD / (name + ("-wide" if EXTRA else ""))
    cmd = ["gcc", *HOST_FLAGS, *(SAN if san else []), "-I" + str(BUILD), "-I" + str(SRC), "-I" + str(HERE), *EXTRA, *defs, "-o", str(exe),
           str(HERE / driver), str(SRC / "fx_midiverb.c")]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        sys.exit("gcc %s:\n%s" % (name, r.stderr))
    return exe


def run(exe):
    r = subprocess.run([str(exe)], capture_output=True, text=True, timeout=7200)
    if r.returncode:
        sys.exit("%s: exit %d\n%s" % (exe.name, r.returncode, r.stderr[-2000:]))
    return [tuple(line.split()[:3]) for line in r.stdout.splitlines() if line.strip()]


def _ref(job):
    import ref
    kind, arg, blocks = job
    if kind == "prog":
        w, g, h = ref.case_prog(arg, blocks)
    elif kind == "move":
        w, g, h = ref.case_prog(arg, blocks, moving=True)
    elif kind == "switch":
        w, g, h = ref.case_switch(arg)
    else:
        w, g, h = ref.case_table(arg)
    return (w, str(g), "%08x" % h)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--wide", action="store_true")
    ap.add_argument("--jobs", type=int, default=6)
    a = ap.parse_args()
    if a.wide:
        EXTRA.append("-DFX_MIDIVERB_WIDE_RING")
        print("the ring in 32-bit cells (FX_MIDIVERB_WIDE_RING)", flush=True)
    generate(BUILD / "fx_midiverb_tables.h")
    blocks, switches = (256, 60) if a.quick else (1024, 240)
    from mvot import PROGRAMS
    P = len(PROGRAMS)
    kill = ["-DFX_MIDIVERB_TEST_KILL_SLOT=14"]
    plan = [
        ("set 0, every program, LEVL 127, MIX 127, %d calls" % blocks, ["-DSET=0", "-DBLOCKS=%d" % blocks],
         [("prog", g, blocks) for g in range(P)]),
        ("set 1, every program, LEVL and MIX moving with fractions, %d calls" % blocks, ["-DSET=1", "-DBLOCKS=%d" % blocks],
         [("move", g, blocks) for g in range(P)]),
        ("set 2, %d program switches with fades, tail kills and MIX changes" % switches, ["-DSET=2", "-DG1=%d" % switches, *kill],
         [("switch", switches, 0)]),
        ("set 3, the packed table against the module's words", ["-DSET=3"], [("table", g, 0) for g in range(P)]),
    ]
    ok = True
    with mp.Pool(a.jobs) as pool:
        for k, (title, defs, jobs) in enumerate(plan):
            got = run(build("vectors%d" % k, defs))
            want = pool.map(_ref, jobs, chunksize=1)
            bad = [(g, w) for g, w in zip(got, want) if g != w] + ([("count", len(got), len(want))] if len(got) != len(want) else [])
            ok &= not bad
            print(("[PASS] " if not bad else "[FAIL] ") + title + ": " +
                  ("%d of %d lines bit-exact with the model" % (len(want), len(want)) if not bad else "; ".join(map(str, bad[:6]))),
                  flush=True)
    # Exercise all programs and switches under both sanitizers.
    san = [("set 3 (ASan/UBSan)", ["-DSET=3"], None),
           ("set 2 (ASan/UBSan)", ["-DSET=2", "-DG1=%d" % switches, *kill], None),
           ("set 0 (ASan/UBSan)", ["-DSET=0", "-DBLOCKS=%d" % min(blocks, 600)], None),
           ("set 1 (ASan/UBSan)", ["-DSET=1", "-DBLOCKS=%d" % min(blocks, 300)], None)]
    clean, lines = 0, 0
    for k, (title, defs, _) in enumerate(san):
        exe = build("san%d" % k, defs, san=True)
        r = subprocess.run([str(exe)], capture_output=True, text=True, timeout=7200)
        if r.returncode or r.stderr.strip():
            ok = False
            print("[FAIL] %s: exit %d\n%s" % (title, r.returncode, r.stderr[-1500:]), flush=True)
        else:
            clean += 1
            lines += len(r.stdout.splitlines())
    print(("[PASS]" if clean == len(san) else "[FAIL]") + " ASan and UBSan: %d of %d builds clean (%d lines)" % (clean, len(san), lines), flush=True)
    run(build("instances", kill, san=True, driver="instances.c"))
    print("[PASS] two dirty instances agree when rendered separately or interleaved (ASan/UBSan)")
    print("host_test: %s" % ("ALL PASS" if ok else "FAIL"))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="dt2-midiverb-") as directory:
        BUILD = pathlib.Path(directory)
        main()
