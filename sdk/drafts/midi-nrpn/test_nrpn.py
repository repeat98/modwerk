"""Exercise the actual NRPN core on the host without firmware or hardware."""
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

HERE = Path(__file__).resolve().parent
CC = shutil.which("cc")


@unittest.skipUnless(CC, "host C compiler unavailable")
class NrpnCore(unittest.TestCase):
    def test_core(self):
        with tempfile.TemporaryDirectory() as folder:
            executable = Path(folder) / "nrpn-test"
            subprocess.run(
                [CC, "-std=c99", "-Wall", "-Wextra", "-Werror", "-O2",
                 str(HERE / "nrpn.c"), str(HERE / "test_nrpn.c"), "-o", str(executable)],
                check=True,
            )
            result = subprocess.run([str(executable)], check=True, capture_output=True, text=True)
            self.assertIn("NRPN core host checks passed", result.stdout)


if __name__ == "__main__":
    unittest.main()
