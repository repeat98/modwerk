"""Build the bench emulator outside Git and compare the three images made by build.py."""
import argparse
import bisect
import collections
import csv
import json
import os
from pathlib import Path
import statistics
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
REVISION = "0ac7db50cff6b17a2dfee2cba2ba001e13bfaec3"
N = 4800


def replace_once(text, before, after):
    if text.count(before) != 1:
        raise ValueError(f"review native adapter for {before}")
    return text.replace(before, after)


def build(native, out):
    # The driver came from an earlier Octabam commit than the vendor libraries.
    archive = out / "driver.tar"
    subprocess.run(["git", "-C", native, "archive", "-o", archive, REVISION,
                    "tools/emu/ot_emu"], check=True)
    subprocess.run(["tar", "-xf", archive, "-C", out], check=True)
    src = out / "tools/emu/ot_emu"
    code = (src / "rtos.cpp").read_text()
    old = "m_spinLo = m_machine.peek32(g_mainSpin - 4);\n\t\t\tm_spinHi = m_spinLo + 0x80;"
    new = """const auto entry = m_machine.peek32(g_mainSpin - 4);
            const auto range = modwerkIdleRange(entry, [this](uint32_t at) { return m_machine.read16(at); });
            m_spinLo = range.first;
            m_spinHi = range.second;"""
    code = replace_once(code, old, new)
    for pc in ("ipc", "pc"):
        before = f"const bool atSchedRte = {pc} == g_schedRte;"
        code = replace_once(code, before, f"bench_pc(m_machine,{pc}); " + before)
    (out / "rtos.cpp").write_text((HERE / "count.inc").read_text() + "\n" + code)
    vendor = native / "vendor"
    dsp = vendor / "dsp56300/source"
    includes = [ROOT / "scripts/octatrack-emulator", src, vendor, dsp, dsp / "asmjit/src"]
    flags = ["-std=gnu++17", "-O2", "-DNDEBUG", "-DASMJIT_STATIC", "-DDSP56300_DEBUGGER=0"]
    names = "main machine v4e periph card dsp usb rtos".split()
    sources = [(out if name == "rtos" else src) / (name + ".cpp") for name in names]
    libs = ["mc68k/lib68kEmu.a", "dsp56300/dsp56kEmu/libdsp56kEmu.a",
            "dsp56300/dsp56kBase/libdsp56kBase.a", "dsp56300/vtuneSdk/libvtuneSdk.a",
            "-ldl", "dsp56300/asmjit/libasmjit.a", "-lpthread", "-lrt"]
    subprocess.run(["c++", *flags, *["-I" + str(p) for p in includes], *sources,
                    "-flto=3", "-o", out / "ot_emu", *libs], cwd=native / "out/emu", check=True)


def run(out, name, image, expected):
    def read(suffix):
        with (out / (name + suffix)).open() as f:
            return [tuple(map(int, row)) for row in csv.reader(f)]
    log = out / (name + ".log")
    with log.open("w") as stream:
        subprocess.run([out / "ot_emu", "--image", image, "--mkii", "--max", "2000000000",
                        "--card", out / "empty.img", "--sequencer", "--frames", str(N), "--names-early"],
                       stdout=stream, stderr=subprocess.STDOUT, timeout=300, check=True,
                       env=dict(os.environ, HIST_OUT=str(out / (name + ".pc")), FRAME_OUT=str(out / (name + ".csv"))))
    text = log.read_text()
    gates = ["M6a gate passed", "LOAD PROJECT handled", "4800 since transport start", "run ended REACHED"]
    if "Double entry" in text or not all(gate in text for gate in gates):
        raise ValueError(f"check emulator gates in {log}")
    rows = read(".csv")
    pcs = dict(read(".pc"))
    end = int(text.split("Frame return at ")[1].split()[0], 16)
    counts = [row[1] for row in rows]
    if ([r[0] for r in rows] != list(range(1, N + 1)) or any(r[4] != 8 for r in rows)
            or pcs[0x4000aad0] != N or pcs[end] != N or sum(pcs.values()) != sum(counts)):
        raise ValueError(f"incomplete interrupt accounting in {name}")
    median, mean, peak = statistics.median(counts), statistics.mean(counts), max(counts)
    print(name, "median", median, "mean", round(mean, 6), "peak", peak, flush=True)
    if (median != expected["median"] or peak != expected["peak"] or
            abs(mean - expected["mean"]) > 0.01):
        raise ValueError(f"compare {log} to the reference fixture")
    return pcs


def attribute(stock, control, symbols):
    labels = {v: k for k, v in symbols.items() if isinstance(v, int) and 0x40a00000 <= v < 0x42000000
              and ":" not in k and not k.startswith(".")}
    addresses = sorted(labels)
    work = collections.Counter()
    for pc, hits in control.items():
        if 0x40a00000 <= pc < 0x42000000:
            pos = bisect.bisect_right(addresses, pc) - 1
            if pos < 0:
                raise ValueError("unmapped base code")
            work[labels[addresses[pos]]] += hits
    sites = [
        (0x4000d03e, 8, 24, 216, ["modwerk_site_4000d03e", "modwerk_stock_4000d03e_8"]),
        (0x4000d046, 6, 24, 96, ["mw_lfo_pmtr_pick", "modwerk_stock_4000d046_6"]),
        (0x4000d07a, 6, 24, 96, ["mw_lfo_pmtr_store"]),
        (0x4000d514, 8, 8, 72, ["modwerk_site_4000d514", "modwerk_stock_4000d514_8"]),
    ]
    for pc, size, visits, target, handlers in sites:
        change = sum(control.get(i, 0) - stock.get(i, 0) for i in range(pc, pc + size))
        net = (change + sum(work[key] for key in handlers)) / N
        print(hex(pc), "net instructions per frame", net)
        if stock[pc] != visits * N or control[pc] != visits * N or net != target:
            raise ValueError("dispatch path changed")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("images", type=Path, help="directory populated by build.py")
    parser.add_argument("out", type=Path, help="new directory outside the repository")
    args = parser.parse_args()
    images, out = args.images.resolve(), args.out.resolve()
    if out.is_relative_to(ROOT):
        parser.error("keep outputs outside the repository")
    out.mkdir(mode=0o700, parents=True)
    native = Path(os.environ["OCTABAM"]).resolve()
    sys.path.insert(0, str(native / "tools/emu"))
    import emu_card
    (out / "blank").mkdir()
    (out / "empty.img").write_bytes(emu_card.build_image(str(out / "blank")))
    build(native, out)
    expected = json.loads((HERE / "emulator.json").read_text())
    paths = {"stock": "stock.raw", "released": "released.raw", "control": "control/base/MAIN.raw"}
    hist = {name: run(out, name, images / path, expected[name]) for name, path in paths.items()}
    attribute(hist["stock"], hist["control"], json.loads((images / "control/base/symbols.json").read_text()))


if __name__ == "__main__":
    main()
