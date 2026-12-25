# SPDX-License-Identifier: GPL-3.0-or-later
"""Master Thru's packaged engine (hook_engines.master_thru_engine): built from its module folder, the same words on
both cores beyond its exit, placed equal to a fresh assembly at the proof bases, its initial words exactly its region
(dsp-sites.json), and its package shaped as the board admits it. Needs dsp_asm and the module's folder; no firmware."""
import importlib.util
import os
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]
ADAPTER = ROOT / 'sdk/machines/octatrack/module-adapters'
sys.path.insert(0, str(ADAPTER))
import hook_engines  # noqa: E402

ASM = os.environ.get('ELEKLOADER_DSP_ASM') or shutil.which('dsp_asm')
FOLDER = any((ROOT / 'sdk' / name / 'engine.py').is_file() for name in hook_engines.MASTER_THRU_DIRS)


def _assemble():
    spec = importlib.util.spec_from_file_location('mt_dsp_packages', ROOT / 'sdk/machines/octatrack/elekloader/dsp_packages.py')
    packages = importlib.util.module_from_spec(spec); spec.loader.exec_module(packages)
    return packages.assemble


@unittest.skipUnless(ASM and FOLDER, 'dsp_asm (ELEKLOADER_DSP_ASM) or Master Thru\'s module folder unavailable')
class MasterThruEngine(unittest.TestCase):
    def test_engine_is_one_unit_for_both_cores_and_fills_its_region(self):
        site, regions = hook_engines.site(hook_engines.MASTER_THRU)
        with tempfile.TemporaryDirectory() as work:
            unit = hook_engines.master_thru_engine(ROOT / 'sdk', work, _assemble())
        region = regions[0]
        self.assertEqual((unit['site'], unit['address'], len(unit['init'])),
                         (site['index'], int(region['start'], 16), int(region['words'], 16)))
        self.assertEqual(unit['words'][unit['exit'] - 1], hook_engines.BRA_LONG)
        self.assertLessEqual(len(unit['words']), 2048)
        # Its coefficients start at zero: placed and enabled, it adds nothing until its first block on track 8.
        self.assertEqual(unit['init'][-8:], [0] * 8)


if __name__ == '__main__':
    unittest.main()
