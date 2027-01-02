"""Build the USB package with the base stream feature declared, outside the checkout."""
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(root / "sdk/runtime/loader"))
import abi9

out = Path(sys.argv[1]).expanduser().resolve()
if out.is_relative_to(root):
    sys.exit("Choose a private output file outside the repository.")
with tempfile.TemporaryDirectory() as work:
    raw = Path(work) / "duck.mwrm"
    subprocess.run(["node", "scripts/module-dev.mjs", "duck", "--build-only",
                    "--slots", "both", "--cycles", "120", "--cycles-kind", "modeled",
                    "--state", "13", "--out", str(raw)], cwd=root, check=True)
    out.write_bytes(abi9.upgrade(raw.read_bytes(), abi9.base_features(["programs", "keybus"])))
print(f"DUCK: {out} ({out.stat().st_size} bytes, ABI 9)")
