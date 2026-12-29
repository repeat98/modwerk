#!/usr/bin/env python3
"""The review's vectors (review_vectors.c): built three ways, the host (gcc -O2, as sdk/tests/test_effects.py builds
it), the host with AddressSanitizer and UBSan, and the repository's selcc build under selsim (selache.py). All three
must print the same lines, and every line must say what it claims:
  sweep slot k       every slot swept fast (a ramp, the extremes toggling each block, fractions): no NaN, Inf or
                     subnormal out, the state clean (x = bad state words)
  full ...           DC +-1, full-scale square, +-4 over-range: clean, and at dearest (MIX 127) the wet within 2/3
  tail ...           silence after it: exact zeros within 40,000 blocks (x = the blocks until the last nonzero)
  reinit             init mid-run, and init over a state full of NaN, give exactly a fresh start (x = words apart)
  instances19        19 instances interleaved as the dispatcher runs them, against solo runs (x = words apart)
  send ...           MIX 127: GAIN 0 gives exact zeros; the initials stay clean
  nan-inf            NaN, +-inf, inf + -inf, 3e38 in: finite in gives finite out, the state stays clean (x = 0)
  wild-params        param words out of range (-1, 0x80000000, 0x7fffffff, 128 << 8, ...): finite, clean
usage: sel_review.py [--no-asan] [--no-selsim]"""
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
SRC = HERE.parent / "src"
HOST_FLAGS = ["-std=c11", "-O2", "-ffp-contract=off", "-fno-strict-aliasing", "-w"]
TWO_THIRDS = 0x3F2AAAAB


def host(work, sanitize):
    cc = shutil.which("cc") or shutil.which("gcc")
    exe = work / ("host_asan" if sanitize else "host")
    flags = HOST_FLAGS + (["-g", "-fsanitize=address,undefined", "-fno-sanitize-recover=all"] if sanitize else [])
    subprocess.run([cc, *flags, "-I" + str(SRC), "-o", str(exe), str(HERE / "review_vectors.c"),
                    str(SRC / "fx_resonator.c"), "-lm"], check=True)
    r = subprocess.run(["nice", str(exe)], capture_output=True, text=True, timeout=1800)
    if r.returncode:
        sys.exit("%s: exit %d\n%s" % (exe.name, r.returncode, r.stderr[-2000:]))
    return r.stdout


def selsim():
    from selache import PUTCHAR, Tools
    t = Tools()
    try:
        inc = ["-I" + str(SRC)]
        objs = [t.cc(t.work / "rv.doj", HERE / "review_vectors.c", *inc), t.cc(t.work / "putchar.doj", PUTCHAR),
                t.cc(t.work / "fx.doj", SRC / "fx_resonator.c", *inc)]
        dxe = t.link(t.work / "rv.dxe", objs)
        code, out, err = t.run(dxe, "-max", "40000000000", "-stats", timeout=3600)
        if code:
            sys.exit("selsim exit %d\n%s" % (code, err[-2000:]))
        print(" / ".join(err.strip().splitlines()[-2:]))
        return out
    finally:
        t.close()


def claims(text):
    """Every line's claim; returns the failures."""
    bad = []
    lines = text.splitlines()
    if not lines or lines[-1] != "done":
        bad.append("the run did not reach done")
    for ln in lines[:-1]:
        kv = {k: int(v, 16) for k, v in re.findall(r"(\w+)=([0-9a-f]{8})", ln)}
        name = ln.split(" hash=")[0].split(" nonzero=")[0].split(" n=")[0]
        ok = True
        if "hash" in kv:
            ok &= kv["subn"] == 0
            ok &= kv["nonfinite"] == 0 or name == "nan-inf"
        if name.startswith("tail"):
            ok &= kv["tail"] == 0 and 0 < kv["x"] < 40000
        elif name.startswith(("sweep", "full", "reinit", "send initials", "nan-inf", "wild")) or name == "instances19":
            ok &= kv.get("x", 0) == 0
        if name == "full dearest":
            ok &= kv["max"] <= TWO_THIRDS
        if name == "instances19 silent-instances":
            ok &= kv["n"] == 0
        if name == "send gain0":
            ok &= kv["nonzero"] == 0
        if not ok:
            bad.append(ln)
    return bad


def main():
    args = set(sys.argv[1:])
    work = pathlib.Path(tempfile.mkdtemp(prefix="rz-review-"))
    fail = False
    try:
        plain = host(work, False)
        print(plain, end="")
        bad = claims(plain)
        print("claims: %s" % ("all hold" if not bad else "FAILING %s" % bad))
        fail |= bool(bad)
        for ln in plain.splitlines():
            if ln.startswith("tail"):
                n = int(re.search(r" x=([0-9a-f]{8})", ln).group(1), 16)
                print("%s: last nonzero output %d blocks (%.1f s) after the input stopped" % (ln.split(" hash=")[0], n, n * 32 / 48000))
        if "--no-asan" not in args:
            same = host(work, True) == plain
            print("host -fsanitize=address,undefined == host: %s" % ("IDENTICAL" if same else "DIFFERENT"))
            fail |= not same
        if "--no-selsim" not in args:
            same = selsim() == plain
            print("selsim == host: %s" % ("IDENTICAL" if same else "DIFFERENT"))
            fail |= not same
    finally:
        shutil.rmtree(work, ignore_errors=True)
    print("review vectors: %s" % ("FAIL" if fail else "PASS"))
    sys.exit(1 if fail else 0)


if __name__ == "__main__":
    main()
