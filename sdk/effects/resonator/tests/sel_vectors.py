#!/usr/bin/env python3
"""selsim against the host build, word for word: src/fx_resonator.c built as the repository builds it (selache.py:
the pinned selcc, -proc ADSP-21569, SELCC_NO=simd_edges, libsel's runtime, the tables in L2) runs gen_vectors.py's
vectors under selsim; cmp_sim.py compares every output word with the host gcc build's (tests/build_host.sh first).
Also checks that the code has no SIMD region and no CALL.
usage: sel_vectors.py SET   (0, 1: the cases; 2: NaN and Inf input)"""
import os
import pathlib
import subprocess
import sys

from selache import PUTCHAR, Tools

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "src"


def main():
    which = sys.argv[1] if len(sys.argv) > 1 else "0"
    build = pathlib.Path(os.environ.get("RZ_BUILD") or HERE.parent / "build")
    v = build / ("vectors" + which)
    v.mkdir(parents=True, exist_ok=True)
    r = subprocess.run(["nice", sys.executable, "-B", str(HERE / "gen_vectors.py"), str(v), which], cwd=HERE)
    if r.returncode:
        sys.exit("gen_vectors.py failed")
    t = Tools()
    try:
        inc = ["-I" + str(SRC), "-I" + str(v)]
        peyen, calls = t.simd_and_calls(SRC / "fx_resonator.c", *inc)
        print("fx_resonator.c: SIMD regions (BIT SET MODE1 PEYEN) %d, CALLs %d" % (peyen, calls), flush=True)
        objs = [t.cc(t.work / "v.doj", HERE / "sim_vectors.c", *inc), t.cc(t.work / "putchar.doj", PUTCHAR),
                t.cc(t.work / "fx.doj", SRC / "fx_resonator.c", *inc)]
        dxe = t.link(t.work / "v.dxe", objs)
        code, out, err = t.run(dxe, "-max", "40000000000", "-stats")
        (v / "sim_out.txt").write_text(out)
        print("selsim exit %d" % code)
        print("\n".join(err.strip().splitlines()[-2:]), flush=True)
    finally:
        t.close()
    r = subprocess.run([sys.executable, "-B", str(HERE / "cmp_sim.py"), str(v / "host_out.json"), str(v / "sim_out.txt")])
    sys.exit(1 if code or r.returncode or peyen or calls else 0)


if __name__ == "__main__":
    main()
