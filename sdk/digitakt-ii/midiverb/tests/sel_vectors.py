#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""selsim against the host build, line for line, and the cost of every call: tests/sim_vectors.c built as the
repository builds an effect (selache.py: the pinned selcc, -proc ADSP-21569, SELCC_NO=simd_edges, libsel's runtime,
the constant tables in L2) and run under selsim with EMUCLK around every call (-DSEL_CLK); the same file built with gcc
prints the lines tests/host_test.py checks against the model. Every hash must be equal.

The sets are split by program over JOBS selsim processes. The USB engine code,
shared compilation scratch and tables are in L2. Each instance has L1 state including
its own delay. Check that the generated effect never turns on SIMD or calls libsel.

--wide: the ring in 32-bit cells (FX_MIDIVERB_WIDE_RING).

usage: sel_vectors.py [--quick] [--blocks N] [--sets 0,1,2,3] [--jobs N] [--l1] [--wide] [--json OUT]"""
import argparse
import concurrent.futures as cf
import json
import pathlib
import re
import subprocess
import sys

from gen_tables import generate
from selache import PUTCHAR, Tools

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "src"
KILL = "-DFX_MIDIVERB_TEST_KILL_SLOT=14"
HOST_FLAGS = ["-std=c11", "-O2", "-ffp-contract=off", "-fno-strict-aliasing", "-w"]


def host_lines(work, defs, tag):
    exe = work / ("host-" + tag)
    subprocess.run(["gcc", *HOST_FLAGS, "-I" + str(work), "-I" + str(SRC), "-I" + str(HERE), *defs, "-o", str(exe), str(HERE / "sim_vectors.c"),
                    str(SRC / "fx_midiverb.c")], check=True)
    r = subprocess.run([str(exe)], capture_output=True, text=True, check=True)
    return [line.split()[:3] for line in r.stdout.splitlines()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--quick", action="store_true")
    ap.add_argument("--blocks", type=int, help="override sets 0 and 1 length")
    ap.add_argument("--sets", default="0,1,2,3")
    ap.add_argument("--program", type=int, help="run one zero-based program in sets 0 and 1")
    ap.add_argument("--limit", type=int, help="reject observed calls above this cycle count")
    ap.add_argument("--jobs", type=int, default=6)
    ap.add_argument("--l1", action="store_true")
    ap.add_argument("--wide", action="store_true")
    ap.add_argument("--json", default="")
    a = ap.parse_args()
    P = 225
    sets = [int(s) for s in a.sets.split(",")]
    if a.jobs < 1 or not set(sets) <= {0, 1, 2, 3}:
        ap.error("use positive --jobs and choose sets from 0,1,2,3")
    if a.program is not None and (not 0 <= a.program < P or not set(sets) <= {0, 1}):
        ap.error("--program requires 0..224 and --sets 0,1 or a single one of those sets")
    wide = ["-DFX_MIDIVERB_WIDE_RING"] if a.wide else []
    blocks, switches = (256, 60) if a.quick else (1024, 240)
    if a.blocks is not None:
        if a.blocks < 32:
            ap.error("need at least one active block after clearing")
        blocks = a.blocks
    t = Tools()
    ok, report = True, {"placement": ("l1" if a.l1 else "l2") + ("-wide" if a.wide else ""), "blocks": blocks, "sets": {}}
    try:
        w = t.work
        generate(w / "fx_midiverb_tables.h")
        src = SRC / "fx_midiverb.c"
        if a.l1:
            src = w / "fx_midiverb_l1.c"
            src.write_text((SRC / "fx_midiverb.c").read_text().replace("seg_l2_swco", "seg_l1_block0_swco"))
        inc = ["-I" + str(w), "-I" + str(SRC), "-I" + str(HERE)]
        peyen, calls = t.simd_and_calls(src, *inc, *wide)
        asm = (w / (src.stem + ".s")).read_text()
        print("fx_midiverb.c (%s): SIMD regions %d, CALLs %d, RECIP/DIV %d" % (report["placement"], peyen, calls,
              len(re.findall(r"\bRECIPS\b|\bDIV\b", asm))), flush=True)
        ok &= peyen == 0 and calls == 0
        report.update(simd=peyen, calls=calls)
        putchar = t.cc(w / "putchar.doj", PUTCHAR)

        def one(job):
            set_, g0, g1, extra = job
            extra = [*extra, *wide]
            defs = ["-DSET=%d" % set_, "-DG0=%d" % g0, "-DG1=%d" % g1, "-DBLOCKS=%d" % blocks, *extra]
            tag = "s%d-%d-%d%s" % (set_, g0, g1, "w" if wide else "")
            fx = t.cc(w / ("fx-%s.doj" % tag), src, *inc, *extra)
            v = t.cc(w / ("v-%s.doj" % tag), HERE / "sim_vectors.c", *inc, *defs, "-DSEL_CLK")
            dxe = t.link(w / ("v-%s.dxe" % tag), [v, putchar, fx])
            code, out, err = t.run(dxe, "-max", "400000000000", timeout=36000)
            if code:
                return job, None, "selsim exit %d: %s" % (code, err[-600:])
            return job, [line.split() for line in out.splitlines() if line.strip()], None

        jobs = []
        for s in sets:
            if a.program is not None:
                jobs.append((s, a.program, a.program + 1, []))
            elif s in (0, 1):
                step = (P + 2 * a.jobs - 1) // (2 * a.jobs)
                jobs += [(s, g, min(P, g + step), []) for g in range(0, P, step)]
            elif s == 2:
                jobs.append((2, 0, switches, [KILL]))
            else:
                jobs.append((3, 0, P, []))
        results = {}
        with cf.ThreadPoolExecutor(a.jobs) as ex:
            for job, lines, err in ex.map(one, jobs):
                if err:
                    print("[FAIL] set %d %d..%d: %s" % (job[0], job[1], job[2], err), flush=True)
                    ok = False
                    continue
                results.setdefault(job[0], []).extend(lines)
        for s in sets:
            got = results.get(s, [])
            extra = ([KILL] if s == 2 else []) + wide
            defs = ["-DSET=%d" % s, "-DBLOCKS=%d" % blocks] + (["-DG1=%d" % switches] if s == 2 else []) + extra
            if a.program is not None:
                defs.extend(["-DG0=%d" % a.program, "-DG1=%d" % (a.program + 1)])
            want = host_lines(w, defs, "set%d%s" % (s, "w" if wide else ""))
            bad = [(g[:3], h) for g, h in zip(got, want) if g[:3] != h] + ([("count", len(got), len(want))] if len(got) != len(want) else [])
            ok &= not bad
            rows = [(int(x[3]), int(x[4]), x[0], int(x[1])) for x in got]
            entry = {"lines": len(got), "bitexact": not bad}
            if s in (0, 1, 2) and rows:
                worst = max(rows)
                calls_total = (switches * 60) if s == 2 else blocks * len(rows)
                mean = sum(r[1] for r in rows) / calls_total
                entry.update(worst=worst[0], worst_at=worst[3], mean=round(mean, 1),
                             per_program=[[r[3], r[0], round(r[1] / blocks, 1)] for r in rows] if s != 2 else None)
            report["sets"][s] = entry
            msg = ("selsim == host: %d lines bit-exact" % len(got)) if not bad else ("DIFFER: %s" % bad[:4])
            if "worst" in entry:
                msg += "; dearest call %d cycles (%s %d), mean %.1f" % (entry["worst"], "switch" if s == 2 else "program", entry["worst_at"], entry["mean"])
            over_limit = a.limit is not None and entry.get("worst", 0) > a.limit
            if over_limit:
                ok = False
                msg += ", exceeds %d cycles" % a.limit
            print(("[FAIL] " if bad or over_limit else "[PASS] ") + "set %d (%s): %s" % (s, report["placement"], msg), flush=True)
    finally:
        t.close()
    if a.json:
        pathlib.Path(a.json).write_text(json.dumps(report, indent=1) + "\n")
    print("sel_vectors: %s" % ("PASS" if ok else "FAIL"))
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
