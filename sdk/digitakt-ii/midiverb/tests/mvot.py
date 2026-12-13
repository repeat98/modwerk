# SPDX-License-Identifier: MIT
# Copyright (c) 2026 repeat98
"""Load a private, content-checked bank. Only comparative tests import the reference model."""
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import re
import sys

DEFAULT = Path.home() / ".cache/modwerk-local/dt2/midiverb-bank.json"
BANK = Path(os.environ.get("MODWERK_MIDIVERB_BANK", DEFAULT)).expanduser()
DIGEST = "273723d395a603e2bf37b35aaab6bd6b8c5a6f416782db74dceb2c0605f5b406"


def checked(data):
    if hashlib.sha256(data).hexdigest() != DIGEST:
        raise ValueError("Unexpected Midiverb bank. Review its provenance and repeat the reference and timing tests.")
    return data


def prepare(source):
    """Import data once from an authorised export. No scripts from the source run."""
    table = json.loads((source / "programs.json").read_text(encoding="utf-8"))
    header = (source / "stream.h").read_text(encoding="utf-8")
    match = re.search(r"mv_value\[3\]\[MV_VALUES\] = \{(.*?)\n\};", header, re.S)
    if not match:
        raise ValueError("Missing Midiverb bank selector map")
    table["values"] = [[int(v) for v in re.findall(r"\d+", row)]
                       for row in re.findall(r"\{([^{}]*)\}", match.group(1))]
    data = checked(json.dumps(table, sort_keys=True, separators=(",", ":")).encode("ascii"))
    BANK.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    try:
        with open(BANK, "xb", opener=lambda path, flags: os.open(path, flags, 0o600)) as out:
            out.write(data)
    except FileExistsError:
        checked(BANK.read_bytes())
    print(f"Verified 225 programs in {BANK}")


def load_verify():
    reference = Path(__file__).resolve().parents[3] / "octatrack/modules/midiverb/verify.py"
    spec = importlib.util.spec_from_file_location("mv_verify", reference)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def value_map():
    return len(TABLE["values"][0]), TABLE["values"]


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: mvot.py DIRECTORY_WITH_PROGRAMS_JSON_AND_STREAM_H")
    prepare(Path(sys.argv[1]))
else:
    if not BANK.is_file():
        sys.exit("Midiverb needs a local bank. See sdk/digitakt-ii/midiverb/README.md for the one-time import.")
    TABLE = json.loads(checked(BANK.read_bytes()))
    RING = TABLE["size"]
    PROGRAMS = TABLE["programs"]
