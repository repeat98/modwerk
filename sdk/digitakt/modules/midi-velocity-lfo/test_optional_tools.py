#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""CPU suites must be discoverable and explicitly skip on tool-free CI hosts."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

ROOT = Path(__file__).resolve().parent


class OptionalTools(unittest.TestCase):
    def check_missing(self, unavailable):
        code = '''
import builtins, json, shutil, unittest
original = builtins.__import__
def guarded(name, *args, **kwargs):
    if BLOCK == 'unicorn' and (name == 'unicorn' or name.startswith('unicorn.')):
        raise ImportError('simulated missing Unicorn')
    return original(name, *args, **kwargs)
builtins.__import__ = guarded
if BLOCK == 'toolchain':
    shutil.which = lambda name: None
import test_note_bridge, test_selector_bridge
suite = unittest.TestSuite(unittest.defaultTestLoader.loadTestsFromModule(module)
                           for module in (test_note_bridge, test_selector_bridge))
result = unittest.TestResult()
suite.run(result)
print(json.dumps({'run': result.testsRun, 'skipped': len(result.skipped),
                  'errors': len(result.errors), 'failures': len(result.failures)}))
'''
        run = subprocess.run([sys.executable, '-B', '-c', 'BLOCK = ' + repr(unavailable) + '\n' + code],
                             cwd=ROOT, capture_output=True, text=True, check=True)
        self.assertEqual(json.loads(run.stdout), {'run': 7, 'skipped': 7, 'errors': 0, 'failures': 0})

    def test_missing_unicorn_skips_instead_of_import_error(self):
        self.check_missing('unicorn')

    def test_missing_coldfire_tools_skips(self):
        self.check_missing('toolchain')


if __name__ == '__main__':
    unittest.main()
