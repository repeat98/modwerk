# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""Build a private QVerb bank from the authorized OT research exports, never from a ROM."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import tempfile

import native

ROOT = next(p for p in Path(__file__).resolve().parents if (p / "sdk/tests/test_effects.py").exists())
PIN = "6e604a631de3305afdfff47b3212c2b25a437f2b"
BANK = Path(os.environ.get("MODWERK_QVERB_BANK", Path.home() / ".cache/modwerk-local/quadraverb/engine"))
FILES = {
    "programs.json": "47fda4e2e8efc0a571cda3c6b7da0c318b9eb781e613a9b11d8e080bfc701015",
    "knobs.json": "1a37707229efbd3bb258a75b6a613d8b19a1c1e5768bafeb8a03c44aab9ce4f4",
    "lfo-all/lfo.json": "e5cecb1c0745297b0a7ff2bfdeb13aa47560351039317a1422dbb982336db11c",
}
# The OT excluded 51 and 60 for code size. Both fit the fixed instruction format.
SKIP = {3, 23, 24, 25, 26, 27, 28, 29, 31, 32, 73, 86, 87, 88}
IDS = [p for p in range(90) if p not in SKIP]


def reference(name):
    """Only import MIT model code from the pinned draft. No generated OT files."""
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / (name + ".py")
        path.write_bytes(subprocess.check_output(
            ["git", "show", f"{PIN}:sdk/drafts/quadraverb/engine/{name}.py"], cwd=ROOT))
        spec = importlib.util.spec_from_file_location(name, path)
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


def load(folder=BANK):
    for name, digest in FILES.items():
        path = folder / name
        if not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Missing or unrecognized local {name}. See the QVerb README.")
    labels = [f"{i:02}" for i in IDS]
    source = Path(__file__).resolve().parent
    descriptor = json.loads((source / "effect.json").read_bytes())
    module = json.loads((source / "controller/modwerk.module.json").read_bytes())
    if labels != descriptor["main"][0]["words"] or labels != module["controls"][0]["labels"]:
        raise ValueError("The controller selector and sound bank must use the same program order")
    rows = {r["p"]: r for r in json.loads((folder / "programs.json").read_bytes())}
    lfos = json.loads((folder / "lfo-all/lfo.json").read_bytes())
    moving = {r["p"]: r for r in lfos["programs"]}
    qvc, qvk = reference("qvc"), reference("qvk")
    knobs, tables = qvk.load(folder / "knobs.json")
    programs = []
    for p in IDS:
        row = None if rows[p]["static"] else moving[p]
        steps = (row or rows[p])["steps"]
        assert len(steps) == 96 and knobs[p].program_at(steps) == steps
        assert steps[94]["op"] & 8 and not (steps[0]["op"] | steps[95]["op"]) & 8
        programs.append((p, steps, row, knobs[p]))
    return qvc, qvk, programs, tables, lfos["fade"]


def array(values):
    return "{" + ",".join(map(str, values)) + "}"


def record(qvc, steps, row, knobs):
    # Four group indices (LEN L/R, TIME L/R) use one contiguous edit list.
    edits, groups = [], []
    for pair in (knobs.len_, knobs.time_):
        assert len(pair) <= 2
        for indices, centre, low, high, _ in pair:
            groups.append(array([centre, low, high, len(edits), len(indices)]))
            # Step 95 starts the circular traversal and must stay fixed.
            assert all(0 <= i < 95 for i in indices)
            edits.extend(indices)
        groups.extend(["{0}"] * (2 - len(pair)))
    assert len(edits) <= 10
    kind = row["kind"] if row else None
    motion = [0] * 20
    if row:
        par, st = row["params"], row["state"]
        motion[:3] = [{"sweep": 1, "pitch": 2, "leslie": 3}[kind], *qvc.tick_timing(row)[:2]]
        assert motion[1] > 0  # Every batch must advance by at least one sample.
        if kind == "sweep":
            sw = knobs.sweep
            assert knobs.sweep_values(64, 64)[2:] == (par["rate"], par["depth"], par["centre"])
            motion[3:12] = [st["P"], st["D"], st["H"], sw["s"], sw["d"], sw["B"],
                             sw["c0"] if sw["centreOf"] == "depth" else -1,
                             sw["centre"], int(par["parabolic"])]
            for j, pair in enumerate(par["pairs"]):
                lo, hi = pair["steps"]
                assert 0 <= lo < 95 and 0 <= hi < 95
                # If direction is negative, "lower" reverses the order of the taps.
                start = 12 + j * 4
                motion[start:start + 4] = [lo, hi, pair["offset"], pair["sign"] *
                                           (1 if pair["near"] == "first" else 2)]
        elif kind == "pitch":
            assert par["window"] == 6144
            motion[3:5] = [st["P"], par["rate"] & 65535]
        else:
            motion[3] = par["am"]
            for j, rotor in enumerate([st["r1"], st["r2"]]):
                start = 4 + 6*j
                motion[start:start+6] = [rotor[k] for k in ("P", "D", "H", "B", "rate", "depth")]
    assert len(motion) == 20
    packed = [str(x["a"] | x["c"] << 16 | x["op"] << 27) + "u" for x in steps]
    return array([array(packed), array(groups), array(edits or [0]),
                  int(knobs.len_kind == "decay"), array(motion)])


def generate(path):
    if path.resolve().is_relative_to(ROOT):
        raise ValueError("Keep the private bank out of the checkout")
    qvc, qvk, programs, tables, fade = load()
    assert len(programs) == 76
    text = ["/* Private program data. Excluded from the source licence. */"]
    for name, values in zip(("rate", "height", "scale", "fade", "decay"),
                            (*tables, fade, [qvk.decay_c(v) for v in range(100)])):
        text.append(f"static const int qv_{name}[] = {array(values)};")
    text.append("static const struct program bank[] = {")
    for _, steps, row, knobs in programs:
        text.append(record(qvc, steps, row, knobs) + ",")
    text.append("};")
    native_path = path.with_name("qverb_native.inc")
    assembly, routes = native.compile_bank(programs)
    text.append(f"static const unsigned qv_route[] = {array(routes)};")
    native_path.write_text(assembly + "\n")
    path.write_text("\n".join(text) + "\n")

if __name__ == "__main__":
    import sys
    generate(Path(sys.argv[1]))
