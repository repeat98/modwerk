"""Use the SDK's own host/SHARC comparison with the package-only source."""
import json
from pathlib import Path
import sys
import unittest

HERE = Path(__file__).resolve().parents[1]
APP = next(p for p in HERE.parents if (p / 'sdk/tests/test_effects.py').is_file())
sys.path.insert(0, str(APP / 'sdk/tests'))
import test_effects as fx


class Verberation(unittest.TestCase):
    def test_simulator(self):
        # Resolve the package-only source beside the other DT2 ports.
        folder = 'verberation'
        doc = json.loads((HERE / 'effect.json').read_text())
        doc['sound']['sources'] = [str(HERE / f) for f in doc['sound']['sources']]
        driver = fx.HostAgainstSelsim()
        driver.setUpClass()
        self.addCleanup(driver.tearDownClass)
        self.assertIsNotNone(driver.bin, 'Run npm run selache:build first')
        unit = driver.work / 'vectors.c'
        unit.write_text(fx.unit(folder, doc).replace('"fx_verberation.h"', f'"{HERE}/src/fx_verberation.h"'))
        host = driver.host(folder, doc, unit)
        self.assertTrue(host.endswith('done\n'))
        self.assertTrue(all(' nonfinite=00000000 ' in row for row in host.splitlines()[:-1]))
        self.assertEqual(host.splitlines()[0].split()[1:], host.splitlines()[1].split()[1:])
        self.assertEqual(host, driver.selsim(folder, doc, unit))
        print(host, end='')


if __name__ == '__main__':
    unittest.main()
