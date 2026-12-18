# SPDX-License-Identifier: MIT
"""Same DSP on host and ADSP-21569. Does not drive the unit."""
import argparse
import re
from pathlib import Path
import os
import subprocess
import sys

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "src"
sys.path.insert(0, str(HERE.parent))
import bank
sys.path.insert(0, str(bank.ROOT / 'sdk/tests'))
import test_effects as fx


def run(cmd, **kwargs):
    return subprocess.run(list(map(str, cmd)), check=True, stdout=subprocess.PIPE,
                          text=True, **kwargs).stdout


def compare(driver, first, last, blocks, fast_code):
    work = driver.work
    lib = bank.ROOT / "vendor/selache/libsel"
    flags = [f"-I{work}", f"-I{SRC}", f"-DSTART={first}", f"-DEND={last}", f"-DBLOCKS={blocks}"]
    sources = [HERE/"vectors.c", SRC/"fx_qverb.c"]
    run([fx.CC, *fx.HOST_FLAGS, *flags, *sources, "-o", work/"host"])
    host = run([work/"host"])
    objects = []
    for src in [*sources, fx.TESTS/"selsim_putchar.c"]:
        out = work/(src.stem+".doj")
        run([driver.bin/"selcc", *fx.PROC, f"-I{lib}/include", *flags, "-DSEL_CLK",
             "-c", src, "-o", out], env=dict(os.environ, SELCC_NO="simd_edges"))
        objects.append(out)
    exe = work/"vectors.dxe"
    layout = work/"l2.ldf"
    text = (lib/"link.ldf").read_text()
    if not fast_code:
        marker = "seg_l2_swco seg_l2_pmco"
        assert text.count(marker) == 1
        names = ("fx_qverb", "controls", "sample", "voice_copy", "fx_qverb_init")
        text = text.replace(marker, marker + "".join(f" seg_auto_swco.{name}.*" for name in names))
    text, count = re.subn(r"(block1_auto_data[^{}]*\{[^}]*\})\s*> mem_l1_block1", r"\1 > mem_l2", text)
    assert count == 1
    layout.write_text(text)
    run([driver.bin/"seld", *fx.PROC, "-T", layout, "-o", exe, *objects, *driver.runtime])
    sim = run([driver.bin/"selsim", "-max", "5000000000", exe], timeout=900)
    def parse(output):
        return [[int(value, 16) for value in line.split()] for line in output.splitlines() if line.strip()]
    wanted, got = parse(host), parse(sim)
    assert len(got) == len(wanted) == last-first, (host[:200], sim[:200])
    errors = 0
    for a, b in zip(wanted, got):
        i, digest, peak, warm, total = b
        errors += int(a[:2] != b[:2])
        print(f"PROG {bank.IDS[i]:02d} {digest:08x} host {a[1]:08x} peak {peak} warm {warm} mean {total/blocks:.1f}")
    print("Heaviest measured block indices", sorted([(b[2],bank.IDS[b[0]]) for b in got],reverse=True)[:5])
    print(f"{len(got)} programs, {errors} mismatches, peak {max(b[2] for b in got)} cycles/block")
    assert not errors


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--end", type=int, default=len(bank.IDS))
    ap.add_argument("--blocks", type=int, default=32)
    ap.add_argument("--fast-code", action="store_true", help="model L1 code with L2 data")
    args = ap.parse_args()
    assert 0 <= args.start < args.end <= len(bank.IDS) and args.blocks > 1
    driver = fx.HostAgainstSelsim()
    driver.setUpClass()
    try:
        bank.generate(driver.work / "qverb_bank.h")
        compare(driver, args.start, args.end, args.blocks, args.fast_code)
    finally:
        driver.tearDownClass()
