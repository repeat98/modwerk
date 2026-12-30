#!/usr/bin/env python3
"""Cycles a call of fx_resonator (and fx_resonator_init) under selsim, by difference: selsim -profile's total of
sim_bench.c with 200 calls less the same program without them, over 200. Built with the repository's pinned tools
and flags (selache.py) and linked with the constant tables in L2, as the base links them (`l2data`).

Two code placements: l2 (the source as written, #pragma section("seg_l2_swco"); selsim runs L2 code with the
instruction cache off, about 2x a warm unit) and l1 (seg_l1_block0_swco: a bound for code in the cache).

usage: bench.py [--no SWITCH[,SWITCH]] [--cfgs 0,1,...] [--ldf l2data|link] [--src FILE]
  --no pair_passes gives the cost with SIMD pairing switched off (the shipped source has none to switch off)."""
import argparse
import pathlib
import re

from selache import Tools

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "src"
NAMES = {0: "defaults (STRNG, 3 voices), steady", 1: "dearest, 4 voices, steady", 2: "dearest, 1 voice, steady",
         3: "dearest, 4 voices, a retune every call", 4: "dearest, 1 voice, a retune every call",
         5: "note path + SCAL, BELL, 4 voices, a retune every call", 6: "defaults, silence (idle)"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--no", default="")
    ap.add_argument("--cfgs", default="0,1,2,3,4,5,6")
    ap.add_argument("--ldf", default="l2data")
    ap.add_argument("--src", default=str(SRC / "fx_resonator.c"))
    a = ap.parse_args()
    t = Tools()
    try:
        w = t.work
        src = pathlib.Path(a.src)
        inc = ["-I" + str(SRC), "-I" + str(src.parent)]
        peyen, calls = t.simd_and_calls(src, *inc, no=a.no)
        print("SELCC_NO=simd_edges%s, link %s; PEYEN switches in the code: %d; CALLs: %d"
              % ("," + a.no if a.no else "", a.ldf, peyen, calls), flush=True)
        variants = {"l2": src, "l1": w / "fx_l1.c"}
        variants["l1"].write_text(src.read_text().replace("seg_l2_swco", "seg_l1_block0_swco"))
        for pl, s in variants.items():
            fx = t.cc(w / ("fx_%s.doj" % pl), s, *inc, no=a.no)

            def cycles(tag, *defs):
                o = t.cc(w / (tag + ".doj"), HERE / "sim_bench.c", *inc, *defs, no=a.no)
                dxe = t.link(w / (tag + ".dxe"), [o, fx], a.ldf)
                code, _, err = t.run(dxe, "-max", "4000000000", "-profile")
                m = re.search(r"profile, (\d+) cycles", err)
                if code or not m:
                    raise SystemExit("selsim %s: exit %d\n%s" % (tag, code, err[-800:]))
                return int(m.group(1))

            for c in map(int, a.cfgs.split(",")):
                base = cycles("%s-c%d-base" % (pl, c), "-DCFG=%d" % c)
                with_fx = cycles("%s-c%d-fx" % (pl, c), "-DCFG=%d" % c, "-DDO_FX=1")
                print("%-4s %-72s %9.1f" % (pl, "fx_resonator: " + NAMES[c], (with_fx - base) / 200), flush=True)
            base = cycles(pl + "-i-base", "-DCFG=0")
            with_init = cycles(pl + "-i-init", "-DCFG=0", "-DDO_INIT=1")
            print("%-4s %-72s %9.1f" % (pl, "fx_resonator_init", (with_init - base) / 200), flush=True)
    finally:
        t.close()


if __name__ == "__main__":
    main()
