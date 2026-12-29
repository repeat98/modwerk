# SPDX-License-Identifier: GPL-3.0-or-later
"""The Digitakt II base can be built with the local SDK alone."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]


class LocalBase(unittest.TestCase):
    def test_driver_loads_only_the_in_tree_builder(self):
        subprocess.run([sys.executable, '-I', '-B', '-c', """
import runpy, sys
from pathlib import Path
def guard(event, args):
    if event == 'import' and str(args[0]).split('.')[0] == 'elekloader':
        raise AssertionError(args[0])
sys.addaudithook(guard)
driver = runpy.run_path('scripts/machine-base.py')
for name in ('devices', 'formats', 'sdk'):
    assert (Path.cwd() / 'sdk/firmware_builder') in Path(driver[name].__file__).resolve().parents
assert 'elekloader' not in sys.modules
"""], cwd=ROOT, check=True)

    def test_dt2_contract_has_a_local_reference(self):
        ref = json.loads((ROOT / 'sdk/machines/digitakt-ii/elekloader/base.json').read_text())['reference']
        path = (ROOT / ref['file']).resolve()
        self.assertEqual(path.parent, ROOT / 'sdk/imports/packages/modwerk-base-digitakt-ii')
        self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(), ref['sha256'])
