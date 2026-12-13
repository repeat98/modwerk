# SPDX-License-Identifier: MIT
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCAT = ROOT / 'sdk/digitakt-ii/scat-johnson'


@unittest.skipUnless(shutil.which('cc'), 'needs a host C compiler')
class ScatJohnson(unittest.TestCase):
    def run_host(self, *args):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'scat'
            subprocess.run(['cc', '-include', Path(__file__).with_name('dt2_host_output.h'),
                            '-std=c11', '-O2', '-ffp-contract=off', '-Isrc',
                            '-I' + str(ROOT / 'sdk/effects/include'), *args, '-o', out], cwd=SCAT, check=True)
            return subprocess.check_output([out])

    def test_device_ring_lookup_isolated_per_track(self):
        self.assertEqual(self.run_host('tests/track_rings.c'), b'ok\n')

    def test_reference_render(self):
        result = self.run_host('-DHOST_MAIN', 'tests/sim_vectors.c', 'src/fx_scat_johnson.c')
        self.assertEqual(result.splitlines()[-1], b'end 69b78425 ring 48096')
