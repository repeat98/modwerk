"""Reproduce the two CPU packages and three private emulator inputs in a new directory."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
CPU = "2da16e16bd3435d63f4f38d48ec3f14d28a4ee3a"
BASE = "2f95a7839cd6281cbc4d6f902ca025b9cd01a353"
KIT = "3b31ef3c0e43c810e3acd0be6257e2484b20fc40"
HASHES = json.loads((HERE / "builds.json").read_text())


def verify(path, expected):
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    if digest != expected:
        raise ValueError(f"{path} has digest {digest}, expected {expected}")
    print(path.name, digest, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("out", type=Path, help="new directory outside the repository")
    parser.add_argument("--packages-only", action="store_true", help="skip all firmware inputs")
    args = parser.parse_args()
    out = args.out.resolve()
    if out.is_relative_to(ROOT):
        parser.error("keep outputs outside the repository")
    if not __debug__ or os.getenv("PYTHONOPTIMIZE"):
        parser.error("recipe verification requires Python assertions")
    kit = Path(os.environ["KIT"]).resolve()
    if subprocess.check_output(["git", "-C", kit, "rev-parse", "HEAD"], text=True).strip() != KIT:
        parser.error(f"use the tested elekloader revision {KIT}")
    os.environ["KIT"] = str(kit)
    if not args.packages_only:
        stock = Path(os.environ["STOCK"]).resolve()
        os.environ["STOCK"] = str(stock)
        verify(stock, "34695b606eb00e1b4dded5fd0c4b66f3a460522a632e47d7416dbd220599e1ad")
    for rev in (BASE, CPU):
        subprocess.run(["git", "-C", ROOT, "cat-file", "-e", rev + "^{commit}"], check=True)
    out.mkdir(mode=0o700, parents=True)
    src = out / "source"
    subprocess.run(["git", "clone", "--local", "--no-checkout", ROOT, src], check=True)

    def run(*cmd):
        subprocess.run(cmd, cwd=src, check=True)

    def package(name, digest):
        raw = out / (name + ".mwrm")
        run(sys.executable, "-B", "sdk/runtime/loader/build.py", "--octabam-machine",
            "synth", "--upstream", kit, "-o", raw)
        run(sys.executable, "-B", "-c", """
from pathlib import Path
import json, runpy, sys
p = Path(sys.argv[1])
packages = json.loads(Path("src/engine/assets/octatrack-module-packages.json").read_text())
meta = next(m for m in packages["packages"] if m["id"] == "synth")
encode = runpy.run_path("scripts/octatrack-module-packages.py")["resting_references"]
p.write_bytes(encode(p.read_bytes(), meta["restingReferences"]))
""", raw)
        verify(raw, digest)

    run("git", "switch", "--detach", CPU)
    run("npm", "ci", "--prefer-offline", "--no-audit", "--no-fund")
    package("idle", HASHES["packages"]["synth"])
    run("git", "switch", "--detach", BASE)
    run("node", "scripts/mirror-octatrack-modules.mjs")
    package("original", HASHES["release"])
    if args.packages_only:
        return

    run("node", "--input-type=module", "-e", """
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { buildBase } from './src/engine/elekloader/octatrack-base.ts'
import * as formats from './src/engine/elektron/firmware-formats.ts'
const stock = new Uint8Array(read(process.env.STOCK))
const [, device] = await formats.load(stock)
const assets = 'src/engine/assets/octatrack-base'
const release = await buildBase(stock, read(assets + '.elemod', 'utf8'), JSON.parse(read(assets + '-fills.json', 'utf8')))
for (const [name, bin] of [['stock', stock], ['released', release.bin]]) {
  write(process.argv[1] + '/' + name + '.raw', formats.mainImage(formats.parse(bin, device), device))
}
""", out)
    verify(out / "stock.raw", "164f31224bf61181e3f50e7dec40df9afcae5b16dbf6e4c0d0cc5e986af0a84e")
    verify(out / "released.raw", "4c881c7867136654aca24e6eee1490926f1afe99f7d1bb8e69d69e3043317ce8")

    # Apply only the startup correction to the base. The private voice is a separate package.
    loader = Path("sdk/machines/octatrack/elekloader")
    run("git", "restore", "--source=" + CPU, "--", loader / "machine_registry.c",
        loader / "test_machine_registry.c")
    (out / "control").mkdir()
    run(sys.executable, "-B", HERE / "relink.py", out / "control", "--dev")
    binding = json.loads((out / "control/binding.json").read_text())
    if binding["identity"] != HASHES["base"]:
        raise ValueError("unexpected development base identity")
    verify(out / "control/base/MAIN.raw", HASHES["image"]["mainSha256"])


if __name__ == "__main__":
    main()
